// Entry for the stand-alone pages (shavtzak.html, shifts.html): the same sign-in and access list as
// the דוחות כ"א app, then the page from web/public/pages full screen, talking to Firestore through embed.js.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configured, watchUser, signIn, signInEmail, signUpEmail, resendVerification, resetPassword, reloadUser, signOut, checkAccess, readAccess } from './fb.js';
import { installBridge, importDocs } from './embed.js';
import './styles.css';
import './standalone.css';

installBridge();
document.documentElement.dir = 'rtl';
document.documentElement.lang = 'he';

const SITES = [
  ['./shavtzak.html', 'שבצק'],
  ['./shifts.html', 'משמרות'],
  ['./', 'דוחות כ"א יומיים'],
];
const PAGE = {
  shavtzak: { title: 'שבצק בית / בסיס', ns: ['sz'], views: [['./pages/shavtzak.html', 'שבצק']] },
  shifts: { title: 'משמרות', ns: ['board'], views: [['./pages/board.html', 'לוח שיבוצים'], ['./pages/tasks.html', 'מערך משימות 24/7']] },
}[document.body.dataset.page];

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
  if (st.phase === 'ok') return <Shell user={st.user} admin={st.admin} />;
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

function Shell({ user, admin }) {
  const [view, setView] = useState(0);
  const [toast, setToast] = useState('');
  const file = useRef(null);
  const here = SITES.find(([, l]) => l === PAGE.title || PAGE.title.startsWith(l))?.[0];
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
      <header className="sa-top">
        <span className="logo">1891</span>
        <nav className="sa-sites">
          {SITES.map(([href, label]) => <a key={href} href={href} className={href === here ? 'on' : ''}>{label}</a>)}
        </nav>
        <span className="sa-grow" />
        {admin && <>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} />
          <button className="sa-btn" title="ייבוא חד-פעמי של הנתונים שיוצאו מ-Claude" onClick={() => file.current && file.current.click()}>ייבוא מ-Claude</button>
        </>}
        <span dir="ltr" className="sa-email">{user.email}</span>
        <button className="sa-btn" onClick={signOut}>יציאה</button>
      </header>
      {PAGE.views.length > 1 && (
        <nav className="sa-views" role="tablist">
          {PAGE.views.map(([, label], i) => <button key={i} role="tab" aria-selected={view === i} className={view === i ? 'on' : ''} onClick={() => setView(i)}>{label}</button>)}
        </nav>
      )}
      <iframe key={view} className="sa-frame" title={PAGE.views[view][1]} src={PAGE.views[view][0]} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Gate />);
