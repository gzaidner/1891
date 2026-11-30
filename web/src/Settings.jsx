import React, { useEffect, useState } from 'react';

const SHAB_FIELDS = [['C', 'סוג שירות'], ['D', 'יחידה'], ['E', 'חטיבה'], ['F', 'אוגדה'], ['G', 'שיוך פיקודי'], ['H', 'מיקום'], ['I', 'שם המוצב']];
const DMAH_FIELDS = [['battalion', 'שם הגדוד (עמודה B ושורת הסה"כ)'], ['D', 'D · כוח אורגני / חובר'], ['E', 'E · פ"ח'], ['F', 'F · צק"ח'], ['G', 'G · מיקום הכוח'], ['H', 'H · תע"מ']];

export default function Settings({ state, analysis, saveSetting, notify }) {
  const { settings, statusClasses } = state;
  const [c, setC] = useState(settings.constants);
  useEffect(() => setC(settings.constants), [settings.constants]);

  const set = (grp, k, v) => setC(prev => ({ ...prev, [grp]: { ...prev[grp], [k]: v } }));
  const dirty = JSON.stringify(c) !== JSON.stringify(settings.constants);

  const statuses = new Set(Object.keys(settings.statusClass));
  (analysis?.unknownStatuses || []).forEach(u => statuses.add(u.status));

  return (
    <div className="page">
      <section className="panel">
        <div className="panel-h"><h2>ערכים קבועים</h2></div>
        <h3>שבצ"ק</h3>
        <div className="grid-fields">
          {SHAB_FIELDS.map(([k, l]) => (
            <label className="field" key={k}><span>{k} · {l}</span><input value={c.shabatzak[k] ?? ''} onChange={e => set('shabatzak', k, e.target.value)} /></label>
          ))}
        </div>
        <h3>דמ"ח</h3>
        <div className="grid-fields">
          {DMAH_FIELDS.map(([k, l]) => (
            <label className="field" key={k}><span>{l}</span><input value={c.dmah[k] ?? ''} onChange={e => set('dmah', k, e.target.value)} /></label>
          ))}
        </div>
        <div className="row-wrap">
          <button className="btn primary" disabled={!dirty} onClick={async () => { await saveSetting('constants', c); notify('נשמר'); }}>שמור</button>
          {dirty && <button className="btn ghost" onClick={() => setC(settings.constants)}>בטל שינויים</button>}
        </div>
      </section>

      <section className="panel">
        <div className="panel-h"><h2>סיווג סטטוסים</h2></div>
        <p className="muted small">רק הסטטוס "נוכח" נחשב נוכח (בדמ"ח ובשבצ"ק). כל סטטוס אחר נחשב לא נוכח, אלא אם סווג כאן כמסונן או כנפגע. "מסונן" = לא נספר בכלל. פצוע / חלל / נעדר / חטוף נספרים בעמודות הנפגעים.</p>
        <div className="status-list">
          {[...statuses].map(s => (
            <div className="line" key={s}>
              <b className="grow" dir="auto">{s}</b>
              {s.trim() === 'נוכח' ? <span className="badge ok">נוכח (קבוע)</span> : <select value={settings.statusClass[s] || ''} onChange={e => saveSetting('statusClass', { ...settings.statusClass, [s]: e.target.value })}>
                {!settings.statusClass[s] && <option value="">לא מסווג</option>}
                {Object.entries(statusClasses).filter(([k]) => k !== 'present').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>}
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-h"><h2>גישה ופרטיות</h2></div>
        <p className="muted small">
          הקובץ הגולמי נקרא ומעובד בתוך הדפדפן. ההגדרות, טבלת המקצועות, המספרים האישיים וההיסטוריה (שורות הגולמי וההזנות) נשמרים במאגר המשותף של האפליקציה (Firebase),
          ורק משתמשים מורשים שנכנסו עם חשבון Google רואים אותם. את רשימת המורשים מנהלים בלשונית "משתמשים". הוסיפו רק גורמים מורשים.
        </p>
      </section>
    </div>
  );
}
