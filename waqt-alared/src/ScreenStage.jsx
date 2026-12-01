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
    v.srcObject = stream || null;
    setBlocked(false); setFlowing(false);
    if (stream) v.play().catch(() => setBlocked(true));
  }, [stream]);

  useEffect(() => {
    setLate(false);
    if (isMine || flowing) return undefined;
    const id = setTimeout(() => setLate(true), 14000);
    return () => clearTimeout(id);
  }, [flowing, isMine, stream, share.uid]);

  useEffect(() => { if (video.current) video.current.volume = duck ? 0.3 : 1; }, [duck, stream]);

  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen?.());

  return (
    <div className="player screenstage" ref={wrap}>
      <div className="stage">
        <video ref={video} className="screen-video" playsInline autoPlay muted={isMine || muted} onPlaying={() => setFlowing(true)} onLoadedData={() => setFlowing(true)} />
        {!flowing && !isMine && (
          <div className="stage-msg solid">
            {late || conn === 'failed' ? (<div className="retry"><p>{r.shareFail}</p>{relay === false && <p className="hint">{r.shareFailRelay}</p>}<small>{r.connState}: {conn}</small><button className="btn primary sm" onClick={onRetry}>{r.retry}</button></div>)
              : (<div className="retry"><span className="spinner" /><p>{r.connecting}</p></div>)}
          </div>
        )}
        {blocked && (
          <button className="tap" onClick={() => { setBlocked(false); video.current?.play(); }}>
            <Icon.play size={34} /><strong>{r.tap}</strong><span>{r.tapSub}</span>
          </button>
        )}
        {children}
      </div>
      <div className="sharebar">
        <span className="who"><i className="rec" /><Icon.screen size={16} />{isMine ? r.yourShare : `${share.name} ${r.sharing}`}</span>
        <div className="grp">
          {!isMine && <button className="cbtn" onClick={() => setMuted(!muted)} title={muted ? r.unmute : r.mute}>{muted ? <Icon.mute /> : <Icon.volume />}</button>}
          <button className="cbtn" onClick={fullscreen} title={r.fullscreen}><Icon.full /></button>
          {canStop && <button className="btn danger sm" onClick={onStop}><Icon.x size={15} />{r.stopShare}</button>}
        </div>
      </div>
    </div>
  );
}
