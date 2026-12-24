// Reads and writes tables as text. The reader works on bytes and says how many it used, so a long import can go on in the middle of a file.
const NL = 10, CR = 13, QUOTE = 34;
export interface CsvShape { separator: string; encoding: 'utf-8' | 'windows-1252'; /** Bytes before the first row. */ skip: number }

/** Finds out how a file is written: the sign between two columns, and how letters are stored. */
export function shapeOf(bytes: Uint8Array): CsvShape {
  const skip = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0, part = bytes.subarray(skip, skip + 200_000);
  let encoding: CsvShape['encoding'] = 'utf-8';
  // The last letter of the part may be cut in half, so a few bytes at its end don't count.
  try { new TextDecoder('utf-8', { fatal: true }).decode(part.subarray(0, wholeLetters(part))); } catch { encoding = 'windows-1252'; }
  const counts = new Map([[',', 0], [';', 0], ['\t', 0], ['|', 0]]);
  let quoted = false;
  for (const b of part) { if (b === QUOTE) quoted = !quoted; else if (!quoted) { if (b === NL) break; const c = String.fromCharCode(b); if (counts.has(c)) counts.set(c, counts.get(c)! + 1); } }
  const [separator] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
  return { separator, encoding, skip };
}
const wholeLetters = (b: Uint8Array): number => { let n = b.length; while (n > 0 && n > b.length - 4 && (b[n - 1]! & 0xc0) === 0x80) n -= 1; return n > 0 && b[n - 1]! >= 0xc0 ? n - 1 : b.length; };

export interface CsvRow { cells: string[]; /** Where the next row begins. */ end: number }
/** Reads whole rows from a piece of a file. last: nothing comes after this piece, so a row without an end counts too. */
export function readCsv(bytes: Uint8Array, shape: CsvShape, from: number, last: boolean, most = Infinity): CsvRow[] {
  const sep = shape.separator.charCodeAt(0), text = new TextDecoder(shape.encoding), rows: CsvRow[] = [];
  let cells: string[] = [], start = from, i = from, quoted = false, marks = false;
  const cell = (end: number) => {
    let a = start, b = end;
    if (marks) { while (a < b && (bytes[a] === 32 || bytes[a] === 9)) a += 1; while (b > a && (bytes[b - 1] === 32 || bytes[b - 1] === 9)) b -= 1; }
    if (marks && bytes[a] === QUOTE && bytes[b - 1] === QUOTE && b - a >= 2) cells.push(text.decode(bytes.subarray(a + 1, b - 1)).replaceAll('""', '"')); else cells.push(text.decode(bytes.subarray(a, b)));
    marks = false;
  };
  const row = (end: number) => { if (cells.length > 1 || cells[0]!.trim() !== '') rows.push({ cells, end }); else if (rows.length) rows.at(-1)!.end = end; cells = []; };
  for (; i < bytes.length && rows.length < most; i += 1) {
    const b = bytes[i]!;
    if (b === QUOTE) { if (!marks && !onlySpace(bytes, start, i)) continue; quoted = !quoted; marks = true; continue; }
    if (quoted) continue;
    if (b === sep) { cell(i); start = i + 1; }
    else if (b === NL) { cell(i > start && bytes[i - 1] === CR ? i - 1 : i); start = i + 1; row(start); }
  }
  if (last && i >= bytes.length && (start < bytes.length || cells.length)) { cell(bytes.length); row(bytes.length); }
  return rows;
}
const onlySpace = (b: Uint8Array, from: number, to: number): boolean => { for (let i = from; i < to; i += 1) if (b[i] !== 32 && b[i] !== 9) return false; return true; };

/** One cell. Text that a spreadsheet would run as a formula gets a mark in front, so that a file can't do anything on the computer of the person who opens it. */
export function csvCell(v: unknown): string {
  const raw = words(v), safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) && !/^[+-]?[\d\s().\-/]+$/.test(raw) ? `'${raw}` : raw;
  return /[",;\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
export const csvLine = (cells: readonly unknown[]): string => `${cells.map(csvCell).join(',')}\r\n`;
/** A value the way a person reads it: a sum with its currency, a list with commas. */
export function words(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(words).join(', ');
  if (typeof v === 'object') return 'amount' in v ? `${String(v.amount)} ${String((v as { currency?: unknown }).currency ?? '')}`.trim() : JSON.stringify(v);
  return typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v);
}
