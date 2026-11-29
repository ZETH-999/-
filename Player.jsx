import { useCallback, useEffect, useRef, useState } from 'react';
import { currentPos } from './core.js';
import { Icon } from './icons.jsx';
import { useLang } from './i18n.jsx';

// ---------- player adapters: one tiny interface over <video>/<audio> and YouTube ----------
let ytPromise;
const loadYT = () => (ytPromise ||= new Promise((resolve) => {
  if (window.YT?.Player) return resolve(window.YT);
  const prev = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(s);
}));

function mediaAdapter(host, item, cb) {
  const el = document.createElement(item.kind === 'audio' ? 'audio' : 'video');
  el.src = item.url; el.playsInline = true; el.preload = 'auto'; el.className = 'media-el';
  el.addEventListener('ended', cb.ended);
  el.addEventListener('error', cb.error);
  host.appendChild(el);
  return Promise.resolve({
    fine: true, // supports small playback-rate nudges for smooth catch-up
    play: () => el.play().catch((e) => { if (e.name === 'NotAllowedError') cb.blocked(); }),
    pause: () => el.pause(),
    seek: (t) => { el.currentTime = t; },
    time: () => el.currentTime || 0,
    dur: () => (Number.isFinite(el.duration) ? el.duration : 0),
    rate: (r) => { el.playbackRate = r; },
    vol: (v) => { el.volume = v; },
    mute: (m) => { el.muted = m; },
    isPlaying: () => !el.paused && !el.ended,
    buffering: () => !el.paused && el.readyState < 3,
    destroy: () => { el.pause(); el.removeAttribute('src'); el.load(); el.remove(); },
  });
}

async function ytAdapter(host, item, cb) {
  const YT = await loadYT();
  const mount = document.createElement('div');
  host.appendChild(mount);
  return new Promise((resolve) => {
    let state = -1;
    const p = new YT.Player(mount, {
      videoId: item.vid,
      playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: () => resolve(adapter),
        onStateChange: (e) => { state = e.data; if (e.data === 0) cb.ended(); },
        onAutoplayBlocked: cb.blocked,
        onError: cb.error,
      },
    });
    const adapter = {
      play: () => p.playVideo(), pause: () => p.pauseVideo(),
      seek: (t) => p.seekTo(t, true),
      time: () => p.getCurrentTime?.() || 0, dur: () => p.getDuration?.() || 0,
      rate: (r) => p.setPlaybackRate(r), vol: (v) => p.setVolume(v * 100),
      mute: (m) => (m ? p.mute() : p.unMute()),
      isPlaying: () => state === 1, buffering: () => state === 3,
      destroy: () => { try { p.destroy(); } catch { /* already gone */ } },
    };
  });
}

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(r).padStart(2, '0')}`;
};
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export default function Player({ room, item, serverNow, canControl, act, duck, children }) {
  const { t } = useLang();
  const r = t.room;
  const stageRef = useRef(null);
  const hostRef = useRef(null);
  const ad = useRef(null);
  const live = useRef({ room, serverNow });
  const lastSeek = useRef(0);
  const lastRate = useRef(1);
  const blockedRef = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [scrub, setScrub] = useState(null);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [buffering, setBuffering] = useState(false);

  live.current = { room, serverNow };
  blockedRef.current = blocked;

  // Keep the local player glued to the room's shared clock.
  const tick = useCallback(() => {
    const a = ad.current;
    const { room: s, serverNow: now } = live.current;
    if (!a || !s) return;
    const tt = a.time(), d = a.dur();
    setTime((o) => (Math.abs(o - tt) < 0.2 ? o : tt)); setDur(d); setBuffering(a.buffering());
    const sinceSeek = Date.now() - lastSeek.current;
    let target = s.rate;
    if (s.playing) {
      const want = d ? Math.min(currentPos(s, now()), d) : currentPos(s, now());
      // Small drift: speed up / slow down a little (invisible) instead of jumping.
      const drift = tt - want;
      if (a.fine && !a.buffering() && Math.abs(drift) > 0.12 && Math.abs(drift) < 1.2) target = s.rate * (drift > 0 ? 0.95 : 1.05);
      if (!a.isPlaying() && !a.buffering() && !blockedRef.current) a.play();
      if (sinceSeek > 1500 && Math.abs(tt - want) > (a.buffering() ? 3 : 1.2)) { a.seek(want); lastSeek.current = Date.now(); }
    } else {
      if (a.isPlaying()) a.pause();
      if (sinceSeek > 800 && Math.abs(tt - s.pos) > 0.4) { a.seek(s.pos); lastSeek.current = Date.now(); }
    }
    if (lastRate.current !== target) { a.rate(target); lastRate.current = target; }
  }, []);

  // Build the right player whenever the current item changes.
  useEffect(() => {
    setReady(false); setFailed(false); setBlocked(false); setTime(0); setDur(0);
    if (!item) return undefined;
    let dead = false, made = null;
    const cb = {
      ended: () => act({ type: 'ended', id: item.id }),
      blocked: () => setBlocked(true),
      error: () => setFailed(true),
    };
    (item.kind === 'youtube' ? ytAdapter : mediaAdapter)(hostRef.current, item, cb).then((a) => {
      if (dead) { a.destroy(); return; }
      made = a; ad.current = a; lastRate.current = 1; lastSeek.current = 0;
      a.vol(vol); a.mute(muted);
      setReady(true); tick();
    });
    return () => { dead = true; made?.destroy(); ad.current = null; if (hostRef.current) hostRef.current.innerHTML = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  useEffect(() => { tick(); }, [room.rev, ready, tick]);
  useEffect(() => { ad.current?.vol(duck ? vol * 0.3 : vol); }, [duck, vol, ready]); // lower the video while people talk
  useEffect(() => { const id = setInterval(tick, 500); return () => clearInterval(id); }, [tick]);

  const toggle = () => {
    if (!canControl || !item) return;
    const tt = ad.current?.time() ?? 0;
    act(room.playing ? { type: 'pause', t: tt } : { type: 'play', t: tt });
  };
  const commitSeek = () => {
    if (scrub == null) return;
    act({ type: 'seek', t: scrub });
    lastSeek.current = Date.now(); ad.current?.seek(scrub); setTime(scrub); setScrub(null);
  };
  const unblock = () => { setBlocked(false); blockedRef.current = false; ad.current?.play(); tick(); };
  const applyVol = (v, m) => { setVol(v); setMuted(m); ad.current?.vol(v); ad.current?.mute(m); };
  const fullscreen = () => {
    const el = stageRef.current;
    if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.();
  };

  const shown = scrub ?? time;
  const pct = dur ? Math.min(100, (shown / dur) * 100) : 0;

  return (
    <div className="player" ref={stageRef}>
      <div className={`stage ${item?.kind === 'audio' ? 'is-audio' : ''}`}>
        <div className="media" ref={hostRef} />
        {item?.kind === 'audio' && (
          <div className={`audio-art ${room.playing ? 'on' : ''}`} aria-hidden="true">
            <img src="/icons/mark.png" alt="" /><div className="bars"><i /><i /><i /><i /><i /></div>
          </div>
        )}
        {item && <button className="shield" onClick={toggle} aria-label={room.playing ? r.pause : r.play} tabIndex={-1} />}
        {!item && (
          <div className="empty-stage">
            <img src="/icons/mark.png" alt="" width="72" height="72" />
            <h3>{r.empty}</h3><p>{r.emptySub}</p>
          </div>
        )}
        {item && !ready && !failed && <div className="stage-msg"><span className="spinner" /></div>}
        {failed && <div className="stage-msg err">⚠ {item.title}</div>}
        {item && ready && buffering && <div className="stage-msg"><span className="spinner" /></div>}
        {blocked && (
          <button className="tap" onClick={unblock}>
            <Icon.play size={34} /><strong>{r.tap}</strong><span>{r.tapSub}</span>
          </button>
        )}
        {children}
      </div>

      <div className={`controls ${item ? '' : 'off'}`}>
        <div className="seekrow">
          <span className="time">{fmt(shown)}</span>
          <input
            className="seek" type="range" min="0" max={dur || 1} step="0.1" value={Math.min(shown, dur || 1)}
            disabled={!canControl || !item} aria-label="Seek"
            style={{ '--pct': `${pct}%` }}
            onChange={(e) => setScrub(+e.target.value)}
            onPointerUp={commitSeek} onKeyUp={commitSeek} onTouchEnd={commitSeek} onBlur={commitSeek}
          />
          <span className="time">{fmt(dur)}</span>
        </div>
        <div className="btnrow">
          <div className="grp">
            <button className="cbtn" disabled={!canControl || room.index <= 0} onClick={() => act({ type: 'prev' })} title={r.prev}><Icon.prev /></button>
            <button className="cbtn main" disabled={!canControl || !item} onClick={toggle} title={room.playing ? r.pause : r.play}>
              {room.playing ? <Icon.pause size={22} /> : <Icon.play size={22} />}
            </button>
            <button className="cbtn" disabled={!canControl || room.index >= room.queue.length - 1} onClick={() => act({ type: 'next' })} title={r.next}><Icon.next /></button>
          </div>
          <div className="grp">
            <button className="cbtn" onClick={() => applyVol(vol, !muted)} title={muted ? r.unmute : r.mute}>
              {muted || vol === 0 ? <Icon.mute /> : <Icon.volume />}
            </button>
            <input className="vol" type="range" min="0" max="1" step="0.05" value={muted ? 0 : vol} aria-label="Volume"
              style={{ '--pct': `${(muted ? 0 : vol) * 100}%` }}
              onChange={(e) => applyVol(+e.target.value, +e.target.value === 0)} />
            <select className="speed" value={room.rate} disabled={!canControl || !item} aria-label={r.speed}
              onChange={(e) => act({ type: 'rate', r: +e.target.value })}>
              {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
            <button className="cbtn" onClick={fullscreen} title={r.fullscreen}><Icon.full /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
