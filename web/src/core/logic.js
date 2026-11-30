const getExcel = () => window.ExcelJS;

// ---------- constants ----------
const ATTACHED = '__ATTACHED__';
const NO_COMPANY = '__NONE__';

const STATUS_CLASSES = {
  present: 'נוכח',
  absent: 'לא נוכח',
  filtered: 'מסונן',
  wounded: 'פצוע',
  killed: 'חלל',
  missing: 'נעדר',
  captive: 'חטוף/שבוי',
};
const CASUALTY_COLS = { wounded: 'W', killed: 'X', missing: 'Y', captive: 'Z' };

const PROF_COLS = [
  { key: 'I', label: 'מ"פ ומעלה' },
  { key: 'J', label: 'חובש' },
  { key: 'K', label: 'מט"ב' },
  { key: 'L', label: 'נהג משא' },
  { key: 'M', label: 'נהג בט"ש' },
  { key: 'N', label: 'לוחם' },
  { key: 'O', label: 'מפעיל צמ"ה' },
  { key: 'P', label: 'מ"כ צמ"ה' },
];

// built-in role columns plus the ones the user added (they come after מ"כ צמ"ה)
function profColsOf(s) { return [...PROF_COLS, ...((s && s.customCols) || []).map(c => ({ key: c.key, label: c.label, custom: true }))]; }

const DEFAULT_STATUS_CLASS = {
  'נוכח': 'present',
  'בימי חופשה (סבב)': 'absent',
  'לא בשמפ יותר': 'filtered',
};

// Pre-mapping guess based on the "תפקיד עפ טבלת דמח" values seen in the sample Master sheet.
const DEFAULT_PROFESSION_MAP = {
  'מפ+': 'I', 'חובש': 'J', 'מטב': 'K', 'מסב': 'K', 'נהג משא': 'L', 'נהג בטש': 'M', 'לוחם': 'N',
  'מפעיל צמה': 'O', 'מכ צמה': 'P', 'תומכל': 'none',
};

const DEFAULT_CONSTANTS = {
  shabatzak: { C: 'מילואים', D: '489', E: 'בנימין', F: 'איו"ש', G: 'עורף', H: '', I: 'רמה' },
  dmah: { battalion: 'גדוד 1891', D: 'אורגני', E: '96', F: 'בנימין', G: 'מכבים', H: 'תע"מ' },
};

function defaultRows() {
  const names = ["פלוגה א'", "פלוגה ב'", "פלוגה ג'", "פלוגה ד'", 'פלס"ם, אג"ם וחפ"ק מג"ד', 'סה"כ מסופחים'];
  return names.map((name, i) => ({
    id: 'r' + (i + 1) + '_' + Math.random().toString(36).slice(2, 7),
    name,
    sources: i === 5 ? [ATTACHED] : [],
    includeInTotal: true,
  }));
}

// ---------- normalization ----------
const QUOTES = /["'`׳״‘’“”]/g;
function normHeader(s) { return String(s ?? '').replace(QUOTES, '').replace(/\s+/g, '').trim(); }
function normName(s) { return String(s ?? '').replace(QUOTES, '').replace(/\s+/g, ' ').trim(); }
function normPn(v) { if (v === null || v === undefined) return ''; return (typeof v === 'number' ? String(Math.round(v)) : String(v).trim()).replace(/\s/g, '').replace(/\.0+$/, ''); }
function normText(s) { return String(s ?? '').replace(/\s+/g, ' ').trim(); }
function profKey(s) { return normName(s); }

// Israeli ID numbers arrive as numbers in Excel, so leading zeros are lost. We store them as text
// and pad pure-digit values shorter than 9 digits back to 9.
function normId(v) {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? String(Math.round(v)) : String(v).trim();
  s = s.replace(/[\s-]/g, '').replace(/^(\d+)\.0+$/, '$1'); // CSV may carry "123456789.0"
  if (/^\d+$/.test(s) && s.length < 9) s = s.padStart(9, '0');
  return s;
}

function isoDate(d) { return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10); }
function cellValue(cell) {
  let v = cell.value;
  if (v && typeof v === 'object') {
    if (v instanceof Date) return isoDate(v);
    if ('result' in v || 'formula' in v || 'sharedFormula' in v) v = v.result;
    else if (v.richText) v = v.richText.map(t => t.text).join('');
    else if (v.text !== undefined) v = v.text;
    else if (v.error) return null;
  }
  if (v && typeof v === 'object') {
    if (v instanceof Date) return isoDate(v);
    if (v.error) return null;
  }
  if (typeof v === 'string' && /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!)$/.test(v.trim())) return null;
  return v === undefined ? null : v;
}

// ---------- raw file parsing ----------
const HEADER_DEFS = [
  ['name', 'שםחייל', true],
  ['id', 'תז', false],
  ['pn', 'מספראישי', false],
  ['org', 'מסגרתאורגנית', false],
  ['dept1', 'מחלקה', false],
  ['squad', 'כיתה', false],
  ['assign', 'שיבוץבאירוע(גדודי)', true],
  ['status', 'סטטוס', true],
  ['notes', 'הערותחופשיות', false],
  ['control', 'שורתבקרה', false],
  ['company', 'פלוגהבמאסטר', false],
  ['dept2', 'מחלקה', false],
  ['open', 'פתיחתשמפ', false],
  ['close', 'סגירתשמפ', false],
  ['hrNotes', 'הערותמשאן', false],
];

function locateColumns(headerRow) {
  // headerRow: array of [colNumber, normalizedHeader]
  const cols = {};
  const used = new Set();
  for (const [key, h] of HEADER_DEFS) {
    let found = null;
    if (key === 'dept1' || key === 'dept2') continue;
    const ok = key === 'pn' ? (hh => ['מספראישי', 'מא', 'מ.א'].includes(hh)) : (hh => hh === h);
    for (const [c, hh] of headerRow) if (ok(hh) && !used.has(c)) { found = c; break; }
    if (found) { cols[key] = found; used.add(found); }
  }
  // the two "מחלקה" columns: the one before "פלוגה במאסטר" is organic, the one after is from the master
  const depts = headerRow.filter(([, hh]) => hh === 'מחלקה').map(([c]) => c);
  if (cols.company) {
    cols.dept1 = depts.find(c => c < cols.company) || null;
    cols.dept2 = depts.find(c => c > cols.company) || null;
  } else { cols.dept1 = depts[0] || null; cols.dept2 = depts[1] || null; }
  return cols;
}

async function parseRaw(input) {
  // accepts an xlsx buffer or an already-loaded workbook (e.g. built from a CSV)
  let wb = input;
  if (!input || !input.worksheets) { wb = new (getExcel()).Workbook(); await wb.xlsx.load(input); }
  let best = null;
  for (const ws of wb.worksheets) {
    const hdr = [];
    ws.getRow(1).eachCell({ includeEmpty: false }, (cell, c) => hdr.push([c, normHeader(cellValue(cell))]));
    const cols = locateColumns(hdr);
    const missing = HEADER_DEFS.filter(([k, , req]) => req && !cols[k]).map(([, h]) => h);
    if (!best || missing.length < best.missing.length) best = { ws, cols, missing };
    if (missing.length === 0) break;
  }
  if (!best || best.missing.length) {
    const names = { 'שםחייל': 'שם חייל', 'תז': 'ת"ז', 'שיבוץבאירוע(גדודי)': 'שיבוץ באירוע (גדודי)', 'סטטוס': 'סטטוס', 'שורתבקרה': 'שורת בקרה', 'פלוגהבמאסטר': 'פלוגה במאסטר' };
    const miss = (best ? best.missing : []).map(m => names[m] || m).join(', ');
    throw new Error('לא נמצאו בקובץ עמודות חובה: ' + miss);
  }
  // personal numbers: any sheet with both a ת"ז column and a מ"א column (e.g. "Master")
  const personal = [];
  for (const sh of wb.worksheets) {
    const hdr = [];
    sh.getRow(1).eachCell({ includeEmpty: false }, (cell, c) => hdr.push([c, normHeader(cellValue(cell)).replace(/\./g, '').replace(/\(.*\)/, '')]));
    const idC = hdr.find(([, h]) => h === 'תז')?.[0];
    const pnC = hdr.find(([, h]) => h === 'מא' || h === 'מספראישי')?.[0];
    if (!idC || !pnC) continue;
    const nameC = hdr.find(([, h]) => h === 'שם' || h === 'שםמלא')?.[0];
    for (let r = 2; r <= sh.rowCount; r++) {
      const row = sh.getRow(r);
      const id = normId(cellValue(row.getCell(idC)));
      let pn = cellValue(row.getCell(pnC));
      pn = pn === null ? '' : (typeof pn === 'number' ? String(Math.round(pn)) : String(pn).trim());
      if (id && pn) personal.push({ id, pn, name: nameC ? normText(cellValue(row.getCell(nameC))) : null });
    }
  }
  const { ws, cols } = best;
  const rows = [];
  let skippedEmpty = 0;
  const get = (row, key) => (cols[key] ? cellValue(row.getCell(cols[key])) : null);
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const name = normText(get(row, 'name'));
    const id = normId(get(row, 'id'));
    const status = normText(get(row, 'status'));
    if (!name && !id && !status) { skippedEmpty++; continue; }
    rows.push({
      line: r,
      name, id, status,
      pn: normPn(get(row, 'pn')),
      org: normText(get(row, 'org')),
      dept1: normText(get(row, 'dept1')),
      squad: normText(get(row, 'squad')),
      assign: normText(get(row, 'assign')),
      notes: normText(get(row, 'notes')),
      control: normText(get(row, 'control')),
      company: normText(get(row, 'company')),
      dept2: normText(get(row, 'dept2')),
      hrNotes: normText(get(row, 'hrNotes')),
    });
  }
  return { rows, personal, meta: { sheet: ws.name, skippedEmpty, totalLines: ws.rowCount - 1 } };
}

// ---------- analysis ----------
// Assignment: a soldier found in the master is counted by the master's company column (F, "פלוגה").
// Only a soldier who is not in the master falls back to "-" in the daily file (= attached).
function isAttachedRow(row) {
  if (row.master && row.master.company) return false;
  return row.assign === '-';
}
function groupKeyOf(row) {
  if (isAttachedRow(row)) return ATTACHED;
  return row.company || NO_COMPANY;
}
function groupLabel(key) {
  if (key === ATTACHED) return 'מסופחים ("-" בשיבוץ)';
  if (key === NO_COMPANY) return '(ללא פלוגה במאסטר)';
  return key;
}

function buildProfessionIndex(profRows) {
  const byId = new Map();
  const byName = new Map(); // normName -> [profession,...]
  for (const p of profRows) {
    if (p.key_type === 'id') {
      byId.set(p.key, p.profession);
      if (p.display_name) {
        const n = normName(p.display_name);
        if (!byName.has(n)) byName.set(n, []);
        byName.get(n).push(p.profession);
      }
    } else {
      if (!byName.has(p.key)) byName.set(p.key, []);
      byName.get(p.key).push(p.profession);
    }
  }
  return { byId, byName };
}

// ---------- master database (uploaded separately, kept across days) ----------
// rec = { id, pn, name, company, dept, prof }
function buildMasterIndex(list) {
  if (!list || !list.length) return null;
  const byId = new Map(), byName = new Map(), byPn = new Map();
  for (const rec of list) {
    if (rec.id) byId.set(rec.id, rec);
    if (rec.pn) byPn.set(normPn(rec.pn), rec);
    const n = normName(rec.name);
    if (n) { if (!byName.has(n)) byName.set(n, []); byName.get(n).push(rec); }
  }
  return { byId, byName, byPn, list, size: list.length };
}
// Same person by name? Allows truncated tokens ("יה" ~ "יהודה"), a missing middle name and swapped order.
function namesCompatible(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const A = a.split(' '), B = b.split(' ');
  if ([...A].sort().join(' ') === [...B].sort().join(' ')) return true;
  const pm = (x, y) => x.startsWith(y) || y.startsWith(x);
  const [S, L] = A.length <= B.length ? [A, B] : [B, A];
  if (S.length < 2 || !pm(S[0], L[0]) || S[S.length - 1] !== L[L.length - 1]) return false;
  let j = 1;
  for (let i = 1; i < S.length - 1; i++) { while (j < L.length - 1 && !pm(S[i], L[j])) j++; if (j >= L.length - 1) return false; j++; }
  return true;
}
// The "שורת בקרה" check, done here instead of in Excel: is the soldier in the master (by ID, else by unique full name)?
function enrichRows(rows, mIdx) {
  if (!mIdx) return rows;
  return rows.map(r => {
    // personal number first (it tells apart soldiers with the same name), then ID, then name
    let rec = r.pn && mIdx.byPn ? mIdx.byPn.get(r.pn) : null;
    let via = rec ? 'pn' : null;
    if (!rec && r.id) { rec = mIdx.byId.get(r.id) || null; via = rec ? 'id' : null; }
    if (!rec) {
      let list = mIdx.byName.get(normName(r.name));
      if (list && r.pn) list = list.filter(m => !m.pn || normPn(m.pn) === r.pn);
      if (list && list.length === 1) { rec = list[0]; via = 'name'; }
    }
    if (!rec && r.name) {
      // looser name match (shortened / missing middle name, swapped order), only if exactly one candidate
      const n = normName(r.name);
      const cands = mIdx.list.filter(m => (!m.id || !r.id) && (!m.pn || !r.pn) ? namesCompatible(n, normName(m.name)) : false);
      if (cands.length === 1) { rec = cands[0]; via = 'name-loose'; }
    }
    return { ...r, control: rec ? 'תקין' : 'לא נמצא במאסטר', company: (rec && rec.company) || r.company, master: rec || null, masterVia: via };
  });
}

// headquarters rows: not a company row ("פלוגה …") and not the attached-soldiers row
function isHqRow(rc) { return !!rc && !/^פלוגה /.test(normText(rc.name)) && !(rc.sources || []).includes(ATTACHED); }
function tomchalColOf(PC) { return (PC.find(c => normName(c.label) === 'תומכל') || {}).key || null; }
// Guy 2026-11-30 fixed role rules. HQ rows (אג"ם / חפ"ק מג"ד / פלס"ם): מג"ד, סמג"ד, מ"פ פלס"ם, ק' אג"ם,
// מפקד מכלול -> מ"פ ומעלה; חובש/חובשת -> חובש; נהג משא / משא כבד -> נהג משא; רופא, קרפ"ג -> מט"ב;
// anything else (also an empty role or "לוחם") -> תומכ"ל.
const HQ_I = /^(מגד|סמגד|מפ פלס|מפם|מפ$|ק אגם|קצין אגם|מפקד מכלול)/; // "מפ" alone in פלס"ם = מ"פ פלס"ם
function hqFixedCol(profession) {
  const k = normName(profession);
  if (HQ_I.test(k)) return 'I';
  if (/^חובש/.test(k)) return 'J';
  if (/נהג משא|משא כבד/.test(k)) return 'L';
  if (/רופא|קרפג/.test(k)) return 'K';
  return null;
}
// key of a role in ruleOverrides; '_' = no role
function ruleRoleKey(profession) { return profKey(profession) || '_'; }
function hqAutoCol(profession, tomchalCol) { return hqFixedCol(profession) || tomchalCol; }
// Companies א'-ד': מ"פ -> מ"פ ומעלה; חובש -> חובש; every other role -> לוחם.
function companyFixedCol(profession) {
  const k = normName(profession);
  if (/^מפ( |$)/.test(k)) return 'I';
  if (/^חובש/.test(k)) return 'J';
  return 'N';
}
// a signaller role: "קשר", "קשר מג"ד", "קשר"ג", "ס.קשר"ג" ...
function isSignaller(profession) { return /קשר/.test(normName(profession)); }

// A DMAH row whose soldiers all count as combat soldiers. Explicit per-row setting, else by name: פלוגה א'/ב'/ג'.
function isCombatRow(rc) {
  if (!rc) return false;
  if (typeof rc.allCombat === 'boolean') return rc.allCombat;
  return /^פלוגה [אבגד]['׳]?$/.test(normText(rc.name));
}

function analyze({ rows: rawRows, meta }, s, profRows, manual, pnMap = new Map(), masterIdx = null) {
  const rows = enrichRows(rawRows, masterIdx);
  const statusClass = s.statusClass;
  const rowsCfg = s.rows;
  const ignored = new Set(s.ignored || []);
  const profMap = s.professionMap || {};
  const pIdx = buildProfessionIndex(profRows);
  const PC = profColsOf(s);
  const tomchalCol = tomchalColOf(PC);
  const unmappedRoles = new Map(); // role -> present soldiers, for roles with no DMAH column chosen yet

  const exceptions = [];
  const unknownStatuses = new Map();
  const groups = new Map();
  const nameCount = new Map();
  for (const r of rows) {
    const n = normName(r.name);
    if (n) nameCount.set(n, (nameCount.get(n) || 0) + 1);
  }

  const keyToRow = new Map();
  rowsCfg.forEach((rc, i) => rc.sources.forEach(k => keyToRow.set(k, i)));

  const dmah = rowsCfg.map(rc => ({
    id: rc.id, name: rc.name, includeInTotal: rc.includeInTotal !== false,
    R: 0, prof: Object.fromEntries(PC.map(c => [c.key, 0])),
    cas: { W: 0, X: 0, Y: 0, Z: 0 },
  }));

  const present = [];
  const missingProfessions = [];
  const warnings = [];
  const dupNameWarned = new Set();
  let filteredCount = 0, presentCount = 0, absentCount = 0, casualtyCount = 0, noStatus = 0;
  const notInMaster = [], pendingStatus = [];
  let attachedNoMaster = 0, attachedDefaultProf = 0;

  for (const r of rows) {
    const reasons = [];
    const isAttached = isAttachedRow(r);
    // attached soldiers ("-") may legitimately be missing from the master file: not an exception
    if (r.control !== 'תקין' && isAttached) attachedNoMaster++;
    if (r.control !== 'תקין' && !isAttached) reasons.push('שורת בקרה: ' + (r.control || 'ריק'));
    if (!r.id) reasons.push('חסרה ת"ז');
    if (!r.status) reasons.push('חסר סטטוס');
    if (reasons.length) exceptions.push({ line: r.line, name: r.name, id: r.id, status: r.status, company: r.company, reasons });

    if (normName(r.status) === 'טרם עודכן') pendingStatus.push({ name: r.name, id: r.id, group: groupLabel(groupKeyOf(r)) });
    // checked for every row whatever its status (unclassified / empty included), except filtered-out ones
    if (masterIdx && !r.master && (r.name || r.id) && statusClass[r.status] !== 'filtered') notInMaster.push({ name: r.name, id: r.id, attached: isAttachedRow(r) });
    if (!r.status) { noStatus++; continue; }
    // Guy 2026-11-29 (final): only the exact status "נוכח" counts as present, in the DMAH and the שבצ"ק;
    // any other wording is not present, unless it is classified as filtered / casualty in Settings
    const set = statusClass[r.status];
    const cls = normText(r.status) === 'נוכח' ? 'present' : (set && set !== 'present' ? set : 'absent');
    if (!cls) {
      unknownStatuses.set(r.status, (unknownStatuses.get(r.status) || 0) + 1);
      continue;
    }
    if (cls === 'filtered') { filteredCount++; continue; }

    const key = groupKeyOf(r);
    if (!groups.has(key)) groups.set(key, { key, label: groupLabel(key), count: 0, present: 0 });
    const g = groups.get(key);
    g.count++;
    const rowIdx = keyToRow.has(key) ? keyToRow.get(key) : (ignored.has(key) ? -2 : -1);

    if (cls === 'present') {
      presentCount++;
      g.present++;
      // profession
      let profession = null, via = null;
      if (r.id && pIdx.byId.has(r.id)) { profession = pIdx.byId.get(r.id); via = 'id'; }
      else {
        const n = normName(r.name);
        const list = pIdx.byName.get(n);
        if (list && list.length) {
          profession = list[0]; via = 'name';
          const distinct = new Set(list);
          if ((distinct.size > 1 || nameCount.get(n) > 1) && !dupNameWarned.has(n)) {
            dupNameWarned.add(n);
            warnings.push(`השם "${r.name}" מופיע יותר מפעם אחת (בגולמי או בטבלת המקצועות). המקצוע הותאם לפי שם ועלול להיות שגוי. כדאי להוסיף ת"ז בטבלת המקצועות.`);
          }
        }
      }
      if (!profession && r.master && r.master.prof) { profession = r.master.prof; via = 'master'; }
      // a soldier with no role (empty in the master, or not in the master at all) counts as a combat soldier
      if (!profession) { profession = 'לוחם'; via = 'default'; attachedDefaultProf++; }
      let profCol = profession ? (profMap[profKey(profession)] || (via === 'default' ? 'N' : null)) : null;
      const noColumn = !!(profession && !profCol);
      if (profCol && profCol !== 'none' && !PC.some(c => c.key === profCol)) profCol = null; // column was deleted
      // fixed rules by row type (Guy 2026-11-30); they override per-role mappings
      // a role dragged to another column in the professions tab (per row type) wins over the rules
      const ruleKind = rowIdx >= 0 ? (isCombatRow(rowsCfg[rowIdx]) ? 'company' : isHqRow(rowsCfg[rowIdx]) ? 'hq' : null) : null;
      const ov = ruleKind ? ((s.ruleOverrides || {})[ruleKind] || {})[ruleRoleKey(via === 'default' ? '' : profession)] : null;
      if (ov && (ov === 'none' || PC.some(c => c.key === ov))) {
        if (via === 'default' && ov !== 'N') attachedDefaultProf--;
        profCol = ov; via = 'override';
      } else if (ruleKind === 'company') {
        profCol = companyFixedCol(via === 'default' ? '' : profession);
        if (via !== 'default') via = 'company-rule';
      } else if (ruleKind === 'hq') {
        const fixed = via === 'default' ? null : hqFixedCol(profession);
        if (fixed) { profCol = fixed; via = 'hq-rule'; }
        else if (tomchalCol) {
          if (via === 'default') attachedDefaultProf--;
          profCol = tomchalCol; via = 'hq-rule';
        }
      } else if (isSignaller(profession) && rowIdx >= 0 && /^פלוגה /.test(normText(rowsCfg[rowIdx].name))) {
        // קשר in a company row not marked "כולם לוחמים" still counts as לוחם
        profCol = 'N'; via = 'signal-rule';
      } else if (!profession) missingProfessions.push({ id: r.id, name: r.name, group: groupLabel(key) });
      if (noColumn && via !== 'signal-rule' && via !== 'company-rule' && via !== 'hq-rule' && via !== 'override') { const k = profKey(profession); const e = unmappedRoles.get(k) || { name: profession, key: k, count: 0 }; e.count++; unmappedRoles.set(k, e); }
      present.push({ status: r.status, id: r.id, pn: r.pn || (r.master && r.master.pn) || pnMap.get(r.id) || '', name: r.name, rowIdx, profession, profCol, via });
      if (rowIdx >= 0) {
        dmah[rowIdx].R++;
        if (profCol && profCol !== 'none') dmah[rowIdx].prof[profCol]++;
      }
    } else if (CASUALTY_COLS[cls]) {
      casualtyCount++;
      if (rowIdx >= 0) dmah[rowIdx].cas[CASUALTY_COLS[cls]]++;
    } else {
      absentCount++;
    }
  }

  // manual + derived
  const m = manual || {};
  const rowErrors = {};
  for (const d of dmah) {
    const mi = m[d.id] || {};
    d.Q = 0;
    d.S = d.Q + d.R;
    d.T = Math.max(0, Number(mi.T) || 0);
    d.V = Math.max(0, Number(mi.V) || 0);
    d.note = mi.note || '';
    d.U = d.S - d.T;
    d.AA = d.cas.W + d.cas.X + d.cas.Y + d.cas.Z;
    if (d.T + d.V > d.S) rowErrors[d.id] = `T + V (${d.T + d.V}) גדול ממספר הנוכחים S (${d.S})`;
  }
  const total = { R: 0, Q: 0, S: 0, T: 0, U: 0, V: 0, AA: 0, prof: {}, cas: { W: 0, X: 0, Y: 0, Z: 0 } };
  PC.forEach(c => (total.prof[c.key] = 0));
  for (const d of dmah) if (d.includeInTotal) {
    for (const k of ['R', 'Q', 'S', 'T', 'U', 'V', 'AA']) total[k] += d[k];
    for (const k in d.prof) total.prof[k] += d.prof[k];
    for (const k in d.cas) total.cas[k] += d.cas[k];
  }

  const unmappedGroups = [...groups.values()].filter(g => !keyToRow.has(g.key) && !ignored.has(g.key));
  // configured source values that are not in this file (still shown on the mapping screen)
  const allKeys = new Set(groups.keys());
  allKeys.add(ATTACHED);
  for (const rc of rowsCfg) rc.sources.forEach(k => allKeys.add(k));
  ignored.forEach(k => allKeys.add(k));
  const groupCards = [...allKeys].map(k => groups.get(k) || { key: k, label: groupLabel(k), count: 0, present: 0, absentFromFile: k !== ATTACHED });

  if (attachedDefaultProf) warnings.push(`${attachedDefaultProf} נוכחים בלי תפקיד במאסטר נספרו כלוחמים.`);
  const missingPn = present.filter(p => !p.pn);
  if (missingPn.length) warnings.push(`ל־${missingPn.length} נוכחים לא נמצא מספר אישי (מ"א) במאסטר. בשבצ"ק התא שלהם יישאר ריק: ${missingPn.slice(0, 8).map(p => p.name).join(', ')}${missingPn.length > 8 ? '…' : ''}`);
  const blockers = [];
  if (!masterIdx) blockers.push({ type: 'master', text: 'לא הועלה מאסטר. יש להעלות מאסטר בלשונית "מאסטר" (פעם אחת, הוא משותף לכל המשתמשים).' });
  if (unknownStatuses.size) blockers.push({ type: 'status', text: `יש ${unknownStatuses.size} ערכי סטטוס לא מוכרים שצריך לסווג` });
  if (unmappedGroups.length) blockers.push({ type: 'rows', text: `יש ${unmappedGroups.length} ערכי "פלוגה במאסטר" שלא שויכו לשורת דמ"ח` });
  if (Object.keys(rowErrors).length) blockers.push({ type: 'manual', text: 'יש שורות בהזנה הידנית שבהן T + V גדול מ־S' });

  // shabatzak order: dmah row order, then name
  const ordered = present.slice().sort((a, b) => {
    const ra = a.rowIdx >= 0 ? a.rowIdx : 9999, rb = b.rowIdx >= 0 ? b.rowIdx : 9999;
    return ra - rb || a.name.localeCompare(b.name, 'he');
  });

  return {
    meta,
    notInMaster,
    masterCheck: masterIdx ? (() => {
      const ids = new Set(rows.map(r => r.id).filter(Boolean));
      const matched = new Set(rows.filter(r => r.master).map(r => r.master));
      return {
        masterNotInDaily: masterIdx.list.filter(m => !matched.has(m) && !(m.id && ids.has(m.id))).map(m => ({ name: m.name, id: m.id, company: m.company })),
        nameMismatch: rows.filter(r => r.master && (r.masterVia === 'id' || r.masterVia === 'pn') && !namesCompatible(normName(r.name), normName(r.master.name)))
          .map(r => ({ id: r.id, daily: r.name, master: r.master.name })),
        looseMatches: rows.filter(r => r.masterVia === 'name-loose').map(r => ({ id: r.id, daily: r.name, master: r.master.name })),
      };
    })() : null,
    pendingStatus,
    profCols: PC,
    unmappedRoles: [...unmappedRoles.values()].sort((a, b) => b.count - a.count),
    masterInfo: masterIdx ? { size: masterIdx.size, matched: rows.filter(r => r.master).length, total: rows.length } : null,
    counts: { rows: rows.length, present: presentCount, absent: absentCount, filtered: filteredCount, casualties: casualtyCount, noStatus, exceptions: exceptions.length },
    exceptions,
    unknownStatuses: [...unknownStatuses].map(([status, count]) => ({ status, count })),
    groupCards,
    unmappedGroups,
    dmah,
    total,
    rowErrors,
    missingProfessions,
    warnings,
    blockers,
    // Guy 2026-11-29: the שבצ"ק lists only status exactly "נוכח"; the DMAH counts by the status classification
    shabatzak: ordered.filter(p => normText(p.status) === 'נוכח').map(p => ({ id: p.id, pn: p.pn, name: p.name, row: p.rowIdx >= 0 ? rowsCfg[p.rowIdx].name : '(לא בדמ"ח)' })),
  };
}

// First-time convenience: map "פלוגת מבצעים א'" -> "פלוגה א'" etc. if the target row is still empty.
function autoMapRows(rowsCfg, groupKeys) {
  const taken = new Set(rowsCfg.flatMap(r => r.sources));
  for (const key of groupKeys) {
    if (taken.has(key)) continue;
    const hk = normHeader(key);
    if (['פלסם', 'פלגן', 'אגם', 'חפקמגד'].includes(hk)) {
      const hq = rowsCfg.find(r => normHeader(r.name).startsWith('פלסם'));
      if (hq) { hq.sources.push(key); taken.add(key); }
      continue;
    }
    const m = /^פלוגת? (?:מבצעים )?([אבגד])['׳]?$/.exec(normText(key));
    if (!m) continue;
    const target = rowsCfg.find(r => new RegExp(`^פלוגה ${m[1]}['׳]?$`).test(r.name));
    if (target) { target.sources.push(key); taken.add(key); }
  }
  return rowsCfg;
}

export {
  ATTACHED, NO_COMPANY, STATUS_CLASSES, PROF_COLS, profColsOf, isSignaller, isHqRow, hqAutoCol, hqFixedCol, companyFixedCol, ruleRoleKey, tomchalColOf, DEFAULT_STATUS_CLASS, DEFAULT_PROFESSION_MAP, DEFAULT_CONSTANTS, defaultRows, isCombatRow, buildMasterIndex, enrichRows, namesCompatible, normName, normId, normHeader, profKey, cellValue, parseRaw, analyze, autoMapRows, groupKeyOf,
};
