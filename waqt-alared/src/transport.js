// Connects a browser to a room.
//  - "live" mode: talks to the Node server (real rooms, any device).
//  - "demo" mode: no server found, so tabs of the same browser sync through BroadcastChannel.
import { apply, createRoom } from './core.js';

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

async function serverAlive() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    const r = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(t);
    return r.ok && (await r.json()).ok === true;
  } catch { return false; }
}

export async function createRoomId() {
  if (await serverAlive()) {
    try { return (await (await fetch('/api/rooms', { method: 'POST' })).json()).id; } catch { /* fall through */ }
  }
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

/**
 * handlers: { onState(room, serverNow), onFx(fx), onStatus('live'|'demo'|'reconnecting'|'full') }
 * returns { send(action), close() }
 */
export async function connect(roomId, cid, name, handlers) {
  return (await serverAlive()) ? liveTransport(roomId, cid, name, handlers) : demoTransport(roomId, cid, name, handlers);
}

function liveTransport(roomId, cid, name, { onState, onFx, onStatus }) {
  let chain = Promise.resolve();
  const es = new EventSource(`/api/rooms/${roomId}/events?cid=${encodeURIComponent(cid)}&name=${encodeURIComponent(name)}`);
  es.addEventListener('open', () => onStatus('live'));
  es.addEventListener('error', () => onStatus('reconnecting'));
  es.addEventListener('full', () => { es.close(); onStatus('full'); });
  es.addEventListener('state', (e) => { const d = JSON.parse(e.data); onState(d.s, d.now); });
  es.addEventListener('fx', (e) => onFx(JSON.parse(e.data)));
  return {
    mode: 'live',
    // Setup messages (offer, answer, ICE) are sent one after another so they arrive in order.
    send: (a) => {
      const post = () => fetch(`/api/rooms/${roomId}/act`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cid, a }), keepalive: a.type !== 'signal',
      }).catch(() => {});
      if (a.type !== 'signal') return post();
      return (chain = chain.then(post));
    },
    close: () => { es.close(); },
    leave: () => { try { navigator.sendBeacon?.(`/api/rooms/${roomId}/act`, new Blob([JSON.stringify({ cid, a: { type: 'leave' } })], { type: 'application/json' })); } catch { /* ignore */ } },
  };
}

function demoTransport(roomId, cid, name, { onState, onFx, onStatus }) {
  const ch = new BroadcastChannel(`waqt-${roomId}`);
  let room = createRoom(roomId, Date.now());
  let ready = false;

  const publish = () => onState(JSON.parse(JSON.stringify(room)), Date.now());
  const run = (a, from, now, local) => {
    const out = apply(room, a, { uid: from, now });
    if (!out) return;
    if (out.fx) onFx(out.fx);
    if (!out.quiet) { room.rev += 1; publish(); }
    if (local) ch.postMessage({ t: 'act', cid: from, a, now });
  };

  ch.onmessage = ({ data }) => {
    if (data.t === 'hello' && ready) ch.postMessage({ t: 'state', room, to: data.cid });
    else if (data.t === 'state' && data.to === cid && !ready) { room = data.room; }
    else if (data.t === 'act' && ready) run(data.a, data.cid, data.now, false);
    else if (data.t === 'signal' && data.to === cid) onFx({ type: 'signal', from: data.from, to: data.to, data: data.data });
  };

  ch.postMessage({ t: 'hello', cid });
  setTimeout(() => { ready = true; onStatus('demo'); run({ type: 'join', name }, cid, Date.now(), true); }, 300);

  return {
    mode: 'demo',
    send: (a) => {
      if (!ready) return;
      if (a.type === 'signal') ch.postMessage({ t: 'signal', from: cid, to: a.to, data: a.data });
      else run(a, cid, Date.now(), true);
    },
    close: () => ch.close(),
    leave: () => { if (ready) ch.postMessage({ t: 'act', cid, a: { type: 'leave' }, now: Date.now() }); },
  };
}
