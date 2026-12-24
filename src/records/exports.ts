// Exports. A list is written page by page with the same permissions as on the screen, so a file never holds more than its owner can see.
import { randomBytes } from 'node:crypto';
import { notFound, Refused } from '../core/action.ts';
import { csvLine, words } from '../core/csv.ts';
import type { Job, Part, Runtime } from '../core/runtime.ts';
import { tables } from '../core/tables.ts';
import { isCustom, tableOf } from '../core/names.ts';
import { KINDS } from '../core/kinds.ts';
import { writeXlsx } from '../core/xlsx.ts';
import { fieldsOf } from '../objects/fields.ts';
import { addFile } from '../objects/files.ts';
import { find } from '../objects/find.ts';

/** Only records of the customer's own work can be exported, and never the product's own tables. */
export const cantExport = (type: string): boolean => !(type in KINDS || isCustom(type)) || !tables[tableOf(type)].key.includes('id');
const PAGE = 1000, PAGES = 5, MOST = { csv: 1_000_000, xlsx: 200_000 } as const;
interface What { type: string; filter: any; columns: string[]; format: 'csv' | 'xlsx' }

/** One piece: up to 5,000 records. The pieces lie in the file store until the last one is there. */
export async function runExport(job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const { exportId } = job.input as { exportId: string }, at = job.cursor as { after?: string; piece?: number; rows?: number; store?: string }, files = rt.ports.files;
  if (!files) throw new Refused('there is no file store here', 'outside_down');
  const j = await rt.for(tenantId, async (tx) => (await tx.query<{ what: What; user: string; status: string }>(`update app.export_job set status = 'running' where id = $1 and status in ('waiting', 'running') returning what, asked_by as user, status`, [exportId])).rows[0]);
  if (!j) return { finished: true };
  const { what } = j, piece = at.piece ?? 0, store = at.store ?? `${tenantId}/exports/${exportId}-${randomBytes(8).toString('hex')}`, out: unknown[][] = [];
  let { after } = at, end = false;
  for (let n = 0; n < PAGES && !end; n += 1) {
    // Each page asks again what this person may see, so a right that is taken away in the middle ends the export.
    const page = await rt.for(tenantId, (tx) => find(tx, j.user, { type: what.type, filter: what.filter, columns: what.columns, page: PAGE, ...(after ? { after } : {}) }, 'export.start'));
    for (const r of page.rows) { const names = (r.$names ?? {}) as Record<string, string>; out.push(what.columns.map((c) => names[c] ?? r[c] ?? null)); }
    after = page.next; end = !after;
  }
  const rows = (at.rows ?? 0) + out.length;
  await files.put(`${store}/${piece}`, Buffer.from(JSON.stringify(out)), 'application/json');
  if (!end && rows < MOST[what.format]) return { cursor: { after, piece: piece + 1, rows, store }, did: out.length };
  const heads = await rt.for(tenantId, async (tx) => { const defs = await fieldsOf(tx, what.type); return what.columns.map((c) => defs.get(c)?.label ?? c); });
  let bytes: Buffer;
  const load = async function* () { for (let n = 0; n <= piece; n += 1) yield JSON.parse(Buffer.from(await files.get(`${store}/${n}`)).toString()) as unknown[][]; };
  if (what.format === 'csv') { const parts = [`\ufeff${csvLine(heads)}`]; for await (const p of load()) parts.push(p.map(csvLine).join('')); bytes = Buffer.from(parts.join('')); }
  else { const all: unknown[][] = []; for await (const p of load()) for (const r of p) all.push(r.map((v) => (typeof v === 'number' ? v : typeof v === 'object' && v !== null && 'amount' in v ? Number((v as { amount: string }).amount) : words(v)))); bytes = writeXlsx(heads, all, KINDS[what.type]?.many ?? what.type); }
  const name = `${(KINDS[what.type]?.many ?? what.type).toLowerCase()}-${new Date().toISOString().slice(0, 10)}.${what.format}`, mediaType = what.format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  await files.put(store, bytes, mediaType);
  for (let n = 0; n <= piece; n += 1) await files.remove(`${store}/${n}`);
  const fileId = await rt.for(tenantId, async (tx) => {
    const id = await addFile(tx, { name, mediaType, bytes, key: store, userId: j.user, scan: 'clean' });
    if (!(await tx.query(`update app.export_job set status = 'done', rows_out = $2, file_id = $3 where id = $1 returning 1`, [exportId, rows, id])).rows.length) throw notFound('export');
    return id;
  });
  return { finished: true, did: out.length, total: rows, fileId, result: { type: what.type, rows, ...(end ? {} : { cut: `the file ends after ${MOST[what.format].toLocaleString('en')} rows` }) } };
}
/** An export can be opened for seven days. Then its bytes go for good. */
export async function endExports(rt: Runtime, tenantId: string, all = false): Promise<void> {
  if (!rt.ports.files) return;
  const old = await rt.for(tenantId, async (tx) => (await tx.query<{ id: string; file: string; key: string }>(`select e.id, f.id as file, f.store_key as key from app.export_job e join app.file f on f.id = e.file_id where f.deleted_at is null and ($1 or e.ends_at < now()) limit 200`, [all])).rows);
  for (const f of old) { await rt.ports.files.remove(f.key); await rt.for(tenantId, async (tx) => { await tx.query('update app.export_job set file_id = null where id = $1', [f.id]); await tx.query('update app.job set file_id = null where file_id = $1', [f.file]); await tx.query('delete from app.file where id = $1', [f.file]); }); }
  if (old.length === 200) await endExports(rt, tenantId, all);
}
/** Files that somebody imported hold names and addresses. They go a month after the import, or at once when a person asked to be forgotten. */
export async function endImports(rt: Runtime, tenantId: string, all = false): Promise<void> {
  if (!rt.ports.files) return;
  const old = await rt.for(tenantId, async (tx) => (await tx.query<{ file: string; key: string }>(`select distinct f.id as file, f.store_key as key from app.file f where f.deleted_at is null and (f.id in (select i.file_id from app.import_job i where i.status in ('done', 'undone', 'failed') and ($1 or i.ended_at < now() - interval '30 days')) or f.id in (select j.file_id from app.job j where j.kind = 'import.run' and j.state = 'done' and ($1 or j.ended_at < now() - interval '30 days'))) limit 200`, [all])).rows);
  for (const f of old) { await rt.ports.files.remove(f.key); await rt.for(tenantId, (tx) => tx.query(`update app.file set deleted_at = now(), name = 'deleted import', sha256 = '' where id = $1`, [f.file])); }
  if (old.length === 200) await endImports(rt, tenantId, all);
}
