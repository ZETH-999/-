// Screen sharing over WebRTC. The sharer sends one video connection to every viewer (a "mesh");
// the server only relays the small setup messages (offer / answer / ICE) between two people.
//
// Optional: for viewers behind strict networks add a TURN server, e.g.
//   window.WAQT_ICE = [{ urls: 'turn:your.server:3478', username: '…', credential: '…' }]
const ICE = () => [{ urls: 'stun:stun.l.google.com:19302' }, ...(window.WAQT_ICE || [])];

export const canShare = () => !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent);

export class ShareManager {
  /** send(action) · onRemote(stream|null) · onLocal(stream|null) · onEnded() */
  constructor({ send, onRemote, onLocal, onEnded }) {
    Object.assign(this, { send, onRemote, onLocal, onEnded });
    this.local = null;          // my captured screen (when I am the sharer)
    this.peers = new Map();     // remote user id -> { pc, queue }
    this.sharerId = null;       // who I am watching (when I am a viewer)
  }

  signal(to, data) { this.send({ type: 'signal', to, data }); }

  // ---------- sharer ----------
  async startCapture() {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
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
    const pc = new RTCPeerConnection({ iceServers: ICE() });
    this.peers.set(id, { pc, queue: [] });
    this.local.getTracks().forEach((t) => pc.addTrack(t, this.local));
    pc.onicecandidate = (e) => { if (e.candidate) this.signal(id, { k: 'ice', c: e.candidate }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) this.closePeer(id); };
    await pc.setLocalDescription(await pc.createOffer());
    this.signal(id, { k: 'offer', sdp: pc.localDescription });
  }

  // ---------- viewer ----------
  watch(sharerId, force = false) {
    if (this.sharerId === sharerId && !force) return;
    this.unwatch();
    this.sharerId = sharerId;
    this.signal(sharerId, { k: 'want' });
  }

  unwatch() {
    if (this.sharerId) this.closePeer(this.sharerId);
    if (this.sharerId) this.onRemote?.(null);
    this.sharerId = null;
  }

  async onOffer(from, sdp) {
    this.closePeer(from);
    const pc = new RTCPeerConnection({ iceServers: ICE() });
    const entry = { pc, queue: [] };
    this.peers.set(from, entry);
    pc.ontrack = (e) => this.onRemote?.(e.streams[0]);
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
      else if (data.k === 'answer') await this.peers.get(from)?.pc.setRemoteDescription(data.sdp);
      else if (data.k === 'ice') {
        const p = this.peers.get(from);
        if (!p) return;
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.c).catch(() => {});
        else p.queue.push(data.c);
      }
    } catch { /* a failed handshake simply shows the "try again" button */ }
  }

  closePeer(id) { const p = this.peers.get(id); if (p) { try { p.pc.close(); } catch { /* ignore */ } this.peers.delete(id); } }
  closePeers() { for (const id of [...this.peers.keys()]) this.closePeer(id); }
  destroy() { this.stopCapture(); this.unwatch(); }
}
