// m1.html: מחלקה 1 plans its own tasks (after the site's usual sign-in, see standalone.jsx). Everything it reads and
// writes is one record, m1_plan/main.
// The record carries the people, who is on base (from the שבצק), the split of tasks and מחלקה 1's slots; the full
// לוח שיבוצים fills it and picks up the slots, so both boards stay in step.
import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { getFs } from './fb.js';
import './my.css';
import './m1.css';

/* global __BUILD__ */
document.documentElement.dir = 'rtl';
document.documentElement.lang = 'he';

const tok = 'main';
const clone = v => JSON.parse(JSON.stringify(v));
let data = null;
const subs = { board: new Set(), cfg: new Set(), sol: new Set() };
const meta = { fromCache: false, hasPendingWrites: false };
const parse = s => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };
const boardSnap = () => ({ id: 'main', exists: true, metadata: meta, data: () => ({ people: data.people || [], slots: parse(data.slotsJson), vac: {} }) });
const cfgSnap = () => ({ id: 'main', exists: !!data.sz, metadata: meta, data: () => (data.sz ? { start: data.sz.start, end: data.sz.end } : undefined) });
const solSnap = () => {
  const docs = ((data.sz && data.sz.list) || []).map((x, i) => ({ id: 's' + i, exists: true, metadata: meta, data: () => x }));
  return { docs, size: docs.length, empty: !docs.length, metadata: meta, docChanges: () => [] };
};
const fire = () => { subs.board.forEach(f => f(boardSnap())); subs.cfg.forEach(f => f(cfgSnap())); subs.sol.forEach(f => f(solSnap())); };
const on = (set, now) => (ok) => { set.add(ok); if (data) ok(now()); return () => set.delete(ok); };

function writeSlots(d) {
  const all = clone(d).slots || {}, split = data.split || {}, o = {};
  Object.keys(all).filter(k => split[k.split('_')[1]] === 1).sort().forEach(k => { o[k] = all[k]; });
  return setDoc(doc(getFs(), 'm1_plan', tok), { slotsJson: JSON.stringify(o), updated: Date.now() }, { merge: true })
    .catch(e => { throw { code: e && e.code === 'permission-denied' ? 'invalid_argument' : 'unavailable', message: String(e && e.message) }; });
}
const boardDb = Object.freeze({
  doc: () => ({ id: 'main', path: 'roster/main', get: async () => boardSnap(), set: writeSlots, update: writeSlots, delete: async () => {}, onSnapshot: on(subs.board, boardSnap) }),
  collection: () => { throw new TypeError('not available'); },
});
const szDb = Object.freeze({
  doc: () => ({ id: 'main', path: 'config/main', get: async () => cfgSnap(), onSnapshot: on(subs.cfg, cfgSnap) }),
  collection: () => ({ onSnapshot: on(subs.sol, solSnap), get: async () => solSnap() }),
});
// called by standalone.jsx on this page, after its own bridge: the board in the frame then talks only to m1_plan/main
export function installM1() {
  window.__claudeUse = async (name, ns) => (name === 'db' ? (ns === 'board' ? boardDb : ns === 'sz' ? szDb : null) : null);
  window.__m1Split = () => (data && data.split) || null;
  window.__m1Units = () => (data && data.units) || {};
  window.__m1Attached = () => (data && data.attached) || {};
}

export function M1() {
  const [st, setSt] = useState(tok ? 'loading' : 'bad');
  const [split, setSplit] = useState('');
  useEffect(() => {
    if (!tok || !getFs()) return;
    return onSnapshot(doc(getFs(), 'm1_plan', tok), s => {
      if (!s.exists()) { setSt('missing'); return; }
      data = s.data(); setSt('ok'); setSplit(JSON.stringify([data.split || {}, data.units || {}, data.attached || {}])); fire();
    }, () => setSt('bad'));
  }, []);
  if (st !== 'ok') return (
    <div className="my"><header><span className="logo">1891</span><h1>לוח שיבוצים – מחלקה 1</h1></header>
      <div className="card">{st === 'loading' ? 'טוען…' : st === 'missing' ? <p className="err">עוד לא הוקצו משימות למחלקה 1. פנו לגיא זיידנר.</p>
        : <p className="err">אין גישה ללוח כרגע. פנו לגיא זיידנר.</p>}</div></div>);
  const n = Object.values(JSON.parse(split)[0]).filter(v => v === 1).length;
  return (
    <div className="m1">
      <header className="m1-top"><span className="logo">1891</span><b>לוח שיבוצים – מחלקה 1</b>
        <span className="m1-note">{n ? 'השינויים נשמרים ומופיעים גם בלוח המלא' : 'עוד לא הוקצו משימות למחלקה 1'}</span></header>
      <iframe key={split} className="m1-frame" title="לוח שיבוצים – מחלקה 1" src={'./pages/board.html?mode=m1&v=' + __BUILD__} />
    </div>
  );
}
