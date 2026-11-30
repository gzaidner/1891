import React, { useEffect, useMemo, useState } from 'react';
import { DndContext, DragOverlay, pointerWithin, rectIntersection, closestCenter } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Card, CardGhost, Zone, useBoardSensors } from './dnd.jsx';
import { api } from './api.js';
import { isCombatRow } from './core/logic.js';

const newId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function SortableRow({ row, children, onChange, onDelete, armed }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: 'sort:' + row.id });
  const [name, setName] = useState(row.name);
  useEffect(() => setName(row.name), [row.name]);
  const commit = () => { const n = name.trim(); if (n && n !== row.name) onChange({ ...row, name: n }); else setName(row.name); };
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 };
  return (
    <div ref={setNodeRef} style={style} className="report-row">
      <div className="rr-head">
        <span ref={setActivatorNodeRef} className="handle" {...listeners} {...attributes} aria-label="גרור לשינוי סדר">⠿</span>
        <input className="rr-name" value={name} onChange={e => setName(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && e.target.blur()} aria-label="שם השורה" />
        <label className="chk" title='כלול בסה"כ גדוד'>
          <input type="checkbox" checked={row.includeInTotal !== false} onChange={e => onChange({ ...row, includeInTotal: e.target.checked })} />
          <span>בסה"כ</span>
        </label>
        <label className="chk" title='כל החיילים בשורה נספרים כלוחמים, חוץ מחובש ומ"פ ומעלה'>
          <input type="checkbox" checked={isCombatRow(row)} onChange={e => onChange({ ...row, allCombat: e.target.checked })} />
          <span>כולם לוחמים</span>
        </label>
        <button className={'icon-btn' + (armed ? ' armed' : '')} onClick={onDelete} aria-label="מחק שורה">{armed ? 'למחוק? לחצו שוב' : '🗑'}</button>
      </div>
      {children}
    </div>
  );
}

export default function RowsMapping({ state, analysis, saveSetting, notify, refresh }) {
  const { settings, ATTACHED } = state;
  const [rows, setRows] = useState(settings.rows);
  const [ignored, setIgnored] = useState(settings.ignored || []);
  const [active, setActive] = useState(null);
  const sensors = useBoardSensors();

  useEffect(() => { setRows(settings.rows); setIgnored(settings.ignored || []); }, [settings.rows, settings.ignored]);

  // all cards: values from the current file + values already configured + the fixed "attached" card
  const cards = useMemo(() => {
    const m = new Map();
    (analysis?.groupCards || []).forEach(g => m.set(g.key, g));
    const ensure = k => { if (!m.has(k)) m.set(k, { key: k, label: k === ATTACHED ? 'מסופחים ("-" בשיבוץ)' : k, count: 0, absentFromFile: k !== ATTACHED }); };
    ensure(ATTACHED);
    rows.forEach(r => r.sources.forEach(ensure));
    ignored.forEach(ensure);
    return m;
  }, [analysis, rows, ignored, ATTACHED]);

  const assigned = new Set(rows.flatMap(r => r.sources));
  const pool = [...cards.values()].filter(c => !assigned.has(c.key) && !ignored.includes(c.key));

  function persist(nextRows, nextIgnored) {
    setRows(nextRows);
    if (nextIgnored) setIgnored(nextIgnored);
    saveSetting('rows', nextRows);
    if (nextIgnored) saveSetting('ignored', nextIgnored);
  }

  function moveCard(key, target) {
    let nextRows = rows.map(r => ({ ...r, sources: r.sources.filter(k => k !== key) }));
    let nextIgnored = ignored.filter(k => k !== key);
    if (target === 'ignore') nextIgnored.push(key);
    else if (target.startsWith('row:')) {
      const id = target.slice(4);
      nextRows = nextRows.map(r => (r.id === id ? { ...r, sources: [...r.sources, key] } : r));
    }
    persist(nextRows, nextIgnored);
  }

  const collision = args => {
    if (String(args.active.id).startsWith('sort:')) {
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(c => String(c.id).startsWith('sort:')) });
    }
    const containers = args.droppableContainers.filter(c => !String(c.id).startsWith('card:'));
    const hits = pointerWithin({ ...args, droppableContainers: containers });
    // prefer the inner drop zone over the whole sortable row
    const zone = hits.find(h => !String(h.id).startsWith('sort:'));
    if (zone) return [zone];
    if (hits.length) return hits;
    return rectIntersection({ ...args, droppableContainers: containers });
  };

  function onDragEnd({ active: a, over }) {
    setActive(null);
    if (!over) return;
    const aid = String(a.id), oid = String(over.id);
    if (aid.startsWith('sort:')) {
      if (!oid.startsWith('sort:') || aid === oid) return;
      const from = rows.findIndex(r => 'sort:' + r.id === aid);
      const to = rows.findIndex(r => 'sort:' + r.id === oid);
      persist(arrayMove(rows, from, to));
      return;
    }
    const key = aid.slice(5);
    let target = oid;
    if (oid.startsWith('sort:')) target = 'row:' + oid.slice(5);
    const current = ignored.includes(key) ? 'ignore' : (rows.find(r => r.sources.includes(key)) ? 'row:' + rows.find(r => r.sources.includes(key)).id : 'pool');
    if (current !== target) moveCard(key, target);
  }

  const moveOptions = [{ value: 'pool', label: 'לא משויך' }, ...rows.map(r => ({ value: 'row:' + r.id, label: r.name })), { value: 'ignore', label: 'התעלם' }];
  const cardEl = (key, where) => {
    const c = cards.get(key);
    return (
      <Card key={key} id={'card:' + key} label={c.label} count={c.count} muted={c.absentFromFile}
        options={moveOptions} current={where} onMove={t => moveCard(key, t)}
        onRemove={where !== 'pool' ? () => moveCard(key, 'pool') : undefined} />
    );
  };

  const [armed, setArmed] = useState(null); // two-tap confirmation
  const arm = key => { setArmed(key); setTimeout(() => setArmed(a => (a === key ? null : a)), 4000); };
  async function reset() {
    if (armed !== 'reset') return arm('reset');
    setArmed(null);
    try { await api.post('/settings/reset-rows'); await refresh(); notify('אופס לברירת מחדל'); }
    catch (e) { notify(e.message); }
  }

  const activeKey = active && active.startsWith('card:') ? active.slice(5) : null;

  return (
    <div className="page">
      <section className="panel">
        <div className="panel-h"><h2>הגדרת שורות הדמ"ח</h2></div>
        <p className="muted small">
          גררו כל ערך מעמודת "פלוגה במאסטר" לשורת הדוח שלו (בנייד: לחיצה ארוכה וגרירה, או בחירה מהתפריט שעל הכרטיס).
          אפשר לשייך כמה ערכים לאותה שורה. סדר השורות כאן הוא הסדר בדוח ובשבצ"ק. הכול נשמר אוטומטית.
          {!analysis && ' כדי לראות את הערכים מהקובץ, העלו קודם קובץ גולמי.'}
        </p>
      </section>

      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={e => setActive(String(e.active.id))} onDragCancel={() => setActive(null)} onDragEnd={onDragEnd}>
        <div className="board">
          <div className="board-side">
            <h3>ערכים מהקובץ <span className="muted small">({pool.length} לא משויכים)</span></h3>
            <Zone id="pool" className="pool" empty="כל הערכים שויכו ✓">
              {pool.map(c => cardEl(c.key, 'pool'))}
            </Zone>
            <h3>התעלם <span className="muted small">(לא נספר בדמ"ח)</span></h3>
            <Zone id="ignore" className="ignore" empty="גררו לכאן ערכים שלא נכנסים לדמ״ח">
              {ignored.map(k => cardEl(k, 'ignore'))}
            </Zone>
            <p className="muted small">כרטיס אפור = ערך שמוגדר אבל לא מופיע בקובץ של היום.</p>
          </div>

          <div className="board-main">
            <h3>שורות הדוח</h3>
            <SortableContext items={rows.map(r => 'sort:' + r.id)} strategy={verticalListSortingStrategy}>
              {rows.map(r => (
                <SortableRow key={r.id} row={r}
                  onChange={nr => persist(rows.map(x => (x.id === r.id ? nr : x)))}
                  armed={armed === 'del:' + r.id}
                  onDelete={() => { if (armed !== 'del:' + r.id) return arm('del:' + r.id); setArmed(null); persist(rows.filter(x => x.id !== r.id)); }}>
                  <Zone id={'row:' + r.id} className="row-zone" empty="גררו לכאן ערכים">
                    {r.sources.map(k => cardEl(k, 'row:' + r.id))}
                  </Zone>
                </SortableRow>
              ))}
            </SortableContext>
            <div className="report-row fixed">
              <div className="rr-head"><span className="handle off">🔒</span><b>סה"כ {settings.constants.dmah.battalion}</b><span className="muted small">מחושב אוטומטית מהשורות המסומנות "בסה"כ"</span></div>
            </div>
            <div className="row-wrap">
              <button className="btn" onClick={() => persist([...rows, { id: newId(), name: 'שורה חדשה', sources: [], includeInTotal: true }])}>+ הוסף שורה</button>
              <button className={'btn ghost' + (armed === 'reset' ? ' danger' : '')} onClick={reset}>{armed === 'reset' ? 'לחצו שוב לאישור האיפוס' : 'אפס להגדרות ברירת מחדל'}</button>
            </div>
          </div>
        </div>
        <DragOverlay>{activeKey && cards.get(activeKey) ? <CardGhost label={cards.get(activeKey).label} count={cards.get(activeKey).count} /> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}
