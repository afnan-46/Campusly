// Excel helpers for templates, examples and uploads. The xlsx library loads only when needed.
export async function downloadSheet(fileName, header, rows, note) {
  const XLSX = await import('xlsx');
  const data = [header, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = header.map((h) => ({ wch: Math.max(12, String(h).length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  if (note) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(note.map((l) => [l])), 'How to fill');
  XLSX.writeFile(wb, fileName);
}

// Reads the first sheet of an Excel or CSV file into rows of { column: value }.
export async function readSheet(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
}

// Finds a column by any of its usual names (case and spaces ignored).
export function pick(row, names) {
  const keys = Object.keys(row);
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const k = keys.find((x) => names.map(norm).includes(norm(x)));
  return k === undefined ? '' : row[k];
}
