// Copies one tenant out and in. One tool for four jobs: restore to a chosen time, move to an own database, sandbox, and full export. SPEC.md 6.11.
// It signs in as crm_mover, which is held by the same lock as the app, so it can't touch another tenant even by mistake.
import type { Db, Tx } from '../core/action.ts';

/** The log and the list of deleted people never go back in time. */
export const NEVER_GO_BACK = ['audit_entry', 'audit_seal', 'person_key', 'forgotten_person', 'privacy_request', 'restore_job', 'usage_day'] as const;
export type Row = Record<string, unknown>;
export type Copy = Map<string, Row[]>;

/** Every table of the app with its columns. Parts of a split table are left out, because the whole table covers them. */
export async function allTables(tx: Tx): Promise<{ name: string; columns: string[] }[]> {
  return (await tx.query<{ name: string; columns: string[] }>(`select c.relname as name, array_agg(a.attname::text order by a.attnum) as columns from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
    where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relispartition and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' group by c.relname order by c.relname`)).rows;
}
const inTenant = <T>(db: Db, tenantId: string, work: (tx: Tx) => Promise<T>) => db.transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [tenantId]); return work(tx); });

export async function readTenant(db: Db, tenantId: string): Promise<Copy> {
  return inTenant(db, tenantId, async (tx) => {
    const out: Copy = new Map();
    for (const t of await allTables(tx)) out.set(t.name, (await tx.query<{ row: Row }>(`select to_jsonb(x) as row from app."${t.name}" x`)).rows.map((r) => r.row));
    return out;
  });
}
const BATCH = 1000;
async function add(tx: Tx, table: string, columns: string[], rows: Row[]) {
  const list = columns.map((c) => `"${c}"`).join(', ');
  for (let i = 0; i < rows.length; i += BATCH) await tx.query(`insert into app."${table}" (${list}) select ${list} from jsonb_populate_recordset(null::app."${table}", $1::jsonb)`, [JSON.stringify(rows.slice(i, i + BATCH))]);
}
/** Puts a tenant into a database that doesn't have it yet. All links are checked before it counts. */
export async function writeTenant(db: Db, tenantId: string, copy: Copy): Promise<void> {
  await inTenant(db, tenantId, async (tx) => {
    await tx.query('set constraints all deferred');
    for (const t of await allTables(tx)) await add(tx, t.name, t.columns, copy.get(t.name) ?? []);
  });
}
/** Takes one tenant back to an older copy, in one transaction. afterwards runs in it too, so deleted people are deleted again before anybody sees them. */
export async function replaceTenant(db: Db, tenantId: string, copy: Copy, afterwards: (tx: Tx) => Promise<void>): Promise<{ table: string; before: number; after: number }[]> {
  return inTenant(db, tenantId, async (tx) => {
    await tx.query('set constraints all deferred');
    const tables = (await allTables(tx)).filter((t) => !(NEVER_GO_BACK as readonly string[]).includes(t.name)), out: { table: string; before: number; after: number }[] = [];
    for (const t of tables) out.push({ table: t.name, before: (await tx.query<{ n: number }>(`with gone as (delete from app."${t.name}" returning 1) select count(*)::int as n from gone`)).rows[0]!.n, after: copy.get(t.name)?.length ?? 0 });
    for (const t of tables) await add(tx, t.name, t.columns, copy.get(t.name) ?? []);
    await afterwards(tx);
    return out;
  });
}
