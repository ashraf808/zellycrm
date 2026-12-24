// The complete design: every table is locked, every rule of the hard cases holds in the database itself, and one tenant can be copied, restored and cleaned of a person.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { beforeAll, expect, test } from 'vitest';
import { forget, forgetAgain } from '../../src/govern/forget.ts';
import { readTenant, replaceTenant, writeTenant, type Copy } from '../../src/govern/tenant-copy.ts';
import { describe, files, wholeDb } from './all.ts';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

let t: Awaited<ReturnType<typeof wholeDb>>, a: string, b: string;
beforeAll(async () => { t = await wholeDb(); a = t.seeds[0]!.tenant; b = t.seeds[1]!.tenant; }, 120_000);
const personal = new Set((JSON.parse(fs.readFileSync('plan/modules.json', 'utf8')) as { modules: { tables: Record<string, { personal: string }> }[] }).modules.flatMap((m) => Object.entries(m.tables).filter(([, x]) => x.personal !== 'none').map(([n]) => n)));
const sorted = (rows: unknown[]) => rows.map((r) => JSON.stringify(r)).sort();

test('no table breaks a rule, and every link has an index', async () => {
  expect((await t.pg.query('select * from app.unsafe_tables()')).rows).toEqual([]);
  expect((await t.pg.query('select * from app.links_without_index()')).rows).toEqual([]);
  expect(t.d.tables.length).toBeGreaterThan(200);
});

test('a link between tables points only to the same module or to one that it uses', () => {
  const { modules } = JSON.parse(fs.readFileSync('plan/modules.json', 'utf8')) as { modules: { id: string; uses: string[]; tables: Record<string, unknown> }[] };
  const owner = new Map(modules.flatMap((m) => Object.keys(m.tables).map((x) => [x, m] as const)));
  const wrong = t.d.links.filter((l) => { const from = owner.get(l.t)!, to = owner.get(l.to)!; return from !== to && !from.uses.includes(to.id); }).map((l) => `${l.t} (${owner.get(l.t)!.id}) points to ${l.to} (${owner.get(l.to)!.id})`);
  expect(wrong).toEqual([]); expect(t.d.links.length).toBeGreaterThan(200);
});

test('customer A can\'t read, change, delete or add a row of customer B, in any table', async () => {
  for (const name of t.d.tables) {
    await t.as(a, async (q) => { expect(await q(`select 1 from app."${name}" where tenant_id = $1`, [b]), `read ${name}`).toHaveLength(0); expect((await q(`select 1 from app."${name}"`)).length, `own rows of ${name}`).toBeGreaterThan(0); });
    const may = (await t.pg.query<{ u: boolean; d: boolean }>(`select has_table_privilege('crm_app', 'app."${name}"', 'update') as u, has_table_privilege('crm_app', 'app."${name}"', 'delete') as d`)).rows[0]!;
    if (may.u) await t.as(a, async (q) => { expect(await q(`update app."${name}" set tenant_id = tenant_id where tenant_id = $1 returning 1`, [b]), `change ${name}`).toHaveLength(0); });
    if (may.d) await t.as(a, async (q) => { expect(await q(`delete from app."${name}" where tenant_id = $1 returning 1`, [b]), `delete ${name}`).toHaveLength(0); });
    const copy = { ...t.rows[1]!.get(name)!, ...('id' in t.rows[1]!.get(name)! ? { id: randomUUID() } : {}) };
    await expect(t.as(a, (q) => q(`insert into app."${name}" select * from jsonb_populate_record(null::app."${name}", $1::jsonb)`, [JSON.stringify(copy)])), `add to ${name}`).rejects.toThrow(/row-level security|a free reply|can't be signed|same day as the contract|was sent/);
  }
}, 120_000);

test('without a customer nobody sees anything, not even through the search function', async () => {
  for (const name of t.d.tables) expect((await t.dbAs('crm_app').transaction((tx) => tx.query(`select 1 from app."${name}"`))).rows, name).toHaveLength(0);
  expect((await t.dbAs('crm_app').transaction((tx) => tx.query(`select * from app.search('x', '{}', true, 50)`))).rows).toHaveLength(0);
  expect(await t.as(a, (q) => q(`select * from app.search('x', '{}', true, 50)`))).toHaveLength(1);
  expect(await t.as(a, (q) => q(`select * from app.search('x', $1, false, 50)`, [[randomUUID()]]))).toHaveLength(0);
});

const s = () => t.seeds[0]!, row = (name: string) => t.rows[0]!.get(name)! as Record<string, string>;
const refused = (work: Promise<unknown>, why: RegExp) => expect(work).rejects.toThrow(why);
const q1 = (sql: string, p: unknown[] = []) => t.as(a, (q) => q(sql, p));

test('the shares of a deal add up to exactly one', async () => {
  await q1('delete from app.deal_split where deal_id = $1', [s().deal2]);
  await refused(q1(`insert into app.deal_split (tenant_id, deal_id, user_id, share) values ($1, $2, $3, 0.6), ($1, $2, $4, 0.3)`, [a, s().deal2, s().rep, s().other]), /add up to 0.9/);
  await q1(`insert into app.deal_split (tenant_id, deal_id, user_id, share) values ($1, $2, $3, 0.6), ($1, $2, $4, 0.4)`, [a, s().deal2, s().rep, s().other]);
  await refused(q1(`delete from app.deal_split where deal_id = $1 and user_id = $2`, [s().deal2, s().rep]), /add up to 0.4/);
});
test('an offer that was sent can\'t change, and one that was withdrawn can\'t be signed', async () => {
  const quote = row('quote_version').quote_id, line = [a, quote, row('product').id];
  const add = `insert into app.quote_line (tenant_id, quote_id, version_no, n, product_id, quantity, list_price, per, net_total) values ($1, $2, 1, 9, $3, 1, 10, 'month', 10)`;
  await q1(add, line);
  await q1(`update app.quote_version set closed_at = now() where quote_id = $1`, [quote]);
  await refused(q1(`update app.quote_line set quantity = 2 where quote_id = $1 and n = 9`, [quote]), /was sent/);
  await refused(q1(`update app.quote_version set net_total = 0 where quote_id = $1`, [quote]), /was sent/);
  await q1(`update app.quote set status = 'withdrawn' where id = $1`, [quote]);
  await refused(q1(`update app.signature set status = 'signed' where quote_id = $1`, [quote]), /can't be signed/);
  await q1(`update app.quote set status = 'sent', valid_until = current_date - 1 where id = $1`, [quote]);
  await refused(q1(`update app.signature set status = 'signed' where quote_id = $1`, [quote]), /can't be signed/);
  await q1(`update app.quote set valid_until = current_date + 1 where id = $1`, [quote]);
  await q1(`update app.signature set status = 'signed' where quote_id = $1`, [quote]);
});
test('an addition ends with the contract', async () => {
  const c = row('contract'), add = (from: string, to: string) => q1(`insert into app.subscription (tenant_id, contract_id, product_id, quantity, price, per, from_day, to_day, change) values ($1, $2, $3, 20, 50, 'month', $4, $5, 'more')`, [a, c.id, row('product').id, from, to]);
  await refused(add('2027-05-01', '2028-04-30'), /same day as the contract/);
  await add('2027-05-01', '2027-12-31');
});
test('a free WhatsApp reply is over after 24 hours', async () => {
  const chat = row('chat').id, say = (n: number, template: string | null) => q1(`insert into app.chat_message (tenant_id, chat_id, n, said_by, body, template_id) values ($1, $2, $3, 'agent', 'Hello', $4)`, [a, chat, n, template]);
  await q1(`update app.chat set reply_until = now() + interval '1 hour' where id = $1`, [chat]); await say(10, null);
  await q1(`update app.chat set reply_until = now() - interval '1 minute' where id = $1`, [chat]);
  await refused(say(11, null), /approved template/); await say(11, row('template').id!);
});
test('nothing leaves without a look at the consent, and nothing is recorded without one', async () => {
  await refused(q1(`update app.outbound set status = 'sent', sent_at = now()`), /check constraint/);
  await q1(`update app.outbound set status = 'sent', checked_at = now(), sent_at = now()`);
  await refused(q1(`update app.phone_call set consent_id = null, recording_file_id = $1`, [row('file').id]), /check constraint/);
  await refused(q1(`update app.phone_call set consent_id = null, recording_file_id = null, ai_voice = true`), /check constraint/);
});
test('the other limits hold in the database too', async () => {
  await refused(q1(`update app.automation_run set round = 11`), /check constraint/);
  await refused(q1(`update app.support_grant set approved_by = $1, approved_at = now(), ends_at = now() + interval '25 hours'`, [s().admin]), /check constraint/);
  await refused(q1(`update app.restore_job set approved_by = asked_by`), /check constraint/);
  await refused(q1(`update app.sandbox set is_masked = false`), /check constraint/);
  await refused(q1(`insert into app.mailing_person select tenant_id, mailing_id, address_hash, 'lead', gen_random_uuid(), version_name from app.mailing_person`), /duplicate key/);
  await refused(q1(`update app.account_without set drawn_at = now()`), /permission denied/);
  await refused(t.pg.query(`insert into shared.way_number (way, kind_of_deal, customers, won, lost) values ('x', 'x', 4, 1, 1)`), /check constraint/);
});

test('a table that breaks the rules is caught, and so is a function with borrowed rights', async () => {
  const problems = async () => (await t.pg.query<{ table_name: string; problem: string }>('select * from app.unsafe_tables()')).rows.map((r) => `${r.table_name}: ${r.problem}`).join('\n');
  await t.pg.exec('begin; create policy extra on app.search_entry using (true)'); expect(await problems()).toMatch(/search_entry: no policy, or a policy that is not/); await t.pg.exec('rollback');
  await t.pg.exec('begin; create function app.peek() returns bigint language sql security definer as $$ select count(*) from app.deal $$'); expect(await problems()).toMatch(/peek: runs with the rights of/); await t.pg.exec('rollback');
  expect(await problems()).toBe('');
});

const PERSON = { id: '', names: ['Zebulon Quatermain'], addresses: ['zeb.quatermain@example.test'], phones: ['+4915112345678'] };
/** Puts a person into every free text of every table that may hold personal data. */
async function spread(tenant: string) {
  const words = 'Zebulon Quatermain, ZEB.quatermain@example.test, +4915112345678', put: string[] = [];
  const linked = new Set(t.d.links.flatMap((l) => l.cols.map((c) => `${l.t}.${c}`).concat(l.to_cols.map((c) => `${l.to}.${c}`)))), closed = new Set([...t.d.choice.keys(), 'webhook.address', 'person_key.wrapped_key', 'object_type.name', 'field_def.name']);
  await t.as(tenant, async (q) => {
    for (const c of t.d.cols) {
      const key = `${c.t}.${c.c}`;
      if (!personal.has(c.t) || linked.has(key) || closed.has(key) || ['audit_entry', 'audit_seal', 'person_key', 'forgotten_person', 'do_not_contact'].includes(c.t) || !['text', 'text[]', 'jsonb', 'tsvector'].includes(c.type)) continue;
      const v = c.type === 'jsonb' ? `jsonb_build_array(jsonb_build_object('note', '${words}'::text))` : c.type === 'text[]' ? `array['${words}']` : c.type === 'tsvector' ? `to_tsvector('simple', '${words}')` : /email|address|phone$|number$/.test(c.c) ? (/phone$|number$/.test(c.c) ? `'+4915112345678'` : `'zeb.quatermain@example.test'`) : `'${words}'`;
      await q('savepoint one'); // some texts are only allowed together with a status, so the database refuses them here
      try { await q(`update app."${c.t}" set "${c.c}" = ${v} where ctid = (select min(ctid) from app."${c.t}")`); put.push(key); } catch (e) { if (!/check constraint/.test((e as Error).message)) throw new Error(`${key}: ${(e as Error).message}`); await q('rollback to one'); }
    }
  }, 'crm_mover');
  return put;
}
const traces = async (tenant: string) => { const found: string[] = []; for (const name of t.d.tables) { const n = (await t.pg.query<{ n: number }>(`select count(*)::int as n from app."${name}" x where tenant_id = $1 and to_jsonb(x)::text ~* 'quatermain|15112345678'`, [tenant])).rows[0]!.n; if (n) found.push(name); } return found; };

test('a deleted person is gone from every table of that customer, and a restore doesn\'t bring them back', async () => {
  PERSON.id = s().contact;
  const put = await spread(a); await spread(b);
  expect(put.length).toBeGreaterThan(100);
  await t.pg.query('delete from app.legal_hold where tenant_id = $1', [a]);
  expect((await traces(a)).length).toBeGreaterThan(50); const others = await traces(b);
  const mover = t.dbAs('crm_mover'), backup: Copy = await readTenant(mover, a), rowsOfB = await readTenant(mover, b);
  const inA = <T>(work: Parameters<typeof mover.transaction<T>>[0]) => mover.transaction<T>(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [a]); return work(tx); });
  const request = row('privacy_request').id!;
  await inA((tx) => forget(tx, PERSON, request, personal));
  expect(await traces(a)).toEqual([]);
  expect(await traces(b)).toEqual(others);
  // Last week's backup comes back. The person was still in it.
  const moved = await replaceTenant(mover, a, backup, async (tx) => { await forgetAgain(tx, personal); });
  expect(moved.length).toBeGreaterThan(190);
  expect(await traces(a)).toEqual([]);
  const now = await readTenant(mover, b);
  for (const [name, rows] of rowsOfB) expect(sorted(now.get(name)!), `${name} of the other customer`).toEqual(sorted(rows));
}, 120_000);

test('a deletion waits while a legal hold is on', async () => {
  await t.pg.query(`insert into app.legal_hold (tenant_id, person_id, reason) values ($1, $2, 'court case 12')`, [a, s().contact]);
  await refused(t.dbAs('crm_mover').transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [a]); return forget(tx, { ...PERSON, id: s().contact }, null, personal); }), /legal hold is on: court case 12/);
});

test('one customer moves to an empty database with every row, and nobody else comes along', async () => {
  const other = new PGlite({ extensions: { pg_trgm } });
  for (const f of files) await other.exec(fs.readFileSync(f, 'utf8'));
  const to = { transaction: <T>(work: (tx: { query: <R>(s: string, p?: unknown[]) => Promise<{ rows: R[] }> }) => Promise<T>) => other.transaction(async (tx) => { await tx.query('set local role crm_mover'); return work({ query: (sql, p) => tx.query(sql, p) as never }); }) };
  const copy = await readTenant(t.dbAs('crm_mover'), a);
  await writeTenant(to, a, copy);
  const d = await describe(other), there = await readTenant(to, a);
  expect(d.tables).toEqual(t.d.tables);
  for (const [name, rows] of copy) expect(sorted(there.get(name)!), name).toEqual(sorted(rows));
  for (const name of d.tables) expect((await other.query(`select 1 from app."${name}" where tenant_id <> $1`, [a])).rows, name).toHaveLength(0);
}, 120_000);
