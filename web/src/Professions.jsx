import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragOverlay, pointerWithin, rectIntersection } from '@dnd-kit/core';
import { Card, CardGhost, Zone, useBoardSensors } from './dnd.jsx';
import { api } from './api.js';
import { isSignaller, normName, companyFixedCol, hqFixedCol, tomchalColOf } from './core/logic.js';

const colLetter = i => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

function ImportBox({ onDone, notify }) {
  const [file, setFile] = useState(null); // {fileId, sheets}
  const [sheet, setSheet] = useState('');
  const [keyCol, setKeyCol] = useState('');
  const [keyType, setKeyType] = useState('id');
  const [profCol, setProfCol] = useState('');
  const [nameCol, setNameCol] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef(null);

  async function pick(f) {
    setBusy(true); setErr('');
    try {
      const r = await api.upload('/professions/parse', f);
      setFile(r);
      const first = r.sheets[0];
      setSheet(first?.name || '');
      guess(first);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  function guess(sh) {
    if (!sh) return;
    const h = sh.headers.map(x => String(x || ''));
    const find = re => { const i = h.findIndex(x => re.test(x)); return i >= 0 ? String(i) : ''; };
    const idI = find(/ת\.?["״]?ז|תעודת/);
    const nameI = find(/^שם( |$)|שם מלא|שם חייל|^שם \(/);
    setKeyCol(idI || nameI);
    setKeyType(idI ? 'id' : 'name');
    setNameCol(idI ? nameI : '');
    setProfCol(find(/דמח|דמ"ח/) || find(/מקצוע/) || find(/תפקיד/));
  }
  const sh = file?.sheets.find(s => s.name === sheet);

  async function doImport() {
    setBusy(true); setErr('');
    try {
      const r = await api.post('/professions/import', { fileId: file.fileId, sheet, keyCol: Number(keyCol), keyType, profCol: Number(profCol), nameCol: nameCol === '' ? null : Number(nameCol) });
      notify(`נקלטו ${r.added} רשומות${r.skipped ? `, ${r.skipped} שורות דולגו (ריקות)` : ''}`);
      setFile(null);
      onDone();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  const colOpts = sh ? sh.headers.map((h, i) => <option key={i} value={i}>{colLetter(i)} · {h || '(ללא כותרת)'}</option>) : null;

  return (
    <section className="panel">
      <div className="panel-h"><h2>העלאת קובץ מקצועות</h2></div>
      <p className="muted small">קובץ אקסל או CSV עם עמודת מזהה (ת"ז או שם) ועמודת מקצוע. העלאה מעדכנת ומוסיפה, ולא מוחקת רשומות קיימות. אפשר להעלות גם את הקובץ הגולמי ולבחור את גיליון Master.</p>
      <input ref={input} type="file" accept=".xlsx,.csv,text/csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }} />
      <button className="btn" disabled={busy} onClick={() => input.current.click()}>{busy && !file ? 'קורא…' : 'בחרו קובץ'}</button>
      {err && <div className="alert error">{err}</div>}
      {file && (
        <div className="import-form">
          <label className="field"><span>גיליון</span>
            <select value={sheet} onChange={e => { setSheet(e.target.value); guess(file.sheets.find(s => s.name === e.target.value)); }}>
              {file.sheets.map(s => <option key={s.name} value={s.name}>{s.name} ({s.count} שורות)</option>)}
            </select>
          </label>
          <div className="seg">
            <span>העמודה המזהה היא:</span>
            <label><input type="radio" checked={keyType === 'id'} onChange={() => setKeyType('id')} /> ת"ז</label>
            <label><input type="radio" checked={keyType === 'name'} onChange={() => setKeyType('name')} /> שם מלא</label>
          </div>
          <label className="field"><span>עמודת {keyType === 'id' ? 'ת"ז' : 'שם'}</span>
            <select value={keyCol} onChange={e => setKeyCol(e.target.value)}><option value="">בחרו…</option>{colOpts}</select>
          </label>
          <label className="field"><span>עמודת מקצוע</span>
            <select value={profCol} onChange={e => setProfCol(e.target.value)}><option value="">בחרו…</option>{colOpts}</select>
          </label>
          {keyType === 'id' && (
            <label className="field"><span>עמודת שם (רשות, לגיבוי התאמה לפי שם)</span>
              <select value={nameCol} onChange={e => setNameCol(e.target.value)}><option value="">ללא</option>{colOpts}</select>
            </label>
          )}
          {sh && keyCol !== '' && profCol !== '' && (
            <div className="table-wrap">
              <table className="tbl"><thead><tr><th>{keyType === 'id' ? 'ת"ז' : 'שם'}</th>{keyType === 'id' && nameCol !== '' && <th>שם</th>}<th>מקצוע</th></tr></thead>
                <tbody>{sh.sample.map((r, i) => <tr key={i}><td>{r[keyCol]}</td>{keyType === 'id' && nameCol !== '' && <td>{r[nameCol]}</td>}<td>{r[profCol]}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <div className="row-wrap">
            <button className="btn primary" disabled={busy || keyCol === '' || profCol === ''} onClick={doImport}>קלוט {sh?.count || ''} שורות</button>
            <button className="btn ghost" onClick={() => setFile(null)}>ביטול</button>
          </div>
        </div>
      )}
    </section>
  );
}

function MissingList({ analysis, knownProfessions, onSaved, notify }) {
  const [vals, setVals] = useState({});
  const list = analysis?.missingProfessions || [];
  if (!analysis) return null;
  async function save(p, i) {
    const profession = (vals[i] || '').trim();
    if (!profession) return;
    try { await api.put('/professions/manual', { id: p.id, name: p.name, profession }); notify(`נשמר: ${p.name}`); setVals(v => ({ ...v, [i]: '' })); onSaved(); }
    catch (e) { notify(e.message); }
  }
  return (
    <section className="panel">
      <div className="panel-h"><h2>נוכחים בלי מקצוע ידוע ({list.length})</h2></div>
      {!list.length ? <div className="ok-line">✓ לכל הנוכחים בקובץ של היום יש מקצוע</div> : (
        <>
          <datalist id="profs">{knownProfessions.map(p => <option key={p} value={p} />)}</datalist>
          <div className="missing">
            {list.map((p, i) => (
              <div className="line" key={(p.id || p.name) + i}>
                <span className="grow"><b>{p.name}</b> <span className="muted small num">{p.id}</span> <span className="muted small">· {p.group}</span></span>
                <input list="profs" placeholder="מקצוע" value={vals[i] || ''} onChange={e => setVals(v => ({ ...v, [i]: e.target.value }))} onKeyDown={e => e.key === 'Enter' && save(p, i)} />
                <button className="btn small" onClick={() => save(p, i)}>שמור</button>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}


// Roles from the master that have no DMAH column yet: map each to an existing column, or create a new one.
function UnmappedRoles({ roles, buckets, state, map, onMapped, notify, refresh }) {
  const [names, setNames] = useState({}); // role key -> new column name being typed (open = creating)
  const [busy, setBusy] = useState(false);
  if (!roles.length) return <div className="ok-line">✓ לכל התפקידים במאסטר יש עמודה בדמ"ח</div>;
  async function create(p) {
    const label = String(names[p.key] ?? p.name).trim().slice(0, 40);
    if (!label) return;
    setBusy(true);
    try {
      const cols = state.settings.customCols || [];
      if ([...state.profCols].some(c => c.label === label)) throw new Error(`כבר יש עמודה בשם "${label}"`);
      const col = { key: 'c' + Date.now().toString(36), label };
      await api.put('/settings/customCols', { value: [...cols, col] });
      await api.put('/settings/professionMap', { value: { ...map, [p.key]: col.key } });
      setNames(n => { const x = { ...n }; delete x[p.key]; return x; });
      await refresh();
      notify(`נוספה עמודה "${label}" בדמ"ח`);
    } catch (e) { notify(e.message); }
    setBusy(false);
  }
  return (
    <div className="unmapped-roles">
      {roles.map(p => (
        <div className="role-line" key={p.key}>
          <b className="role-name">{p.name}</b><span className="muted small">{p.count} חיילים</span>
          {names[p.key] === undefined ? (
            <>
              <select value="" disabled={busy} onChange={e => e.target.value && onMapped(p.key, e.target.value)} aria-label={'שיוך ' + p.name}>
                <option value="">שיוך לעמודה קיימת…</option>
                {buckets.map(b => <option key={b.key} value={b.key}>{b.label}</option>)}
              </select>
              <button className="btn" disabled={busy} onClick={() => setNames(n => ({ ...n, [p.key]: p.name }))}>+ עמודה חדשה</button>
            </>
          ) : (
            <>
              <input value={names[p.key]} onChange={e => setNames(n => ({ ...n, [p.key]: e.target.value }))} onKeyDown={e => e.key === 'Enter' && create(p)} aria-label="שם העמודה החדשה" autoFocus />
              <button className="btn primary" disabled={busy} onClick={() => create(p)}>צור עמודה</button>
              <button className="btn ghost" disabled={busy} onClick={() => setNames(n => { const x = { ...n }; delete x[p.key]; return x; })}>ביטול</button>
            </>
          )}
        </div>
      ))}
      <p className="muted small">עמודה חדשה נוספת בדמ"ח אחרי עמודת מ"כ צמ"ה (ואחרי עמודות שנוספו קודם).</p>
    </div>
  );
}

export default function Professions({ state, analysis, saveSetting, notify, refresh }) {
  const [data, setData] = useState(null);
  const [map, setMap] = useState(state.settings.professionMap);
  const [active, setActive] = useState(null);
  const sensors = useBoardSensors();
  const load = () => api.get('/professions').then(setData).catch(e => notify(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line
  useEffect(() => setMap(state.settings.professionMap), [state.settings.professionMap]);
  const overrides = state.settings.ruleOverrides || { company: {}, hq: {} };
  const ovSig = JSON.stringify(overrides);
  useEffect(() => { if (data) load(); }, [ovSig]); // eslint-disable-line
  const [ruleActive, setRuleActive] = useState(null);
  // move a role (in the rule-placed rows) to another column: saved per row type it appears in
  function moveRuled(entry, target) {
    const next = { company: { ...(overrides.company || {}) }, hq: { ...(overrides.hq || {}) } };
    const tom = tomchalColOf(state.profCols);
    const roleName = entry.key === '_' ? '' : entry.name;
    for (const kind of ['company', 'hq']) {
      if (!entry[kind]) continue;
      const def = kind === 'company' ? companyFixedCol(roleName) : (hqFixedCol(roleName) || tom);
      if (target === def) delete next[kind][entry.key]; else next[kind][entry.key] = target;
    }
    saveSetting('ruleOverrides', next);
  }
  const movedCount = Object.keys(overrides.company || {}).length + Object.keys(overrides.hq || {}).length;

  const buckets = [...state.profCols, { key: 'none', label: 'לא קריטי' }];
  const profs = data?.professions || [];
  const byBucket = useMemo(() => {
    const b = { pool: [] };
    buckets.forEach(x => (b[x.key] = []));
    profs.forEach(p => { const t = map[p.key]; (b[t] && t ? b[t] : b.pool).push(p); });
    return b;
  }, [profs, map, state.profCols]); // eslint-disable-line

  function move(key, target) {
    const next = { ...map };
    next[key] = target === 'pool' ? '' : target;
    setMap(next);
    saveSetting('professionMap', next);
  }
  const options = [{ value: 'pool', label: 'לא ממופה' }, ...buckets.map(b => ({ value: b.key, label: b.label }))];
  const cardEl = (p, where) => <Card key={p.key} id={'card:' + p.key} label={p.name} count={p.count} options={options} current={where} onMove={t => move(p.key, t)} onRemove={where !== 'pool' ? () => move(p.key, 'pool') : undefined} />;

  const collision = args => {
    const hits = pointerWithin({ ...args, droppableContainers: args.droppableContainers.filter(c => !String(c.id).startsWith('card:') && !String(c.id).startsWith('rule:')) });
    return hits.length ? hits : rectIntersection(args);
  };
  const activeP = active ? profs.find(p => 'card:' + p.key === active) : null;
  // roles that a fixed rule already places (קשר: לוחם in the companies, תומכ"ל elsewhere) are not asked about
  const hasTomchal = buckets.some(b => normName(b.label) === 'תומכל');
  const unmapped = profs.filter(p => (!map[p.key] || !buckets.some(b => b.key === map[p.key])) && !(hasTomchal && isSignaller(p.name)) && p.outside !== 0).map(p => ({ ...p, count: p.outside ?? p.count }));
  const [armedDel, setArmedDel] = useState(null);
  async function deleteCol(key) {
    if (armedDel !== key) { setArmedDel(key); setTimeout(() => setArmedDel(a => (a === key ? null : a)), 4000); return; }
    setArmedDel(null);
    try {
      await api.put('/settings/customCols', { value: (state.settings.customCols || []).filter(c => c.key !== key) });
      const next = { ...map }; for (const k in next) if (next[k] === key) next[k] = '';
      await api.put('/settings/professionMap', { value: next });
      await refresh(); notify('העמודה נמחקה');
    } catch (e) { notify(e.message); }
  }

  return (
    <div className="page">
      {unmapped.length > 0 && <section className="panel" id="unmapped-roles">
        <div className="panel-h"><h2>תפקידים ללא עמודה בדמ"ח</h2>{unmapped.length > 0 && <span className="badge warn">{unmapped.length}</span>}</div>
        <p className="muted small">תפקידים של חיילים מחוץ לפלוגות ולאג"ם/חפ"ק/פלס"ם (שם הכללים הקבועים קובעים) שעדיין לא הוחלט איפה לספור אותם. לכל תפקיד בחרו עמודה קיימת (או "לא קריטי"), או צרו עמודה חדשה בדמ"ח.</p>
        {data && <UnmappedRoles roles={unmapped} buckets={buckets} state={state} map={map} onMapped={move} notify={notify} refresh={async () => { await load(); await refresh(); }} />}
      </section>}

      <section className="panel">
        <div className="panel-h"><h2>שיוך תפקידים לעמודות הדמ"ח</h2><span className="muted small">{data ? `${data.count} חיילים במאסטר` : ''}</span></div>
        <div className="alert ok small"><b>כללים קבועים:</b>
          <ul>
            <li><b>פלוגות א'–ד':</b> מ"פ ← מ"פ ומעלה · חובש ← חובש · כל השאר ← לוחם.</li>
            <li><b>אג"ם, חפ"ק מג"ד, פלס"ם:</b> מג"ד, סמג"ד, מ"פ (פלס"ם), ק' אג"ם, מפקד מכלול ← מ"פ ומעלה · חובש/חובשת ← חובש · נהג משא/משא כבד ← נהג משא · רופא, קרפ"ג ← מט"ב · כל השאר ← תומכ"ל.</li>
          </ul>✎ = תפקיד שהוזז ידנית מהעמודה שהכללים קובעים.</div>
        {!data && <div className="loading">טוען…</div>}
        {data && !Object.keys(data.ruled || {}).length && <div className="empty">עדיין אין נתונים. העלו מאסטר בלשונית "מאסטר".</div>}
        {data && Object.keys(data.ruled || {}).length > 0 && (() => {
          const ruleBuckets = [...state.profCols, { key: 'none', label: 'לא קריטי' }];
          const all = Object.entries(data.ruled).flatMap(([col, list]) => list.map(e => ({ ...e, col })));
          const activeE = ruleActive ? all.find(e => 'rule:' + e.col + ':' + e.key === ruleActive) : null;
          const opts = ruleBuckets.map(b => ({ value: b.key, label: b.label }));
          return (
            <DndContext sensors={sensors} collisionDetection={collision} onDragStart={e => setRuleActive(String(e.active.id))} onDragCancel={() => setRuleActive(null)}
              onDragEnd={({ active: act, over }) => {
                setRuleActive(null); if (!over) return;
                const e = all.find(x => 'rule:' + x.col + ':' + x.key === String(act.id));
                const t = String(over.id).replace('rbucket:', '');
                if (e && t !== e.col) moveRuled(e, t);
              }}>
              <p className="muted small">אפשר לגרור תפקיד לעמודה אחרת (או לבחור מהרשימה שעל הכרטיס). השינוי חל מיד על הדמ"ח, ועל הדוח של היום שכבר הופק.{movedCount > 0 && <> · <button className="btn link" onClick={() => saveSetting('ruleOverrides', { company: {}, hq: {} })}>החזר הכול לכללים ({movedCount})</button></>}</p>
              <div className="buckets">
                {ruleBuckets.map(c => {
                  const list = data.ruled[c.key] || [];
                  const tot = list.reduce((n, e) => n + e.company + e.hq, 0);
                  return (
                    <div className={'bucket' + (c.key === 'none' ? ' none' : '')} key={c.key}>
                      <div className="bucket-h">{c.key !== 'none' && !c.custom && <span className="col-letter">{c.key}</span>}{c.label} {tot > 0 && <span className="badge">{tot}</span>}</div>
                      <Zone id={'rbucket:' + c.key} empty="—">
                        {list.map(e => (
                          <Card key={e.key} id={'rule:' + c.key + ':' + e.key} label={(e.moved.company || e.moved.hq ? '✎ ' : '') + e.name} count={e.company + e.hq}
                            options={opts} current={c.key} onMove={t => t !== c.key && moveRuled({ ...e, col: c.key }, t)} />
                        ))}
                      </Zone>
                    </div>
                  );
                })}
              </div>
              <DragOverlay>{activeE ? <CardGhost label={activeE.name} count={activeE.company + activeE.hq} /> : null}</DragOverlay>
            </DndContext>
          );
        })()}
        <p className="muted small">המספרים הם מתוך כל המאסטר. בדוח היומי נספרים רק הנוכחים.</p>
      </section>

      {profs.length > 0 && (
      <section className="panel">
        <div className="panel-h"><h2>מיפוי ידני לחיילים מחוץ לפלוגות ולמפקדה</h2></div>
        <p className="muted small">חיילים שלא שייכים לפלוגות א'–ד' או לאג"ם/חפ"ק/פלס"ם (למשל מסופחים). גררו כל תפקיד לעמודה שלו, או ל"לא קריטי". חייל נספר בעמודה אחת לכל היותר.</p>
          <DndContext sensors={sensors} collisionDetection={collision} onDragStart={e => setActive(String(e.active.id))} onDragCancel={() => setActive(null)}
            onDragEnd={({ active: a, over }) => { setActive(null); if (!over) return; const key = String(a.id).slice(5); const t = String(over.id).replace('bucket:', ''); const cur = map[key] || 'pool'; if (t !== cur) move(key, t); }}>
            <h3>לא ממופים</h3>
            <Zone id="bucket:pool" className="pool" empty="כל המקצועות מופו ✓">{byBucket.pool.map(p => cardEl(p, 'pool'))}</Zone>
            <div className="buckets">
              {buckets.map(b => (
                <div className={'bucket' + (b.key === 'none' ? ' none' : '')} key={b.key}>
                  <div className="bucket-h">{b.key !== 'none' && !b.custom && <span className="col-letter">{b.key}</span>}{b.label}{b.custom && <button className={'icon-btn' + (armedDel === b.key ? ' armed' : '')} onClick={() => deleteCol(b.key)} aria-label="מחק עמודה">{armedDel === b.key ? 'למחוק? לחצו שוב' : '🗑'}</button>}</div>
                  <Zone id={'bucket:' + b.key} empty="—">{(byBucket[b.key] || []).map(p => cardEl(p, b.key))}</Zone>
                </div>
              ))}
            </div>
            <DragOverlay>{activeP ? <CardGhost label={activeP.name} count={activeP.count} /> : null}</DragOverlay>
          </DndContext>
      </section>
      )}

      <MissingList analysis={analysis} knownProfessions={profs.map(p => p.name)} notify={notify} onSaved={async () => { await load(); await refresh(); }} />
    </div>
  );
}
