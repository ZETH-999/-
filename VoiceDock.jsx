import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { store } from './i18n.jsx';
import { VoiceManager, micDevices } from './voice.js';

const DEFAULTS = { ptt: false, duck: true, device: '' };
const loadSettings = () => { try { return { ...DEFAULTS, ...JSON.parse(store.get('waqt-voice') || '{}') }; } catch { return DEFAULTS; } };
const typing = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

/** All voice logic for the room: microphone, connections, speaking, settings. */
export function useVoice({ room, cid, send, entered }) {
  const mgr = useRef(null);
  const [speaking, setSpeaking] = useState(() => new Set());
  const [peers, setPeers] = useState({});
  const [level, setLevel] = useState(0);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(loadSettings);
  const [vols, setVols] = useState({});

  useEffect(() => {
    if (!entered) return undefined;
    const m = new VoiceManager({
      send,
      onSpeaking: (id, on) => setSpeaking((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; }),
      onLevel: setLevel,
      onPeer: (id, st) => setPeers((p) => (p[id] === st ? p : { ...p, [id]: st })),
    });
    mgr.current = m;
    return () => { m.leave(); mgr.current = null; };
  }, [entered, send]);

  const mine = room?.voice?.[cid];
  useEffect(() => {
    const m = mgr.current;
    if (!m || !room) return;
    if (mine && !m.local) { send({ type: 'voice-leave' }); return; } // e.g. page reloaded: the mic is gone
    m.sync(room.voice, cid);
  }, [room?.rev, !!room]);

  useEffect(() => {
    mgr.current?.setPtt(settings.ptt);
    store.set('waqt-voice', JSON.stringify(settings));
  }, [settings, entered]);

  // Push-to-talk: hold V (ignored while typing).
  useEffect(() => {
    if (!settings.ptt || !mine) return undefined;
    const down = (e) => { if (e.code === 'KeyV' && !e.repeat && !typing(e.target)) mgr.current?.setPttDown(true); };
    const up = (e) => { if (e.code === 'KeyV') mgr.current?.setPttDown(false); };
    const blur = () => mgr.current?.setPttDown(false);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, [settings.ptt, !!mine]);

  const join = async () => {
    setErr(null); setBusy(true);
    try { await mgr.current.join(cid, settings.device); send({ type: 'voice-join' }); }
    catch (e) { setErr(e.name === 'NotAllowedError' ? 'denied' : e.name === 'NotFoundError' ? 'nomic' : 'error'); mgr.current?.leave(); }
    finally { setBusy(false); }
  };
  const leave = () => { mgr.current?.leave(); send({ type: 'voice-leave' }); };
  const toggleMute = () => { const v = !mine?.muted; mgr.current?.setMuted(v); send({ type: 'voice-mute', value: v }); };
  const setVolume = (id, v) => { mgr.current?.setVolume(id, v); setVols((o) => ({ ...o, [id]: v })); };
  const pickDevice = async (device) => {
    setSettings((s) => ({ ...s, device }));
    try { await mgr.current?.switchDevice(device); } catch { setErr('error'); }
  };
  const watchLevel = useCallback((on) => { if (mgr.current) mgr.current.wantLevel = on; if (!on) setLevel(0); }, []);
  const handle = useCallback((fx) => mgr.current?.handle(fx), []);

  const othersTalking = [...speaking].some((id) => id !== cid);
  return {
    handle, join, leave, toggleMute, setVolume, pickDevice, watchLevel, setSettings,
    settings, speaking, peers, level, err, busy, vols, mine,
    duck: !!(settings.duck && mine && othersTalking),
  };
}

/** Voice Call Bar docked right alongside the chat in the sidebar */
export function SidebarCall({ v, room, cid, t }) {
  const r = t.room;
  const [open, setOpen] = useState(false);
  const [devs, setDevs] = useState([]);
  const joined = !!v.mine;
  const inVoice = Object.entries(room.voice || {}).sort((a, b) => a[1].at - b[1].at);

  useEffect(() => {
    v.watchLevel(open && joined);
    if (open) micDevices().then(setDevs);
    return () => v.watchLevel(false);
  }, [open, joined]);

  const errText = { denied: r.micDenied, nomic: r.noMic, error: r.micError }[v.err];

  return (
    <div className={`sidebar-call ${joined ? 'active' : ''}`} aria-label={r.voice}>
      <div className="sc-header">
        <span className="sc-title">
          {joined ? <i className="sc-pulse" /> : <Icon.phone size={15} />}
          <span>{joined ? (r.callLive || 'مكالمة جارية') : (r.callTitle || 'مكالمة صوتية')}</span>
          {inVoice.length > 0 && <b className="sc-badge">{inVoice.length} {r.inCall || 'في المكالمة'}</b>}
        </span>

        <div className="sc-actions">
          {!joined ? (
            <button className="sc-btn join" onClick={v.join} disabled={v.busy || (inVoice.length >= 8)}>
              <Icon.phone size={14} />
              <span>{v.busy ? r.connecting : (r.joinCall || 'انضمام للمكالمة')}</span>
            </button>
          ) : (
            <>
              <button
                className={`sc-btn mute ${v.mine.muted ? 'muted' : ''}`}
                onClick={v.toggleMute}
                title={v.mine.muted ? r.unmute : r.mute}
              >
                {v.mine.muted ? <Icon.micoff size={14} /> : <Icon.mic size={14} />}
                <span>{v.mine.muted ? r.unmute : r.mute}</span>
              </button>
              <button
                className={`cbtn sm ${open ? 'on' : ''}`}
                onClick={() => setOpen(!open)}
                title={r.voiceSettings}
              >
                <Icon.gear size={16} />
              </button>
              <button
                className="sc-btn end"
                onClick={v.leave}
                title={r.leaveVoice}
              >
                <Icon.phoneOff size={14} />
                <span>{r.endCall || 'مغادرة'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {errText && <p className="err-text" style={{ margin: 0, fontSize: '12px' }} role="alert">{errText}</p>}

      {inVoice.length > 0 ? (
        <div className="sc-participants">
          {inVoice.map(([id, p]) => {
            const u = room.users[id];
            if (!u) return null;
            const me = id === cid;
            const talking = v.speaking.has(id);
            return (
              <span key={id} className={`sc-user ${talking ? 'talking' : ''}`} title={u.name}>
                <span className="avatar" style={{ background: u.color }}>{(u.name[0] || '?').toUpperCase()}</span>
                <span className="vname">{u.name}{me && <em> ({r.you})</em>}</span>
                {p.muted && <Icon.micoff size={12} style={{ color: 'var(--danger)' }} />}
              </span>
            );
          })}
        </div>
      ) : (
        !joined && <span className="sc-empty-hint">{r.callHint || 'يمكنك التحدث بالصوت مع أصدقائك أثناء المشاهدة والدردشة'}</span>
      )}

      {open && joined && (
        <div className="vd-settings" style={{ marginTop: '4px' }}>
          <label>{r.mic}
            <select value={v.settings.device} onChange={(e) => v.pickDevice(e.target.value)}>
              <option value="">{r.defaultMic}</option>
              {devs.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${r.mic} ${i + 1}`}</option>)}
            </select>
          </label>
          <div className="meter" aria-label={r.micTest}><i style={{ width: `${Math.round(v.level * 100)}%` }} /></div>
          <label className="check"><input type="checkbox" checked={v.settings.ptt} onChange={(e) => v.setSettings((s) => ({ ...s, ptt: e.target.checked }))} />{r.ptt}</label>
          <label className="check"><input type="checkbox" checked={v.settings.duck} onChange={(e) => v.setSettings((s) => ({ ...s, duck: e.target.checked }))} />{r.duck}</label>
        </div>
      )}
    </div>
  );
}

export function VoiceDock({ v, room, cid, t }) {
  const r = t.room;
  const [open, setOpen] = useState(false);
  const [devs, setDevs] = useState([]);
  const joined = !!v.mine;
  const inVoice = Object.entries(room.voice || {}).sort((a, b) => a[1].at - b[1].at);

  useEffect(() => {
    v.watchLevel(open && joined);
    if (open) micDevices().then(setDevs);
    return () => v.watchLevel(false);
  }, [open, joined]);

  const errText = { denied: r.micDenied, nomic: r.noMic, error: r.micError }[v.err];

  return (
    <section className={`voicedock ${joined ? 'on' : ''}`} aria-label={r.voice}>
      <div className="vd-top">
        <strong><Icon.mic size={17} />{r.voice}{inVoice.length > 0 && <b className="badge hot">{inVoice.length}</b>}</strong>
        {!joined ? (
          <button className="btn primary sm" onClick={v.join} disabled={v.busy || (inVoice.length >= 8)}>
            <Icon.mic size={16} />{v.busy ? r.connecting : inVoice.length >= 8 ? r.voiceFull : r.joinVoice}
          </button>
        ) : (
          <div className="grp">
            <button className={`btn sm ${v.mine.muted ? 'danger' : 'ghost'}`} onClick={v.toggleMute} aria-pressed={v.mine.muted}>
              {v.mine.muted ? <Icon.micoff size={16} /> : <Icon.mic size={16} />}{v.mine.muted ? r.unmute : r.mute}
            </button>
            <button className={`cbtn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} title={r.voiceSettings}><Icon.gear size={19} /></button>
            <button className="btn danger sm" onClick={v.leave}><Icon.x size={15} />{r.leaveVoice}</button>
          </div>
        )}
      </div>

      {errText && <p className="err-text" role="alert">{errText}</p>}
      {!joined && <p className="vd-hint">{r.headphones}</p>}
      {joined && v.settings.ptt && <p className="vd-hint ptt">{r.pttOn}</p>}

      {inVoice.length > 0 && (
        <ul className="vd-list">
          {inVoice.map(([id, p]) => {
            const u = room.users[id];
            if (!u) return null;
            const me = id === cid;
            const talking = v.speaking.has(id);
            const st = v.peers[id];
            return (
              <li key={id} className={`${talking ? 'talking' : ''} ${p.muted ? 'muted' : ''}`}>
                <span className="avatar" style={{ background: u.color }}>{(u.name[0] || '?').toUpperCase()}</span>
                <span className="vname" dir="auto">{u.name}{me && <em> ({r.you})</em>}</span>
                {p.muted && <Icon.micoff size={14} className="mi" />}
                {joined && !me && st && st !== 'connected' && st !== 'closed' && <span className="conn" title={st}>{st === 'failed' ? '⚠' : '…'}</span>}
                {joined && !me && (
                  <input type="range" className="vvol" min="0" max="1" step="0.05" value={v.vols[id] ?? 1} aria-label={`${r.volume}: ${u.name}`}
                    style={{ '--pct': `${(v.vols[id] ?? 1) * 100}%` }} onChange={(e) => v.setVolume(id, +e.target.value)} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {open && joined && (
        <div className="vd-settings">
          <label>{r.mic}
            <select value={v.settings.device} onChange={(e) => v.pickDevice(e.target.value)}>
              <option value="">{r.defaultMic}</option>
              {devs.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${r.mic} ${i + 1}`}</option>)}
            </select>
          </label>
          <div className="meter" aria-label={r.micTest}><i style={{ width: `${Math.round(v.level * 100)}%` }} /></div>
          <label className="check"><input type="checkbox" checked={v.settings.ptt} onChange={(e) => v.setSettings((s) => ({ ...s, ptt: e.target.checked }))} />{r.ptt}</label>
          <label className="check"><input type="checkbox" checked={v.settings.duck} onChange={(e) => v.setSettings((s) => ({ ...s, duck: e.target.checked }))} />{r.duck}</label>
        </div>
      )}
    </section>
  );
}
