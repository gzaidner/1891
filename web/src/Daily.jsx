import React, { useEffect, useRef, useState } from 'react';
import { api, fmtDate, fmtTime } from './api.js';

function Uploader({ onFile, busy, label }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  return (
    <div
      className={'drop' + (over ? ' over' : '')}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f); }}
    >
      <input ref={input} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden
        onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <button className="btn primary" disabled={busy} onClick={() => input.current.click()}>
        {busy ? 'מעלה…' : label}
      </button>
      <span className="hint">או גררו לכאן קובץ xlsx או CSV</span>
    </div>
  );
}

function Stat({ label, value, tone }) {
  return <div className={'stat ' + (tone || '')}><div className="stat-v">{value}</div><div className="stat-l">{label}</div></div>;
}

function Section({ n, title, done, children, right }) {
  return (
    <section className="panel">
      <div className="panel-h">
        <span className={'step' + (done ? ' ok' : '')}>{done ? '✓' : n}</span>
        <h2>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function Daily({ state, date, setDate, analysis, setAnalysis, refresh, loadState, saveSetting, notify, goTab }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [manual, setManual] = useState({});
  const [showEx, setShowEx] = useState(false);
  const [shabLimit, setShabLimit] = useState(30);
  const saveTimer = useRef(null);
  const day = state.days.find(d => d.date === date);
  const { settings, statusClasses } = state;

  useEffect(() => {
    const m = {};
    (analysis?.dmah || []).forEach(d => { m[d.id] = { T: d.T || '', V: d.V || '', note: d.note || '' }; });
    setManual(m);
  }, [analysis?.day?.date, analysis?.dmah?.length]); // eslint-disable-line

  async function upload(file) {
    setBusy(true); setErr('');
    try {
      const a = await api.upload(`/days/${date}/raw`, file);
      setAnalysis(a);
      await loadState();
      notify('הקובץ נקלט');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  function editManual(id, field, value) {
    const next = { ...manual, [id]: { ...manual[id], [field]: value } };
    setManual(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try { setAnalysis(await api.put(`/days/${date}/manual`, next)); await loadState(); }
      catch (e) { notify(e.message); }
    }, 500);
  }

  async function dl(kind) {
    try { await api.download(date, kind); }
    catch (e) { notify(e.message + ' אפשר להשתמש בכפתורי ההעתקה ולהדביק באקסל.'); }
  }

  // Copy as tab-separated text: pastes into Excel/Sheets as a table. Works also where file
  // downloads are blocked (e.g. viewers outside the owner's organization).
  const [copyText, setCopyText] = useState(null);
  function tsvOf(kind) {
    const k = settings.constants;
    const cell = v => String(v ?? '').replace(/[\t\n\r]+/g, ' ');
    const line = arr => arr.map(cell).join('\t');
    if (kind === 'shabatzak') {
      const head = ['מספר אישי', 'שם מלא', 'סוג שירות', 'יחידה', 'חטיבה', 'אוגדה', 'שיוך פיקודי', 'מיקום', 'שם המוצב'];
      const sc = k.shabatzak;
      return [line(head), ...a.shabatzak.map(p => line([p.pn, p.name, sc.C, sc.D, sc.E, sc.F, sc.G, sc.H, sc.I]))].join('\n');
    }
    const PC = a.profCols || state.profCols, dk = k.dmah;
    const head = ['מס"ד', 'מסגרת', 'תת מסגרת', 'כוח אורגני / חובר', 'פ"ח / סד"ט', 'צק"ח', 'מיקום הכוח', 'תע"מ / איו"ש / הכשרה / תעסוקה', ...PC.map(c => c.label),
      'סה"כ כ"א סדיר', 'סה"כ כ"א מילואים', 'סה"כ סדיר + מילואים', '(מתוכו) כוח מתמרן חוצה גבול', '(מתוכו) סד"כ פעיל', '(מתוכו) דרג ב\' – כוחות מנהלה בעורף', 'פצוע', 'חלל', 'נעדר', 'חטוף / שבוי', 'סה"כ נפגעים', 'משמעות / הערה / דרישת תגבורת'];
    const row = (n, name, d, prof, cas) => line([n, dk.battalion, name, dk.D, dk.E, dk.F, dk.G, dk.H, ...PC.map(c => prof[c.key] || 0), d.Q || 0, d.R, d.S, d.T, d.U, d.V, cas.W, cas.X, cas.Y, cas.Z, d.AA, d.note || '']);
    const t = a.total;
    return [line(head), ...a.dmah.map((d, i) => row(i + 1, d.name, d, d.prof, d.cas)), row('', 'סה"כ ' + dk.battalion, t, t.prof, t.cas)].join('\n');
  }
  async function copy(kind) {
    const text = tsvOf(kind);
    try { await navigator.clipboard.writeText(text); notify('הועתק. הדביקו בגיליון אקסל ריק (תא A1).'); }
    catch { setCopyText(text); }
  }

  async function generate() {
    setBusy(true); setErr('');
    try {
      clearTimeout(saveTimer.current);
      await api.put(`/days/${date}/manual`, {}); // T and V are always 0 for now
      setAnalysis(await api.post(`/days/${date}/generate`));
      await loadState();
      notify('הדוחות הופקו');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  const a = analysis;
  const rowOptions = [{ value: '', label: 'בחרו שורה…' }, ...settings.rows.map(r => ({ value: r.id, label: r.name })), { value: '__ignore', label: 'התעלם' }];

  function assignGroup(key, target) {
    if (!target) return;
    if (target === '__ignore') return saveSetting('ignored', [...new Set([...(settings.ignored || []), key])]);
    const rows = settings.rows.map(r => ({ ...r, sources: r.id === target ? [...r.sources, key] : r.sources.filter(k => k !== key) }));
    saveSetting('rows', rows);
  }

  const blockersByType = new Set((a?.blockers || []).map(b => b.type));
  const generated = a?.day?.generatedAt;

  return (
    <div className="page">
      {a && !a.masterInfo && (
        <div className="alert error top-alert">
          <b>לא הועלה מאסטר, ולכן אי אפשר להפיק דוחות.</b> המאסטר משותף לכל המשתמשים: מספיק שמישהו אחד יעלה אותו בלשונית <a href="#" onClick={e => { e.preventDefault(); goTab('master'); }}>מאסטר</a>.
        </div>
      )}
      {a && a.notInMaster?.length > 0 && (
        <details className="alert error top-alert fold">
          <summary>{a.notInMaster.length} חיילים בדוח היומי לא נמצאו במאסטר</summary>
          <div className="names">{a.notInMaster.map((x, i) => <span className="name-chip" key={i}>{x.name || '(ללא שם)'}{x.attached && <small> · מסופח</small>}</span>)}</div>
        </details>
      )}
      {a && a.pendingStatus?.length > 0 && (
        <details className="alert warn top-alert fold">
          <summary>{a.pendingStatus.length} חיילים בסטטוס "טרם עודכן"</summary>
          <div className="names">{a.pendingStatus.map((x, i) => <span className="name-chip" key={i}>{x.name || '(ללא שם)'}<small> · {x.group}</small></span>)}</div>
        </details>
      )}
      {a && a.unmappedRoles?.length > 0 && (
        <details className="alert warn top-alert fold">
          <summary>{a.unmappedRoles.length} תפקידים בלי עמודה בדמ"ח</summary>
          <div className="names">{a.unmappedRoles.map(x => <span className="name-chip" key={x.key}>{x.name}<small> · {x.count}</small></span>)}</div>
          <button className="btn" onClick={() => goTab('prof')}>לשיוך או ליצירת עמודה</button>
        </details>
      )}
      <section className="panel">
        <div className="panel-h">
          <span className="step">1</span>
          <h2>העלאת הקובץ הגולמי</h2>
        </div>
        <div className="row-wrap">
          <label className="field">
            <span>תאריך הדוח</span>
            <input type="date" value={date} max={state.today} onChange={e => e.target.value && setDate(e.target.value)} />
          </label>
          {day && <div className="muted small">קובץ קיים: <b dir="auto">{day.rawName}</b> · הועלה {fmtTime(day.uploadedAt)}. העלאה חוזרת תחליף אותו.</div>}
        </div>
        <Uploader onFile={upload} busy={busy} label={day ? 'החלף קובץ גולמי' : 'בחרו קובץ גולמי'} />
        {err && <div className="alert error">{err}</div>}
      </section>

      {!a && <div className="empty">אין עדיין קובץ גולמי ל־{fmtDate(date)}.</div>}

      {a && (
        <>
          <div className="stats">
            <Stat label="שורות שנקלטו" value={a.counts.rows} />
            <Stat label="נוכחים" value={a.counts.present} tone="good" />
            <Stat label="לא נוכחים" value={a.counts.absent} />
            <Stat label="מסוננים" value={a.counts.filtered} />
            <Stat label="נפגעים" value={a.counts.casualties} />
            <Stat label="חריגים" value={a.counts.exceptions} tone={a.counts.exceptions ? 'warn' : ''} />
          </div>
          <div className="muted small center">
            {a.masterInfo ? <>מאסטר: {a.masterInfo.matched} מתוך {a.masterInfo.total} נמצאו · </> : <><a href="#" onClick={e => { e.preventDefault(); goTab('master'); }}>לא הועלה מאסטר</a> (נעשה שימוש בעמודת "שורת בקרה" מהגולמי) · </>}
          </div>
          <div className="muted small center">גיליון: {a.meta.sheet} · דולגו {a.meta.skippedEmpty} שורות ריקות (בלי שם, ת"ז וסטטוס)</div>

          {a.masterCheck && (
            <section className="panel">
              <div className="panel-h"><h2>התאמה מול המאסטר</h2></div>
              <div className="check-grid">
                <div className={'check ' + (a.notInMaster.length ? 'bad' : 'ok')}><b>{a.notInMaster.length}</b><span>ביומי ולא במאסטר</span></div>
                <div className="check"><b>{a.masterCheck.masterNotInDaily.length}</b><span>במאסטר ולא ביומי</span></div>
                <div className={'check ' + (a.masterCheck.nameMismatch.length ? 'warn' : 'ok')}><b>{a.masterCheck.nameMismatch.length}</b><span>מ"א או ת"ז זהים, שם שונה</span></div>
              </div>
              {a.masterCheck.nameMismatch.length > 0 && (
                <details><summary>מ"א או ת"ז זהים אבל השם שונה ({a.masterCheck.nameMismatch.length})</summary>
                  <p className="muted small">שמות מקוצרים (למשל "יה" במקום "יהודה"), שם אמצעי חסר או סדר הפוך לא נספרים כאן. החייל נספר כרגיל לפי הת"ז.</p>
                  <div className="table-wrap short"><table className="tbl"><thead><tr><th>ת"ז</th><th>שם בדוח היומי</th><th>שם במאסטר</th></tr></thead>
                    <tbody>{a.masterCheck.nameMismatch.map((x, i) => <tr key={i}><td className="num">{x.id}</td><td>{x.daily}</td><td>{x.master}</td></tr>)}</tbody></table></div>
                </details>
              )}
              {a.masterCheck.masterNotInDaily.length > 0 && (
                <details><summary>במאסטר ולא בדוח היומי ({a.masterCheck.masterNotInDaily.length})</summary>
                  <div className="table-wrap short"><table className="tbl"><thead><tr><th>שם</th><th>ת"ז</th><th>פלוגה</th></tr></thead>
                    <tbody>{a.masterCheck.masterNotInDaily.map((x, i) => <tr key={i}><td>{x.name}</td><td className="num">{x.id}</td><td>{x.company}</td></tr>)}</tbody></table></div>
                </details>
              )}
              {a.masterCheck.looseMatches.length > 0 && (
                <details><summary>הותאמו לפי שם דומה ({a.masterCheck.looseMatches.length})</summary>
                  <div className="table-wrap short"><table className="tbl"><thead><tr><th>שם בדוח היומי</th><th>שם במאסטר</th></tr></thead>
                    <tbody>{a.masterCheck.looseMatches.map((x, i) => <tr key={i}><td>{x.daily}</td><td>{x.master}</td></tr>)}</tbody></table></div>
                </details>
              )}
            </section>
          )}

          <Section n="2" title="טיפול בחריגים" done={!a.blockers.filter(b => b.type !== 'manual').length && !a.missingProfessions.length}>
            {a.unknownStatuses.length > 0 && (
              <div className="block">
                <h3>סטטוסים לא מוכרים <span className="tag bad">חוסם הפקה</span></h3>
                <p className="muted small">בחרו סיווג. הבחירה נשמרת לפעמים הבאות.</p>
                {a.unknownStatuses.map(u => (
                  <div className="line" key={u.status}>
                    <b dir="auto">{u.status}</b> <span className="badge">{u.count}</span>
                    <select defaultValue="" onChange={e => e.target.value && saveSetting('statusClass', { ...settings.statusClass, [u.status]: e.target.value })}>
                      <option value="">סווגו…</option>
                      {Object.entries(statusClasses).filter(([k]) => k !== 'present').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {a.unmappedGroups.length > 0 && (
              <div className="block">
                <h3>ערכי "פלוגה במאסטר" שלא שויכו <span className="tag bad">חוסם הפקה</span></h3>
                <p className="muted small">שייכו לשורת דמ"ח או סמנו "התעלם". אפשר גם במסך <a href="#" onClick={e => { e.preventDefault(); goTab('rows'); }}>שורות דמ"ח</a> בגרירה.</p>
                {a.unmappedGroups.map(g => (
                  <div className="line" key={g.key}>
                    <b dir="auto">{g.label}</b> <span className="badge">{g.count}</span>
                    <select value="" onChange={e => assignGroup(g.key, e.target.value)}>
                      {rowOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {a.missingProfessions.length > 0 && (
              <div className="block">
                <h3>{a.missingProfessions.length} נוכחים בלי מקצוע ידוע <span className="tag warn">לא חוסם</span></h3>
                <p className="muted small">הם ייספרו בסה"כ אבל לא בעמודות המקצועות. <a href="#" onClick={e => { e.preventDefault(); goTab('prof'); }}>להשלמה במסך המקצועות</a></p>
              </div>
            )}

            {a.warnings.map((w, i) => <div className="alert warn" key={i}>{w}</div>)}

            {a.exceptions.length > 0 && (
              <div className="block">
                <h3>שורות חריגות ({a.exceptions.length}) <span className="tag warn">לבדיקה</span></h3>
                <p className="muted small">שורת בקרה שאינה "תקין", או חסרים ת"ז או סטטוס. שורות עם סטטוס נספרות כרגיל; שורות בלי סטטוס לא נספרות.</p>
                <button className="btn link" onClick={() => setShowEx(!showEx)}>{showEx ? 'הסתר' : 'הצג רשימה'}</button>
                {showEx && (
                  <div className="table-wrap">
                    <table className="tbl">
                      <thead><tr><th>שורה</th><th>שם</th><th>ת"ז</th><th>סטטוס</th><th>בעיה</th></tr></thead>
                      <tbody>{a.exceptions.map(x => (
                        <tr key={x.line}><td>{x.line}</td><td>{x.name}</td><td className="num">{x.id}</td><td>{x.status}</td><td>{x.reasons.join(' · ')}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {!a.unknownStatuses.length && !a.unmappedGroups.length && !a.missingProfessions.length && !a.exceptions.length && !a.warnings.length && (
              <div className="ok-line">✓ אין חריגים</div>
            )}
          </Section>

          <Section n="3" title="תצוגה מקדימה" done={false}>
            <h3>דמ"ח</h3>
            <div className="table-wrap">
              <table className="tbl dmah">
                <thead>
                  <tr className="grp"><th colSpan="2"></th><th colSpan={(a.profCols || state.profCols).length}>מקצועות קריטיים</th><th colSpan="6">תמונת מצב כ"א</th><th colSpan="5">נפגעים</th><th></th></tr>
                  <tr>
                    <th>מס"ד</th><th>שורה</th>
                    {(a.profCols || state.profCols).map(c => <th key={c.key} className="prof">{c.label}</th>)}
                    <th>Q סדיר</th><th>R מילואים</th><th className="red">S סה"כ</th><th>T מתמרן</th><th className="red">U פעיל</th><th>V דרג ב'</th>
                    <th>פצוע</th><th>חלל</th><th>נעדר</th><th>חטוף</th><th>סה"כ</th><th>הערה</th>
                  </tr>
                </thead>
                <tbody>
                  {a.dmah.map((d, i) => (
                    <tr key={d.id} className={d.includeInTotal ? '' : 'excluded'}>
                      <td>{i + 1}</td><td className="name">{d.name}{!d.includeInTotal && <span className="muted small"> (לא בסה"כ)</span>}</td>
                      {(a.profCols || state.profCols).map(c => <td key={c.key}>{d.prof[c.key]}</td>)}
                      <td>{d.Q}</td><td>{d.R}</td><td className="red">{d.S}</td><td>{d.T}</td><td className="red">{d.U}</td><td>{d.V}</td>
                      <td>{d.cas.W}</td><td>{d.cas.X}</td><td>{d.cas.Y}</td><td>{d.cas.Z}</td><td>{d.AA}</td><td className="note">{d.note}</td>
                    </tr>
                  ))}
                  <tr className="total">
                    <td></td><td className="name">סה"כ {settings.constants.dmah.battalion}</td>
                    {(a.profCols || state.profCols).map(c => <td key={c.key}>{a.total.prof[c.key]}</td>)}
                    <td>{a.total.Q}</td><td>{a.total.R}</td><td>{a.total.S}</td><td>{a.total.T}</td><td>{a.total.U}</td><td>{a.total.V}</td>
                    <td>{a.total.cas.W}</td><td>{a.total.cas.X}</td><td>{a.total.cas.Y}</td><td>{a.total.cas.Z}</td><td>{a.total.AA}</td><td></td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h3>שבצ"ק · {a.shabatzak.length} נוכחים</h3>
            <div className="table-wrap short">
              <table className="tbl">
                <thead><tr><th>#</th><th>מספר אישי</th><th>שם מלא</th><th>שורת דמ"ח</th></tr></thead>
                <tbody>{a.shabatzak.slice(0, shabLimit).map((p, i) => (
                  <tr key={i}><td>{i + 1}</td><td className="num">{p.pn || '—'}</td><td>{p.name}</td><td>{p.row}</td></tr>
                ))}</tbody>
              </table>
            </div>
            {a.shabatzak.length > shabLimit && <button className="btn link" onClick={() => setShabLimit(100000)}>הצג את כל {a.shabatzak.length}</button>}
          </Section>

          <Section n="4" title="הפקת דוחות" done={!!generated}>
            {a.blockers.length > 0 && (
              <div className="alert error">
                <b>ההפקה חסומה:</b>
                <ul>{a.blockers.map((b, i) => <li key={i}>{b.text}</li>)}</ul>
              </div>
            )}
            <div className="row-wrap">
              <button className="btn primary big" disabled={busy || a.blockers.length > 0} onClick={generate}>
                {generated ? 'הפק מחדש' : 'הפק דוחות'}
              </button>
              {generated && <span className="muted small">הופק לאחרונה {fmtTime(generated)}</span>}
            </div>
            {generated && (<>
              <div className="downloads">
                <button className="btn dl" onClick={() => dl('both')}>⬇ דמ"ח + שבצ"ק (קובץ אחד)</button>
                <button className="btn" onClick={() => copy('dmah')}>📋 העתק דמ"ח</button>
                <button className="btn" onClick={() => copy('shabatzak')}>📋 העתק שבצ"ק</button>
              </div>
              <p className="muted small">אם ההורדה לא זמינה אצלך (למשל משתמש מחוץ לארגון של בעל הדף), העתיקו והדביקו בגיליון אקסל ריק.</p>
              {copyText !== null && (
                <div className="copy-box">
                  <p className="small">ההעתקה האוטומטית לא זמינה כאן. סמנו את הכול בתיבה (Ctrl+A או לחיצה ארוכה) והעתיקו:</p>
                  <textarea readOnly value={copyText} onFocus={e => e.target.select()} autoFocus rows={8} />
                  <button className="btn ghost" onClick={() => setCopyText(null)}>סגור</button>
                </div>
              )}
            </>)}
          </Section>
        </>
      )}
    </div>
  );
}
