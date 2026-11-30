// Voice chat engine. Every person in voice has one WebRTC audio connection to every other person (a mesh).
// The room state (core.js) says who is in voice; this file turns that into connections.
//  - the person with the smaller id always makes the offer, so two people never "collide"
//  - speaking detection runs locally on each audio stream (Web Audio), no server involved
//  - mic uses echo cancellation, noise suppression and auto gain; audio is capped at 32 kbps per peer

const FALLBACK_ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
let icePromise;
const getIce = () => (icePromise ||= fetch('/api/ice').then((r) => r.json())
  .then((j) => [...j.iceServers, ...(window.WAQT_ICE || [])]).catch(() => FALLBACK_ICE));

let actx;
const audioCtx = () => (actx ||= new (window.AudioContext || window.webkitAudioContext)());

/** Watches a stream's loudness. cb(level 0..1, speaking). Returns a stop function. */
function watchLevel(stream, cb) {
  const ctx = audioCtx();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an); // not connected to the speakers, so nothing is played twice
  const buf = new Uint8Array(an.fftSize);
  let holdUntil = 0;
  const id = setInterval(() => {
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) { const d = (v - 128) / 128; sum += d * d; }
    const rms = Math.sqrt(sum / buf.length);
    if (rms > 0.018) holdUntil = Date.now() + 350; // short hold so the ring does not flicker
    cb(Math.min(1, rms * 5), Date.now() < holdUntil);
  }, 100);
  return () => { clearInterval(id); try { src.disconnect(); } catch { /* ignore */ } };
}

export const micDevices = async () => {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch { return []; }
};

export class VoiceManager {
  /** send(action) · onSpeaking(id, bool) · onLevel(0..1) · onPeer(id, state) */
  constructor({ send, onSpeaking, onLevel, onPeer }) {
    Object.assign(this, { send, onSpeaking, onLevel, onPeer });
    this.cid = null; this.myAt = null; this.local = null;
    this.peers = new Map();     // id -> { pc, queue, at, tries }
    this.audios = new Map();    // id -> <audio>
    this.stops = new Map();     // id -> stop level watcher
    this.early = new Map();     // ICE candidates that arrived before their offer
    this.vols = new Map();      // id -> volume the listener chose
    this.speaking = new Set();
    this.muted = false; this.ptt = false; this.pttDown = false; this.wantLevel = false;
    this.lastMap = {};
  }

  signal(to, data) { this.send({ type: 'signal', to, data: { ch: 'voice', ...data } }); }

  setSpeaking(id, on) {
    if (on === this.speaking.has(id)) return;
    if (on) this.speaking.add(id); else this.speaking.delete(id);
    this.onSpeaking?.(id, on);
  }

  // ---------- my microphone ----------
  async join(cid, deviceId) {
    this.cid = cid;
    audioCtx().resume?.();
    this.local = await this.capture(deviceId);
    this.applyEnabled();
  }

  async capture(deviceId) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const track = stream.getAudioTracks()[0];
    if (track) track.contentHint = 'speech';
    this.stops.get('me')?.();
    this.stops.set('me', watchLevel(stream, (lvl, sp) => {
      if (this.wantLevel) this.onLevel?.(this.muted || (this.ptt && !this.pttDown) ? 0 : lvl);
      this.setSpeaking(this.cid, sp && !!track?.enabled);
    }));
    return stream;
  }

  /** Switch microphone while staying connected. */
  async switchDevice(deviceId) {
    if (!this.local) return;
    const old = this.local;
    const next = await this.capture(deviceId);
    const track = next.getAudioTracks()[0];
    for (const { pc } of this.peers.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
      await sender?.replaceTrack(track).catch(() => {});
    }
    this.local = next;
    old.getTracks().forEach((t) => t.stop());
    this.applyEnabled();
  }

  applyEnabled() {
    const on = !this.muted && (!this.ptt || this.pttDown);
    this.local?.getAudioTracks().forEach((t) => { t.enabled = on; });
  }
  setMuted(v) { this.muted = v; this.applyEnabled(); }
  setPtt(v) { this.ptt = v; this.applyEnabled(); }
  setPttDown(v) { this.pttDown = v; this.applyEnabled(); }

  leave() {
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = null; this.myAt = null;
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    for (const [, stop] of this.stops) stop();
    this.stops.clear(); this.early.clear();
    for (const id of [...this.speaking]) this.setSpeaking(id, false);
  }

  // ---------- keep connections in line with the room's voice list ----------
  sync(voiceMap, me) {
    this.lastMap = voiceMap;
    const mine = voiceMap[me];
    if (!this.local || !mine) return;
    this.myAt = mine.at;
    for (const [id, v] of Object.entries(voiceMap)) {
      if (id === me) continue;
      let p = this.peers.get(id);
      if (p && p.at !== v.at) { this.closePeer(id); p = null; } // they left and came back: start fresh
      if (!p && me < id) this.offerTo(id, v.at);                // smaller id makes the offer
    }
    for (const id of [...this.peers.keys()]) if (!voiceMap[id]) this.closePeer(id);
  }

  async makePc(id, entry) {
    const pc = new RTCPeerConnection({ iceServers: await getIce() });
    entry.pc = pc;
    pc.onicecandidate = (e) => { if (e.candidate) this.signal(id, { k: 'ice', c: e.candidate }); };
    pc.ontrack = (e) => this.attach(id, e.streams[0]);
    const giveUp = () => {
      if (this.peers.get(id) !== entry) return;
      const again = this.cid < id && entry.tries < 3;
      const tries = entry.tries + 1;
      this.closePeer(id);
      if (again) setTimeout(() => { this.sync(this.lastMap, this.cid); const p = this.peers.get(id); if (p) p.tries = tries; }, 1000 * tries);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      this.onPeer?.(id, st);
      clearTimeout(entry.timer);
      if (st === 'connected') entry.tries = 0;
      if (st === 'failed') giveUp();
      // Stuck in "disconnected" for 6 s counts as failed.
      else if (st === 'disconnected') entry.timer = setTimeout(() => { if (pc.connectionState === 'disconnected') giveUp(); }, 6000);
    };
    return pc;
  }

  async offerTo(id, at) {
    const entry = { pc: null, queue: [], at, tries: 0 };
    this.peers.set(id, entry);
    const pc = await this.makePc(id, entry);
    if (this.peers.get(id) !== entry || !this.local) { pc.close(); return; }
    const track = this.local.getAudioTracks()[0];
    const sender = pc.addTrack(track, this.local);
    await pc.setLocalDescription(await pc.createOffer());
    this.signal(id, { k: 'offer', sdp: pc.localDescription, at: this.myAt });
    try { const prm = sender.getParameters(); prm.encodings = [{ ...(prm.encodings?.[0] || {}), maxBitrate: 32000 }]; await sender.setParameters(prm); } catch { /* optional */ }
  }

  async onOffer(from, data) {
    if (!this.local) return;
    const early = this.early.get(from) || [];
    this.early.delete(from);
    this.closePeer(from);
    const entry = { pc: null, queue: [...early], at: data.at, tries: 0 };
    this.peers.set(from, entry);
    const pc = await this.makePc(from, entry);
    pc.addTrack(this.local.getAudioTracks()[0], this.local);
    await pc.setRemoteDescription(data.sdp);
    for (const c of entry.queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    await pc.setLocalDescription(await pc.createAnswer());
    this.signal(from, { k: 'answer', sdp: pc.localDescription });
  }

  async handle({ from, data }) {
    try {
      if (data.k === 'offer') await this.onOffer(from, data);
      else if (data.k === 'answer') {
        const p = this.peers.get(from);
        if (!p?.pc || p.pc.signalingState !== 'have-local-offer') return;
        await p.pc.setRemoteDescription(data.sdp);
        for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); // candidates that beat the answer
      }
      else if (data.k === 'ice') {
        const p = this.peers.get(from);
        if (!p?.pc) { this.early.set(from, [...(this.early.get(from) || []), data.c]); return; }
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.c).catch(() => {});
        else p.queue.push(data.c);
      }
    } catch { /* a failed handshake is retried by the connection state handler */ }
  }

  // ---------- playing other people ----------
  attach(id, stream) {
    this.audios.get(id)?.remove();
    const a = new Audio();
    a.srcObject = stream; a.autoplay = true; a.volume = this.vols.get(id) ?? 1;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.play().catch(() => {});
    this.audios.set(id, a);
    this.stops.get(id)?.();
    this.stops.set(id, watchLevel(stream, (_l, sp) => this.setSpeaking(id, sp)));
  }

  setVolume(id, v) { this.vols.set(id, v); const a = this.audios.get(id); if (a) a.volume = v; }

  closePeer(id) {
    const p = this.peers.get(id);
    if (p) { clearTimeout(p.timer); try { p.pc?.close(); } catch { /* ignore */ } this.peers.delete(id); }
    const a = this.audios.get(id);
    if (a) { a.srcObject = null; a.remove(); this.audios.delete(id); }
    this.stops.get(id)?.(); this.stops.delete(id);
    this.setSpeaking(id, false);
    this.onPeer?.(id, 'closed');
  }
}
