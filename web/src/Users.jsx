import React, { useEffect, useState } from 'react';
import { readAccess, writeAccess, currentEmail } from './fb.js';

// pasted addresses (WhatsApp, notes) often carry invisible direction marks or spaces
const norm = e => String(e || '').replace(/[\s\u00a0\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/^mailto:/i, '').toLowerCase();
const valid = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export default function Users({ notify }) {
  const [acc, setAcc] = useState(null);
  const [email, setEmail] = useState('');
  const [asAdmin, setAsAdmin] = useState(false);
  const load = () => readAccess().then(a => setAcc({ admins: a.admins || [], users: a.users || [] })).catch(e => notify('טעינת הרשימה נכשלה: ' + e.message));
  useEffect(() => { load(); }, []);
  if (!acc) return <div className="loading">טוען…</div>;

  const save = async next => {
    try { await writeAccess(next); setAcc(next); notify('נשמר'); }
    catch (e) { notify('השמירה נכשלה: ' + e.message); }
  };
  const add = () => {
    const e = norm(email);
    if (!valid(e)) { notify('כתובת לא תקינה'); return; }
    const users = acc.users.filter(x => x !== e), admins = acc.admins.filter(x => x !== e);
    save(asAdmin ? { users, admins: [...admins, e] } : { admins, users: [...users, e] });
    setEmail(''); setAsAdmin(false);
  };
  const remove = e => {
    save({ admins: acc.admins.filter(x => x !== e), users: acc.users.filter(x => x !== e) });
  };
  const list = [...acc.admins.map(e => [e, true]), ...acc.users.map(e => [e, false])];

  return (
    <div className="page">
      <section className="panel">
        <div className="panel-h"><h2>משתמשים מורשים</h2></div>
        <p className="muted small">רק מי שהמייל שלו ברשימה יכול להיכנס ולראות את הנתונים. אפשר כל כתובת מייל: עם Gmail נכנסים בכפתור Google, ועם כל מייל אחר נרשמים במסך הכניסה עם סיסמה (ומאמתים בקישור שנשלח למייל). מנהל יכול גם לערוך את הרשימה הזו. כל המשתמשים יכולים להפיק ולהוריד דוחות.</p>
        <div className="add-user">
          <input type="email" dir="ltr" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
          <label className="small"><input type="checkbox" checked={asAdmin} onChange={e => setAsAdmin(e.target.checked)} /> מנהל</label>
          <button className="btn primary" onClick={add}>הוספה</button>
        </div>
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>כתובת</th><th>תפקיד</th><th></th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={3} className="muted">אין עדיין משתמשים נוספים.</td></tr>}
            {list.map(([e, adm]) => (
              <tr key={e}><td dir="ltr" style={{ textAlign: 'right' }}>{e}</td><td>{adm ? 'מנהל' : 'משתמש'}</td>
                <td>{e !== currentEmail() && <button className="btn small" onClick={() => remove(e)}>הסרה</button>}</td></tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </div>
  );
}
