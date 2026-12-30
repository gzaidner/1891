// Entry for the stand-alone pages (shavtzak.html, shifts.html): the same sign-in and access list as
// the דוחות כ"א app, then the page from web/public/pages full screen, talking to Firestore through embed.js.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configured, watchUser, signIn, signInEmail, signUpEmail, resendVerification, resetPassword, reloadUser, signOut, checkAccess, readAccess, isM1Editor } from './fb.js';
import { installBridge, importDocs } from './embed.js';
import { installM1, M1 } from './m1.jsx';
import { getFs, currentEmail, writeAccess } from './fb.js';
import { doc, setDoc, getDocs, getDoc, collection, deleteField, deleteDoc } from 'firebase/firestore';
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
const M1_PAGES = ['m1', 'szm1'];
const PAGE = {
  shavtzak: { title: 'שבצק בית / בסיס', ns: ['sz'], views: [['./pages/shavtzak.html', 'שבצק']] },
  shifts: { title: 'משמרות', ns: ['board'], views: [['./pages/board.html', 'לוח שיבוצים'], ['./pages/tasks.html', 'מערך משימות 24/7']] },
  admin: { title: 'ניהול', ns: [], views: [] },
  m1: { title: 'לוח שיבוצים – מחלקה 1', ns: [], views: [] },
  szm1: { title: 'שבצק – מחלקה 1', ns: [], views: [['./pages/shavtzak.html?mode=m1', 'שבצק']] },
}[PAGE_ID];
if (PAGE_ID === 'm1') installM1();

// who opened which page, and when: visits/<email> (the דוחות app itself does not record)
function recordVisit() {
  const e = currentEmail();
  if (!e || !getFs()) return;
  setDoc(doc(getFs(), 'visits', e), { email: e, last: Date.now(), ['p_' + PAGE_ID]: Date.now() }, { merge: true }).catch(() => {});
}

const ERR = {
  'app/google-blocked': 'הדפדפן הזה חסם את חלון הכניסה של Google. היכנסו עם מייל וסיסמה (אותו מייל), או פתחו את הקישור בדפדפן הרגיל (Safari / Chrome) ולא מתוך וואטסאפ.',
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
      // roles: admin edits everything; m1 edits only the two מחלקה 1 pages; every other user only views
      const role = admin ? 'admin' : (await isM1Editor()) ? 'm1' : 'user';
      window.__role = role;
      window.__canWrite = role === 'admin' || (role === 'm1' && M1_PAGES.includes(PAGE_ID));
      setSt({ phase: 'ok', user, admin, role });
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
    if (st.role === 'm1' && (PAGE_ID === 'shavtzak' || PAGE_ID === 'shifts')) return (
      <div className="gate"><div className="gate-card"><h1>{PAGE.title}</h1><p className="alert warn">ההרשאה שלך היא למחלקה 1. הדפים שלך:</p>
        <div className="row-btns"><a className="btn primary" href="./shavtzak-m1.html">שבצק מחלקה 1</a><a className="btn primary" href="./m1.html">משימות מחלקה 1</a></div></div></div>);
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
        {(window.__role === 'm1' ? [['./shavtzak-m1.html', 'שבצק מחלקה 1'], ['./m1.html', 'משימות מחלקה 1']] : PAGE_ID === 'szm1' ? [] : [...SITES, ...(admin ? [['./admin.html', 'ניהול']] : [])]).map(([href, label]) => <a key={href} href={href} className={href === './' + PAGE_ID + '.html' ? 'on' : ''}>{label}</a>)}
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
      <iframe key={view} className="sa-frame" title={PAGE.views[view][1]} src={PAGE.views[view][0] + (PAGE.views[view][0].includes('?') ? '&' : '?') + 'v=' + __BUILD__} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}


// ---------- admin page: who may enter, who has been in, what data is there ----------
const PROJECT = 'project-1334273234732730828';
// pasted addresses (WhatsApp, notes) often carry invisible direction marks or spaces
const norm = e => String(e || '').replace(/[\s\u00a0\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/^mailto:/i, '').toLowerCase();
const valid = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const when = t => (t ? new Date(t).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const PAGES_SEEN = [['p_shavtzak', 'שבצק'], ['p_shifts', 'משמרות'], ['p_admin', 'ניהול']];
// the tasks of the לוח שיבוצים (ids as in pages/board.html)
const BOARD_TASKS = [['pa', 'סיור א׳'], ['pb', 'סיור ב׳'], ['ca', 'כרמל'], ['hm', 'חמ״ל'], ['hg', 'הגנה'], ['sh', 'שילוב']];
const base = () => location.origin + location.pathname.replace(/[^/]*$/, '');

// drag each soldier into מחלקה 1, מחלקה 2 or מפקדה (or back to "ללא שיוך"); saved at once in pub_cfg/main.units { personId: 0|1|2|3 }.
// On a phone: tap a name, then tap the column. The people are the לוח שיבוצים's list (board_roster/main).
const UNIT_COLS = [[0, 'ללא שיוך'], [1, 'מחלקה 1'], [2, 'מחלקה 2'], [3, 'מפקדה']];
// The fixed default assignment (Guy's of 24.12.2026), names kept only as hashes: sha256('1891unit|' + name)[:16] -> 0..3.
// Changes made on this page are kept by name in pub_cfg/main.unitsSet { name: { u, by, at } } and win over the default.
const UNIT_DEFAULT = {"b8d03c386b75a44b":1,"555e761e255fa449":0,"1a2a2b3933933066":0,"035671010c0bc5e5":0,"0bc4d8b9e0323fd2":0,"c79e19d7f70ea194":0,"7ad936b40ab4fb38":0,"e6e831863d712f29":0,"270be42c92dee46d":0,"369a39942dfcf5a9":0,"0dec1753fda720a6":0,"477270e4aec766f6":0,"c7e7a692e93e6f07":0,"07510c9f89d11682":0,"94f0241e88fa4886":0,"b93ccd8e139ce894":0,"243d0caf10066b9b":0,"97f625a839766711":0,"1c26ea3911e318bd":0,"2e53da13f24e916f":0,"5e0f4aec70507ca4":0,"9d96a41025d0bfb9":1,"48d77297dbb5aa65":1,"997cd66ebde1d07e":1,"03743bfcab11e8de":1,"bc2e94dfd6557c57":1,"02d6e9a372244371":1,"801d922876dce70c":1,"ffd19e913fa45e80":1,"19c4fb235868329b":1,"fb06cae762fea9d8":1,"2f7621faa7bd781a":1,"6ea73271ee3a9290":1,"423a13223ec2f780":1,"f6d9b9bf9ed9c93f":1,"9f741cc3a6a310fd":1,"50003cc8ebc83832":1,"abf3173641ee3343":1,"c0e008a67d846cc6":1,"70617bc520796cc8":1,"03cf4bc247c3d07f":1,"272959540cb872d3":2,"781714f8dfabe1bb":2,"9ecfeb6ea1763d7d":2,"20eff667ec48c333":2,"4f0f5a1ce1c09bb2":2,"d928a0b006411206":2,"f2bfea96650eb925":2,"036614d8f0d6acbe":2,"86f1cde9ecec3ef0":2,"3880db7d5667e885":2,"c4816e7c04208d5a":2,"0d772b3d0a5f311d":2,"149a7f2f786006f2":2,"a5a3d7d86b852404":2,"6fa8050efa51f0e1":2,"f4ad11c50b8126f3":2,"d4b1b898677e7a44":2,"a3a1b6c9ed6a4087":2,"08af03927f36e46b":2,"76694ee991874833":2,"3d3d3536061125a7":2,"05babe149b2938e5":2,"6796baa3fc5e8ffc":2,"f1934f66131a5081":2,"807a274e9a76af91":3,"2862a38e357e9802":3,"f3b6a013003321bb":3,"1cdc9f9364da1aac":3,"f6e93ce1f6056a0f":3};
const unitHash = async n => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('1891unit|' + n)))).map(v => v.toString(16).padStart(2, '0')).join('').slice(0, 16);

function UnitsPanel({ pub, say }) {
  const [people, setPeople] = useState(null);
  const [units, setUnits] = useState({});
  const [held, setHeld] = useState(null);
  const [over, setOver] = useState(null);
  const [q, setQ] = useState('');
  const [uset, setUset] = useState({});
  const [udef, setUdef] = useState({});
  useEffect(() => { setUset((pub && pub.unitsSet) || {}); setAtt((pub && pub.attached) || {}); }, [pub]);
  // soldiers in סיפוח: pub_cfg/main.attached { name: true }, shown in red on every page. Only changed here or by a file with "attached".
  const [att, setAtt] = useState({});
  const [attMode, setAttMode] = useState(false);
  const file = useRef(null);
  useEffect(() => {
    getDoc(doc(getFs(), 'board_roster/main')).then(s => setPeople(s.exists() ? (s.data().people || []) : []), () => setPeople([]));
  }, []);
  useEffect(() => {
    if (!people) return;
    Promise.all(people.map(async p => { const k = String(p.name || '').replace(/\s+/g, ' ').trim(); return [k, UNIT_DEFAULT[await unitHash(k)]]; }))
      .then(r => { const o = {}; r.forEach(([k, u]) => { if (typeof u === 'number') o[k] = u; }); setUdef(o); }).catch(() => {});
  }, [people]);
  if (!people) return null;
  const nm0 = n => String(n || '').replace(/\s+/g, ' ').trim();
  const uOf = p => { const x = uset[nm0(p.name)]; return x && typeof x.u === 'number' ? x.u : (udef[nm0(p.name)] || 0); };
  const who = () => currentEmail() || '?';
  // next: { personId: unit } — saved by name, only for the names whose unit changes
  const putAll = async (next, msg) => {
    const add = {}, at = Date.now(), by = who();
    people.forEach(p => { if (p.id in next && next[p.id] !== uOf(p)) add[nm0(p.name)] = { u: next[p.id], by, at }; });
    const prev = uset;
    setUset({ ...uset, ...add });
    try { if (Object.keys(add).length) await setDoc(doc(getFs(), 'pub_cfg', 'main'), { unitsSet: add }, { merge: true }); say(msg); }
    catch (e) { setUset(prev); say('השמירה נכשלה: ' + e.message); }
  };
  const resetDefault = async () => {
    if (!window.confirm('לבטל את כל השינויים הידניים ולחזור לשיוך הקבוע?')) return;
    try { await setDoc(doc(getFs(), 'pub_cfg', 'main'), { unitsSet: deleteField() }, { merge: true }); setUset({}); say('חזרנו לשיוך הקבוע'); }
    catch (e) { say('השמירה נכשלה: ' + e.message); }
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
    const prev = uset, k = nm0(pp.name), v = { u: n, by: who(), at: Date.now() };
    setUset({ ...uset, [k]: v });
    try { await setDoc(doc(getFs(), 'pub_cfg', 'main'), { unitsSet: { [k]: v } }, { merge: true }); }
    catch (e) { setUset(prev); say('השמירה נכשלה: ' + e.message); }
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
                  <button key={p.id} type="button" draggable={!attMode} title={[isAtt(p) ? 'מסופח' : '', uset[nm0(p.name)] ? 'שונה ידנית ע"י ' + uset[nm0(p.name)].by + ' ' + new Date(uset[nm0(p.name)].at).toLocaleString('he-IL') : 'לפי השיוך הקבוע'].filter(Boolean).join(' · ')} className={'uchip' + (isAtt(p) ? ' att' : '') + (held === p.id ? ' held' : '')}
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
        {Object.keys(uset).length > 0 && <button className="btn" onClick={resetDefault}>חזרה לשיוך הקבוע ({Object.keys(uset).length} שינויים ידניים)</button>}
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
  const szLink = base() + 'shavtzak-m1.html';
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
      <h3 className="adm-h3">השבצק של מחלקה 1</h3>
      <p className="small">קישור קבוע: <b dir="ltr" className="adm-link">{szLink}</b></p>
      <p className="muted small">מציג רק את מי ששויך למחלקה 1. כל סימון שם נשמר באותו שבצק, ואתה רואה אותו מיד בשבצק המלא (ולהפך). הוספה ומחיקה של חיילים רק בשבצק המלא.</p>
      <div className="row-wrap"><button className="btn" onClick={() => copy(szLink, 'הקישור הועתק')}>העתקת הקישור</button></div>
    </section>
  );
}

function Admin({ user }) {
  useEffect(recordVisit, []);
  const [acc, setAcc] = useState(null);
  const [visits, setVisits] = useState({});
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [asAdmin, setAsAdmin] = useState('u');
  const [q, setQ] = useState('');
  const [toast, setToast] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pub, setPub] = useState(null);
  const [force, setForce] = useState(0);
  const say = m => { setToast(m); clearTimeout(say.t); say.t = setTimeout(() => setToast(''), m.length > 30 ? 9000 : 3000); };
  const load = async () => {
    const fs = getFs();
    try {
      const a = (await getDoc(doc(fs, 'access/main'))).data() || {};
      setAcc({ admins: a.admins || [], users: a.users || [], m1: a.m1 || [] });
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
    const out = { ...next };
    if (!out.m1.length && !acc.m1.length) delete out.m1; // the list exists only once someone is in it
    say('שומר…');
    // a write that gets no answer (weak mobile connection) would otherwise leave no trace at all
    const within = (p, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('אין תשובה מהשרת (' + what + '). רעננו את הדף ובדקו אם נשמר')), 30000))]);
    try {
      await within(writeAccess(out), 'רשימת המורשים');
      // markers for the page shell: role_m1/<email> for every מחלקה 1 editor
      const fs = getFs(), was = new Set(acc.m1), now = new Set(next.m1);
      for (const e of now) if (!was.has(e)) await within(setDoc(doc(fs, 'role_m1', e), { at: Date.now() }), 'סימון מחלקה 1');
      for (const e of was) if (!now.has(e)) await within(deleteDoc(doc(fs, 'role_m1', e)), 'סימון מחלקה 1');
      setAcc(next); say('נשמר');
    }
    catch (e) { say('השמירה נכשלה: ' + e.message); }
  };
  // role: 'a' admin (edits everything), 'm' מחלקה 1 (edits the מחלקה 1 שבצק and tasks only), 'u' view only
  const without = e => ({ admins: acc.admins.filter(x => x !== e), users: acc.users.filter(x => x !== e), m1: acc.m1.filter(x => x !== e) });
  const withRole = (e, r) => { const n = without(e); if (r === 'a') n.admins.push(e); else if (r === 'm') n.m1.push(e); else n.users.push(e); return n; };
  const add = () => {
    const e = norm(email);
    if (!valid(e)) { say('כתובת מייל לא תקינה: "' + e + '" — בדקו שאין אותיות בעברית או תווים מיותרים'); return; }
    save(withRole(e, asAdmin || 'u'));
    setEmail(''); setAsAdmin('u');
  };
  const setRole = (e, r) => save(withRole(e, r));
  const remove = e => {
    if (confirm !== e) { setConfirm(e); setTimeout(() => setConfirm(c => (c === e ? '' : c)), 4000); return; }
    setConfirm('');
    save(without(e));
  };

  if (!acc) return <div className="sa"><TopBar user={user} admin /><div className="loading">טוען…</div></div>;
  const me = currentEmail();
  const rows = [...acc.admins.map(e => [e, 'a']), ...acc.m1.map(e => [e, 'm']), ...acc.users.map(e => [e, 'u'])].filter(([e]) => !q || e.includes(norm(q)));
  const listed = new Set([...acc.admins, ...acc.users, ...acc.m1]);
  const ROLE = { a: 'מנהל (עריכה)', m: 'מחלקה 1 (עריכה)', u: 'צפייה בלבד' };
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
          <div><b>{acc.m1.length}</b><span>מחלקה 1</span></div>
          <div><b>{acc.users.length}</b><span>צפייה בלבד</span></div>
          <div><b>{entered}</b><span>נכנסו לשבצק / משמרות</span></div>
        </div>

        <section className="panel">
          <div className="panel-h"><h2>הוספת מורשה</h2></div>
          <div className="add-user">
            <input type="email" dir="ltr" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
            <select value={asAdmin || 'u'} onChange={e => setAsAdmin(e.target.value)}><option value="u">צפייה בלבד</option><option value="m">מחלקה 1 (עריכה)</option><option value="a">מנהל (עריכה)</option></select>
            <button className="btn primary" onClick={add}>הוספה</button>
          </div>
          <p className="muted small">אחרי ההוספה שלחו לו את הקישור. עם Gmail נכנסים בכפתור Google; עם כל מייל אחר נרשמים עם סיסמה ומאמתים בקישור שנשלח למייל. צפייה בלבד: רואה את השבצק והמשמרות ולא משנה. מחלקה 1: עורך רק את השבצק והמשימות של מחלקה 1, בדפים שלהם, ולא נכנס לשבצק ולמשמרות המלאים. מנהל: עורך הכול.</p>
        </section>

        <section className="panel">
          <div className="panel-h"><h2>מורשים ({listed.size})</h2>
            <input className="adm-q" type="search" placeholder="חיפוש מייל" value={q} onChange={e => setQ(e.target.value)} /></div>
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>מייל</th><th>תפקיד</th><th>כניסה אחרונה</th><th>דפים</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="muted">אין תוצאות.</td></tr>}
              {rows.map(([e, r]) => {
                const v = visits[e];
                return (
                  <tr key={e}>
                    <td dir="ltr" style={{ textAlign: 'right' }}>{e}{e === me ? ' (את/ה)' : ''}</td>
                    <td>{e === me ? ROLE[r] : (
                      <select value={r} onChange={ev => setRole(e, ev.target.value)}><option value="u">צפייה בלבד</option><option value="m">מחלקה 1 (עריכה)</option><option value="a">מנהל (עריכה)</option></select>)}</td>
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
          <p className="small muted">כתיבות של העדכון הזה היום: <b>{pub ? (pub['w_' + new Date().toISOString().slice(0, 10).replace(/-/g, '')] || 0) : '…'}</b> (המכסה החינמית של Firebase: 20,000 כתיבות ביום לכל האתר)</p>
          <div className="row-wrap">
            <button className="btn" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(location.origin + location.pathname.replace(/admin\.html$/, '') + 'my.html').then(() => say('הקישור הועתק'), () => {}); }}>העתקת הקישור</button>
            <button className="btn" onClick={() => { setForce(Date.now()); say('מעדכן…'); setTimeout(load, 8000); }}>עדכן עכשיו</button>
          </div>
          {/* only on request here: a background update queues hundreds of writes and holds up saving the users list on a phone */}
          {force ? <Publisher force={force} /> : null}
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
