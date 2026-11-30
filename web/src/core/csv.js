// CSV support: turns a CSV file into an ExcelJS workbook with one sheet, so the rest of the
// pipeline (header lookup by name, professions column picker) works unchanged.

export function isCsv(name, buf) {
  if (/\.(csv|txt)$/i.test(name || '')) return true;
  if (/\.xlsx$/i.test(name || '')) return false;
  const b = new Uint8Array(buf.slice(0, 2));
  return !(b[0] === 0x50 && b[1] === 0x4b); // xlsx is a zip ("PK")
}

function decode(buf) {
  const bytes = new Uint8Array(buf);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1255').decode(bytes); } // Hebrew Excel "CSV" on Windows
}

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t'].map(d => [d, firstLine.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

export function parseCsv(text) {
  const d = detectDelimiter(text);
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === d) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function csvToWorkbook(buf, ExcelJS, sheetName = 'CSV') {
  const rows = parseCsv(decode(buf));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  for (const r of rows) ws.addRow(r.map(v => v.trim()));
  return wb;
}

export async function loadWorkbook(name, buf, ExcelJS) {
  if (isCsv(name, buf)) return csvToWorkbook(buf, ExcelJS);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb;
}
