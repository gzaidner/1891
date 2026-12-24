// my.html: a soldier sees only his own leave and his tasks in the next 24 hours.
// No sign-in: he types his first and last name; the page looks up pub_key/<hash of the two names>
// and reads his record pub_me/<rid>. Those records are written by the לוח שיבוצים page (board.html).
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { doc, getDoc } from 'firebase/firestore';
import { getFs } from './fb.js';
import { stayFresh } from './fresh.js';
import './my.css';

stayFresh();
document.documentElement.dir = 'rtl';
document.documentElement.lang = 'he';

const LS = 'my1891';
const CONTACT = 'רון שפירא'; // who soldiers turn to with a question or a correction
const DN = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
// the same normalization as board.html's pubNorm, so typed names meet the published keys
const norm = n => String(n || '').replace(/["'׳״`\-.]/g, ' ').replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
  .split(/\s+/).filter(Boolean).map(t => (t.length > 2 ? t.replace(/[הא]$/, '') : t));
const sha = async x => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)))).map(v => v.toString(16).padStart(2, '0')).join('');

// dates and hours in Israel time
const P = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const F = t => new Date(t).toISOString().slice(0, 10);
const add = (s, n) => F(P(s) + n * 864e5);
const dayNum = s => Math.round(P(s) / 864e5);
const dm = s => { const d = new Date(P(s)); return d.getUTCDate() + '/' + (d.getUTCMonth() + 1); };
const dow = s => new Date(P(s)).getUTCDay();
function nowIL() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`;
  return { today, hours: dayNum(today) * 24 + Number(p.hour) + Number(p.minute) / 60 };
}
const hh = h => String(((h % 24) + 24) % 24).padStart(2, '0') + ':00';
const status = (r, d) => (d < r.start || d > r.end ? null : r.marks[d] || 'בסיס');
function ranges(r, from, want) {
  const out = []; let a = null, b = null;
  for (let d = from; d <= r.end; d = add(d, 1)) {
    if (status(r, d) === want) { if (b && add(b, 1) === d) b = d; else { if (a) out.push([a, b]); a = b = d; } }
  }
  if (a) out.push([a, b]);
  return out;
}

function Find({ onFound }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [choice, setChoice] = useState(null);
  const go = async e => {
    e.preventDefault(); setErr(''); setChoice(null);
    const t = norm(name);
    if (t.length < 2) { setErr('כתבו שם פרטי ושם משפחה.'); return; }
    setBusy(true);
    try {
      const a = t[0], b = t[t.length - 1];
      const found = new Map();
      for (const k of [await sha(`1891|${a}|${b}`), await sha(`1891|${b}|${a}`)]) {
        const s = await getDoc(doc(getFs(), 'pub_key', k));
        if (s.exists()) (s.data().c || []).forEach(x => found.set(x.rid, x));
      }
      const list = [...found.values()];
      if (!list.length) {
        const info = await getDoc(doc(getFs(), 'pub_me', '_info'));
        setErr(info.exists() ? `לא מצאנו את השם הזה ברשימה. בדקו את האיות, או פנו ל${CONTACT}.` : `הלוחות האישיים עוד לא פורסמו. פנו ל${CONTACT}.`);
      }
      else if (list.length === 1) onFound(list[0].rid);
      else setChoice(list);
    } catch { setErr(`אין חיבור כרגע. נסו שוב בעוד רגע, ואם זה חוזר פנו ל${CONTACT}.`); }
    setBusy(false);
  };
  return (
    <form className="card find" onSubmit={go}>
      <h2>מי אתה?</h2>
      <p className="muted">כתוב שם פרטי ושם משפחה, כמו שאתה רשום בפלוגה.</p>
      <input autoFocus autoComplete="name" placeholder="שם פרטי ושם משפחה" value={name} onChange={e => setName(e.target.value)} />
      <button className="pri" disabled={busy}>{busy ? 'מחפש…' : 'הצג את הלוח שלי'}</button>
      {err && <p className="err">{err}</p>}
      {choice && (<div className="choice">
        <p>יש כמה עם השם הזה. מאיזו מחלקה אתה?</p>
        {choice.map(x => <button type="button" key={x.rid} onClick={() => onFound(x.rid)}>{x.team ? x.team : x.name}{x.team ? <small>{x.name}</small> : null}</button>)}
      </div>)}
    </form>
  );
}

function Mine({ rid, onReset }) {
  const [r, setR] = useState(undefined);
  const [now, setNow] = useState(nowIL());
  useEffect(() => {
    let live = true;
    getDoc(doc(getFs(), 'pub_me', rid)).then(s => live && setR(s.exists() ? s.data() : null), () => live && setR(false));
    const t = setInterval(() => setNow(nowIL()), 60000);
    return () => { live = false; clearInterval(t); };
  }, [rid]);
  if (r === undefined) return <div className="card">טוען…</div>;
  if (r === false) return <div className="card"><p className="err">אין חיבור כרגע. נסו לרענן.</p></div>;
  if (r === null) return <div className="card"><p className="err">לא מצאנו את הרשומה שלך. ייתכן שהשם השתנה ברשימה.</p><button onClick={onReset}>חיפוש מחדש</button></div>;

  const { today, hours } = now;
  const st = status(r, today);
  const next = (r.tasks || []).map(t => ({ ...t, s: dayNum(t.d) * 24 + t.h, e: dayNum(t.d) * 24 + t.h + t.len }))
    .filter(t => t.e > hours && t.s < hours + 24).sort((a, b) => a.s - b.s);
  const from = today < r.start ? r.start : today;
  const home = ranges(r, from, 'בית'), test = ranges(r, from, 'מבחן');
  const days = [];
  for (let d = from, i = 0; d <= r.end && i < 60; d = add(d, 1), i++) days.push(d);
  const when = t => { const d = F((Math.floor(t / 24)) * 864e5); return (d === today ? 'היום' : d === add(today, 1) ? 'מחר' : `${DN[dow(d)]} ${dm(d)}`) + ' ' + hh(t); };

  return (<>
    <section className={'card now ' + (st === 'בית' ? 'home' : st === 'מבחן' ? 'test' : st ? 'base' : '')}>
      <p className="who">{r.name}{r.team ? <span> · {r.team}</span> : null}</p>
      <h2>{st ? `היום אתה ${st === 'בית' ? 'בבית' : st === 'מבחן' ? 'במבחן' : 'בבסיס'}` : 'היום מחוץ לתקופת השבצק'}</h2>
      <p className="muted">{DN[dow(today)]} {dm(today)}</p>
    </section>

    <section className="card">
      <h3>המשימות שלך ב-24 השעות הקרובות</h3>
      {next.length ? <ul className="tasks">{next.map((t, i) => (
        <li key={i} className={t.rest ? 'rest' : ''}><b>{t.t}</b><span dir="ltr">{hh(t.h)}–{hh(t.h + t.len)}</span>
          <small>{t.s <= hours ? 'עכשיו' : when(t.s)}{t.rest ? ' · נחשב מנוחה' : ''}</small></li>))}</ul>
        : <p className="muted">אין לך משימות ב-24 השעות הקרובות.</p>}
    </section>

    <section className="card">
      <h3>היציאות שלך</h3>
      {home.length ? <ul className="leave">{home.map(([a, b]) => <li key={a}><b>{a === b ? `${DN[dow(a)]} ${dm(a)}` : `${dm(a)} – ${dm(b)}`}</b><span>{dayNum(b) - dayNum(a) + 1} ימים בבית</span></li>)}</ul>
        : <p className="muted">אין יציאות מתוכננות עד סוף התקופה.</p>}
      {test.length > 0 && <p className="muted">מבחנים: {test.map(([a, b]) => (a === b ? dm(a) : `${dm(a)}–${dm(b)}`)).join(', ')}</p>}
      <div className="strip" aria-hidden="true">{days.map(d => { const v = status(r, d); return <i key={d} className={v === 'בית' ? 'h' : v === 'מבחן' ? 't' : ''} title={dm(d)}>{dow(d) === 0 || d === from ? <em>{dm(d)}</em> : null}</i>; })}</div>
      <p className="legend"><span><i className="h" />בית</span><span><i />בסיס</span><span><i className="t" />מבחן</span></p>
    </section>

    <p className="foot">עודכן {r.updated ? new Date(r.updated).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
      · <button className="link" onClick={onReset}>זה לא אני</button></p>
    <p className="foot">משהו לא נכון? פנו ל{CONTACT}.</p>
  </>);
}

function My() {
  const [rid, setRid] = useState(() => { try { return localStorage.getItem(LS) || ''; } catch { return ''; } });
  const found = id => { try { localStorage.setItem(LS, id); } catch { /* */ } setRid(id); };
  const reset = () => { try { localStorage.removeItem(LS); } catch { /* */ } setRid(''); };
  return (
    <div className="my">
      <header><span className="logo">1891</span><h1>הלוח שלי</h1></header>
      {!getFs() ? <div className="card err">האתר לא מוגדר.</div> : rid ? <Mine rid={rid} onReset={reset} /> : <Find onFound={found} />}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<My />);
