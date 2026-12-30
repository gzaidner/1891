import React, { useEffect, useState } from 'react';
import { configured, watchUser, signIn, signInEmail, signUpEmail, resendVerification, resetPassword, reloadUser, signOut, checkAccess, readAccess } from './fb.js';
import App from './App.jsx';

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
const msg = e => ERR[e?.code] || ('הפעולה נכשלה: ' + (e?.code || e?.message));

export default function Gate() {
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
    if (!configured) { setSt({ phase: 'ok', user: null, admin: false }); return; }
    return watchUser(check);
  }, []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [mode, setMode] = useState('login'); // login | signup
  const run = fn => async () => { setBusy(true); setErr(''); setNote(''); try { await fn(); } catch (e) { setErr(msg(e)); } setBusy(false); };

  if (st.phase === 'loading') return <div className="loading">טוען…</div>;
  if (st.phase === 'ok') return <App user={st.user} admin={st.admin} />;
  return (
    <div className="gate">
      <div className="gate-card">
        <div className="logo big">1891</div>
        <h1>דוחות כ"א יומיים</h1>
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
          <p className="small muted">אם הכניסה עם Google לא נפתחת מהאפליקציה שעל מסך הבית, פתחו את הקישור בדפדפן והיכנסו משם.</p>
        </>)}
        {st.phase === 'verify' && (<>
          <p className="alert warn">שלחנו קישור אימות ל-<b dir="ltr">{st.user.email}</b>. פתחו את המייל (בדקו גם בספאם), לחצו על הקישור, ואז חזרו לכאן ולחצו "אימתתי".</p>
          <div className="row-btns">
            <button className="btn primary" disabled={busy} onClick={run(async () => { const u = await reloadUser(); if (!u?.emailVerified) throw { message: 'המייל עדיין לא אומת.' }; await check(u); })}>אימתתי</button>
            <button className="btn" disabled={busy} onClick={run(async () => { await resendVerification(); setNote('נשלח שוב.'); })}>שלחו שוב</button>
            <button className="btn" onClick={signOut}>יציאה</button>
          </div>
          {err && <p className="alert error">{err.replace('הפעולה נכשלה: ', '')}</p>}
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
