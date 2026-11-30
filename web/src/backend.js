// In-browser "backend": parses and generates in the browser, keeps shared state in the
// artifact's shared store (claude db capability). Falls back to this browser only when the
// shared store is unavailable (signed out / preview).
import * as L from './core/logic.js';
import * as X from './core/excel.js';
import { loadWorkbook } from './core/csv.js';
import { db as fbDb, configured as fbConfigured } from './fb.js';

let db = null;
let downloads = null;
let mode = 'loading'; // 'shared' | 'local'
const cache = { config: {}, profs: {}, pn: {}, days: {}, dayData: {}, masterMeta: {}, master: [] };
let masterIdx = null;
// store snapshots are frozen; keep mutable copies in the cache
const plain = v => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));
const listeners = new Set();
const emit = () => listeners.forEach(fn => { try { fn(); } catch { /* ignore */ } });
let emitTimer = null;
const emitSoon = () => { clearTimeout(emitTimer); emitTimer = setTimeout(emit, 150); };

// ---------- storage primitives ----------
const LS = 'hr1891:';
function lsGet(k, d) { try { const v = localStorage.getItem(LS + k); return v ? JSON.parse(v) : d; } catch { return d; } }
function lsSet(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* ignore */ } }

// View-only viewers (or anyone the db refuses writes to) still read the shared master, settings
// and mappings; what they upload stays in this browser tab (overlay) and never reaches others.
let readOnly = false;
const overlay = new Map();
const goReadOnly = () => { if (!readOnly) { readOnly = true; emitSoon(); } };

const queues = new Map();
function writeDoc(path, data) {
  if (mode !== 'shared') { lsSet(path, data); return Promise.resolve(); }
  if (readOnly) { overlay.set(path, data); return Promise.resolve(); }
  const prev = queues.get(path) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => db.doc(path).set(data));
  queues.set(path, next);
  return next.catch(e => {
    const code = e && e.code;
    console.warn('write failed', path, code, e && e.message);
    // a write below the viewer's level is refused (as invalid_argument): keep working read-only
    if (code === 'permission_denied' || code === 'not_granted' || (code === 'invalid_argument' && JSON.stringify(data).length < 200000)) {
      goReadOnly(); overlay.set(path, data); return;
    }
    if (code === 'quota_exceeded' || code === 'invalid_argument') throw new Error('השמירה נכשלה: הנתונים גדולים מדי.');
    throw new Error('השמירה נכשלה. בדקו חיבור ונסו שוב.');
  });
}
function deleteDoc(path) {
  if (mode === 'shared' && readOnly) { overlay.delete(path); return Promise.resolve(); }
  if (mode !== 'shared') { try { localStorage.removeItem(LS + path); } catch { /* */ } return Promise.resolve(); }
  return db.doc(path).delete();
}

async function getDb() { return fbConfigured ? fbDb : null; }

export async function init() {
  db = await getDb();
  downloads = null;
  if (db) {
    mode = 'shared';
    const first = [];
    const sub = (path, key) => first.push(new Promise(resolve => {
      const t = setTimeout(resolve, 10000);
      db.doc(path).onSnapshot(s => { if (overlay.has(path)) { clearTimeout(t); resolve(); return; } cache[key] = s.exists ? (plain(s.data()) || {}) : {}; clearTimeout(t); resolve(); emitSoon(); },
        () => { clearTimeout(t); resolve(); });
    }));
    sub('config/main', 'config');
    sub('profs/table', 'profs');
    sub('people/pn', 'pn');
    first.push(new Promise(resolve => {
      const t = setTimeout(resolve, 10000);
      db.doc('master/meta').onSnapshot(async s => {
        if (overlay.has('master/meta')) { clearTimeout(t); resolve(); return; }
        const meta = s.exists ? (plain(s.data()) || {}) : {};
        if (meta.version !== cache.masterMeta.version) await loadMasterChunks(meta);
        cache.masterMeta = meta;
        clearTimeout(t); resolve(); emitSoon();
      }, () => { clearTimeout(t); resolve(); });
    }));
    first.push(new Promise(resolve => {
      const t = setTimeout(resolve, 10000);
      db.collection('days').onSnapshot(s => {
        const days = {};
        s.docs.forEach(d => { days[d.id] = plain(d.data()); });
        for (const [k, v] of overlay) if (k.startsWith('days/')) days[k.slice(5)] = v;
        cache.days = days;
        clearTimeout(t); resolve(); emitSoon();
      }, () => { clearTimeout(t); resolve(); });
    }));
    await Promise.all(first);
  } else {
    mode = 'local';
    cache.config = lsGet('config/main', {});
    cache.profs = lsGet('profs/table', {});
    cache.pn = lsGet('people/pn', {});
    cache.masterMeta = lsGet('master/meta', {});
    await loadMasterChunks(cache.masterMeta);
    cache.days = lsGet('days', {});
  }
  return mode;
}
// master is stored in chunks (each document is capped at 256 KiB)
const MASTER_CHUNK = 250;
const MFIELDS = ['id', 'pn', 'name', 'company', 'dept', 'prof', 'unit'];
async function loadMasterChunks(meta) {
  const out = [];
  for (let i = 0; i < (meta.chunks || 0); i++) {
    let d = null;
    if (mode === 'shared' && overlay.has('master/c' + i)) d = overlay.get('master/c' + i);
    else if (mode === 'shared') { const s = await db.doc('master/c' + i).get(); d = s.exists ? plain(s.data()) : null; }
    else d = lsGet('master/c' + i, null);
    (d?.rows || []).forEach(a => out.push(Object.fromEntries(MFIELDS.map((f, j) => [f, a[j] || '']))));
  }
  cache.master = out;
  masterIdx = L.buildMasterIndex(out);
}
async function saveMaster(list, fileName) {
  const chunks = Math.ceil(list.length / MASTER_CHUNK);
  for (let i = 0; i < chunks; i++) {
    await writeDoc('master/c' + i, { rows: list.slice(i * MASTER_CHUNK, (i + 1) * MASTER_CHUNK).map(r => MFIELDS.map(f => r[f] || '')) });
  }
  const old = cache.masterMeta.chunks || 0;
  for (let i = chunks; i < old; i++) await deleteDoc('master/c' + i).catch(() => {});
  const meta = { fileName, uploadedAt: new Date().toISOString(), count: list.length, chunks, version: Date.now() };
  cache.master = list; masterIdx = L.buildMasterIndex(list); cache.masterMeta = meta;
  await writeDoc('master/meta', meta);
}

export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const storageMode = () => (mode === 'shared' && readOnly ? 'readonly' : mode);

// day payload (rows, manual, snapshot) lives in dayrows/<date>; subscribe to the open day only
let daySub = null, daySubDate = null;
async function loadDayData(date) {
  if (cache.dayData[date]) return cache.dayData[date];
  if (mode !== 'shared') { cache.dayData[date] = lsGet('dayrows/' + date, null); return cache.dayData[date]; }
  if (overlay.has('dayrows/' + date)) { cache.dayData[date] = overlay.get('dayrows/' + date); return cache.dayData[date]; }
  const s = await db.doc('dayrows/' + date).get();
  cache.dayData[date] = s.exists ? plain(s.data()) : null;
  if (daySubDate !== date) {
    if (daySub) daySub();
    daySubDate = date;
    daySub = db.doc('dayrows/' + date).onSnapshot(sn => {
      if (overlay.has('dayrows/' + date)) return;
      const before = JSON.stringify(cache.dayData[date]);
      cache.dayData[date] = sn.exists ? plain(sn.data()) : null;
      if (JSON.stringify(cache.dayData[date]) !== before) emitSoon();
    }, () => {});
  }
  return cache.dayData[date];
}
async function saveDayData(date, data) {
  cache.dayData[date] = data;
  await writeDoc('dayrows/' + date, data);
}
async function saveDayMeta(date, meta) {
  cache.days = { ...cache.days, [date]: meta };
  if (mode === 'shared') await writeDoc('days/' + date, meta);
  else lsSet('days', cache.days);
}

// compact row storage
const ROW_FIELDS = ['line', 'name', 'id', 'status', 'assign', 'control', 'company', 'pn'];
const packRows = rows => rows.map(r => ROW_FIELDS.map(f => r[f] ?? ''));
const unpackRows = rows => (rows || []).map(a => Object.fromEntries(ROW_FIELDS.map((f, i) => [f, a[i]])));

// ---------- settings ----------
function settings() {
  const c = cache.config || {};
  return {
    rows: c.rows || L.defaultRows(),
    ignored: c.ignored || [],
    statusClass: { ...L.DEFAULT_STATUS_CLASS, ...(c.statusClass || {}) },
    professionMap: { ...L.DEFAULT_PROFESSION_MAP, ...(c.professionMap || {}) },
    constants: deepMerge(L.DEFAULT_CONSTANTS, c.constants || {}),
    rowsAutoMapped: !!c.rowsAutoMapped,
    // תומכ"ל is there from the start (HQ rule); it can still be deleted in the professions tab
    customCols: withTomchal(c.customCols || []),
    ruleOverrides: c.ruleOverrides || { company: {}, hq: {} },
  };
}
// Guy 2026-11-30: the DMAH always has a תומכ"ל column right after מ"כ צמ"ה
function withTomchal(cols) {
  const rest = cols.filter(c => L.normName(c.label) !== 'תומכל');
  return [cols.find(c => L.normName(c.label) === 'תומכל') || { key: 'cTOMCHAL', label: 'תומכ"ל' }, ...rest];
}
function deepMerge(a, b) {
  const out = JSON.parse(JSON.stringify(a));
  for (const k in b || {}) out[k] = typeof b[k] === 'object' && b[k] && !Array.isArray(b[k]) ? { ...out[k], ...b[k] } : b[k];
  return out;
}
async function setConfig(patch) {
  const next = { ...(cache.config || {}), ...patch };
  if (!next.rows) next.rows = settings().rows; // persist the generated default ids
  cache.config = next;
  await writeDoc('config/main', next);
}

// once a master is uploaded it is the only source: older imported profession tables and
// personal numbers read from the raw file's own Master sheet are ignored (manual entries stay)
const hasMaster = () => !!(masterIdx && masterIdx.size);
function profRows() {
  const out = [];
  for (const [k, v] of Object.entries((cache.profs && cache.profs.entries) || {})) {
    if (hasMaster() && !v.m) continue;
    const type = k.startsWith('i:') ? 'id' : 'name';
    out.push({ key_type: type, key: k.slice(2), display_name: v.n || null, profession: v.p });
  }
  return out;
}
const pnMap = () => (hasMaster() ? new Map() : new Map(Object.entries((cache.pn && cache.pn.map) || {})));

const todayIL = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

async function analysisFor(date) {
  const d = await loadDayData(date);
  const meta = cache.days[date];
  if (!d || !meta) return null;
  const a = L.analyze({ rows: unpackRows(d.rows), meta: d.meta || {} }, settings(), profRows(), d.manual || {}, pnMap(), masterIdx);
  a.day = { date, rawName: meta.rawName, uploadedAt: meta.uploadedAt, generatedAt: meta.generatedAt, manual: d.manual || {} };
  return a;
}

// ---------- professions import (file kept in memory only) ----------
const pending = new Map();
function cellText(cell) { const v = L.cellValue(cell); return v === null || v === undefined ? '' : String(v).trim(); }

// ---------- API with the same shape the UI used against the server ----------
function route(path) { return path.split('/').filter(Boolean); }
const notFound = msg => { const e = new Error(msg || 'לא נמצא'); e.status = 404; return e; };

async function handleGet(path) {
  const p = route(path);
  if (p[0] === 'state') {
    const days = Object.entries(cache.days || {}).map(([date, m]) => ({ date, rawName: m.rawName, uploadedAt: m.uploadedAt, generatedAt: m.generatedAt }))
      .sort((a, b) => b.date.localeCompare(a.date));
    return { settings: settings(), today: todayIL(), days, statusClasses: L.STATUS_CLASSES, profCols: L.profColsOf(settings()), ATTACHED: L.ATTACHED, storage: mode === 'shared' && readOnly ? 'readonly' : mode, canDownload: !!downloads };
  }
  if (p[0] === 'days' && p[2] === 'analysis') {
    const a = await analysisFor(p[1]);
    if (!a) throw notFound('אין קובץ גולמי לתאריך זה');
    return a;
  }
  if (p[0] === 'master') {
    return { meta: cache.masterMeta || {}, sample: cache.master.slice(0, 5), companies: [...new Set(cache.master.map(m => m.company).filter(Boolean))] };
  }
  if (p[0] === 'professions') {
    // Guy 2026-11-30: roles in company rows (א'-ד') and HQ rows (אג"ם/חפ"ק/פלס"ם) are placed by fixed rules;
    // only roles of soldiers outside those rows (e.g. attached) are mapped by hand here
    const st = settings(), rowsCfg = st.rows;
    const tomchal = L.tomchalColOf(L.profColsOf(st));
    const byKey = new Map(); // spellings that differ only in quotes/spaces are one role
    const ruled = {}; // column -> role -> { name, company, hq }
    const add = (name, outside) => { const key = L.profKey(name); if (!key) return; const e = byKey.get(key) || { name: name.trim(), key, count: 0, outside: 0 }; e.count++; if (outside) e.outside++; byKey.set(key, e); };
    for (const r of profRows()) add(r.profession, true);
    const ov = st.ruleOverrides || {};
    for (const m of cache.master) {
      const rc = rowsCfg.find(r => (r.sources || []).includes(m.company));
      const prof = m.prof || '';
      const kind = L.isCombatRow(rc) ? 'company' : L.isHqRow(rc) ? 'hq' : null;
      if (!kind) { if (prof && rc) add(prof, true); continue; } // soldiers whose company has no DMAH row are not counted anyway
      const rk = L.ruleRoleKey(prof);
      const o = (ov[kind] || {})[rk];
      const col = o && (o === 'none' || L.profColsOf(st).some(c => c.key === o)) ? o
        : kind === 'company' ? L.companyFixedCol(prof) : (L.hqFixedCol(prof) || tomchal);
      if (!col) { if (prof) add(prof, true); continue; }
      const bucket = (ruled[col] = ruled[col] || {});
      const e = bucket[rk] || (bucket[rk] = { key: rk, name: prof.trim() || 'ללא תפקיד', company: 0, hq: 0, moved: { company: false, hq: false } });
      e[kind]++;
      if (o) e.moved[kind] = true;
    }
    const ruledOut = Object.fromEntries(Object.entries(ruled).map(([c, m]) => [c, Object.values(m).sort((x, y) => (y.company + y.hq) - (x.company + x.hq))]));
    return { count: cache.master.length, ruled: ruledOut, professions: [...byKey.values()].filter(e => e.outside > 0).map(e => ({ ...e, count: e.outside })).sort((a, b) => b.count - a.count) };
  }
  throw notFound();
}

async function handlePut(path, body) {
  const p = route(path);
  if (p[0] === 'settings') {
    const key = p[1];
    let v = body?.value;
    if (key === 'rows') {
      const seen = new Set();
      v = v.map(r => ({ ...r, sources: (r.sources || []).filter(k => !seen.has(k) && seen.add(k)), name: String(r.name || '').slice(0, 80), includeInTotal: r.includeInTotal !== false }));
    }
    await setConfig({ [key]: v });
    return { settings: settings() };
  }
  if (p[0] === 'days' && p[2] === 'manual') {
    const date = p[1];
    const d = await loadDayData(date);
    if (!d) throw notFound('אין קובץ לתאריך זה');
    const clean = {};
    for (const [id, v] of Object.entries(body || {})) clean[id] = { T: Math.max(0, parseInt(v.T, 10) || 0), V: Math.max(0, parseInt(v.V, 10) || 0), note: String(v.note || '').slice(0, 500) };
    if (JSON.stringify(clean) !== JSON.stringify(d.manual || {})) {
      await saveDayData(date, { ...d, manual: clean, snapshot: null });
      if (cache.days[date]?.generatedAt) await saveDayMeta(date, { ...cache.days[date], generatedAt: null });
    }
    return analysisFor(date);
  }
  if (p[0] === 'professions' && p[1] === 'manual') {
    const prof = String(body?.profession || '').trim();
    if (!prof) throw new Error('חסר מקצוע');
    const nid = L.normId(body.id);
    const key = nid ? 'i:' + nid : 'n:' + L.normName(body.name);
    const entries = { ...((cache.profs && cache.profs.entries) || {}) };
    entries[key] = { p: prof, n: body.name || null, m: 1 };
    cache.profs = { entries };
    await writeDoc('profs/table', cache.profs);
    return { ok: true };
  }
  throw notFound();
}

async function handlePost(path, body) {
  const p = route(path);
  if (p[0] === 'days' && p[2] === 'generate') {
    const date = p[1];
    const a = await analysisFor(date);
    if (!a) throw notFound('אין קובץ לתאריך זה');
    if (a.blockers.length) throw new Error(a.blockers[0].text);
    const d = await loadDayData(date);
    const snapshot = { dmah: a.dmah, total: a.total, shabatzak: a.shabatzak, constants: settings().constants, profCols: a.profCols };
    await saveDayData(date, { ...d, snapshot });
    await saveDayMeta(date, { ...cache.days[date], generatedAt: new Date().toISOString() });
    return analysisFor(date);
  }
  if (p[0] === 'settings' && p[1] === 'reset-rows') {
    const rows = L.defaultRows();
    const latest = Object.keys(cache.days || {}).sort().pop();
    if (latest) {
      const d = await loadDayData(latest);
      if (d) L.autoMapRows(rows, [...new Set(L.enrichRows(unpackRows(d.rows), masterIdx).map(L.groupKeyOf))]);
    }
    await setConfig({ rows, ignored: [] });
    return { settings: settings() };
  }
  if (p[0] === 'master' && p[1] === 'import') {
    const { fileId, sheet, cols, fileName } = body || {};
    const f = pending.get(fileId);
    if (!f) throw new Error('הקובץ פג תוקף, יש להעלות שוב');
    const s = f.find(x => x.name === sheet);
    if (!s) throw new Error('גיליון לא נמצא');
    const g = (row, c) => (c === '' || c === null || c === undefined ? '' : String(row[c] ?? '').trim());
    const list = [];
    for (const row of s.rows) {
      const idRaw = g(row, cols.id);
      const name = g(row, cols.name) || [g(row, cols.first), g(row, cols.last)].filter(Boolean).join(' ');
      if (!idRaw && !name) continue;
      list.push({
        id: L.normId(/^\d+(\.0+)?$/.test(idRaw) ? Number(idRaw) : idRaw),
        pn: g(row, cols.pn).replace(/\.0+$/, ''),
        name: name.replace(/\s+/g, ' '),
        company: g(row, cols.company), dept: g(row, cols.dept), prof: g(row, cols.prof), unit: g(row, cols.unit),
      });
    }
    if (!list.length) throw new Error('לא נמצאו שורות עם שם');
    await saveMaster(list, fileName || '');
    pending.delete(fileId);
    return { count: list.length };
  }
  if (p[0] === 'professions' && p[1] === 'import') {
    const { fileId, sheet, keyCol, keyType, profCol, nameCol } = body || {};
    const f = pending.get(fileId);
    if (!f) throw new Error('הקובץ פג תוקף, יש להעלות שוב');
    const s = f.find(x => x.name === sheet);
    if (!s) throw new Error('גיליון לא נמצא');
    const entries = { ...((cache.profs && cache.profs.entries) || {}) };
    let added = 0, skipped = 0;
    for (const row of s.rows) {
      const rawKey = row[keyCol] || '';
      const prof = String(row[profCol] || '').trim();
      if (!rawKey || !prof) { skipped++; continue; }
      const key = keyType === 'id' ? L.normId(/^\d+(\.0+)?$/.test(rawKey) ? Number(rawKey) : rawKey) : L.normName(rawKey);
      if (!key) { skipped++; continue; }
      const k = (keyType === 'id' ? 'i:' : 'n:') + key;
      const name = keyType === 'name' ? String(rawKey).trim() : (nameCol !== null && nameCol !== undefined ? (row[nameCol] || null) : null);
      entries[k] = { p: prof, n: name || entries[k]?.n || null };
      added++;
    }
    cache.profs = { entries };
    await writeDoc('profs/table', cache.profs);
    pending.delete(fileId);
    return { added, skipped };
  }
  throw notFound();
}

async function handleUpload(path, file) {
  const p = route(path);
  const buf = await file.arrayBuffer();
  if (p[0] === 'days' && p[2] === 'raw') {
    const date = p[1];
    let parsed;
    try { parsed = await L.parseRaw(await loadWorkbook(file.name, buf, window.ExcelJS)); } catch (e) { throw new Error(e.message && !/zip|central directory|end of data/i.test(e.message) ? e.message : 'לא ניתן לקרוא את הקובץ. יש להעלות xlsx או CSV.'); }
    const prev = await loadDayData(date);
    await saveDayData(date, { rows: packRows(parsed.rows), meta: parsed.meta, manual: prev?.manual || {}, snapshot: null });
    await saveDayMeta(date, { rawName: file.name, uploadedAt: new Date().toISOString(), generatedAt: null });
    if (parsed.personal.length) {
      const map = { ...((cache.pn && cache.pn.map) || {}) };
      let changed = false;
      for (const r of parsed.personal) if (map[r.id] !== r.pn) { map[r.id] = r.pn; changed = true; }
      if (changed) { cache.pn = { map }; await writeDoc('people/pn', cache.pn); }
    }
    const s = settings();
    if (!s.rowsAutoMapped) {
      const keys = [...new Set(L.enrichRows(parsed.rows, masterIdx).map(L.groupKeyOf))];
      await setConfig({ rows: L.autoMapRows(plain(s.rows), keys), rowsAutoMapped: true });
    }
    return analysisFor(date);
  }
  if ((p[0] === 'professions' || p[0] === 'master') && p[1] === 'parse') {
    let wb;
    try { wb = await loadWorkbook(file.name, buf, window.ExcelJS); } catch { throw new Error('לא ניתן לקרוא את הקובץ. יש להעלות xlsx או CSV.'); }
    const sheets = [];
    for (const ws of wb.worksheets) {
      const rows = [];
      for (let r = 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        if (!row.hasValues) { rows.push([]); continue; }
        const vals = [];
        for (let c = 1; c <= Math.min(ws.columnCount, 60); c++) vals.push(cellText(row.getCell(c)));
        rows.push(vals);
      }
      if (rows.length) sheets.push({ name: ws.name, headers: rows[0], rows: rows.slice(1) });
    }
    const fileId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    pending.clear();
    pending.set(fileId, sheets);
    return { fileId, sheets: sheets.map(s => ({ name: s.name, headers: s.headers, sample: s.rows.slice(0, 5), count: s.rows.length })) };
  }
  throw notFound();
}

async function download(date, kind) {
  const d = await loadDayData(date);
  if (!d || !d.snapshot) throw new Error('אין דוח מופק לתאריך זה');
  const snap = d.snapshot;
  const out = kind === 'both' ? await X.buildBoth(snap, snap.constants, date) : kind === 'dmah' ? await X.buildDmah(snap, snap.constants, date) : await X.buildShabatzak(snap, snap.constants, date);
  const blob = new Blob([out.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  // phones: the share sheet lets you save to Files / send in WhatsApp; else a plain download
  const file = typeof File === 'function' ? new File([blob], out.filename, { type: blob.type }) : null;
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (mobile && file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: out.filename }); return 'saved'; }
    catch (e) { if (e && e.name === 'AbortError') return 'declined'; }
  }
  if (downloads) {
    try { await downloads.save({ filename: out.filename, data: blob }); return 'saved'; }
    catch (e) {
      if (e && e.code === 'declined') return 'declined';
      if (e && e.code === 'rate_limited') throw new Error('יש כבר חלון הורדה פתוח. נסו שוב בעוד רגע.');
      // e.g. viewers outside the owner's organization: try a plain browser download (may be blocked too)
      try { const url = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = url; el.download = out.filename; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); } catch { /* blocked */ }
      throw new Error('הורדת קבצים חסומה לך כאן (בעל הדף בארגון אחר).');
    }
  }
  // plain browser download
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = out.filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'saved';
}

const wrap = fn => async (...args) => {
  try { return await fn(...args); } catch (e) { const err = e instanceof Error ? e : new Error(String(e)); throw err; }
};
export const api = {
  get: wrap(handleGet),
  put: wrap(handlePut),
  post: wrap(handlePost),
  upload: wrap(handleUpload),
  download: wrap(download),
};
