// Imports. A file is read in pieces, and every piece saves its records together with the place where the next one begins.
// So an import that is killed goes on at the next row, and no row is written twice.
import { createHash, randomBytes } from 'node:crypto';
import { reachOf, viewerFor } from '../access/reach.ts';
import { refresh } from '../access/groups.ts';
import { broken, notFound, Refused, system, tell, wrong, type Ref, type Tx } from '../core/action.ts';
import { csvLine, readCsv, shapeOf, type CsvShape } from '../core/csv.ts';
import { queue } from '../core/jobs.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import type { Job, Part, Runtime } from '../core/runtime.ts';
import { tables } from '../core/tables.ts';
import { isXlsx, readXlsx } from '../core/xlsx.ts';
import { writeMany, type RowIn, type RowOut } from '../objects/bulk.ts';
import { defOf, fieldsOf, type Def } from '../objects/fields.ts';
import { addFile, type Files } from '../objects/files.ts';
import { refreshEntries } from '../objects/search.ts';
import { rollUps } from '../objects/module.ts';

/** Kinds that people bring in as a file. */
export const IMPORTS: ReadonlySet<string> = new Set(['account', 'contact', 'lead', 'deal', 'product']);
/** The virtual field that puts a person at a company, by its name. */
export const COMPANY = 'company_name';
const OPEN: Readonly<Record<string, ReadonlySet<string>>> = { deal: new Set(['stage_id', 'closed_on']) };
const PIECE = 4 * 1024 * 1024, BATCH = 500, CHECKED = 50_000;
/** An import that is no bigger than this sends an event for every record. A bigger one sends a single event at its end. */
export const EVENTS_UP_TO = 1000;

const WORDS: Readonly<Record<string, readonly string[]>> = {
  name: ['name', 'full name', 'fullname', 'kunde', 'kundenname'], email: ['email', 'e-mail', 'mail', 'email address', 'e-mail-adresse', 'work email', 'business email', 'correo'], phone: ['phone', 'telephone', 'phone number', 'telefon', 'tel', 'mobile', 'mobile phone', 'handy', 'cell', 'work phone'],
  country: ['country', 'country code', 'land', 'pays', 'pais'], domain: ['domain', 'website', 'web site', 'web domain', 'url', 'webseite', 'homepage', 'company domain'], owner_id: ['owner', 'account owner', 'contact owner', 'deal owner', 'lead owner', 'salesperson', 'sales rep', 'betreuer', 'zustandig'],
  account_id: ['company', 'account', 'company name', 'account name', 'associated company', 'firma', 'unternehmen', 'customer'], [COMPANY]: ['company', 'company name', 'account', 'account name', 'firma', 'unternehmen', 'organisation', 'organization', 'employer', 'associated company'],
  parent_id: ['parent', 'parent company', 'parent account', 'konzern'], company: ['company', 'company name', 'firma', 'unternehmen', 'organisation', 'organization'], source: ['source', 'lead source', 'quelle', 'origin'], status: ['status', 'lead status'],
  stage_id: ['stage', 'deal stage', 'phase', 'pipeline stage'], amount: ['amount', 'value', 'deal value', 'deal amount', 'betrag', 'wert', 'umsatz'], close_date: ['close date', 'expected close', 'expected close date', 'abschluss', 'abschlussdatum', 'closing date'], closed_on: ['closed on', 'closed date'], next_step: ['next step', 'nachster schritt'],
  code: ['code', 'sku', 'product code', 'article number', 'artikelnummer'], unit: ['unit', 'einheit'], description: ['description', 'beschreibung'], kind: ['kind', 'type', 'art'],
};
const plain = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/[_\-./]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
export interface Column { column: string; field?: string; sureness: number }

/** Guesses the field of each column from its heading, and from what stands below it. */
export function suggest(type: string, heads: readonly string[], sample: readonly (readonly string[])[], defs: ReadonlyMap<string, Def>): Column[] {
  const open = [...defs.values()].filter((d) => !d.fixed || OPEN[type]?.has(d.name)), names = [...open.map((d) => d.name), ...(type === 'contact' ? [COMPANY] : [])], used = new Set<string>();
  const looks = heads.map((h, i) => {
    const p = plain(h), values = sample.map((r) => (r[i] ?? '').trim()).filter(Boolean), all = (re: RegExp) => values.length > 0 && values.filter((v) => re.test(v)).length >= values.length * 0.8;
    const fit = (name: string): number => {
      const d = defs.get(name);
      if (p === plain(name) || (d && p === plain(d.label))) return 1;
      if ((d ? !d.custom : true) && WORDS[name]?.some((w) => plain(w) === p)) return 0.95;
      if (d?.kind === 'email' && all(/^\S+@\S+\.\S+$/)) return p.includes('mail') ? 0.9 : 0.75;
      if (d?.kind === 'phone' && all(/^[+(\d][\d\s()/.-]{6,}$/)) return 0.6;
      const words = p.split(' '), want = plain(d?.label ?? name).split(' '), both = want.filter((w) => words.includes(w)).length;
      return both ? 0.6 * (both / Math.max(words.length, want.length)) : 0;
    };
    return names.map((name) => ({ i, name, fit: fit(name) }));
  }).flat().filter((x) => x.fit >= 0.55).sort((a, b) => b.fit - a.fit || a.i - b.i), taken = new Map<number, { name: string; fit: number }>();
  for (const l of looks) if (!taken.has(l.i) && !used.has(l.name)) { taken.set(l.i, l); used.add(l.name); }
  return heads.map((column, i) => { const t = taken.get(i); return t ? { column, field: t.name, sureness: Math.round(t.fit * 100) / 100 } : { column, sureness: 0 }; });
}
/** "1.234,50 €" and "1,234.50" are both an amount. The last sign of the two says where the cents begin. */
export function amountOf(text: string): { amount: string; currency?: string } | undefined {
  const cur = /[A-Z]{3}/.exec(text.toUpperCase())?.[0] ?? ({ '€': 'EUR', '$': 'USD', '£': 'GBP', '¥': 'JPY', '₹': 'INR' } as Record<string, string>)[/[€$£¥₹]/.exec(text)?.[0] ?? ''], n = text.replace(/[^\d.,'\-]/g, '');
  if (!/\d/.test(n)) return undefined;
  const dot = n.lastIndexOf('.'), comma = n.lastIndexOf(','), at = Math.max(dot, comma), both = dot >= 0 && comma >= 0, one = (n.match(/[.,]/g) ?? []).length === 1, after = n.length - at - 1;
  const cents = at >= 0 && (both || (one && after !== 3)) ? at : -1, whole = (cents >= 0 ? n.slice(0, cents) : n).replace(/[^\d-]/g, ''), rest = cents >= 0 ? n.slice(cents + 1).replace(/\D/g, '') : '';
  return { amount: rest ? `${whole || '0'}.${rest}` : whole, ...(cur ? { currency: cur } : {}) };
}
/** Dates as people write them. Two numbers that could both be the month are read as day first, unless another row of the file proves the opposite. */
export function dateOf(text: string, monthFirst: boolean): string | undefined {
  const t = text.trim(), iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t), other = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(t);
  const [y, m, d] = iso ? [iso[1]!, iso[2]!, iso[3]!] : other ? (monthFirst ? [other[3]!, other[1]!, other[2]!] : [other[3]!, other[2]!, other[1]!]) : ['', '', ''];
  if (!y) return undefined;
  const out = `${y.length === 2 ? `20${y}` : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, at = new Date(`${out}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === out ? out : undefined;
}
const COUNTRIES: Readonly<Record<string, string>> = { germany: 'DE', deutschland: 'DE', austria: 'AT', osterreich: 'AT', switzerland: 'CH', schweiz: 'CH', france: 'FR', frankreich: 'FR', italy: 'IT', italien: 'IT', spain: 'ES', spanien: 'ES', netherlands: 'NL', niederlande: 'NL', belgium: 'BE', belgien: 'BE', luxembourg: 'LU', poland: 'PL', polen: 'PL', denmark: 'DK', sweden: 'SE', norway: 'NO', finland: 'FI', ireland: 'IE', portugal: 'PT', 'united kingdom': 'GB', 'great britain': 'GB', uk: 'GB', england: 'GB', 'united states': 'US', 'united states of america': 'US', usa: 'US', canada: 'CA', mexico: 'MX', brazil: 'BR', australia: 'AU', 'new zealand': 'NZ', japan: 'JP', china: 'CN', india: 'IN', singapore: 'SG', 'south korea': 'KR', 'south africa': 'ZA', israel: 'IL', turkey: 'TR', 'united arab emirates': 'AE', 'czech republic': 'CZ', czechia: 'CZ', hungary: 'HU', romania: 'RO', greece: 'GR', bulgaria: 'BG', croatia: 'HR', slovakia: 'SK', slovenia: 'SI' };

export interface Mapping { /** The field of each column, by its heading. */ fields: Record<string, string>; monthFirst: boolean; currency: string; shape: CsvShape; heads: string[] }
/** One row of the file as values of a record. */
export function valuesOf(cells: readonly string[], m: Mapping, defs: ReadonlyMap<string, Def>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [i, head] of m.heads.entries()) {
    const field = m.fields[head], raw = (cells[i] ?? '').trim(), d = field ? defs.get(field) : undefined;
    if (!field) continue;
    if (!raw) { if (!(field in out)) out[field] = null; continue; }
    if (field === 'country') out[field] = COUNTRIES[plain(raw)] ?? raw;
    else if (d?.kind === 'money') { const a = amountOf(raw); out[field] = a ? { amount: a.amount, currency: a.currency ?? m.currency } : raw; }
    else if (d?.kind === 'number') { const a = amountOf(raw); out[field] = a?.amount ?? raw; }
    else if (d?.kind === 'date') out[field] = dateOf(raw, m.monthFirst) ?? raw;
    else if (d?.kind === 'time') { const day = dateOf(raw, m.monthFirst); out[field] = day && !/T/.test(raw) ? `${day}T${/\b(\d{1,2}:\d{2}(:\d{2})?)\b/.exec(raw)?.[1]?.padStart(5, '0') ?? '00:00'}Z` : raw; }
    else out[field] = raw;
  }
  return out;
}

export interface Read { rows: string[][]; shape: CsvShape; heads: string[]; total: number; csv?: { bytes: number; sha: string; key: string }; name: string }
/** Reads the whole file once for the try. An Excel file becomes text first, because only text can be read in pieces. */
export async function readFile(files: Files, tenantId: string, f: { key: string; name: string }): Promise<Read> {
  let bytes = await files.get(f.key), csv: Read['csv'];
  if (isXlsx(bytes)) {
    bytes = Buffer.from(readXlsx(bytes).map((r) => r.map((c) => (/[",\n\r]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(',')).join('\r\n'));
    csv = { bytes: bytes.length, sha: createHash('sha256').update(bytes).digest('hex'), key: `${tenantId}/imports/${randomBytes(16).toString('hex')}` };
    await files.put(csv.key, bytes, 'text/csv');
  }
  const shape = csv ? { separator: ',', encoding: 'utf-8' as const, skip: 0 } : shapeOf(bytes), all = readCsv(bytes, shape, shape.skip, true), first = all.shift();
  if (!first || !all.length) throw broken('this file has no rows');
  const count = new Map<string, number>(), heads = first.cells.map((h, i) => { const n = h.trim() || `Column ${i + 1}`, k = (count.get(n) ?? 0) + 1; count.set(n, k); return k > 1 ? `${n} (${k})` : n; });
  return { rows: all.slice(0, CHECKED).map((r) => r.cells), shape, heads, total: all.length, ...(csv ? { csv } : {}), name: f.name };
}
/** A day above 12 in the first place of any row says that the day comes first, and one in the second place says that the month does. */
export const monthFirst = (rows: readonly (readonly string[])[], columns: readonly number[]): boolean => { for (const r of rows) for (const c of columns) { const x = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}\b/.exec((r[c] ?? '').trim()); if (x && Number(x[1]) > 12) return false; if (x && Number(x[2]) > 12) return true; } return false; };

export async function planFor(tx: Tx, type: string, r: Read, given: Record<string, unknown> | undefined): Promise<{ mapping: Mapping; columns: Column[]; defs: Map<string, Def> }> {
  if (!IMPORTS.has(type) && !isCustom(type)) throw wrong('type', `a list of ${nameOf(type)} records can't be imported`);
  const defs = await fieldsOf(tx, type), columns = suggest(type, r.heads, r.rows.slice(0, 200), defs), fields: Record<string, string> = {};
  if (given) for (const [column, f] of Object.entries(given)) {
    if (!r.heads.includes(column)) throw wrong('mapping', `the file has no column called ${column.slice(0, 60)}`);
    if (f === null || f === '') { delete fields[column]; const c = columns.find((x) => x.column === column)!; delete c.field; c.sureness = 1; continue; }
    const d = defOf(defs, String(f)), name = d?.name ?? (type === 'contact' && f === COMPANY ? COMPANY : undefined);
    if (!name || (d?.fixed && !OPEN[type]?.has(d.name))) throw wrong('mapping', `there is no field called ${String(f).slice(0, 60)} that an import can fill`);
    const c = columns.find((x) => x.column === column)!; c.field = name; c.sureness = 1;
  }
  for (const c of columns) if (c.field) fields[c.column] = c.field;
  if (new Set(Object.values(fields)).size !== Object.values(fields).length) throw wrong('mapping', 'two columns can\'t fill the same field');
  if (!Object.keys(fields).length) throw wrong('mapping', 'say which column fills which field');
  const days = r.heads.flatMap((h, i) => (['date', 'time'].includes(defs.get(fields[h] ?? '')?.kind ?? '') ? [i] : [])), currency = (await tx.query<{ c: string }>('select reporting_currency::text as c from app.tenant')).rows[0]?.c ?? 'EUR';
  return { mapping: { fields, monthFirst: monthFirst(r.rows, days), currency, shape: r.shape, heads: r.heads }, columns, defs };
}
/** The fields that say "this is the same record". */
export function matchFor(type: string, defs: ReadonlyMap<string, Def>, fields: readonly string[], given?: readonly string[]): string[] {
  if (given) { for (const g of given) { const d = defOf(defs, g); if (!d || !fields.includes(d.name)) throw wrong('matchOn', `${g.slice(0, 60)} isn't one of the columns of this import`); if (d.custom && !d.unique && !d.filterable) throw wrong('matchOn', `${d.label} has no index, so it can't be used to find records`); } return given.map((g) => defOf(defs, g)!.name); }
  const first = { account: ['domain', 'name'], contact: ['email'], lead: ['email'], product: ['code'] }[type]?.filter((f) => fields.includes(f)) ?? [], own = [...defs.values()].filter((d) => d.unique && fields.includes(d.name)).map((d) => d.name);
  return own.length ? own : type === 'account' ? first.slice(0, 1) : first;
}

/** Tries rows and takes everything back. */
export async function tryRows(tx: Tx, type: string, rows: readonly (readonly string[])[], m: Mapping, defs: ReadonlyMap<string, Def>, matchOn: readonly string[], userId: string): Promise<{ add: number; change: number; problems: { row: number; column: string; why: string }[] }> {
  let add = 0, change = 0; const problems: { row: number; column: string; why: string }[] = [], byField = new Map(Object.entries(m.fields).map(([c, f]) => [defs.get(f)?.label ?? f, c]));
  await tx.query('savepoint trying');
  try {
    for (let i = 0; i < rows.length; i += BATCH) for (const o of await writeRows(tx, type, rows.slice(i, i + BATCH).map((cells, n) => ({ at: i + n + 2, values: valuesOf(cells, m, defs) })), { matchOn, userId, runId: null, name: 'try' })) {
      if (o.result === 'added') add += 1; else if (o.result === 'changed') change += 1;
      else if (o.result === 'failed' && problems.length < 200) for (const why of (o.why ?? '').split('; ')) { const [label, ...rest] = why.split(': '); problems.push({ row: o.at, column: (rest.length && byField.get(label!)) || '', why: rest.length && byField.has(label!) ? rest.join(': ') : why }); }
    }
  } finally { await tx.query('rollback to savepoint trying'); }
  return { add, change, problems };
}
interface How { matchOn: readonly string[]; userId: string; runId: string | null; name: string }
async function writeRows(tx: Tx, type: string, rows: RowIn[], how: How): Promise<RowOut[]> {
  const v = await viewerFor(tx, how.userId, 'import.start'), companies = new Map<number, string>(), now = new Date();
  const lean = rows.map((r) => { const { [COMPANY]: c, ...values } = r.values; if (typeof c === 'string' && c) companies.set(r.at, c); return { ...r, values }; });
  const mayChange = async (ids: string[]) => { const reach = await reachOf(tx, v, ids.map((id) => ({ type, id }))); return new Set(ids.filter((id) => reach.get(`${type} ${id}`) === 'write')); };
  const columns: Record<string, unknown> = {};
  if (type === 'deal') { const s = (await tx.query<{ id: string }>(`select s.id from app.stage s join app.pipeline p on p.id = s.pipeline_id where s.kind = 'open' order by p.id, s.position limit 1`)).rows[0]; if (!s) throw broken('there is no pipeline yet, so deals can\'t be imported'); columns.stage_id = s.id; }
  if (type === 'product') columns.kind = 'once';
  const out = await writeMany(tx, type, lean, { by: how.userId, runId: how.runId, source: `import of ${how.name}`, matchOn: how.matchOn, now, mayChange, columns, ...(OPEN[type] ? { open: OPEN[type] } : {}) });
  if (companies.size) await atCompanies(tx, out.flatMap((o) => { const c = companies.get(o.at); return o.id && c ? [{ contact: o.id, company: c }] : []; }), how, now);
  return out;
}
/** Puts people at their companies. A company that isn't there yet is added once. */
async function atCompanies(tx: Tx, list: { contact: string; company: string }[], how: How, now: Date): Promise<void> {
  if (!list.length) return;
  const names = [...new Map(list.map((x) => [x.company.toLowerCase(), x.company])).entries()], find = async () => new Map((await tx.query<{ id: string; k: string }>('select min(id::text) as id, lower(name) as k from app.account where lower(name) = any ($1) and deleted_at is null group by 2', [names.map(([k]) => k)])).rows.map((r) => [r.k, r.id]));
  let have = await find();
  const missing = names.filter(([k]) => !have.has(k));
  if (missing.length) { await writeMany(tx, 'account', missing.map(([, name], at) => ({ at, values: { name } })), { by: how.userId, runId: how.runId, source: `import of ${how.name}`, now }); have = await find(); }
  await tx.query(`insert into app.account_contact (tenant_id, account_id, contact_id) select app.tenant(), x.account, x.contact from jsonb_to_recordset($1::jsonb) as x (account uuid, contact uuid) on conflict do nothing`, [JSON.stringify(list.flatMap((x) => { const a = have.get(x.company.toLowerCase()); return a ? [{ account: a, contact: x.contact }] : []; }))]);
  const accounts = [...new Set(names.flatMap(([k]) => have.get(k) ?? []))];
  await refreshEntries(tx, 'account', accounts); await refresh(tx, 'account', accounts);
}

interface Input { importId: string }
/** One piece of an import: a few megabytes of the file, written in batches. */
export async function runImport(job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const { importId } = job.input as Input, at = job.cursor as { from?: number; row?: number }, files = rt.ports.files;
  if (!files) throw new Refused('there is no file store here', 'outside_down');
  const first = await rt.for(tenantId, async (tx) => (await tx.query<{ type: string; mapping: Mapping; match_on: string[]; status: string; key: string; name: string; bytes: number; user: string; total: number | null }>(
    `select i.object_type as type, i.mapping, i.match_on, i.status, f.store_key as key, f.name, f.bytes, i.started_by as user, i.rows_total as total from app.import_job i join app.file f on f.id = i.file_id where i.id = $1`, [importId])).rows[0]);
  if (!first) throw notFound('import');
  if (!['ready', 'running'].includes(first.status)) return { finished: true };
  const { mapping: m, type } = first, from = at.from ?? m.shape.skip, bytes = await files.get(first.key, from, from + PIECE), last = from + bytes.length >= first.bytes;
  let rows = readCsv(bytes, m.shape, 0, last), row = at.row ?? 1;
  if (!rows.length && !last) throw broken('one row of this file is longer than 4 MB');
  const end = from + (rows.at(-1)?.end ?? bytes.length);
  if (at.from === undefined) { rows = rows.slice(1); row = 2; }                              // row 1 holds the headings, so the numbers are the same as in a spreadsheet
  let did = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH), begin = row + i;
    did += await rt.for(tenantId, async (tx) => {
      const now = (await tx.query<{ next_row: number; status: string }>('select next_row, status from app.import_job where id = $1 for update', [importId])).rows[0];
      // Somebody took the import back, or another worker wrote these rows already.
      if (!now || !['ready', 'running'].includes(now.status) || now.next_row >= begin + batch.length) return 0;
      const defs = await fieldsOf(tx, type), out = await writeRows(tx, type, batch.map((r, n) => ({ at: begin + n, values: valuesOf(r.cells, m, defs) })), { matchOn: first.match_on, userId: first.user, runId: job.actionRun, name: first.name });
      await tx.query(`insert into app.import_row (tenant_id, job_id, row_no, result, record_id, was, error) select app.tenant(), $1, x.at, x.result, x.id, x.was, x.why from jsonb_to_recordset($2::jsonb) as x (at integer, result text, id uuid, was jsonb, why text)`, [importId, JSON.stringify(out.map((o) => ({ ...o, why: o.result === 'failed' ? o.why ?? 'unknown' : null })))]);
      await tx.query(`update app.import_job set status = 'running', next_row = $2, rows_failed = rows_failed + $3 where id = $1`, [importId, begin + batch.length, out.filter((o) => o.result === 'failed').length]);
      await afterRows(tx, type, out, job.actionRun ?? job.id, (first.total ?? Infinity) <= EVENTS_UP_TO);
      return batch.length;
    });
  }
  if (!last) return { cursor: { from: end, row: row + rows.length }, did, ...(first.total === null ? {} : { total: first.total }) };
  return { ...(await endImport(rt, tenantId, importId, type, first.user, m)), did };
}
/** The event of a kind. Cases are called differently, and the customer's own kinds share one. */
const topic = (type: string, what: 'created' | 'changed') => (type === 'product' ? 'catalog.changed' : ['account', 'contact', 'lead', 'deal'].includes(type) ? `${type}.${what}` : `record.${what}`);
async function afterRows(tx: Tx, type: string, out: readonly RowOut[], run: string, events: boolean): Promise<void> {
  const ids = out.flatMap((o) => (o.id && (o.result === 'added' || o.result === 'changed') ? [o.id] : []));
  if (!ids.length) return;
  if (events) { for (const o of out) if (o.id && (o.result === 'added' || o.result === 'changed')) await tell(tx, system(), topic(type, o.result === 'added' ? 'created' : 'changed'), { type, id: o.id }, run); return; }
  await refreshEntries(tx, type, ids); await refresh(tx, type, ids); await rollUps(tx, new Map([[type, new Set(ids)]]), [], run);
}
/** Counts, and a file with every row that didn't work, so that a person can repair these rows and import them again. */
async function endImport(rt: Runtime, tenantId: string, importId: string, type: string, userId: string, m: Mapping): Promise<Part> {
  const failed = await rt.for(tenantId, async (tx) => (await tx.query<{ row_no: number; error: string }>(`select row_no, error from app.import_row where job_id = $1 and result = 'failed' order by row_no limit 100000`, [importId])).rows);
  let fileId: string | undefined;
  if (failed.length && rt.ports.files) {
    const f = await rt.for(tenantId, async (tx) => (await tx.query<{ key: string; name: string }>('select f.store_key as key, f.name from app.import_job i join app.file f on f.id = i.file_id where i.id = $1', [importId])).rows[0]!), why = new Map(failed.map((x) => [x.row_no, x.error])), lines = [csvLine([...m.heads, 'Row', 'What was wrong'])];
    let n = 0; for (const r of readCsv(await rt.ports.files.get(f.key), m.shape, m.shape.skip, true)) { n += 1; const w = why.get(n); if (w) lines.push(csvLine([...m.heads.map((_, i) => r.cells[i] ?? ''), n, w])); }
    const bytes = Buffer.from(`\ufeff${lines.join('')}`), key = `${tenantId}/imports/${importId}-errors`;
    await rt.ports.files.put(key, bytes, 'text/csv');
    fileId = await rt.for(tenantId, (tx) => addFile(tx, { name: `${f.name.replace(/\.\w+$/, '')} - rows to repair.csv`, mediaType: 'text/csv', bytes, key, userId, scan: 'clean' }));
  }
  return rt.for(tenantId, async (tx) => {
    const n = (await tx.query<{ added: number; changed: number; skipped: number; failed: number }>(`select count(*) filter (where result = 'added')::int as added, count(*) filter (where result = 'changed')::int as changed, count(*) filter (where result = 'skipped')::int as skipped, count(*) filter (where result = 'failed')::int as failed from app.import_row where job_id = $1`, [importId])).rows[0]!;
    const done = (await tx.query(`update app.import_job set status = 'done', ended_at = now() where id = $1 and status in ('ready', 'running') returning 1`, [importId])).rows.length;
    if (done) await tell(tx, system(), 'import.finished', { type: 'import_job', id: importId }, importId);
    return { finished: true, result: { type, ...n }, ...(fileId ? { fileId } : {}) };
  });
}

/** Takes an import back, from its last row to its first. A record that somebody changed since stays, and the list says so. */
export async function undoImport(tx: Tx, job: Job): Promise<Part> {
  const { importId } = job.input as Input, i = (await tx.query<{ type: string; status: string }>('select object_type as type, status from app.import_job where id = $1 for update', [importId])).rows[0];
  if (!i) return { finished: true };
  if (i.status !== 'undone') await tx.query(`update app.import_job set status = 'undone', ended_at = now() where id = $1`, [importId]);
  const before = (job.cursor as { before?: number }).before ?? 2_147_483_647, rows = (await tx.query<{ row_no: number; result: string; id: string; was: RowOut['was'] | null }>(`select row_no, result, record_id as id, was from app.import_row where job_id = $1 and row_no < $2 and result in ('added', 'changed') order by row_no desc limit 500`, [importId, before])).rows;
  if (!rows.length) return { finished: true };
  const table = tableOf(i.type), t = tables[table], problems: { record: string; why: string }[] = [], added = rows.filter((r) => r.result === 'added').map((r) => r.id);
  // A record that somebody edited, or that has work of its own by now, stays where it is.
  const gone = new Set((await tx.query<{ id: string }>(`update app."${table}" r set deleted_at = now(), version = version + 1, changed_at = now() where r.id = any ($1::uuid[]) and r.deleted_at is null and r.version = 1${BUSY[i.type] ? ` and not (${BUSY[i.type]!})` : ''} returning r.id`, [added])).rows.map((r) => r.id));
  await tx.query('delete from app.unique_value where record_id = any ($1::uuid[])', [[...gone]]);
  for (const id of added) if (!gone.has(id)) problems.push({ record: id, why: 'somebody worked with it since, so it stayed' });
  const defs = await fieldsOf(tx, i.type), back: RowIn[] = [], now = new Map((await tx.query<Record<string, unknown>>(`select * from app."${table}" where id = any ($1::uuid[]) and ${t.bin ? 'deleted_at is null' : 'true'}`, [rows.filter((r) => r.result === 'changed').map((r) => r.id)])).rows.map((r) => [String(r.id), r])), { present } = await import('../core/kinds.ts');
  for (const r of rows) if (r.result === 'changed') {
    const row = now.get(r.id), have = row && present(i.type, row), values: Record<string, unknown> = {};
    if (!have) { problems.push({ record: r.id, why: 'it isn\'t there any more' }); continue; }
    for (const [f, x] of Object.entries(r.was ?? {})) if (defs.get(f) && !defs.get(f)!.fixed) { if (JSON.stringify(have[f] ?? null) === JSON.stringify(x.is)) values[f] = x.was; else problems.push({ record: r.id, why: `${defs.get(f)!.label} was changed since, so it stayed` }); }
    if (Object.keys(values).length) back.push({ at: r.row_no, id: r.id, values });
  }
  if (back.length) await writeMany(tx, i.type, back, { by: job.forUser, runId: job.actionRun, source: 'undo of an import', now: new Date(), keepWhenEmpty: false });
  const all = rows.map((r) => r.id);
  for (const r of rows) if (r.result !== 'added' || gone.has(r.id)) await tell(tx, system(), r.result === 'added' ? 'record.deleted' : topic(i.type, 'changed'), { type: i.type, id: r.id }, job.actionRun ?? job.id);
  await refreshEntries(tx, i.type, all); await refresh(tx, i.type, all);
  return { did: rows.length, cursor: { before: rows.at(-1)!.row_no }, problems };
}
/** Work that hangs on an imported record, so that taking the import back would leave it without one. */
const BUSY: Readonly<Record<string, string>> = {
  account: `exists (select 1 from app.deal d where d.account_id = r.id and d.deleted_at is null) or exists (select 1 from app.support_case c where c.account_id = r.id and c.deleted_at is null) or exists (select 1 from app.contract c where c.account_id = r.id and c.deleted_at is null)`,
  contact: `exists (select 1 from app.support_case c where c.contact_id = r.id and c.deleted_at is null)`,
  deal: `exists (select 1 from app.quote q where q.deal_id = r.id and q.deleted_at is null)`,
};
export const startUndo = (tx: Tx, importId: string, userId: string | null): Promise<string> => queue(tx, 'import.undo', { importId }, { record: { type: 'import_job', id: importId } satisfies Ref, forUser: userId });
