// Reads and writes simple Excel files: one sheet of rows. A file of this kind is a zip archive with XML inside.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { broken } from './action.ts';
import { words } from './csv.ts';

const MOST = 400 * 1024 * 1024;                             // unpacked. A small file that unpacks to more than this is an attack
export const isXlsx = (b: Uint8Array): boolean => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
const bad = () => broken('this Excel file can\'t be read. Save it again, or save it as CSV');

/** The parts of a zip archive, each one unpacked only when somebody asks for it. */
export function unzip(bytes: Uint8Array): Map<string, () => Buffer> {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = new Map<string, () => Buffer>();
  let end = b.length - 22; while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw bad();
  let at = b.readUInt32LE(end + 16), left = MOST;
  for (let n = b.readUInt16LE(end + 10); n > 0; n -= 1) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw bad();
    const how = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), nameLength = b.readUInt16LE(at + 28), start = b.readUInt32LE(at + 42), name = b.toString('utf8', at + 46, at + 46 + nameLength);
    out.set(name, () => {
      const data = start + 30 + b.readUInt16LE(start + 26) + b.readUInt16LE(start + 28), part = b.subarray(data, data + size);
      try { const got = how === 0 ? part : inflateRawSync(part, { maxOutputLength: Math.max(1, left) }); left -= got.length; return Buffer.from(got); } catch { throw bad(); }
    });
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}
export function zip(parts: readonly { name: string; bytes: Buffer }[]): Buffer {
  const body: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const p of parts) {
    const name = Buffer.from(p.name), packed = deflateRawSync(p.bytes), sum = crc32(p.bytes), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8); head.writeUInt32LE(0x00210000, 10); head.writeUInt32LE(sum, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(p.bytes.length, 22); head.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); head.copy(entry, 8, 6, 28); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
    body.push(head, name, packed); list.push(entry, name); at += 30 + name.length + packed.length;
  }
  const size = list.reduce((n, x) => n + x.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, ...list, end]);
}

const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
const unescape = (s: string): string => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, k: string) => (k[0] === '#' ? String.fromCodePoint(Number(k[1] === 'x' || k[1] === 'X' ? `0${k.slice(1)}` : k.slice(1))) : NAMED[k] ?? all));
const escape = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const texts = (xml: string): string => { let out = ''; for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += unescape(m[1]!); return out; };
const letters = (ref: string): number => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0); if (k < 65 || k > 90) break; n = n * 26 + k - 64; } return n - 1; };
const dayText = (serial: number, withTime: boolean): string => { const at = new Date(Math.round((serial - 25569) * 86_400_000)); return Number.isNaN(at.getTime()) ? String(serial) : withTime ? at.toISOString().slice(0, 19) : at.toISOString().slice(0, 10); };

/** All rows of the first sheet, as text. */
export function readXlsx(bytes: Uint8Array): string[][] {
  const parts = unzip(bytes), xml = (name: string) => parts.get(name)?.().toString('utf8') ?? '';
  const rels = new Map([...xml('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(([r]) => [/\bId="([^"]+)"/.exec(r)?.[1] ?? '', /\bTarget="([^"]+)"/.exec(r)?.[1] ?? ''])), first = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(xml('xl/workbook.xml'))?.[1];
  const target = (first && rels.get(first)) || 'worksheets/sheet1.xml', sheet = xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw bad();
  const shared = [...xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]!)), styles = xml('xl/styles.xml');
  const own = new Map([...styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [Number(m[1]), m[2]!.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')]));
  const looks = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? '').matchAll(/<xf\b[^>]*numFmtId="(\d+)"/g)].map((m) => { const n = Number(m[1]), code = own.get(n); return code !== undefined ? (/[ymd]/i.test(code) ? (/h/i.test(code) ? 'time' : 'day') : undefined) : n >= 14 && n <= 17 ? 'day' : n === 22 ? 'time' : undefined; });
  const out: string[][] = [];
  for (const [, body] of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells: string[] = [];
    for (const m of (body ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const about = m[1]!, inside = m[2] ?? '', at = letters(/\br="([A-Z]+)/.exec(about)?.[1] ?? '') , kind = /\bt="(\w+)"/.exec(about)?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(inside)?.[1], look = looks[Number(/\bs="(\d+)"/.exec(about)?.[1] ?? -1)];
      const place = at >= 0 ? at : cells.length;
      if (place > 2000) throw bad();
      while (cells.length < place) cells.push('');
      cells[place] = kind === 's' ? shared[Number(v)] ?? '' : kind === 'inlineStr' ? texts(inside) : kind === 'b' ? (v === '1' ? 'yes' : 'no') : kind === 'e' ? '' : kind === 'str' ? unescape(v ?? '') : v === undefined ? '' : look ? dayText(Number(v), look === 'time') : number(v);
    }
    if (cells.some((c) => c.trim() !== '')) out.push(cells);
  }
  return out;
}
/** Excel keeps 0.1 as 0.10000000000000001. */
const number = (v: string): string => (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(v) && v.length > 15 ? String(Number(Number(v).toPrecision(15))) : v);

/** One sheet with a bold first row. Numbers stay numbers, so people can add them up. */
export function writeXlsx(head: readonly string[], rows: Iterable<readonly unknown[]>, name = 'Sheet1'): Buffer {
  const cell = (v: unknown, style = '') => { if (v === null || v === undefined || v === '') return `<c${style}/>`; if (typeof v === 'number' && Number.isFinite(v)) return `<c${style}><v>${v}</v></c>`; return `<c${style} t="inlineStr"><is><t xml:space="preserve">${escape(words(v)).slice(0, 32_000)}</t></is></c>`; };
  const body: string[] = [`<row>${head.map((h) => cell(h, ' s="1"')).join('')}</row>`];
  for (const r of rows) body.push(`<row>${r.map((v) => cell(v)).join('')}</row>`);
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack = 'http://schemas.openxmlformats.org/package/2006', kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    { name: '[Content_Types].xml', bytes: Buffer.from(`${x}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${kind}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}.styles+xml"/></Types>`) },
    { name: '_rels/.rels', bytes: Buffer.from(`${x}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: 'xl/workbook.xml', bytes: Buffer.from(`${x}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${escape(name.replace(/[[\]:*?/\\]/g, ' ')).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', bytes: Buffer.from(`${x}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', bytes: Buffer.from(`${x}<styleSheet xmlns="${main}"><fonts count="2"><font/><font><b/></font></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`) },
    { name: 'xl/worksheets/sheet1.xml', bytes: Buffer.from(`${x}<worksheet xmlns="${main}"><sheetData>${body.join('')}</sheetData></worksheet>`) },
  ]);
}
