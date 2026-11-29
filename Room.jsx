import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseSource } from './core.js';
import { connect, newId } from './transport.js';
import { Icon } from './icons.jsx';
import { store, useLang } from './i18n.jsx';
import Player from './Player.jsx';
import ScreenStage from './ScreenStage.jsx';
import { useVoice, VoiceDock, SidebarCall } from './VoiceDock.jsx';
import { ShareManager, canShare } from './screenshare.js';

const EMOJIS = ['🔥', '😂', '❤️', '👏', '😮', '😢', '🍿', '👍'];
const SAMPLES = [
  { label: 'Big Buck Bunny · MP4', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4' },
  { label: 'Big Buck Bunny · YouTube', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
];

// One id per browser tab, so two tabs are two different people (and a reload keeps your seat).
const tabId = () => {
  try {
    let v = sessionStorage.getItem('waqt-cid');
    if (!v) { v = newId(); sessionStorage.setItem('waqt-cid', v); }
    return v;
  } catch { return newId(); }
};

const titleCache = new Map();
function useTitle(item) {
  const [title, setTitle] = useState(titleCache.get(item?.vid) || item?.title);
  useEffect(() => {
    if (!item) return;
    setTitle(titleCache.get(item.vid) || item.title);
    if (item.kind !== 'youtube' || titleCache.has(item.vid)) return;
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(item.url)}&format=json`)
      .then((r) => r.json()).then((j) => { if (j.title) { titleCache.set(item.vid, j.title); setTitle(j.title); } })
      .catch(() => {});
  }, [item?.id]);
  return title;
}

export default function Room({ id, go }) {
  const { t, lang, toggle: toggleLang } = useLang();
  const r = t.room;
  const cid = useMemo(tabId, []);
  const [name, setName] = useState(() => store.get('waqt-name') || '');
  const [entered, setEntered] = useState(false);
  const [room, setRoom] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [mode, setMode] = useState(null);
  const [tab, setTab] = useState('chat');
  const [seen, setSeen] = useState(0);
  const [copied, setCopied] = useState(false);
  const [floaters, setFloaters] = useState([]);
  const tr = useRef(null);
  const mgr = useRef(null);
  const voiceHandle = useRef(null);
  const [remote, setRemote] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [conn, setConn] = useState('new');
  const [relay, setRelay] = useState(null);
  const offsets = useRef([0]);
  const serverNow = useCallback(() => Date.now() + Math.max(...offsets.current), []);
  const act = useCallback((a) => tr.current?.send(a), []);

  useEffect(() => {
    if (!entered) return undefined;
    let dead = false;
    mgr.current = new ShareManager({
      send: (a) => tr.current?.send(a),
      onRemote: setRemote, onLocal: setLocalStream, onState: setConn, onInfo: (i) => setRelay(i.relay),
      onEnded: () => tr.current?.send({ type: 'share-stop' }),
    });
    const onFx = (fx) => {
      if (fx.type === 'signal') { if (fx.data?.ch === 'voice') voiceHandle.current?.(fx); else mgr.current?.handle(fx); return; }
      if (fx.type !== 'react') return;
      const f = { id: Math.random(), emoji: fx.emoji, name: fx.name, x: 8 + Math.random() * 78 };
      setFloaters((l) => [...l.slice(-30), f]);
      setTimeout(() => setFloaters((l) => l.filter((q) => q.id !== f.id)), 3200);
    };
    const onState = (s, now) => {
      offsets.current = [...offsets.current.slice(-7), now - Date.now()];
      setRoom(s);
    };
    connect(id, cid, name, { onState, onFx, onStatus: setStatus }).then((x) => {
      if (dead) { x.close(); return; }
      tr.current = x; setMode(x.mode);
    });
    const hide = () => { if (tr.current?.mode === 'demo') tr.current.leave(); };
    window.addEventListener('pagehide', hide);
    return () => { dead = true; window.removeEventListener('pagehide', hide); mgr.current?.destroy(); mgr.current = null; tr.current?.close(); tr.current = null; };
  }, [entered, id, cid]);

  const enter = (e) => {
    e.preventDefault();
    const n = name.trim() || t.join.guest;
    setName(n); store.set('waqt-name', n); setEntered(true);
  };
  const leave = () => { tr.current?.leave(); go('/'); };

  const chatLen = room?.chat.length ?? 0;
  useEffect(() => { if (tab === 'chat') setSeen(chatLen); }, [tab, chatLen]);

  // Keep the screen-share connection in line with the room's share state.
  const sharerId = room?.share?.uid ?? null;
  useEffect(() => {
    const m = mgr.current;
    if (!m || !room) return;
    if (sharerId && sharerId !== cid) { if (m.local) m.stopCapture(); m.watch(sharerId); }
    else if (sharerId === cid) { if (!m.local) tr.current?.send({ type: 'share-stop' }); m.unwatch(); }
    else { m.unwatch(); if (m.local) m.stopCapture(); }
  }, [sharerId, !!room]);
  const startShare = async () => {
    try { await mgr.current.startCapture(); tr.current?.send({ type: 'share-start' }); } catch { /* cancelled by the user */ }
  };
  const voice = useVoice({ room, cid, send: act, entered });
  voiceHandle.current = voice.handle;

  // ---------- gate: pick a name first (also gives the browser the click it needs to play sound) ----------
  if (!entered) {
    return (
      <div className="gate">
        <form className="gate-card" onSubmit={enter}>
          <img src="/icons/mark.png" alt="" width="64" height="64" />
          <h1>{t.join.title}</h1>
          <p>{t.join.sub}</p>
          <label htmlFor="nm">{t.join.name}</label>
          <input id="nm" autoFocus maxLength={24} value={name} placeholder={t.join.ph} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary lg" type="submit">{t.join.btn} <Icon.arrow className="flip" /></button>
          <span className="code-chip">{r.code} · {id.toUpperCase()}</span>
          <button type="button" className="lang-btn plain" onClick={toggleLang}><Icon.globe size={16} /> {lang === 'en' ? 'عربي' : 'EN'}</button>
          <p className="made-by-ahmed">صنع بكل حب من قبل احمد</p>
        </form>
      </div>
    );
  }
  if (status === 'full') {
    return (
      <div className="gate">
        <div className="gate-card">
          <h1>{t.join.full}</h1>
          <button className="btn primary" onClick={() => go('/')}>{t.brand}</button>
          <p className="made-by-ahmed">صنع بكل حب من قبل احمد</p>
        </div>
      </div>
    );
  }
  if (!room) return <div className="gate"><span className="spinner big" /></div>;

  const me = room.users[cid];
  const isHost = room.hostId === cid;
  const canControl = !room.locked || isHost;
  const item = room.queue[room.index];
  const users = Object.entries(room.users).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
  const unread = tab === 'chat' ? 0 : Math.max(0, chatLen - seen);

  const copy = async () => {
    const link = `${location.origin}/r/${id}`;
    try { await navigator.clipboard.writeText(link); } catch { window.prompt(r.copy, link); }
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="room">
      <header className="room-bar">
        <a href="/" className="logo-link" onClick={(e) => { e.preventDefault(); leave(); }}>
          <img src="/icons/mark.png" alt="" width="30" height="30" /><span>{t.brand}</span>
        </a>
        <div className="bar-mid">
          <span className="code-chip" title={r.code}>{id.toUpperCase()}</span>
          <button className="btn ghost sm" onClick={copy}>{copied ? <Icon.check size={16} /> : <Icon.copy size={16} />}<span className="hide-sm">{copied ? r.copied : r.copy}</span></button>
        </div>
        <div className="bar-end">
          <span className={`status ${status}`}><i />{status === 'live' ? r.live : status === 'demo' ? r.demo : r.reconnecting}</span>
          <button
            className={`btn ghost sm ${room.locked ? 'on' : ''}`} disabled={!isHost}
            onClick={() => act({ type: 'lock', value: !room.locked })}
            title={isHost ? (room.locked ? r.unlock : r.lock) : (room.locked ? r.locked : r.unlocked)}
          >
            {room.locked ? <Icon.lock size={16} /> : <Icon.unlock size={16} />}<span className="hide-sm">{room.locked ? r.locked : r.unlocked}</span>
          </button>
          <button className="lang-btn" onClick={toggleLang} aria-label="Language">{lang === 'en' ? 'عربي' : 'EN'}</button>
          <button className="btn ghost sm" onClick={leave}><span className="hide-sm">{r.leave}</span><Icon.x size={16} /></button>
        </div>
      </header>

      {mode === 'demo' && <div className="demo-banner">{r.demoHint}</div>}

      <div className="room-grid">
        <section className="room-main">
          {room.share ? (
            <ScreenStage share={room.share} isMine={room.share.uid === cid} stream={room.share.uid === cid ? localStream : remote} conn={conn} relay={relay} duck={voice.duck} t={t}
              canStop={room.share.uid === cid || isHost}
              onStop={() => { if (room.share.uid === cid) mgr.current?.stopCapture(); act({ type: 'share-stop' }); }}
              onRetry={() => mgr.current?.watch(room.share.uid, true)}>
              <div className="floaters" aria-hidden="true">
                {floaters.map((f) => <span key={f.id} className="floater" style={{ insetInlineStart: `${f.x}%` }}>{f.emoji}<small>{f.name}</small></span>)}
              </div>
            </ScreenStage>
          ) : (
            <Player room={room} item={item} serverNow={serverNow} canControl={canControl} act={act} duck={voice.duck}>
              <div className="floaters" aria-hidden="true">
              {floaters.map((f) => <span key={f.id} className="floater" style={{ insetInlineStart: `${f.x}%` }}>{f.emoji}<small>{f.name}</small></span>)}
            </div>
            </Player>
          )}
          {!canControl && <p className="readonly"><Icon.lock size={14} /> {r.readonly}</p>}
          <VoiceDock v={voice} room={room} cid={cid} t={t} />
          <NowPlaying item={item} t={t} />
          <div className="react-row" role="group" aria-label={r.react}>
            {EMOJIS.map((e) => <button key={e} className="emoji" onClick={() => act({ type: 'react', emoji: e })}>{e}</button>)}
          </div>
          {canShare() && !room.share && canControl && (
            <div className="share-row"><button className="btn ghost sm" onClick={startShare}><Icon.screen size={16} />{r.share}</button><small>{r.shareHint}</small></div>
          )}
          <AddBar act={act} canControl={canControl} t={t} />
        </section>

        <aside className="room-side">
          <SidebarCall v={voice} room={room} cid={cid} t={t} />
          <div className="tabs" role="tablist">
            {[['chat', Icon.chat, r.chat, unread], ['queue', Icon.list, r.queue, room.queue.length], ['people', Icon.users, r.people, users.length]].map(([k, Ic, label, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                <Ic size={17} />{label}{n > 0 && <b className={k === 'chat' ? 'badge hot' : 'badge'}>{n}</b>}
              </button>
            ))}
          </div>
          <div className="panel">
            {tab === 'chat' && <Chat room={room} cid={cid} act={act} t={t} />}
            {tab === 'queue' && <Queue room={room} canControl={canControl} act={act} t={t} />}
            {tab === 'people' && <People users={users} room={room} cid={cid} me={me} isHost={isHost} act={act} t={t} />}
          </div>
        </aside>
      </div>
      <p className="made-by-ahmed standalone">صنع بكل حب من قبل احمد</p>
    </div>
  );
}

function NowPlaying({ item, t }) {
  const title = useTitle(item);
  if (!item) return null;
  return (
    <div className="nowplaying">
      <small>{t.room.playing}</small>
      <h2>{title}</h2>
      <span>{t.room.by} {item.by}</span>
    </div>
  );
}

function AddBar({ act, canControl, t }) {
  const r = t.room;
  const [url, setUrl] = useState('');
  const [err, setErr] = useState(false);
  const submit = (e, raw = url) => {
    e?.preventDefault();
    if (!raw.trim()) return;
    if (!parseSource(raw)) { setErr(true); return; }
    setErr(false); act({ type: 'add', url: raw.trim() }); setUrl('');
  };
  return (
    <div className="addwrap">
      <form className="addbar" onSubmit={submit}>
        <Icon.link size={18} />
        <input value={url} disabled={!canControl} placeholder={r.addPh} aria-label={r.addPh} inputMode="url"
          onChange={(e) => { setUrl(e.target.value); setErr(false); }} />
        <button className="btn primary sm" disabled={!canControl || !url.trim()}><Icon.plus size={16} />{r.add}</button>
      </form>
      {err && <p className="err-text" role="alert">{r.bad}</p>}
      {canControl && (
        <div className="samples"><span>{r.samples}:</span>
          {SAMPLES.map((s) => <button key={s.url} type="button" className="chip" onClick={() => submit(null, s.url)}>{s.label}</button>)}
        </div>
      )}
    </div>
  );
}

function Chat({ room, cid, act, t }) {
  const r = t.room;
  const [text, setText] = useState('');
  const box = useRef(null);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [room.chat.length]);
  const submit = (e) => { e.preventDefault(); if (!text.trim()) return; act({ type: 'chat', text }); setText(''); };
  return (
    <div className="chat">
      <div className="msgs" ref={box} aria-live="polite">
        {room.chat.map((m) => m.sys ? (
          <div key={m.id} className="sys">{m.name} {m.sys === 'join' ? r.joined : r.left}</div>
        ) : (
          <div key={m.id} className={`msg ${m.uid === cid ? 'mine' : ''}`}>
            <b style={{ color: m.color }}>{m.name}</b><p dir="auto">{m.text}</p>
          </div>
        ))}
      </div>
      <form className="composer" onSubmit={submit}>
        <input value={text} maxLength={300} placeholder={r.msgPh} aria-label={r.msgPh} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary icon" aria-label={r.send} disabled={!text.trim()}><Icon.send className="flip" /></button>
      </form>
    </div>
  );
}

function QueueRow({ q, i, room, canControl, act, t }) {
  const r = t.room;
  const title = useTitle(q);
  const cur = i === room.index;
  return (
    <li className={cur ? 'cur' : ''}>
      <button className="thumb" disabled={!canControl} onClick={() => act({ type: 'select', id: q.id })} title={r.playNow}>
        {q.kind === 'youtube' ? <img src={`https://i.ytimg.com/vi/${q.vid}/mqdefault.jpg`} alt="" loading="lazy" /> : <span>{q.kind === 'audio' ? '♪' : '▶'}</span>}
        {cur && room.playing && <div className="bars sm"><i /><i /><i /></div>}
      </button>
      <div className="qtext"><strong dir="auto">{title}</strong><small>{r.by} {q.by}</small></div>
      {canControl && (
        <div className="qbtns">
          <button disabled={i === 0} onClick={() => act({ type: 'move', id: q.id, dir: -1 })} aria-label={r.up}><Icon.up size={16} /></button>
          <button disabled={i === room.queue.length - 1} onClick={() => act({ type: 'move', id: q.id, dir: 1 })} aria-label={r.down}><Icon.down size={16} /></button>
          <button onClick={() => act({ type: 'remove', id: q.id })} aria-label={r.remove}><Icon.trash size={16} /></button>
        </div>
      )}
    </li>
  );
}

function Queue({ room, canControl, act, t }) {
  if (!room.queue.length) return <p className="muted pad">{t.room.queueEmpty}</p>;
  return <ul className="queue">{room.queue.map((q, i) => <QueueRow key={q.id} q={q} i={i} room={room} canControl={canControl} act={act} t={t} />)}</ul>;
}

function People({ users, room, cid, me, isHost, act, t }) {
  const r = t.room;
  const [editing, setEditing] = useState(false);
  const [nm, setNm] = useState(me?.name || '');
  const save = (e) => { e.preventDefault(); act({ type: 'rename', name: nm }); store.set('waqt-name', nm.trim()); setEditing(false); };
  return (
    <ul className="people">
      {users.map(([id, u]) => (
        <li key={id}>
          <span className="avatar" style={{ background: u.color }}>{(u.name[0] || '?').toUpperCase()}</span>
          {id === cid && editing ? (
            <form onSubmit={save} className="rename"><input autoFocus maxLength={24} value={nm} onChange={(e) => setNm(e.target.value)} /><button className="btn primary sm">OK</button></form>
          ) : (
            <span className="pname" dir="auto">{u.name}{id === cid && <em> ({r.you})</em>}</span>
          )}
          {id === room.hostId && <span className="host-tag"><Icon.crown size={13} />{r.host}</span>}
          {id === cid && !editing && <button className="qbtn" onClick={() => { setNm(u.name); setEditing(true); }} aria-label={r.edit}><Icon.pen size={15} /></button>}
          {isHost && id !== cid && <button className="btn ghost sm" onClick={() => act({ type: 'host', to: id })}>{r.makeHost}</button>}
        </li>
      ))}
    </ul>
  );
}
