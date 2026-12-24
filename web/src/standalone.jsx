// Entry for the stand-alone pages (shavtzak.html, shifts.html): the same sign-in and access list as
// the דוחות כ"א app, then the page from web/public/pages full screen, talking to Firestore through embed.js.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configured, watchUser, signIn, signInEmail, signUpEmail, resendVerification, resetPassword, reloadUser, signOut, checkAccess, readAccess } from './fb.js';
import { installBridge, importDocs } from './embed.js';
import { installM1, M1 } from './m1.jsx';
import { getFs, currentEmail, writeAccess } from './fb.js';
import { doc, setDoc, getDocs, getDoc, collection } from 'firebase/firestore';
import { stayFresh } from './fresh.js';
import './styles.css';
import './standalone.css';

/* global __BUILD__ */
stayFresh();
installBridge();
document.documentElement.dir = 'rtl';
document.documentElement.lang = 'he';

const SITES = [
  ['./shavtzak.html', 'שבצק'],
  ['./shifts.html', 'משמרות'],
  ['./', 'דוחות כ"א יומיים'],
];
const PAGE_ID = document.body.dataset.page;
const PAGE = {
  shavtzak: { title: 'שבצק בית / בסיס', ns: ['sz'], views: [['./pages/shavtzak.html', 'שבצק']] },
  shifts: { title: 'משמרות', ns: ['board'], views: [['./pages/board.html', 'לוח שיבוצים'], ['./pages/tasks.html', 'מערך משימות 24/7']] },
  admin: { title: 'ניהול', ns: [], views: [] },
  m1: { title: 'לוח שיבוצים – מחלקה 1', ns: [], views: [] },
}[PAGE_ID];
if (PAGE_ID === 'm1') installM1();

// who opened which page, and when: visits/<email> (the דוחות app itself does not record)
function recordVisit() {
  const e = currentEmail();
  if (!e || !getFs()) return;
  setDoc(doc(getFs(), 'visits', e), { email: e, last: Date.now(), ['p_' + PAGE_ID]: Date.now() }, { merge: true }).catch(() => {});
}

const ERR = {
  'auth/invalid-credential': 'מייל או סיסמה שגויים.',
  'auth/wrong-password': 'מייל או סיסמה שגויים.',
  'auth/user-not-found': 'אין משתמש עם המייל הזה. אם זו הכניסה הראשונה, לחצו "הרשמה".',
  'auth/email-already-in-use': 'כבר יש משתמש עם המייל הזה. היכנסו עם הסיסמה, או לחצו "שכחתי סיסמה".',
  'auth/weak-password': 'הסיסמה צריכה לפחות 6 תווים.',
  'auth/invalid-email': 'כתובת מייל לא תקינה.',
  'auth/too-many-requests': 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.',
  'auth/operation-not-allowed': 'הכניסה במייל וסיסמה עדיין לא הופעלה. פנו למנהל האפליקציה.',
};
const msg = e => ERR[e?.code] || e?.message || ('הפעולה נכשלה: ' + e?.code);

function Gate() {
  const [st, setSt] = useState({ phase: 'loading' });
  const check = async user => {
    if (!user) { setSt({ phase: 'signin' }); return; }
    if (!user.emailVerified) { setSt({ phase: 'verify', user }); return; }
    setSt({ phase: 'loading' });
    try {
      if (!(await checkAccess())) { setSt({ phase: 'denied', user }); return; }
      let admin = false;
      try { await readAccess(); admin = true; } catch { admin = false; }
      setSt({ phase: 'ok', user, admin });
    } catch (e) { setSt({ phase: 'error', user, msg: e.message }); }
  };
  useEffect(() => {
    if (!configured) { setSt({ phase: 'error', msg: 'Firebase לא מוגדר.' }); return; }
    return watchUser(check);
  }, []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [mode, setMode] = useState('login');
  const run = fn => async () => { setBusy(true); setErr(''); setNote(''); try { await fn(); } catch (e) { setErr(msg(e)); } setBusy(false); };

  if (st.phase === 'loading') return <div className="loading">טוען…</div>;
  if (st.phase === 'ok') {
    if (PAGE_ID === 'm1') return <M1 />;
    if (PAGE_ID === 'admin') return st.admin ? <Admin user={st.user} /> : (
      <div className="gate"><div className="gate-card"><h1>ניהול</h1><p className="alert warn">הדף הזה למנהלים בלבד.</p><a className="btn" href="./shavtzak.html">לשבצק</a></div></div>);
    return <Shell user={st.user} admin={st.admin} />;
  }
  return (
    <div className="gate">
      <div className="gate-card">
        <div className="logo big">1891</div>
        <h1>{PAGE.title}</h1>
        <p className="muted">גדוד מילואים 1891</p>
        {st.phase === 'signin' && (<>
          <p>הכניסה למורשים בלבד.</p>
          <button className="btn primary wide" disabled={busy} onClick={run(signIn)}>כניסה עם Google</button>
          <div className="or"><span>או עם כל מייל</span></div>
          <form className="gate-form" onSubmit={e => { e.preventDefault(); run(mode === 'login' ? () => signInEmail(email, pw) : () => signUpEmail(email, pw))(); }}>
            <input type="email" dir="ltr" autoComplete="email" placeholder="כתובת מייל" value={email} onChange={e => setEmail(e.target.value)} required />
            <input type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'login' ? 'סיסמה' : 'בחרו סיסמה (6 תווים לפחות)'} value={pw} onChange={e => setPw(e.target.value)} required minLength={6} />
            <button className="btn wide" disabled={busy}>{mode === 'login' ? 'כניסה' : 'הרשמה'}</button>
          </form>
          <div className="row-btns small">
            {mode === 'login'
              ? <button className="btn link" onClick={() => { setMode('signup'); setErr(''); }}>פעם ראשונה? הרשמה</button>
              : <button className="btn link" onClick={() => { setMode('login'); setErr(''); }}>כבר נרשמתי, כניסה</button>}
            <button className="btn link" disabled={busy} onClick={run(async () => { if (!email.trim()) throw { code: 'auth/invalid-email' }; await resetPassword(email); setNote('אם המייל רשום, נשלח אליו קישור לאיפוס סיסמה.'); })}>שכחתי סיסמה</button>
          </div>
          {err && <p className="alert error">{err}</p>}
          {note && <p className="alert ok">{note}</p>}
        </>)}
        {st.phase === 'verify' && (<>
          <p className="alert warn">שלחנו קישור אימות ל-<b dir="ltr">{st.user.email}</b>. לחצו על הקישור במייל (בדקו גם בספאם), ואז "אימתתי".</p>
          <div className="row-btns">
            <button className="btn primary" disabled={busy} onClick={run(async () => { const u = await reloadUser(); if (!u?.emailVerified) throw { message: 'המייל עדיין לא אומת.' }; await check(u); })}>אימתתי</button>
            <button className="btn" disabled={busy} onClick={run(async () => { await resendVerification(); setNote('נשלח שוב.'); })}>שלחו שוב</button>
            <button className="btn" onClick={signOut}>יציאה</button>
          </div>
          {err && <p className="alert error">{err}</p>}
          {note && <p className="alert ok">{note}</p>}
        </>)}
        {st.phase === 'denied' && (<>
          <p className="alert warn">לחשבון <b dir="ltr">{st.user.email}</b> אין עדיין הרשאה.</p>
          <p>בקשו ממנהל האפליקציה להוסיף את הכתובת הזו לרשימת המורשים, ואז רעננו את הדף.</p>
          <div className="row-btns">
            <button className="btn" onClick={() => location.reload()}>רענון</button>
            <button className="btn" onClick={signOut}>כניסה עם חשבון אחר</button>
          </div>
        </>)}
        {st.phase === 'error' && (<>
          <p className="alert error">שגיאה בחיבור: {st.msg}</p>
          <button className="btn" onClick={() => location.reload()}>נסו שוב</button>
        </>)}
      </div>
    </div>
  );
}

// keeps the soldiers' personal records (my.html) up to date while an editor has any of these pages open
function Publisher({ force }) {
  return <iframe className="sa-hidden" title="עדכון הלוחות האישיים" aria-hidden="true" tabIndex={-1}
    src={'./pages/board.html?publish=1' + (force ? '&force=1&t=' + force : '') + '&v=' + __BUILD__} />;
}

function TopBar({ user, admin, children }) {
  return (
    <header className="sa-top">
      <span className="logo">1891</span>
      <nav className="sa-sites">
        {[...SITES, ...(admin ? [['./admin.html', 'ניהול']] : [])].map(([href, label]) => <a key={href} href={href} className={href === './' + PAGE_ID + '.html' ? 'on' : ''}>{label}</a>)}
      </nav>
      <span className="sa-grow" />
      {children}
      <span dir="ltr" className="sa-email">{user.email}</span>
      <button className="sa-btn" onClick={signOut}>יציאה</button>
    </header>
  );
}

function Shell({ user, admin }) {
  useEffect(recordVisit, []);
  const [view, setView] = useState(0);
  const [toast, setToast] = useState('');
  const file = useRef(null);
  const onFile = async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const n = await importDocs(JSON.parse(await f.text()), PAGE.ns);
      setToast(`יובאו ${n} רשומות`);
    } catch (err) {
      setToast('הייבוא נכשל: ' + (err?.code === 'permission-denied' ? 'אין הרשאה' : err?.message || err));
    }
    setTimeout(() => setToast(''), 4000);
  };
  return (
    <div className="sa">
      <TopBar user={user} admin={admin}>
        {admin && <>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} />
          <button className="sa-btn" title="ייבוא חד-פעמי של הנתונים שיוצאו מ-Claude" onClick={() => file.current && file.current.click()}>ייבוא מ-Claude</button>
        </>}
      </TopBar>
      {PAGE.views.length > 1 && (
        <nav className="sa-views" role="tablist">
          {PAGE.views.map(([, label], i) => <button key={i} role="tab" aria-selected={view === i} className={view === i ? 'on' : ''} onClick={() => setView(i)}>{label}</button>)}
        </nav>
      )}
      {!(PAGE_ID === 'shifts' && view === 0) && <Publisher />}
      <iframe key={view} className="sa-frame" title={PAGE.views[view][1]} src={PAGE.views[view][0] + '?v=' + __BUILD__} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}


// ---------- admin page: who may enter, who has been in, what data is there ----------
const PROJECT = 'project-1334273234732730828';
const norm = e => String(e || '').trim().toLowerCase();
const valid = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const when = t => (t ? new Date(t).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const PAGES_SEEN = [['p_shavtzak', 'שבצק'], ['p_shifts', 'משמרות'], ['p_admin', 'ניהול']];
// the tasks of the לוח שיבוצים (ids as in pages/board.html)
const BOARD_TASKS = [['pa', 'סיור א׳'], ['pb', 'סיור ב׳'], ['ca', 'כרמל'], ['hm', 'חמ״ל'], ['hg', 'הגנה'], ['sh', 'שילוב']];
const base = () => location.origin + location.pathname.replace(/[^/]*$/, '');

// drag each soldier into מחלקה 1, מחלקה 2 or מפקדה (or back to "ללא שיוך"); saved at once in pub_cfg/main.units { personId: 0|1|2|3 }.
// On a phone: tap a name, then tap the column. The people are the לוח שיבוצים's list (board_roster/main).
const UNIT_COLS = [[0, 'ללא שיוך'], [1, 'מחלקה 1'], [2, 'מחלקה 2'], [3, 'מפקדה']];
function UnitsPanel({ pub, say }) {
  const [people, setPeople] = useState(null);
  const [units, setUnits] = useState({});
  const [held, setHeld] = useState(null);
  const [over, setOver] = useState(null);
  const [q, setQ] = useState('');
  // units are kept by person id and, as a fallback that survives a change of ids, by name (pub_cfg/main.unitsByName)
  const [byName, setByName] = useState({});
  useEffect(() => { setUnits((pub && pub.units) || {}); setByName((pub && pub.unitsByName) || {}); setAtt((pub && pub.attached) || {}); }, [pub]);
  // soldiers in סיפוח: pub_cfg/main.attached { name: true }, shown in red on every page. Only changed here or by a file with "attached".
  const [att, setAtt] = useState({});
  const [attMode, setAttMode] = useState(false);
  const [backup, setBackup] = useState(null);
  const file = useRef(null);
  useEffect(() => {
    getDoc(doc(getFs(), 'board_roster/main')).then(s => setPeople(s.exists() ? (s.data().people || []) : []), () => setPeople([]));
    // the מחלקה 1 page keeps a copy of the units (m1_plan/main.units): offered back if it holds more than the settings now
    getDoc(doc(getFs(), 'm1_plan/main')).then(s => setBackup(s.exists() ? (s.data().units || {}) : {}), () => setBackup({}));
  }, []);
  if (!people) return null;
  const nm0 = n => String(n || '').replace(/\s+/g, ' ').trim();
  const uOf = p => (typeof units[p.id] === 'number' ? units[p.id] : (byName[nm0(p.name)] || 0));
  const namesOf = u => { const o = {}; people.forEach(p => { if (p.id in u) o[nm0(p.name)] = u[p.id]; }); return o; };
  const assigned = u => (u === units ? people.filter(p => uOf(p)).length : Object.values(u || {}).filter(Boolean).length);
  const putAll = async (next, msg) => {
    const prev = units;
    setUnits(next);
    try { const bn = namesOf(next); await setDoc(doc(getFs(), 'pub_cfg', 'main'), { units: next, unitsByName: bn }, { merge: true }); setByName(b => ({ ...b, ...bn })); say(msg); }
    catch (e) { setUnits(prev); say('השמירה נכשלה: ' + e.message); }
  };
  // a file of { "name": 1|2|3 } (made from the מגן list): matched to the people by name
  const onFile = async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()), norm = n => String(n || '').replace(/\s+/g, ' ').trim();
      if (Array.isArray(j.attached)) {
        const add = {}, miss = [];
        for (const name of j.attached) { const p = people.find(x => norm(x.name) === norm(name)); if (p) add[norm(p.name)] = true; else miss.push(name); }
        await setDoc(doc(getFs(), 'pub_cfg', 'main'), { attached: add, attachedSeed: 1 }, { merge: true });
        setAtt(a => ({ ...a, ...add }));
        say(`סומנו ${Object.keys(add).length} מסופחים` + (miss.length ? `; לא נמצאו: ${miss.join(', ')}` : ''));
        if (!j.units) return;
      }
      const byName = j.units || j;
      const next = { ...units }; let n = 0; const miss = [];
      for (const [name, u] of Object.entries(byName)) {
        const p = people.find(x => norm(x.name) === norm(name));
        if (p && [0, 1, 2, 3].includes(u)) { next[p.id] = u; n++; } else miss.push(name);
      }
      await putAll(next, `שויכו ${n} חיילים` + (miss.length ? `; לא נמצאו: ${miss.join(', ')}` : ''));
    } catch (err) { say('הקובץ לא נקרא: ' + (err && err.message)); }
  };
  const nn = n => String(n || '').replace(/\s+/g, ' ').trim();
  const isAtt = p => !!att[nn(p.name)];
  const toggleAtt = async p => {
    const k = nn(p.name), v = !att[k], prev = att;
    setAtt({ ...att, [k]: v });
    try { await setDoc(doc(getFs(), 'pub_cfg', 'main'), { attached: { [k]: v }, attachedSeed: 1 }, { merge: true }); say(p.name + (v ? ' סומן כמסופח' : ' כבר לא מסומן כמסופח')); }
    catch (e) { setAtt(prev); say('השמירה נכשלה: ' + e.message); }
  };
  const move = async (pid, n) => {
    setHeld(null); setOver(null);
    const pp = people.find(x => x.id === pid);
    if (!pp || uOf(pp) === n) return;
    const prev = units, k = nm0(pp.name);
    setUnits({ ...units, [pid]: n }); setByName(b => ({ ...b, [k]: n }));
    try { await setDoc(doc(getFs(), 'pub_cfg', 'main'), { units: { [pid]: n }, unitsByName: { [k]: n } }, { merge: true }); }
    catch (e) { setUnits(prev); say('השמירה נכשלה: ' + e.message); }
  };
  const col = n => people.filter(p => uOf(p) === n && (!q || p.name.includes(q.trim()))).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return (
    <section className="panel">
      <div className="panel-h"><h2>שיוך חיילים למחלקות</h2>
        <input className="adm-q" type="search" placeholder="חיפוש שם" value={q} onChange={e => setQ(e.target.value)} /></div>
      {attMode && <p className="small attnote">מצב סימון מסופחים: לחיצה על שם מסמנת אותו כמסופח (אדום) או מבטלת את הסימון. השיוך למחלקות לא משתנה.</p>}
      <p className="muted small">גוררים כל שם לעמודה שלו (בטלפון: לוחצים על השם ואז על העמודה). נשמר מיד. בדף של מחלקה 1 יופיעו ברשימה רק מי ששויכו אליה; בלוח המלא מחלקה 1 בכחול, מחלקה 2 בסגול, מפקדה בכתום, ומי שבלי שיוך באפור. מסופחים מסומנים באדום בכל הדפים.</p>
      <div className="units">
        {UNIT_COLS.map(([n, label]) => {
          const list = col(n);
          return (
            <div key={n} className={'ucol u' + n + (over === n ? ' over' : '') + (held ? ' target' : '')}
              onDragOver={e => { e.preventDefault(); setOver(n); }} onDragLeave={() => setOver(o => (o === n ? null : o))}
              onDrop={e => { e.preventDefault(); const pid = e.dataTransfer.getData('text/plain'); if (pid) move(pid, n); }}
              onClick={() => !attMode && held && move(held, n)}>
              <h3>{label} <span>{people.filter(p => uOf(p) === n).length}</span></h3>
              <div className="uchips">
                {list.map(p => (
                  <button key={p.id} type="button" draggable={!attMode} title={isAtt(p) ? 'מסופח' : undefined} className={'uchip' + (isAtt(p) ? ' att' : '') + (held === p.id ? ' held' : '')}
                    onDragStart={e => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; }}
                    onClick={e => { e.stopPropagation(); if (attMode) toggleAtt(p); else setHeld(held === p.id ? null : p.id); }}>{p.name}</button>))}
                {!list.length && <p className="muted small">{q ? 'אין תוצאות' : 'ריק'}</p>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row-wrap">
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} />
        <button className="btn" onClick={() => file.current && file.current.click()}>שיוך מקובץ</button>
        <button className={'btn' + (attMode ? ' primary' : '')} onClick={() => { setHeld(null); setAttMode(m => !m); }}>{attMode ? 'סיום סימון מסופחים' : 'סימון מסופחים'} ({Object.values(att).filter(Boolean).length})</button>
        {backup && assigned(backup) > assigned(units) && (
          <button className="btn primary" onClick={() => putAll({ ...units, ...backup }, 'השיוך שוחזר')}>שחזור השיוך האחרון שנשמר ({assigned(backup)} חיילים)</button>)}
      </div>
      {held && <p className="small">נבחר: <b>{(people.find(p => p.id === held) || {}).name}</b>. לחצו על העמודה שאליה להעביר. <button className="btn link" onClick={() => setHeld(null)}>ביטול</button></p>}
    </section>
  );
}

function SplitPanel({ pub, reload, say }) {
  const [sp, setSp] = useState(null);
  useEffect(() => { if (pub) setSp(Object.fromEntries(BOARD_TASKS.map(([id]) => [id, (pub.split && pub.split[id]) || 2]))); }, [pub]);
  if (!pub || !sp) return null;
  const changed = BOARD_TASKS.some(([id]) => ((pub.split && pub.split[id]) || 2) !== sp[id]);
  const saveSplit = async () => {
    try { await setDoc(doc(getFs(), 'pub_cfg', 'main'), { split: sp }, { merge: true }); say('נשמר'); reload(); }
    catch (e) { say('השמירה נכשלה: ' + e.message); }
  };
  const copy = (t, m) => navigator.clipboard && navigator.clipboard.writeText(t).then(() => say(m), () => {});
  const link = base() + 'm1.html';
  return (
    <section className="panel">
      <div className="panel-h"><h2>פיצול משימות</h2></div>
      <p className="muted small">אילו משימות בלוח השיבוצים מתכננת כל מחלקה. מחלקה 1 מתכננת את שלה בדף נפרד, בקישור קבוע (עם כניסה); מה שהם משבצים מופיע גם בלוח המלא שלך, ומה שאתה משנה שם מופיע אצלם.</p>
      <div className="table-wrap"><table className="tbl split">
        <thead><tr><th>משימה</th><th>מחלקה 1</th><th>מחלקה 2</th></tr></thead>
        <tbody>{BOARD_TASKS.map(([id, label]) => (
          <tr key={id}><td>{label}</td>
            {[1, 2].map(n => <td key={n}><input type="radio" name={'sp-' + id} aria-label={`${label} למחלקה ${n}`} checked={sp[id] === n} onChange={() => setSp({ ...sp, [id]: n })} /></td>)}</tr>))}
        </tbody></table></div>
      <div className="row-wrap"><button className="btn primary" disabled={!changed} onClick={saveSplit}>שמירת הפיצול</button></div>

      <h3 className="adm-h3">הדף של מחלקה 1</h3>
      <p className="small">קישור קבוע לשליחה למחלקה 1: <b dir="ltr" className="adm-link">{link}</b></p>
      <p className="muted small">כל שינוי בפיצול מתעדכן שם מיד. הדף פתוח רק למי שברשימת המורשים, עם אותה כניסה כמו בשאר האתר; מוסיפים אותם למטה, ב"הוספת מורשה". הקישור לא מופיע בתפריטים.</p>
      <div className="row-wrap"><button className="btn" onClick={() => copy(link, 'הקישור הועתק')}>העתקת הקישור</button></div>
    </section>
  );
}

function Admin({ user }) {
  useEffect(recordVisit, []);
  const [acc, setAcc] = useState(null);
  const [visits, setVisits] = useState({});
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [asAdmin, setAsAdmin] = useState(false);
  const [q, setQ] = useState('');
  const [toast, setToast] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pub, setPub] = useState(null);
  const [force, setForce] = useState(0);
  const say = m => { setToast(m); setTimeout(() => setToast(''), 3000); };
  const load = async () => {
    const fs = getFs();
    try {
      const a = (await getDoc(doc(fs, 'access/main'))).data() || {};
      setAcc({ admins: a.admins || [], users: a.users || [] });
    } catch (e) { say('טעינת הרשימה נכשלה: ' + e.message); }
    try { const v = {}; (await getDocs(collection(fs, 'visits'))).forEach(d => { v[d.id] = d.data(); }); setVisits(v); } catch { /* none yet */ }
    try {
      const sz = await getDocs(collection(fs, 'sz_soldiers'));
      const br = await getDoc(doc(fs, 'board_roster/main'));
      const tp = await getDoc(doc(fs, 'tasks_plan/main'));
      setData({ soldiers: sz.size, board: br.exists() ? (br.data().people || []).length : 0, tasks: tp.exists() });
      const pc = await getDoc(doc(fs, 'pub_cfg/main'));
      setPub(pc.exists() ? pc.data() : {});
    } catch { setData({ soldiers: '?', board: '?', tasks: false }); }
  };
  useEffect(() => { load(); }, []);

  const save = async next => {
    try { await writeAccess(next); setAcc(next); say('נשמר'); }
    catch (e) { say('השמירה נכשלה: ' + e.message); }
  };
  const add = () => {
    const e = norm(email);
    if (!valid(e)) { say('כתובת מייל לא תקינה'); return; }
    const users = acc.users.filter(x => x !== e), admins = acc.admins.filter(x => x !== e);
    save(asAdmin ? { users, admins: [...admins, e] } : { admins, users: [...users, e] });
    setEmail(''); setAsAdmin(false);
  };
  const setRole = (e, adm) => {
    const users = acc.users.filter(x => x !== e), admins = acc.admins.filter(x => x !== e);
    save(adm ? { users, admins: [...admins, e] } : { admins, users: [...users, e] });
  };
  const remove = e => {
    if (confirm !== e) { setConfirm(e); setTimeout(() => setConfirm(c => (c === e ? '' : c)), 4000); return; }
    setConfirm('');
    save({ admins: acc.admins.filter(x => x !== e), users: acc.users.filter(x => x !== e) });
  };

  if (!acc) return <div className="sa"><TopBar user={user} admin /><div className="loading">טוען…</div></div>;
  const me = currentEmail();
  const rows = [...acc.admins.map(e => [e, true]), ...acc.users.map(e => [e, false])].filter(([e]) => !q || e.includes(norm(q)));
  const listed = new Set([...acc.admins, ...acc.users]);
  const entered = [...listed].filter(e => visits[e]).length;
  const strangers = Object.keys(visits).filter(e => !listed.has(e));

  return (
    <div className="sa adm">
      <TopBar user={user} admin />
      <main className="adm-main">
        <h1>ניהול</h1>
        <div className="adm-stats">
          <div><b>{listed.size}</b><span>מורשים לאתר</span></div>
          <div><b>{acc.admins.length}</b><span>מנהלים</span></div>
          <div><b>{acc.users.length}</b><span>משתמשים</span></div>
          <div><b>{entered}</b><span>נכנסו לשבצק / משמרות</span></div>
        </div>

        <section className="panel">
          <div className="panel-h"><h2>הוספת מורשה</h2></div>
          <div className="add-user">
            <input type="email" dir="ltr" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
            <label className="small"><input type="checkbox" checked={asAdmin} onChange={e => setAsAdmin(e.target.checked)} /> מנהל</label>
            <button className="btn primary" onClick={add}>הוספה</button>
          </div>
          <p className="muted small">אחרי ההוספה שלחו לו את הקישור. עם Gmail נכנסים בכפתור Google; עם כל מייל אחר נרשמים עם סיסמה ומאמתים בקישור שנשלח למייל. הגישה היא לשלושת הדפים, כולל הדוחות.</p>
        </section>

        <section className="panel">
          <div className="panel-h"><h2>מורשים ({listed.size})</h2>
            <input className="adm-q" type="search" placeholder="חיפוש מייל" value={q} onChange={e => setQ(e.target.value)} /></div>
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>מייל</th><th>תפקיד</th><th>כניסה אחרונה</th><th>דפים</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="muted">אין תוצאות.</td></tr>}
              {rows.map(([e, adm]) => {
                const v = visits[e];
                return (
                  <tr key={e}>
                    <td dir="ltr" style={{ textAlign: 'right' }}>{e}{e === me ? ' (את/ה)' : ''}</td>
                    <td>{e === me ? (adm ? 'מנהל' : 'משתמש') : (
                      <select value={adm ? 'a' : 'u'} onChange={ev => setRole(e, ev.target.value === 'a')}><option value="u">משתמש</option><option value="a">מנהל</option></select>)}</td>
                    <td>{v ? when(v.last) : <span className="muted">עוד לא נכנס</span>}</td>
                    <td className="small">{v ? PAGES_SEEN.filter(([k]) => v[k]).map(([, l]) => l).join(', ') : ''}</td>
                    <td>{e !== me && <button className={'btn small' + (confirm === e ? ' danger' : '')} onClick={() => remove(e)}>{confirm === e ? 'לחצו שוב להסרה' : 'הסרה'}</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          {strangers.length > 0 && <p className="small muted">נכנסו בעבר אבל כבר לא ברשימה: <span dir="ltr">{strangers.join(', ')}</span></p>}
        </section>

        <section className="panel">
          <div className="panel-h"><h2>נתונים</h2></div>
          <ul className="adm-data">
            <li>שבצק: <b>{data ? data.soldiers : '…'}</b> חיילים</li>
            <li>לוח שיבוצים: <b>{data ? data.board : '…'}</b> אנשים ברשימה</li>
            <li>מערך משימות 24/7: {data ? (data.tasks ? 'יש הגדרות שמורות' : 'עוד לא נשמרו הגדרות') : '…'}</li>
          </ul>
        </section>

        <SplitPanel pub={pub} reload={load} say={say} />

        <UnitsPanel pub={pub} say={say} />

        <section className="panel">
          <div className="panel-h"><h2>הלוח האישי של כל חייל</h2></div>
          <p className="muted small">כל חייל נכנס בשם ושם משפחה ורואה רק את היציאות שלו ואת המשימות שלו ל-24 השעות הקרובות. הלוחות מתעדכנים לבד אחרי כל שינוי בשבצק או בלוח השיבוצים, כשמישהו מהעורכים פתוח באחד הדפים. מי שיודע שם של חייל יכול לראות את הלוח שלו.</p>
          <p className="small">קישור לשליחה לחיילים: <b dir="ltr">{location.origin + location.pathname.replace(/admin\.html$/, '') + 'my.html'}</b></p>
          <p className="small">עודכן לאחרונה: <b>{pub ? (pub.at ? when(pub.at) + ` · ${pub.count || 0} חיילים` : 'עוד לא') : '…'}</b></p>
          <div className="row-wrap">
            <button className="btn" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(location.origin + location.pathname.replace(/admin\.html$/, '') + 'my.html').then(() => say('הקישור הועתק'), () => {}); }}>העתקת הקישור</button>
            <button className="btn" onClick={() => { setForce(Date.now()); say('מעדכן…'); setTimeout(load, 8000); }}>עדכן עכשיו</button>
          </div>
          {force ? <Publisher force={force} /> : <Publisher />}
        </section>

        <section className="panel">
          <div className="panel-h"><h2>כל החשבונות שנרשמו</h2></div>
          <p className="muted small">מי שנרשם אבל לא נמצא ברשימת המורשים לא מופיע כאן: את כל החשבונות שנוצרו (כולל מי שניסה להיכנס בלי הרשאה) רואים רק במסוף של Firebase. הכניסות לדף הדוחות עצמו לא נרשמות כאן.</p>
          <a className="btn" href={`https://console.firebase.google.com/project/${PROJECT}/authentication/users`} target="_blank" rel="noreferrer">פתיחה במסוף Firebase</a>
        </section>
      </main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Gate />);
