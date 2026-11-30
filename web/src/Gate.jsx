import React, { useEffect, useState } from 'react';
import { configured, watchUser, signIn, signOut, checkAccess, readAccess } from './fb.js';
import App from './App.jsx';

export default function Gate() {
  const [st, setSt] = useState({ phase: 'loading' });
  useEffect(() => {
    if (!configured) { setSt({ phase: 'ok', user: null, admin: false }); return; }
    return watchUser(async user => {
      if (!user) { setSt({ phase: 'signin' }); return; }
      setSt({ phase: 'loading' });
      try {
        if (!(await checkAccess())) { setSt({ phase: 'denied', user }); return; }
        let admin = false;
        try { await readAccess(); admin = true; } catch { admin = false; }
        setSt({ phase: 'ok', user, admin });
      } catch (e) { setSt({ phase: 'error', user, msg: e.message }); }
    });
  }, []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (st.phase === 'loading') return <div className="loading">טוען…</div>;
  if (st.phase === 'ok') return <App user={st.user} admin={st.admin} />;
  return (
    <div className="gate">
      <div className="gate-card">
        <div className="logo big">1891</div>
        <h1>דוחות כ"א יומיים</h1>
        <p className="muted">גדוד מילואים 1891</p>
        {st.phase === 'signin' && (<>
          <p>הכניסה למורשים בלבד, עם חשבון Google.</p>
          <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); setErr(''); try { await signIn(); } catch (e) { setErr('הכניסה נכשלה: ' + (e.code || e.message)); } setBusy(false); }}>
            כניסה עם Google
          </button>
          {err && <p className="alert error">{err}</p>}
          <p className="small muted">אם הכניסה לא נפתחת מהאפליקציה שעל מסך הבית, פתחו את הקישור בדפדפן והיכנסו משם.</p>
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
