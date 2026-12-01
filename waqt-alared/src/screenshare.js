// Screen sharing over WebRTC. The sharer sends one video connection to every viewer (a "mesh");
// the server only relays the small setup messages (offer / answer / ICE) between two people.
//
// Optional: for viewers behind strict networks add a TURN server, e.g.
//   window.WAQT_ICE = [{ urls: 'turn:your.server:3478', username: '…', credential: '…' }]
import { makePC } from './rtc.js';
const ICE = () => [{ urls: 'stun:stun.l.google.com:19302' }, ...(window.WAQT_ICE || [])];

export const canShare = () => !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent);

export class ShareManager {
  /** send(action) · onRemote(stream|null) · onLocal(stream|null) · onEnded() */
  constructor({ send, onRemote, onLocal, onEnded, onState, onInfo }) {
    Object.assign(this, { send, onRemote, onLocal, onEnded, onState, onInfo });
    this.retries = 0;
    this.local = null;          // my captured screen (when I am the sharer)
    this.peers = new Map();     // remote user id -> { pc, queue }
    this.sharerId = null;       // who I am watching (when I am a viewer)
    this.early = new Map();     // ICE candidates that arrive before their offer has been processed
    this.iceP = null;
  }

  // STUN + (if configured on the server) TURN relay servers.
  ice() {
    return (this.iceP ||= fetch('/api/ice').then((r) => r.json()).then((j) => { this.onInfo?.({ relay: !!j.relay }); return [...j.iceServers, ...(window.WAQT_ICE || [])]; }).catch(() => ICE()));
  }

  signal(to, data) { this.send({ type: 'signal', to, data }); }

  // ---------- sharer ----------
  async startCapture() {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const v = stream.getVideoTracks()[0];
    if (v) { v.contentHint = 'detail'; v.addEventListener('ended', () => this.onEnded?.()); }
    this.local = stream;
    this.onLocal?.(stream);
    return stream;
  }

  stopCapture() {
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = null;
    this.onLocal?.(null);
    this.closePeers();
  }

  async offerTo(id) {
    this.closePeer(id);
    const servers = await this.ice();
    const pc = makePC(servers);
    this.peers.set(id, { pc, queue: [] });
    this.local.getTracks().forEach((t) => pc.addTrack(t, this.local));
    pc.onicecandidate = (e) => { if (e.candidate) this.signal(id, { k: 'ice', c: e.candidate }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState) && this.peers.get(id)?.pc === pc) this.closePeer(id); };
    await pc.setLocalDescription(await pc.createOffer());
    this.signal(id, { k: 'offer', sdp: pc.localDescription });
    this.tune(pc);
  }

  // Sharp text on screens, with a bitrate cap that keeps the sharer's upload alive.
  async tune(pc) {
    try {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (!sender) return;
      const p = sender.getParameters();
      p.encodings = [{ ...(p.encodings?.[0] || {}), maxBitrate: 3_500_000, maxFramerate: 30 }];
      p.degradationPreference = 'maintain-resolution';
      await sender.setParameters(p);
    } catch { /* optional */ }
  }

  // ---------- viewer ----------
  watch(sharerId, force = false) {
    if (this.sharerId === sharerId && !force) return;
    this.unwatch();
    this.onState?.('new');
    this.sharerId = sharerId;
    this.signal(sharerId, { k: 'want' });
  }

  unwatch() {
    this.early.clear();
    if (this.sharerId) this.closePeer(this.sharerId);
    if (this.sharerId) this.onRemote?.(null);
    this.sharerId = null;
  }

  async onOffer(from, sdp) {
    const early = this.early.get(from) || [];
    this.early.delete(from);
    this.closePeer(from);
    const servers = await this.ice();
    const pc = makePC(servers);
    const entry = { pc, queue: [...early, ...(this.early.get(from) || [])] };
    this.early.delete(from);
    this.peers.set(from, entry);
    pc.ontrack = (e) => this.onRemote?.(e.streams[0]);
    let timer;
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      this.onState?.(st);
      clearTimeout(timer);
      if (st === 'connected') this.retries = 0;
      // Failed (or stuck "disconnected"): try again by itself, twice, before showing the error.
      if ((st === 'failed' || st === 'disconnected') && this.sharerId === from && this.retries < 2) {
        timer = setTimeout(() => { if (this.sharerId === from && pc.connectionState !== 'connected') { this.retries += 1; this.watch(from, true); } }, st === 'failed' ? 300 : 5000);
      }
    };
    pc.onicecandidate = (e) => { if (e.candidate) this.signal(from, { k: 'ice', c: e.candidate }); };
    await pc.setRemoteDescription(sdp);
    for (const c of entry.queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    await pc.setLocalDescription(await pc.createAnswer());
    this.signal(from, { k: 'answer', sdp: pc.localDescription });
  }

  // ---------- incoming setup messages ----------
  async handle({ from, data }) {
    try {
      if (data.k === 'want' && this.local) await this.offerTo(from);
      else if (data.k === 'offer' && from === this.sharerId) await this.onOffer(from, data.sdp);
      else if (data.k === 'answer') {
        const p = this.peers.get(from);
        if (!p || p.pc.signalingState !== 'have-local-offer') return;
        await p.pc.setRemoteDescription(data.sdp);
        for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); // candidates that beat the answer here
      }
      else if (data.k === 'ice') {
        const p = this.peers.get(from);
        if (!p) { this.early.set(from, [...(this.early.get(from) || []), data.c]); return; }
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.c).catch(() => {});
        else p.queue.push(data.c);
      }
    } catch (e) { console.error('[waqt] screen share handshake failed:', e); this.onState?.('error'); }
  }

  closePeer(id) { const p = this.peers.get(id); if (p) { try { p.pc.close(); } catch { /* ignore */ } this.peers.delete(id); } }
  closePeers() { for (const id of [...this.peers.keys()]) this.closePeer(id); }
  destroy() { this.stopCapture(); this.unwatch(); }
}
