// Waqt Alared server — zero dependencies. Serves the site and keeps rooms in sync.
// Transport: Server-Sent Events (server -> browsers) + small POSTs (browsers -> server).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply, createRoom, LIMITS } from './src/core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = +process.env.PORT || 3000;
const MAX_ROOMS = 2000;
const ID_RE = /^[a-z0-9]{4,16}$/;
const CID_RE = /^[\w-]{6,40}$/;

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

function rateOk(cid) {
  const now = Date.now();
  let b = buckets.get(cid);
  if (!b || b.resetAt < now) { b = { n: 0, resetAt: now + 5000 }; buckets.set(cid, b); }
  return ++b.n <= 30;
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

async function readBody(req, limit = 4096) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

async function serveStatic(req, res, pathname) {
  let file = pathname === '/' || pathname.startsWith('/r/') ? '/index.html' : pathname;
  const full = path.normalize(path.join(ROOT, decodeURIComponent(file)));
  if (!full.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const data = await fs.readFile(full);
    const ext = path.extname(full);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Accept-Ranges': 'bytes',
    };
    // Byte ranges: needed so <video>/<audio> can seek (Safari insists on it).
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      let start = range[1] === '' ? Math.max(0, data.length - +range[2]) : +range[1];
      let end = range[1] === '' || range[2] === '' ? data.length - 1 : Math.min(+range[2], data.length - 1);
      if (start > end || start >= data.length) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }); return res.end(); }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 });
      return res.end(data.subarray(start, end + 1));
    }
    res.writeHead(200, { ...headers, 'Content-Length': data.length });
    res.end(data);
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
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
  for (const [cid, b] of buckets) if (b.resetAt < Date.now()) buckets.delete(cid);
}, 5 * 60 * 1000).unref();

server.listen(PORT, () => console.log(`Waqt Alared running → http://localhost:${PORT}  (max ${LIMITS.users} people per room)`));
