import { PROF_COLS } from './logic.js';
const getExcel = () => window.ExcelJS;

const thin = { style: 'thin', color: { argb: 'FF808080' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const FONT = 'Arial';

function ddmmyyyy(date) { const [y, m, d] = date.split('-'); return `${d}-${m}-${y}`; }

export async function buildShabatzak(analysis, constants, date, into) {
  const wb = into || new (getExcel()).Workbook();
  wb.creator = 'גדוד 1891';
  const ws = wb.addWorksheet('שבצק', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  const headers = ['מספר אישי', 'שם מלא', 'סוג שירות', 'יחידה', 'חטיבה', 'אוגדה', 'שיוך פיקודי', 'מיקום', 'שם המוצב'];
  const widths = [14, 26, 12, 10, 12, 10, 12, 14, 14];
  ws.columns = headers.map((h, i) => ({ width: widths[i] }));
  const hr = ws.addRow(headers);
  hr.height = 22;
  hr.eachCell(c => {
    c.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = fill('FF1F3864');
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = BORDER;
  });
  ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' };
  const k = constants.shabatzak;
  for (const p of analysis.shabatzak) {
    const r = ws.addRow([p.pn, p.name, k.C, k.D, k.E, k.F, k.G, k.H, k.I]);
    r.eachCell({ includeEmpty: true }, (c, col) => {
      c.border = BORDER;
      c.font = { name: FONT };
      c.alignment = { horizontal: col === 2 ? 'right' : 'center' };
      if (col === 1 || col === 4) c.numFmt = '@'; // keep as text (leading zeros)
    });
  }
  ws.autoFilter = { from: 'A1', to: { row: 1, column: headers.length } };
  if (into) return null;
  return { buffer: await wb.xlsx.writeBuffer(), filename: `שבצק_גדוד1891_${ddmmyyyy(date)}.xlsx` };
}

// column letter for a 1-based index
const colLetter = n => { let out = ''; while (n > 0) { const m = (n - 1) % 26; out = String.fromCharCode(65 + m) + out; n = Math.floor((n - 1) / 26); } return out; };

export async function buildDmah(analysis, constants, date, into) {
  const wb = into || new (getExcel()).Workbook();
  wb.creator = 'גדוד 1891';
  const ws = wb.addWorksheet('דמח', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 2, xSplit: 3 }] });
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  const k = constants.dmah;
  const PC = analysis.profCols || PROF_COLS;
  const order = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', ...PC.map(c => 'p:' + c.key), 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB'];
  const COLS = {}; const L = {};
  order.forEach((key, i) => { COLS[key] = i + 1; L[key] = colLetter(i + 1); });
  const firstProf = 'p:' + PC[0].key, lastProf = 'p:' + PC[PC.length - 1].key;

  const headers = {
    A: 'מס"ד', B: 'מסגרת', C: 'תת מסגרת',
    D: 'כוח אורגני / חובר', E: 'פ"ח / סד"ט', F: 'צק"ח', G: 'מיקום הכוח', H: 'תע"מ / איו"ש / הכשרה / תעסוקה',
    Q: 'סה"כ כ"א סדיר', R: 'סה"כ כ"א מילואים', S: 'סה"כ סדיר + מילואים',
    T: '(מתוכו) כוח מתמרן חוצה גבול', U: '(מתוכו) סד"כ פעיל', V: '(מתוכו) דרג ב\' – כוחות מנהלה בעורף',
    W: 'פצוע', X: 'חלל', Y: 'נעדר', Z: 'חטוף / שבוי', AA: 'סה"כ נפגעים',
    AB: 'משמעות / הערה / דרישת תגבורת',
  };
  PC.forEach(c => (headers['p:' + c.key] = c.label));
  const letters = order;
  const widths = { A: 6, B: 12, C: 20, D: 10, E: 9, F: 9, G: 10, H: 12, AB: 30 };
  letters.forEach(l => (ws.getColumn(COLS[l]).width = widths[l] || 10));

  // row 1: groups
  const groups = [['D', 'H', 'נתוני הכח'], [firstProf, lastProf, 'מקצועות קריטיים לפיקוד'], ['Q', 'V', 'תמונת מצב כ"א'], ['W', 'AA', 'נפגעים']];
  for (const [a, b, t] of groups) {
    if (a !== b) ws.mergeCells(`${L[a]}1:${L[b]}1`);
    ws.getCell(`${L[a]}1`).value = t;
  }
  for (const l of letters) {
    const c = ws.getCell(`${L[l]}1`);
    c.fill = fill('FFBFBFBF');
    c.font = { name: FONT, bold: true, size: 12 };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = BORDER;
  }
  ws.getRow(1).height = 22;
  // row 2: headers
  for (const l of letters) {
    const c = ws.getCell(`${L[l]}2`);
    c.value = headers[l] || '';
    c.fill = fill('FFD9D9D9');
    c.font = { name: FONT, bold: true, size: 10, color: { argb: COLS[l] >= COLS[firstProf] && COLS[l] <= COLS[lastProf] ? 'FFC00000' : 'FF000000' } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = BORDER;
  }
  ws.getRow(2).height = 66;

  const first = 3;
  const rows = analysis.dmah;
  const last = first + rows.length - 1;
  const totalRow = last + 1;
  const red = 'FFFF0000';

  rows.forEach((d, i) => {
    const r = first + i;
    const set = (l, v) => (ws.getCell(`${L[l]}${r}`).value = v);
    set('A', i + 1);
    set('C', d.name);
    set('D', k.D); set('E', k.E); set('F', k.F); set('G', k.G); set('H', k.H);
    PC.forEach(c => set('p:' + c.key, d.prof[c.key] || 0));
    set('Q', 0);
    set('R', d.R);
    set('S', { formula: `${L.Q}${r}+${L.R}${r}`, result: d.S });
    set('T', d.T);
    set('U', { formula: `${L.S}${r}-${L.T}${r}`, result: d.U });
    set('V', d.V);
    set('W', d.cas.W); set('X', d.cas.X); set('Y', d.cas.Y); set('Z', d.cas.Z);
    set('AA', { formula: `SUM(${L.W}${r}:${L.Z}${r})`, result: d.AA });
    set('AB', d.note || '');
  });
  if (rows.length) {
    ws.mergeCells(`${L.B}${first}:${L.B}${last}`);
    ws.getCell(`${L.B}${first}`).value = k.battalion;
  }

  // total row
  const inc = rows.map((d, i) => (d.includeInTotal ? first + i : null)).filter(Boolean);
  const sumFormula = key => {
    const l = L[key];
    if (!inc.length) return '0';
    // contiguous -> range, else list
    const contiguous = inc.every((r, i) => i === 0 || r === inc[i - 1] + 1);
    return contiguous ? `SUM(${l}${inc[0]}:${l}${inc[inc.length - 1]})` : `SUM(${inc.map(r => l + r).join(',')})`;
  };
  const t = analysis.total;
  const totalVals = { Q: t.Q, R: t.R, S: t.S, T: t.T, U: t.U, V: t.V, W: t.cas.W, X: t.cas.X, Y: t.cas.Y, Z: t.cas.Z, AA: t.AA };
  PC.forEach(c => (totalVals['p:' + c.key] = t.prof[c.key] || 0));
  ws.getCell(`${L.C}${totalRow}`).value = 'סה"כ ' + k.battalion;
  for (const l of Object.keys(totalVals)) ws.getCell(`${L[l]}${totalRow}`).value = { formula: sumFormula(l), result: totalVals[l] };

  // styling of data + total rows
  for (let r = first; r <= totalRow; r++) {
    const isTotal = r === totalRow;
    ws.getRow(r).height = 18;
    for (const l of letters) {
      const c = ws.getCell(`${L[l]}${r}`);
      c.border = BORDER;
      c.alignment = { horizontal: l === 'C' || l === 'AB' ? 'right' : 'center', vertical: 'middle', wrapText: l === 'AB' || l === 'B' };
      c.font = { name: FONT, size: 10 };
      if (isTotal) {
        c.fill = fill(red);
        c.font = { name: FONT, size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      } else if (l === 'S' || l === 'U') {
        c.fill = fill(red);
        c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      } else if (l === 'B') {
        c.fill = fill('FFDDEBF7');
        c.font = { name: FONT, size: 11, bold: true };
      }
    }
  }
  if (into) return null;
  return { buffer: await wb.xlsx.writeBuffer(), filename: `דמח_גדוד1891_${ddmmyyyy(date)}.xlsx` };
}

// one workbook, two sheets: דמח first, then שבצק
export async function buildBoth(analysis, constants, date) {
  const wb = new (getExcel()).Workbook();
  wb.creator = 'גדוד 1891';
  await buildDmah(analysis, constants, date, wb);
  await buildShabatzak(analysis, constants, date, wb);
  return { buffer: await wb.xlsx.writeBuffer(), filename: `דמח_ושבצק_גדוד1891_${ddmmyyyy(date)}.xlsx` };
}

