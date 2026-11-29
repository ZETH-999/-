import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

// Replaces the video player while somebody is sharing their screen.
export default function ScreenStage({ share, isMine, stream, conn, relay, duck, canStop, onStop, onRetry, t, children }) {
  const r = t.room;
  const wrap = useRef(null);
  const video = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [late, setLate] = useState(false);
  const [flowing, setFlowing] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;

    // Explicitly set DOM properties so browsers never block playback due to unmuted audio
    const shouldMute = isMine ? true : muted;
    v.defaultMuted = shouldMute;
    v.muted = shouldMute;

    if (v.srcObject !== (stream || null)) {
      v.srcObject = stream || null;
    }
    setBlocked(false);

    if (stream) {
      const playVideo = () => {
        v.muted = isMine ? true : muted;
        const p = v.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            setFlowing(true);
            setBlocked(false);
          }).catch((err) => {
            console.warn('Screen share autoplay unmuted error, attempting muted playback:', err);
            // If browser blocks unmuted play, muting allows immediate video playback without black screen
            v.muted = true;
            v.play().then(() => {
              setFlowing(true);
              setBlocked(false);
            }).catch(() => {
              setBlocked(true);
            });
          });
        }
      };

      if (v.readyState >= 2) {
        playVideo();
      } else {
        v.onloadedmetadata = () => playVideo();
      }

      // If tracks start late or unmuted
      stream.getVideoTracks().forEach((track) => {
        track.onunmute = () => playVideo();
      });
    }
  }, [stream, isMine, muted]);

  useEffect(() => {
    setLate(false);
    if (isMine || flowing) return undefined;
    const id = setTimeout(() => setLate(true), 12000);
    return () => clearTimeout(id);
  }, [flowing, isMine, stream, share.uid]);

  useEffect(() => {
    if (video.current && !isMine) {
      video.current.volume = duck ? 0.3 : 1;
    }
  }, [duck, stream, isMine]);

  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen?.());

  return (
    <div className="player screenstage" ref={wrap}>
      <div className="stage">
        <video
          ref={video}
          className="screen-video"
          playsInline
          autoPlay
          muted={isMine ? true : muted}
          onPlaying={() => setFlowing(true)}
          onLoadedData={() => setFlowing(true)}
          onCanPlay={() => setFlowing(true)}
        />
        {!flowing && !isMine && (
          <div className="stage-msg solid">
            {late || conn === 'failed' ? (
              <div className="retry">
                <p>{r.shareFail}</p>
                {relay === false && <p className="hint">{r.shareFailRelay}</p>}
                <small>{r.connState}: {conn}</small>
                <button className="btn primary sm" onClick={onRetry}>{r.retry}</button>
              </div>
            ) : (
              <div className="retry">
                <span className="spinner" />
                <p>{r.connecting}</p>
              </div>
            )}
          </div>
        )}
        {blocked && (
          <button className="tap" onClick={() => { setBlocked(false); if (video.current) { video.current.muted = true; video.current.play(); } }}>
            <Icon.play size={34} /><strong>{r.tap}</strong><span>{r.tapSub}</span>
          </button>
        )}
        {children}
      </div>
      <div className="sharebar">
        <span className="who"><i className="rec" /><Icon.screen size={16} />{isMine ? r.yourShare : `${share.name} ${r.sharing}`}</span>
        <div className="grp">
          {!isMine && (
            <button
              className="cbtn"
              onClick={() => {
                const nextMuted = !muted;
                setMuted(nextMuted);
                if (video.current) video.current.muted = nextMuted;
              }}
              title={muted ? r.unmute : r.mute}
            >
              {muted ? <Icon.mute /> : <Icon.volume />}
            </button>
          )}
          <button className="cbtn" onClick={fullscreen} title={r.fullscreen}><Icon.full /></button>
          {canStop && <button className="btn danger sm" onClick={onStop}><Icon.x size={15} />{r.stopShare}</button>}
        </div>
      </div>
    </div>
  );
}
