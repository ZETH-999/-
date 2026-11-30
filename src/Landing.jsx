import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { useLang } from './i18n.jsx';
import { createRoomId } from './transport.js';
import MadeBy from './Footer.jsx';

// Fade/slide elements in as they scroll into view.
function Reveal({ children, className = '', delay = 0, as: Tag = 'div' }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) { setOn(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={`reveal ${on ? 'in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</Tag>;
}

function Counter({ to }) {
  const [v, setV] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const run = () => {
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / 900);
        setV(Math.round(to * (1 - (1 - p) ** 3)));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if (!('IntersectionObserver' in window)) { setV(to); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { run(); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return <span ref={ref}>{v}</span>;
}

export default function Landing({ go }) {
  const { t, lang, toggle } = useLang();
  const h = t.hero;
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(0);
  const [menu, setMenu] = useState(false);

  const create = async () => {
    setBusy(true);
    const id = await createRoomId();
    go(`/r/${id}`);
  };
  const join = (e) => {
    e.preventDefault();
    const c = code.trim().toLowerCase().replace(/.*\/r\//, '').replace(/[^a-z0-9]/g, '');
    if (c.length >= 4) go(`/r/${c}`);
  };
  const jump = (id) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); };

  const featureIcons = [Icon.sync, Icon.list, Icon.chat, Icon.smile, Icon.shield, Icon.globe];
  const problemIcons = [Icon.sync, Icon.chat, Icon.users];

  return (
    <div className="landing">
      <header className="nav">
        <a className="logo-link" href="#top" onClick={(e) => { e.preventDefault(); jump('top'); }}>
          <img src="/icons/mark.png" alt="" width="34" height="34" /><span>{t.brand}</span>
        </a>
        <nav className={menu ? 'open' : ''} aria-label="Main">
          {[['features', t.nav.features], ['how', t.nav.how], ['compare', t.nav.compare], ['faq', t.nav.faq]].map(([id, l]) => (
            <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); jump(id); }}>{l}</a>
          ))}
        </nav>
        <div className="nav-end">
          <button className="lang-btn" onClick={toggle} aria-label="Language"><Icon.globe size={16} />{lang === 'en' ? 'عربي' : 'EN'}</button>
          <button className="btn primary sm hide-sm" onClick={create} disabled={busy}>{t.nav.start}</button>
          <button className="burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><i /><i /><i /></button>
        </div>
      </header>

      <main id="top">
        {/* ---------- hero ---------- */}
        <section className="hero">
          <div className="glow g1" /><div className="glow g2" />
          <div className="hero-copy">
            <span className="badge-pill"><Icon.check size={14} />{h.badge}</span>
            <h1>{h.title1}<br /><em>{h.title2}</em></h1>
            <p className="lead">{h.sub}</p>
            <div className="cta-row">
              <button className="btn primary lg" onClick={create} disabled={busy}>
                {busy ? h.creating : h.create}<Icon.arrow className="flip" />
              </button>
            </div>
            <form className="join-row" onSubmit={join}>
              <span>{h.or}</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={h.code} aria-label={h.code} maxLength={60} />
              <button className="btn ghost sm" disabled={code.trim().length < 4}>{h.join}</button>
            </form>
            <p className="note">{h.note}</p>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="mock">
              <div className="mock-top"><i /><i /><i /><span>{h.demoTitle}</span><b><u />{h.demoLive}</b></div>
              <div className="mock-screen">
                <div className="mock-play"><Icon.play size={40} /></div>
                <span className="fl f1">🔥</span><span className="fl f2">😂</span><span className="fl f3">❤️</span><span className="fl f4">👏</span>
              </div>
              <div className="mock-bar"><div className="fill" /></div>
              <div className="mock-people">
                {['#3ddc97', '#e8c36a', '#7cc4ff', '#ff8fa3'].map((c, i) => <span key={c} style={{ background: c }}>{['A', 'S', 'M', 'L'][i]}</span>)}
                <div className="mock-chat"><p>😂😂</p><p>{lang === 'ar' ? 'شغّلوا التالي!' : 'Play the next one!'}</p></div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- stats ---------- */}
        <section className="stats">
          {t.stats.map((s, i) => (
            <Reveal key={i} delay={i * 80} className="stat"><strong><Counter to={s.n} /></strong><span>{s.label}</span></Reveal>
          ))}
        </section>

        {/* ---------- three pillars ---------- */}
        <section className="block">
          <Reveal><h2>{t.problem.title}</h2><p className="sub">{t.problem.sub}</p></Reveal>
          <div className="grid3">
            {t.problem.cards.map((c, i) => { const Ic = problemIcons[i]; return (
              <Reveal key={c.h} delay={i * 100} className="card"><span className="ic"><Ic size={22} /></span><h3>{c.h}</h3><p>{c.p}</p></Reveal>
            ); })}
          </div>
        </section>

        {/* ---------- how it works ---------- */}
        <section className="block" id="how">
          <Reveal><h2>{t.how.title}</h2><p className="sub">{t.how.sub}</p></Reveal>
          <Reveal className="how">
            <div className="steps" role="tablist">
              {t.how.steps.map((s, i) => (
                <button key={s.h} role="tab" aria-selected={step === i} className={step === i ? 'on' : ''} onClick={() => setStep(i)}>
                  <span className="num">{i + 1}</span><span><strong>{s.h}</strong></span>
                </button>
              ))}
            </div>
            <div className="step-view" key={step}>
              <div className="step-art">
                {step === 0 && <><img src="/icons/mark.png" alt="" width="64" height="64" /><span className="code-chip big">K7M2QX</span></>}
                {step === 1 && <><div className="link-box"><Icon.link size={18} />waqt.app/r/k7m2qx</div><span className="avatars"><i style={{ background: '#3ddc97' }} /><i style={{ background: '#e8c36a' }} /><i style={{ background: '#7cc4ff' }} /></span></>}
                {step === 2 && <><div className="mini-screen"><Icon.play size={30} /></div><div className="mock-bar wide"><div className="fill" /></div></>}
              </div>
              <h3>{t.how.steps[step].t}</h3>
              <p>{t.how.steps[step].p}</p>
            </div>
          </Reveal>
        </section>

        {/* ---------- features ---------- */}
        <section className="block" id="features">
          <Reveal><h2>{t.features.title}</h2><p className="sub">{t.features.sub}</p></Reveal>
          <div className="grid3 dense">
            {t.features.items.map((f, i) => { const Ic = featureIcons[i]; return (
              <Reveal key={f.h} delay={(i % 3) * 90} className="card"><span className="ic"><Ic size={22} /></span><h3>{f.h}</h3><p>{f.p}</p></Reveal>
            ); })}
          </div>
        </section>

        {/* ---------- compare ---------- */}
        <section className="block" id="compare">
          <Reveal><h2>{t.compare.title}</h2><p className="sub">{t.compare.sub}</p></Reveal>
          <Reveal className="table-wrap">
            <table>
              <thead><tr>{t.compare.cols.map((c, i) => <th key={c} className={i === 1 ? 'us' : ''}>{c}</th>)}</tr></thead>
              <tbody>{t.compare.rows.map((row) => <tr key={row[0]}>{row.map((c, i) => <td key={i} className={i === 1 ? 'us' : ''}>{c}</td>)}</tr>)}</tbody>
            </table>
          </Reveal>
          <Reveal className="limits"><h3>{t.limits.title}</h3><p>{t.limits.p}</p></Reveal>
        </section>

        {/* ---------- faq ---------- */}
        <section className="block narrow" id="faq">
          <Reveal><h2>{t.faq.title}</h2></Reveal>
          <div className="faq">
            {t.faq.items.map((f, i) => (
              <Reveal key={f.q} delay={i * 60} className={`faq-item ${open === i ? 'open' : ''}`}>
                <button aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{f.q}<Icon.down size={18} /></button>
                <div className="ans"><p>{f.a}</p></div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------- final call to action ---------- */}
        <section className="final">
          <Reveal>
            <img src="/icons/mark.png" alt="" width="64" height="64" />
            <h2>{t.cta.title}</h2>
            <button className="btn primary lg" onClick={create} disabled={busy}>{t.cta.btn}<Icon.arrow className="flip" /></button>
          </Reveal>
        </section>
      </main>

      <footer className="foot">
        <img src="/icons/logo-full.png" alt={t.brand} width="120" />
        <p>{t.footer.made}</p>
        <small>© {new Date().getFullYear()} {t.footer.rights}</small>
        <MadeBy />
      </footer>
    </div>
  );
}
