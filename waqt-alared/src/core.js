// Shared room logic. Runs on the server (real rooms) and in the browser (demo mode).
// Everything here is deterministic: the same action + the same timestamp gives the same state.

export const LIMITS = { name: 24, chat: 300, url: 600, queue: 100, history: 100, users: 50, voice: 8 };
const COLORS = ['#3ddc97', '#e8c36a', '#7cc4ff', '#ff8fa3', '#b69cff', '#ffa86b', '#6ee7d8', '#c7e86a'];

export const colorFor = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};

const YT_ID = /^[\w-]{11}$/;
const VIDEO_EXT = ['mp4', 'webm', 'ogv', 'mov', 'm4v'];
const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'flac', 'oga', 'ogg', 'opus'];

/** Turn a pasted link into a playable item, or null when it is not supported. */
export function parseSource(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.href.length > LIMITS.url) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([\w-]{11})/); if (m) id = m[2]; }
  }
  if (id && YT_ID.test(id)) {
    return { kind: 'youtube', vid: id, url: `https://www.youtube.com/watch?v=${id}`, title: `YouTube · ${id}` };
  }
  const last = decodeURIComponent(u.pathname.split('/').pop() || '');
  const ext = (last.split('.').pop() || '').toLowerCase();
  const title = last || u.hostname;
  if (VIDEO_EXT.includes(ext)) return { kind: 'file', url: u.href, title };
  if (AUDIO_EXT.includes(ext)) return { kind: 'audio', url: u.href, title };
  return null;
}

export function createRoom(id, now) {
  return {
    id, createdAt: now, rev: 0,
    hostId: null, locked: false,
    queue: [], index: -1,
    playing: false, pos: 0, at: now, rate: 1,
    users: {}, chat: [], voice: {}, share: null, // voice = { [uid]: { at, muted } } · share = { uid, name } while someone shares their screen
  };
}

/** Where the playhead should be right now. */
export const currentPos = (s, now) => (s.playing ? s.pos + ((now - s.at) / 1000) * s.rate : s.pos);

const clean = (t, n) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const num = (v, fallback) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : fallback);
const uid_ = () => Math.random().toString(36).slice(2, 10);

function pushChat(s, msg) {
  s.chat.push(msg);
  if (s.chat.length > LIMITS.history) s.chat.splice(0, s.chat.length - LIMITS.history);
}

function go(s, index, now) {
  s.index = index; s.pos = 0; s.at = now; s.playing = true;
}

/**
 * Apply an action. Returns null when it is rejected, otherwise an object
 * ({} or { fx } for one-off effects like reactions).
 */
export function apply(s, a, ctx) {
  const { uid, now } = ctx;
  if (!a || typeof a.type !== 'string') return null;

  if (a.type === 'join') {
    if (!s.users[uid] && Object.keys(s.users).length >= LIMITS.users) return null;
    const known = !!s.users[uid];
    s.users[uid] = { name: clean(a.name, LIMITS.name) || 'Guest', color: colorFor(uid), joinedAt: s.users[uid]?.joinedAt ?? now };
    if (!s.hostId || !s.users[s.hostId]) s.hostId = uid;
    if (!known) pushChat(s, { id: uid_(), sys: 'join', name: s.users[uid].name, at: now });
    return {};
  }

  const me = s.users[uid];
  if (!me) return null;
  const canCtl = !s.locked || s.hostId === uid;
  const cur = s.queue[s.index];

  switch (a.type) {
    case 'leave': {
      pushChat(s, { id: uid_(), sys: 'leave', name: me.name, at: now });
      delete s.users[uid];
      if (s.share?.uid === uid) s.share = null;
      delete s.voice[uid];
      if (s.hostId === uid) {
        const next = Object.entries(s.users).sort((x, y) => x[1].joinedAt - y[1].joinedAt)[0];
        s.hostId = next ? next[0] : null;
      }
      return {};
    }
    case 'rename':
      me.name = clean(a.name, LIMITS.name) || me.name;
      return {};
    case 'play':
      if (!canCtl || !cur) return null;
      s.pos = Math.max(0, num(a.t, currentPos(s, now))); s.at = now; s.playing = true;
      return {};
    case 'pause':
      if (!canCtl || !cur) return null;
      s.pos = Math.max(0, num(a.t, currentPos(s, now))); s.at = now; s.playing = false;
      return {};
    case 'seek':
      if (!canCtl || !cur) return null;
      s.pos = Math.max(0, num(a.t, 0)); s.at = now;
      return {};
    case 'rate': {
      if (!canCtl || !cur) return null;
      const r = Math.min(2, Math.max(0.5, num(a.r, 1)));
      s.pos = currentPos(s, now); s.at = now; s.rate = r;
      return {};
    }
    case 'add': {
      if (!canCtl || s.queue.length >= LIMITS.queue) return null;
      const src = parseSource(a.url);
      if (!src) return null;
      const item = { id: uid_(), ...src, by: me.name };
      if (a.title) item.title = clean(a.title, 120) || item.title;
      s.queue.push(item);
      if (s.index === -1) go(s, 0, now);
      return {};
    }
    case 'remove': {
      if (!canCtl) return null;
      const i = s.queue.findIndex((q) => q.id === a.id);
      if (i < 0) return null;
      s.queue.splice(i, 1);
      if (!s.queue.length) { s.index = -1; s.playing = false; s.pos = 0; s.at = now; }
      else if (i < s.index) s.index -= 1;
      else if (i === s.index) { s.index = Math.min(s.index, s.queue.length - 1); s.pos = 0; s.at = now; }
      return {};
    }
    case 'move': {
      if (!canCtl) return null;
      const i = s.queue.findIndex((q) => q.id === a.id);
      const j = i + (a.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= s.queue.length) return null;
      const playingId = cur?.id;
      [s.queue[i], s.queue[j]] = [s.queue[j], s.queue[i]];
      s.index = s.queue.findIndex((q) => q.id === playingId);
      return {};
    }
    case 'select': {
      if (!canCtl) return null;
      const i = s.queue.findIndex((q) => q.id === a.id);
      if (i < 0) return null;
      go(s, i, now);
      return {};
    }
    case 'next':
      if (!canCtl || s.index + 1 >= s.queue.length) return null;
      go(s, s.index + 1, now);
      return {};
    case 'prev':
      if (!canCtl || s.index <= 0) return null;
      go(s, s.index - 1, now);
      return {};
    case 'ended':
      // Every viewer reports the end; only the first report for this item counts.
      if (!cur || cur.id !== a.id) return null;
      if (s.index + 1 < s.queue.length) go(s, s.index + 1, now);
      else { s.playing = false; s.pos = 0; s.at = now; }
      return {};
    case 'chat': {
      const text = clean(a.text, LIMITS.chat);
      if (!text) return null;
      pushChat(s, { id: uid_(), uid, name: me.name, color: me.color, text, at: now });
      return {};
    }
    case 'react': {
      const emoji = ['🔥', '😂', '❤️', '👏', '😮', '😢', '🍿', '👍'].includes(a.emoji) ? a.emoji : null;
      return emoji ? { fx: { type: 'react', emoji, uid, name: me.name }, quiet: true } : null;
    }
    case 'share-start':
      if (s.share || !canCtl) return null;
      s.share = { uid, name: me.name };
      return {};
    case 'share-stop':
      if (!s.share || (s.share.uid !== uid && s.hostId !== uid)) return null;
      s.share = null;
      return {};
    case 'voice-join':
      if (!s.voice[uid] && Object.keys(s.voice).length >= LIMITS.voice) return null;
      s.voice[uid] = { at: now, muted: false };
      return {};
    case 'voice-leave':
      if (!s.voice[uid]) return null;
      delete s.voice[uid];
      return {};
    case 'voice-mute':
      if (!s.voice[uid]) return null;
      s.voice[uid].muted = !!a.value;
      return {};
    case 'lock':
      if (s.hostId !== uid) return null;
      s.locked = !!a.value;
      return {};
    case 'host':
      if (s.hostId !== uid || !s.users[a.to]) return null;
      s.hostId = a.to;
      return {};
    default:
      return null;
  }
}
