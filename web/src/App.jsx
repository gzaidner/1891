import React, { useCallback, useEffect, useState } from 'react';
import { api, fmtDate } from './api.js';
import { init, onChange } from './backend.js';
import Daily from './Daily.jsx';
import RowsMapping from './RowsMapping.jsx';
import Professions from './Professions.jsx';
import Master from './Master.jsx';
import History from './History.jsx';
import Settings from './Settings.jsx';
import Users from './Users.jsx';
import { signOut } from './fb.js';

const TABS = [
  ['daily', 'דוח יומי'],
  ['rows', 'שורות דמ"ח'],
  ['master', 'מאסטר'],
  ['prof', 'מקצועות'],
  ['history', 'היסטוריה'],
  ['settings', 'הגדרות'],
];

export default function App({ user, admin }) {
  const [tab, setTab] = useState('daily');
  const [state, setState] = useState(null);
  const [date, setDate] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const notify = useCallback(msg => { setToast(msg); setTimeout(() => setToast(''), 2600); }, []);

  const loadState = useCallback(async () => {
    const s = await api.get('/state');
    setState(s);
    return s;
  }, []);

  const loadAnalysis = useCallback(async d => {
    if (!d) return;
    try { setAnalysis(await api.get(`/days/${d}/analysis`)); }
    catch { setAnalysis(null); }
  }, []);

  useEffect(() => {
    init().then(loadState).then(s => {
      // open today, or the latest day that has a file
      const d = s.days.find(x => x.date === s.today) ? s.today : (s.days[0]?.date || s.today);
      setDate(d);
    }).catch(e => setError(e.message));
  }, [loadState]);

  useEffect(() => { if (date) loadAnalysis(date); }, [date, loadAnalysis]);

  // live updates from other people using the page
  useEffect(() => onChange(() => { loadState(); if (date) loadAnalysis(date); }), [date, loadState, loadAnalysis]);

  // after any settings change: refresh settings + analysis
  const refresh = useCallback(async () => {
    await loadState();
    await loadAnalysis(date);
  }, [loadState, loadAnalysis, date]);

  const saveSetting = useCallback(async (key, value) => {
    try {
      await api.put(`/settings/${key}`, { value });
      // a report already generated for the open day is regenerated, so the DMAH follows the change at once
      if (analysis?.day?.generatedAt && !analysis.blockers?.length) {
        try { await api.post(`/days/${date}/generate`); } catch { /* now blocked: the page shows why */ }
      }
      await refresh();
    } catch (e) { notify(e.message); }
  }, [refresh, notify, analysis, date]);

  if (error) return <div className="fatal">שגיאה בטעינה: {error}</div>;
  if (!state || !date) return <div className="loading">טוען…</div>;

  const ctx = { state, date, setDate, analysis, setAnalysis, refresh, loadState, saveSetting, notify, goTab: setTab };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">1891</span>
          <div>
            <div className="title">דוחות כ"א יומיים</div>
            <div className="subtitle">גדוד מילואים 1891 · {fmtDate(date)}</div>
          </div>
          {user && <div className="userbar"><span dir="ltr" className="email">{user.email}</span><button onClick={signOut}>יציאה</button></div>}
        </div>
        <nav className="tabs" role="tablist">
          {[...TABS, ...(admin ? [['users', 'משתמשים']] : [])].map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
              {label}
              {k === 'daily' && analysis?.blockers?.length ? <span className="dot" /> : null}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {state.storage === 'local' && (
          <div className="alert warn banner"><b>מצב בדיקה מקומי.</b> Firebase לא מוגדר, הנתונים נשמרים רק בדפדפן הזה.</div>
        )}
        {state.storage === 'readonly' && (
          <div className="alert warn banner"><b>אין הרשאת שמירה.</b> מה שתעלה או תשנה נשאר רק בחלון הזה. בקשו ממנהל לבדוק את ההרשאה שלכם.</div>
        )}
        {tab === 'daily' && <Daily {...ctx} />}
        {tab === 'rows' && <RowsMapping {...ctx} />}
        {tab === 'master' && <Master {...ctx} />}
        {tab === 'prof' && <Professions {...ctx} />}
        {tab === 'history' && <History {...ctx} />}
        {tab === 'settings' && <Settings {...ctx} />}
        {tab === 'users' && admin && <Users {...ctx} />}
      </main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
