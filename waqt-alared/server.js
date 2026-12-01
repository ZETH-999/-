// Waqt Alared server — zero dependencies. Serves the site and keeps rooms in sync.
// Transport: Server-Sent Events (server -> browsers) + small POSTs (browsers -> server).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { apply, createRoom, LIMITS } from './src/core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = +process.env.PORT || 3000;
const MAX_ROOMS = 2000;
const ID_RE = /^[a-z0-9]{4,16}$/;
const CID_RE = /^[\w-]{6,40}$/;

// TURN settings from the environment: tolerant of quotes, spaces, new lines and missing "turn:" prefixes.
const env = (k) => (process.env[k] || '').trim().replace(/^["']|["']$/g, '').trim();
const TURN = (() => {
  const urls = env('TURN_URLS').split(/[,\s]+/).map((u) => u.replace(/^["']|["']$/g, '')).filter(Boolean)
    .map((u) => (/^(turns?|stuns?):/i.test(u) ? u : `turn:${u}`));
  const username = env('TURN_USERNAME'), credential = env('TURN_CREDENTIAL');
  if (urls.length && (!username || !credential)) {
    console.warn('TURN_URLS is set but TURN_USERNAME / TURN_CREDENTIAL is missing: TURN is disabled (browsers reject a TURN server without them).');
    return { urls: [], username: '', credential: '' };
  }
  return { urls, username, credential };
})();

const rooms = new Map(); // id -> { s, conns: Map<cid, Set<res>>, timers: Map<cid, Timeout>, lastActive }
const buckets = new Map(); // cid -> { n, resetAt } (simple rate limit)

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

function getRoom(id) {
  let r = rooms.get(id);
  if (!r) {
    if (rooms.size >= MAX_ROOMS) return null;
    r = { s: createRoom(id, Date.now()), conns: new Map(), timers: new Map(), lastActive: Date.now() };
    rooms.set(id, r);
  }
  return r;
}

function broadcast(r, fx) {
  const now = Date.now();
  const frame = fx
    ? `event: fx\ndata: ${JSON.stringify(fx)}\n\n`
    : `event: state\ndata: ${JSON.stringify({ s: r.s, now })}\n\n`;
  for (const set of r.conns.values()) for (const res of set) res.write(frame);
}

function run(r, cid, action) {
  const now = Date.now();
  const out = apply(r.s, action, { uid: cid, now });
  if (!out) return false;
  r.lastActive = now;
  if (out.fx) broadcast(r, out.fx);
  if (!out.quiet) { r.s.rev += 1; broadcast(r); }
  return true;
}

function rateOk(cid, limit = 30) {
  const now = Date.now();
  const key = `${cid}:${limit}`;
  let b = buckets.get(key);
  if (!b || b.resetAt < now) { b = { n: 0, resetAt: now + 5000 }; buckets.set(key, b); }
  return ++b.n <= limit;
}

// Screen-share setup messages go to ONE person only (never broadcast to the room).
function relay(r, cid, a) {
  if (!r.s.users[cid] || !r.s.users[a.to] || a.to === cid) return false;
  if (JSON.stringify(a.data ?? null).length > 16000) return false;
  const frame = `event: fx\ndata: ${JSON.stringify({ type: 'signal', from: cid, to: a.to, data: a.data })}\n\n`;
  for (const res of r.conns.get(a.to) || []) res.write(frame);
  return true;
}

function openStream(req, res, r, cid, name) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  clearTimeout(r.timers.get(cid)); r.timers.delete(cid);
  if (!r.conns.has(cid)) r.conns.set(cid, new Set());
  r.conns.get(cid).add(res);
  if (!apply(r.s, { type: 'join', name }, { uid: cid, now: Date.now() })) {
    res.write('event: full\ndata: {}\n\n'); return res.end();
  }
  r.s.rev += 1;
  broadcast(r);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => {
    clearInterval(ping);
    const set = r.conns.get(cid);
    set?.delete(res);
    if (set && set.size === 0) {
      // Short grace period so a page reload or reconnect does not look like leaving.
      r.timers.set(cid, setTimeout(() => {
        r.conns.delete(cid); r.timers.delete(cid);
        if (run(r, cid, { type: 'leave' })) r.lastActive = Date.now();
      }, 6000));
    }
  });
}

async function readBody(req, limit = 24000) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.txt']);
const fileCache = new Map(); // path -> { mtime, data, br, gz, etag }

// Files are read once, compressed once, and re-used until they change on disk.
async function load(full, ext) {
  const st = await fs.stat(full);
  const hit = fileCache.get(full);
  if (hit && hit.mtime === st.mtimeMs) return hit;
  const data = await fs.readFile(full);
  const entry = {
    mtime: st.mtimeMs, data,
    etag: `"${crypto.createHash('sha1').update(data).digest('base64url').slice(0, 20)}"`,
    br: TEXT.has(ext) ? zlib.brotliCompressSync(data) : null,
    gz: TEXT.has(ext) ? zlib.gzipSync(data, { level: 9 }) : null,
  };
  if (data.length < 4 * 1024 * 1024) fileCache.set(full, entry); // big media is not kept in memory
  return entry;
}

async function serveStatic(req, res, pathname) {
  const file = pathname === '/' || pathname.startsWith('/r/') ? '/index.html' : pathname;
  const full = path.normalize(path.join(ROOT, decodeURIComponent(file)));
  if (!full.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const ext = path.extname(full);
    const f = await load(full, ext);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // Code is revalidated (cheap 304) so a new deploy shows up at once; images are cached for a week.
      'Cache-Control': ['.html', '.js', '.css', '.webmanifest'].includes(ext) ? 'no-cache' : 'public, max-age=604800',
      ETag: f.etag, Vary: 'Accept-Encoding',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Accept-Ranges': 'bytes',
    };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers); return res.end(); }
    // Byte ranges: needed so <video>/<audio> can seek (Safari insists on it).
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const data = f.data;
    if (range) {
      const start = range[1] === '' ? Math.max(0, data.length - +range[2]) : +range[1];
      const end = range[1] === '' || range[2] === '' ? data.length - 1 : Math.min(+range[2], data.length - 1);
      if (start > end || start >= data.length) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }); return res.end(); }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 });
      return res.end(data.subarray(start, end + 1));
    }
    const accept = req.headers['accept-encoding'] || '';
    let body = data;
    if (f.br && /\bbr\b/.test(accept)) { body = f.br; headers['Content-Encoding'] = 'br'; }
    else if (f.gz && /\bgzip\b/.test(accept)) { body = f.gz; headers['Content-Encoding'] = 'gzip'; }
    res.writeHead(200, { ...headers, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/ice') {
      // Set TURN_URLS (comma separated), TURN_USERNAME and TURN_CREDENTIAL on the host to enable the relay.
      const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
      if (TURN.urls.length) iceServers.push({ urls: TURN.urls, username: TURN.username, credential: TURN.credential });
      return send(res, 200, { iceServers, relay: TURN.urls.length > 0 });
    }
    if (p === '/api/health') return send(res, 200, { ok: true, rooms: rooms.size });

    if (p === '/api/rooms' && req.method === 'POST') {
      const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
      let id;
      do { id = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(''); } while (rooms.has(id));
      if (!getRoom(id)) return send(res, 503, { error: 'busy' });
      return send(res, 200, { id });
    }

    const m = p.match(/^\/api\/rooms\/([a-z0-9]+)\/(events|act)$/);
    if (m) {
      const [, id, kind] = m;
      if (!ID_RE.test(id)) return send(res, 400, { error: 'bad room' });
      if (kind === 'events' && req.method === 'GET') {
        const cid = url.searchParams.get('cid') || '';
        if (!CID_RE.test(cid)) return send(res, 400, { error: 'bad client' });
        const r = getRoom(id);
        if (!r) return send(res, 503, { error: 'busy' });
        return openStream(req, res, r, cid, url.searchParams.get('name') || '');
      }
      if (kind === 'act' && req.method === 'POST') {
        const { cid, a } = await readBody(req);
        const r = rooms.get(id);
        if (!r || !CID_RE.test(cid || '') || !r.s.users[cid]) return send(res, 404, { error: 'not in room' });
        if (a?.type === 'signal') {
          if (!rateOk(cid, 400)) return send(res, 429, { error: 'slow down' });
          return send(res, 200, { ok: relay(r, cid, a) });
        }
        if (!rateOk(cid)) return send(res, 429, { error: 'slow down' });
        return send(res, 200, { ok: run(r, cid, a) });
      }
    }

    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, p);
    send(res, 405, { error: 'method' });
  } catch {
    if (!res.headersSent) send(res, 400, { error: 'bad request' });
  }
});

// Drop empty rooms that nobody has touched for an hour.
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, r] of rooms) if (r.conns.size === 0 && r.lastActive < cutoff) rooms.delete(id);
  for (const [key, b] of buckets) if (b.resetAt < Date.now()) buckets.delete(key);
}, 5 * 60 * 1000).unref();

server.listen(PORT, () => console.log(`Waqt Alared running → http://localhost:${PORT}  (max ${LIMITS.users} people per room) · TURN: ${TURN.urls.length ? TURN.urls.join(' ') : 'off'}`));
