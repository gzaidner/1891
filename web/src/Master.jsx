import React, { useEffect, useRef, useState } from 'react';
import { api, fmtTime } from './api.js';

const colLetter = i => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const norm = h => String(h || '').replace(/\(.*?\)/g, '').replace(/["'`׳״.\s]/g, '');

const FIELDS = [
  ['id', 'ת"ז (לא חובה)', false],
  ['pn', 'מספר אישי (מ"א)', false],
  ['name', 'שם מלא', false],
  ['first', 'שם פרטי (אם אין שם מלא)', false],
  ['last', 'שם משפחה (אם אין שם מלא)', false],
  ['company', 'פלוגה (קובעת את השיוך)', true],
  ['dept', 'מחלקה', false],
  ['prof', 'תפקיד / מקצוע (קובע חובש, מ"פ, מט"ב וכו\')', false],
];

function guess(headers) {
  const h = headers.map(norm);
  const find = (...cands) => { for (const c of cands) { const i = h.findIndex(x => (c instanceof RegExp ? c.test(x) : x === c)); if (i >= 0) return String(i); } return ''; };
  return {
    id: find('תז', 'תעודתזהות', /^תז/),
    pn: find('מא', 'מספראישי', /^מא$/),
    name: find('שם', 'שםמלא', 'שםחייל'),
    first: find('שםפרטי'),
    last: find('שםמשפחה'),
    company: find('פלוגה', /^פלוגה/),
    dept: find('מחלקה'),
    prof: (/תפקיד|מקצוע/.test(h[7] || '') ? '7' : '') || find('תפקיד', 'מקצוע', /^תפקיד/, /מקצוע/, /דמח/) || (h.length > 7 ? '7' : ''), // column H
  };
}

export default function Master({ analysis, notify, refresh }) {
  const [info, setInfo] = useState(null);
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [sheet, setSheet] = useState('');
  const [cols, setCols] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef(null);
  const load = () => api.get('/master').then(setInfo).catch(() => {});
  useEffect(() => { load(); }, [analysis]); // eslint-disable-line

  async function pick(f) {
    setBusy(true); setErr('');
    try {
      const r = await api.upload('/master/parse', f);
      setFile(r); setFileName(f.name);
      const sh = r.sheets.find(s => /master|מאסטר/i.test(s.name)) || r.sheets[0];
      setSheet(sh?.name || '');
      setCols(sh ? guess(sh.headers) : {});
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  const sh = file?.sheets.find(s => s.name === sheet);

  async function doImport() {
    setBusy(true); setErr('');
    try {
      const c = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v === '' ? null : Number(v)]));
      const r = await api.post('/master/import', { fileId: file.fileId, sheet, cols: c, fileName });
      notify(`המאסטר נשמר: ${r.count} חיילים`);
      setFile(null);
      await load(); await refresh();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  const meta = info?.meta || {};
  const mi = analysis?.masterInfo;
  const colOpts = sh ? sh.headers.map((h, i) => <option key={i} value={i}>{colLetter(i)} · {h || '(ללא כותרת)'}</option>) : null;
  const canImport = sh && (cols.name || cols.first) && cols.company !== '' && cols.company !== undefined;

  return (
    <div className="page">
      <section className="panel">
        <div className="panel-h"><h2>קובץ מאסטר</h2></div>
        <p className="muted small">
          המאסטר נשמר קבוע ומשמש כל יום: לבדיקת "שורת בקרה" (האם החייל קיים במאסטר, לפי שם מלא, ולפי ת"ז אם יש),
          לשיוך לפלוגה (לפי עמודת הפלוגה), למספר האישי בשבצ"ק ולמקצוע. העלאה חדשה מחליפה את המאסטר הקודם. אפשר להעלות xlsx או CSV.
        </p>
        {meta.count ? (
          <div className="ok-line">✓ מאסטר פעיל: {meta.count} חיילים · <span dir="auto">{meta.fileName}</span> · עודכן {fmtTime(meta.uploadedAt)}</div>
        ) : (
          <div className="alert warn">עדיין לא הועלה מאסטר. עד אז המערכת משתמשת בעמודות "שורת בקרה" ו"פלוגה במאסטר" שבקובץ הגולמי.</div>
        )}
        {mi && <p className="muted small">בקובץ של היום: {mi.matched} מתוך {mi.total} שורות נמצאו במאסטר.</p>}
        <input ref={input} type="file" accept=".xlsx,.csv,text/csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }} />
        <div className="row-wrap">
          <button className="btn primary" disabled={busy} onClick={() => input.current.click()}>{busy && !file ? 'קורא…' : meta.count ? 'החלף מאסטר' : 'העלה מאסטר'}</button>
        </div>
        {err && <div className="alert error">{err}</div>}

        {file && (
          <div className="import-form">
            <label className="field"><span>גיליון</span>
              <select value={sheet} onChange={e => { setSheet(e.target.value); const s = file.sheets.find(x => x.name === e.target.value); setCols(s ? guess(s.headers) : {}); }}>
                {file.sheets.map(s => <option key={s.name} value={s.name}>{s.name} ({s.count} שורות)</option>)}
              </select>
            </label>
            <div className="grid-fields">
              {FIELDS.map(([k, label, req]) => (
                <label className="field" key={k}><span>{label}{req ? ' *' : ''}</span>
                  <select value={cols[k] ?? ''} onChange={e => setCols(c => ({ ...c, [k]: e.target.value }))}>
                    <option value="">{req ? 'בחרו…' : 'ללא'}</option>{colOpts}
                  </select>
                </label>
              ))}
            </div>
            {sh && (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr>{FIELDS.filter(([k]) => cols[k] !== '' && cols[k] !== undefined).map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
                  <tbody>{sh.sample.map((r, i) => (
                    <tr key={i}>{FIELDS.filter(([k]) => cols[k] !== '' && cols[k] !== undefined).map(([k]) => <td key={k}>{r[cols[k]]}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <div className="row-wrap">
              <button className="btn primary" disabled={busy || !canImport} onClick={doImport}>שמור מאסטר ({sh?.count || 0} שורות)</button>
              <button className="btn ghost" onClick={() => setFile(null)}>ביטול</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
