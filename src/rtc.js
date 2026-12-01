// One place that builds WebRTC connections. A bad TURN setting (missing user/password, typo in the URL)
// makes `new RTCPeerConnection` throw; instead of failing silently we log it and fall back to STUN only.
const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];

export function makePC(servers) {
  try {
    return new RTCPeerConnection({ iceServers: servers });
  } catch (e) {
    console.warn('[waqt] TURN/ICE settings rejected by the browser, using STUN only:', e?.message || e, servers);
    return new RTCPeerConnection({ iceServers: STUN });
  }
}
