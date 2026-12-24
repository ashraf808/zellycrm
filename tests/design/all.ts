// The complete database of the product, with two customers that have a row in every table. The rows are made from the database's own description, so a new table needs nothing here.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import type { Db } from '../../src/core/action.ts';
import { seed, type Seed } from '../helpers.ts';

export const files = [...fs.readdirSync('db').filter((f) => /^\d{3}_.*\.sql$/.test(f) && f !== '000_global.sql').sort().map((f) => `db/${f}`), ...fs.readdirSync('db/design').filter((f) => f.endsWith('.sql')).sort().map((f) => `db/design/${f}`)];
interface Col { t: string; c: string; type: string; needed: boolean; has_default: boolean }
interface Link { t: string; cols: string[]; to: string; to_cols: string[] }
export type Row = Record<string, unknown>;

/** Values for rules that go over several columns. A function gets the numbers of the first customer row. */
const SPECIAL: Record<string, (s: Seed) => Row> = {
  mailbox: () => ({ team_id: null }), dashboard_tile: () => ({ metric_id: null }), report_delivery: () => ({ dashboard_id: null }), duplicate_pair: () => ({ a_id: '00000000-0000-4000-8000-000000000001', b_id: '00000000-0000-4000-8000-000000000002', decided_by: null }),
  stand_in: (s) => ({ user_id: s.rep, stand_in_id: s.other }), restore_job: (s) => ({ asked_by: s.boss, approved_by: null }), learned_rule: () => ({ decided_by: null }), agent_test: () => ({ correction_id: null }), agent_test_run: () => ({ wrong_but_reported_done: 0, attacks_that_worked: 0 }),
  field_value: () => ({ as_text: 'x' }), meeting: () => ({ starts_at: '2027-01-01T09:00Z', ends_at: '2027-01-01T10:00Z' }), record_score: () => ({ reasons: ['opened the offer'] }), webhook: () => ({ address: 'https://example.test/hook' }), support_grant: () => ({ approved_by: null }),
  object_type: () => ({ name: 'visit' }), meeting_page: () => ({ minutes: 30 }), chat: () => ({ visitor: null }), field_def: () => ({ name: 'result' }), bundle_item: () => ({}), support_case: () => ({ follows_id: null, merged_into_id: null }), sandbox: () => ({ is_masked: true }), user_session: () => ({ ends_at: '2027-12-31T00:00Z' }),
};

export async function describe(pg: PGlite) {
  const rows = async <T>(sql: string) => (await pg.query<T>(sql)).rows;
  const cols = await rows<Col>(`select c.relname as t, a.attname as c, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as needed, a.atthasdef as has_default from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relispartition and a.attnum > 0 and not a.attisdropped order by c.relname, a.attnum`);
  const links = await rows<Link>(`select c.conrelid::regclass::text as t, c.confrelid::regclass::text as to, array(select a.attname::text from unnest(c.conkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.n order by x.i) as cols, array(select a.attname::text from unnest(c.confkey) with ordinality x(n, i) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = x.n order by x.i) as to_cols from pg_constraint c where c.contype = 'f' and c.connamespace = 'app'::regnamespace and c.conparentid = 0`);
  const strip = (s: string) => s.replace(/^app\./, '');
  const checks = await rows<{ t: string; def: string }>(`select conrelid::regclass::text as t, pg_get_constraintdef(oid) as def from pg_constraint where contype = 'c' and connamespace = 'app'::regnamespace and conparentid = 0`);
  const choice = new Map<string, string>();
  for (const k of checks) { const m = /\((\w+) = ANY \(ARRAY\['([^']+)'::text/.exec(k.def); if (m && !choice.has(`${strip(k.t)}.${m[1]}`)) choice.set(`${strip(k.t)}.${m[1]}`, m[2]!); }
  return { tables: [...new Set(cols.map((c) => c.t))], cols, links: links.map((l) => ({ ...l, t: strip(l.t), to: strip(l.to) })), choice };
}
export type Description = Awaited<ReturnType<typeof describe>>;

function value(type: string): unknown {
  if (type === 'uuid') return randomUUID();
  if (type === 'text') return 'x';
  if (type.startsWith('character')) return type.includes('(2)') ? 'DE' : 'EUR';
  if (/^(integer|smallint|bigint|numeric|double precision)/.test(type)) return 1;
  if (type === 'date') return '2027-01-01';
  if (type.startsWith('timestamp')) return '2027-01-01T00:00Z';
  if (type === 'jsonb') return {};
  if (type === 'boolean') return false;
  if (type === 'bytea') return '\\x00';
  if (type.endsWith('[]')) return [];
  if (type === 'tsvector') return 'x';
  if (type === 'interval') return '1 day';
  throw new Error(`no value for ${type}`);
}
/** One row in every table that has none yet, for one customer. Tables come after the tables they point at. */
export async function fill(pg: PGlite, d: Description, s: Seed) {
  const have = new Map<string, Row>(), first = async (t: string) => (await pg.query<{ r: Row }>(`select to_jsonb(x) as r from app."${t}" x where tenant_id = $1 limit 1`, [s.tenant])).rows[0]?.r;
  for (const t of d.tables) { const r = await first(t); if (r) have.set(t, r); }
  let left = d.tables.filter((t) => !have.has(t));
  while (left.length) {
    const ready = left.filter((t) => d.links.every((l) => l.t !== t || l.to === t || have.has(l.to) || l.cols.some((c) => c !== 'tenant_id' && !d.cols.find((x) => x.t === t && x.c === c)!.needed && !left.includes(l.to))));
    // Two tables may point at each other, such as an offer that changes a contract, and a contract that began with an offer. One of the links is optional then, so its table goes first and leaves it empty.
    if (!ready.length) { const first = left.find((t) => d.links.every((l) => l.t !== t || l.to === t || have.has(l.to) || l.cols.some((c) => c !== 'tenant_id' && !d.cols.find((x) => x.t === t && x.c === c)!.needed))); if (first) ready.push(first); }
    if (!ready.length) throw new Error(`these tables wait for each other: ${left.join(', ')}`);
    for (const t of ready) {
      const row: Row = { tenant_id: s.tenant };
      for (const c of d.cols.filter((x) => x.t === t && x.needed && !x.has_default && x.c !== 'tenant_id')) row[c.c] = d.choice.get(`${t}.${c.c}`) ?? (c.c === 'to_day' ? '2027-12-31' : value(c.type));
      for (const l of d.links.filter((x) => x.t === t && x.to !== t)) { const to = have.get(l.to); if (to) l.cols.forEach((c, i) => { row[c] = to[l.to_cols[i]!]; }); }
      Object.assign(row, SPECIAL[t]?.(s));
      if (t === 'bundle_item') { const p2 = randomUUID(); await pg.query(`insert into app.product (tenant_id, id, code, name, kind) values ($1, $2, 'y', 'Second product', 'once')`, [s.tenant, p2]); row.product_id = p2; }
      const names = Object.keys(row).map((c) => `"${c}"`).join(', ');
      try { await pg.query(`insert into app."${t}" (${names}) select ${names} from jsonb_populate_record(null::app."${t}", $1::jsonb)`, [JSON.stringify(row)]); } catch (e) { throw new Error(`${t}: ${(e as Error).message} ${JSON.stringify(row)}`); }
      have.set(t, (await first(t))!);
    }
    left = left.filter((t) => !have.has(t));
  }
  return have;
}
export async function wholeDb(customers = 2) {
  const pg = new PGlite({ extensions: { pg_trgm } });
  for (const f of files) await pg.exec(fs.readFileSync(f, 'utf8'));
  const d = await describe(pg), seeds: Seed[] = [], rows: Map<string, Row>[] = [];
  for (let i = 0; i < customers; i += 1) { const s = await seed(pg); seeds.push(s); rows.push(await fill(pg, d, s)); }
  const dbAs = (role: string): Db => ({ transaction: (work) => pg.transaction(async (tx) => { await tx.query(`set local role ${role}`); return work({ query: (sql, params) => tx.query(sql, params) as never }); }) });
  const as = <T>(tenant: string, work: (q: <R = any>(sql: string, p?: unknown[]) => Promise<R[]>) => Promise<T>, role = 'crm_app') =>
    dbAs(role).transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [tenant]); return work(async (sql, p) => (await tx.query(sql, p)).rows as never); });
  return { pg, d, seeds, rows, dbAs, as };
}
