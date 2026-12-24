// Lists, search and totals against a plain check of every single row, for many viewers with different access.
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { beforeAll, expect, test } from 'vitest';
import { dealTotals, listQuery, viewerOf, type List, type Way } from '../../src/access/lists.ts';
import type { Db } from '../../src/core/action.ts';
import { random as rng } from '../../src/growth/random.ts';
import { files } from './all.ts';

const pg = new PGlite({ extensions: { pg_trgm } }), T = '00000000-0000-4000-8000-0000000000aa';
const id = (kind: number, n: number) => `0000000${kind}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PEOPLE = 40, CONTACTS = 500, DEALS = 400;
const r = rng(7), below = (n: number) => Math.floor(r() * n);
interface C { id: string; name: string; country: string; owner: number; at: string; gone: boolean; fit: number }
interface D { id: string; owner: number | null; stage: number; currency: string | null; amount: number | null; month: string | null; gone: boolean; label: boolean }
const contacts: C[] = [], deals: D[] = [], managerOf = (n: number) => (n === 0 ? null : Math.floor((n - 1) / 3)), shared = { contact: new Map<number, Set<string>>(), deal: new Map<number, Set<string>>() };
const reachOf = (n: number) => ['own', 'team', 'managed', 'all'][n % 4]!, teamOf = (n: number) => n % 5;
const tx = { query: async (sql: string, p?: unknown[]) => pg.query(sql, p) as never };
const asApp = <X>(work: () => Promise<X>) => pg.transaction(async (x) => { await x.query('set local role crm_app'); await x.query(`select set_config('app.tenant_id', $1, true)`, [T]); tx.query = async (sql: string, p?: unknown[]) => x.query(sql, p) as never; return work(); });

beforeAll(async () => {
  for (const f of files) await pg.exec(fs.readFileSync(f, 'utf8'));
  const add = (table: string, rows: object[]) => pg.query(`insert into app."${table}" (${Object.keys(rows[0]!).join(', ')}) select ${Object.keys(rows[0]!).join(', ')} from jsonb_populate_recordset(null::app."${table}", $1::jsonb)`, [JSON.stringify(rows)]);
  const all = (n: number, f: (i: number) => object) => Array.from({ length: n }, (_, i) => ({ tenant_id: T, ...f(i) }));
  await add('tenant', [{ tenant_id: T, home_region: 'eu', settings: {}, plan: 'pilot', status: 'active', seats: 50, model_countries: ['EU'], reporting_currency: 'EUR' }]);
  await add('team', all(5, (i) => ({ id: id(1, i), name: `Team ${i}` })));
  await add('app_user', all(PEOPLE, (i) => ({ id: id(2, i), email: `p${i}@example.test`, name: `Person ${i}`, manager_id: managerOf(i) === null ? null : id(2, managerOf(i)!), team_id: id(1, teamOf(i)), status: 'active', access_version: 1, created_at: '2027-01-01' })));
  await add('role', all(4, (i) => ({ id: id(3, i), name: reachOf(i), actions: [], hidden_fields: [], reach: reachOf(i) })));
  await add('user_role', all(PEOPLE, (i) => ({ user_id: id(2, i), role_id: id(3, i % 4) })));
  await pg.query(`insert into app.access_group (tenant_id, user_id, group_id, why) with recursive x as (select id as boss, id as below from app.app_user union all select x.boss, u.id from x join app.app_user u on u.manager_id = x.below) select $1, boss, below, case when boss = below then 'self' else 'below' end from x`, [T]);
  for (let i = 0; i < CONTACTS; i += 1) contacts.push({ id: id(4, i), name: `${['Anna', 'Ben', 'Carla'][below(3)]} ${below(60)}`, country: ['DE', 'FR'][below(2)]!, owner: below(PEOPLE), at: new Date(Date.UTC(2027, 0, 1) + below(200) * 3_600_000).toISOString(), gone: r() < 0.05, fit: below(100) });
  await add('contact', contacts.map((c) => ({ tenant_id: T, id: c.id, name: c.name, country: c.country, owner_id: id(2, c.owner), changed_at: c.at, created_at: c.at, deleted_at: c.gone ? c.at : null, custom: {}, version: 1 })));
  await add('object_type', [{ tenant_id: T, name: 'contact', label: 'Contact', label_many: 'Contacts', is_standard: true, made_at: '2027-01-01' }]);
  await pg.query(`insert into app.field_def (tenant_id, id, object_type, name, label, kind, can_filter) values ($1, $2, 'contact', 'fit', 'Fit', 'number', true)`, [T, id(5, 1)]);
  await add('field_value', contacts.map((c) => ({ tenant_id: T, field_id: id(5, 1), record_id: c.id, as_number: c.fit })));
  await add('search_entry', contacts.filter((c) => !c.gone).map((c) => ({ tenant_id: T, record_type: 'contact', record_id: c.id, owner_id: id(2, c.owner), title: c.name, words: '', changed_at: c.at })));
  await add('account', [{ tenant_id: T, id: id(6, 0), name: 'Acme', custom: {}, version: 1, created_at: '2027-01-01', changed_at: '2027-01-01' }]);
  await add('pipeline', [{ tenant_id: T, id: id(7, 0), name: 'Sales' }]);
  await add('stage', all(3, (i) => ({ id: id(8, i), pipeline_id: id(7, 0), name: `S${i}`, position: i, kind: 'open', needs_fields: [] })));
  await pg.query(`insert into app.label (tenant_id, name, roles) values ($1, 'confidential', $2)`, [T, [id(3, 2)]]); // only the role that reaches its own people reads it
  for (const kind of ['contact', 'deal'] as const) for (let u = 0; u < PEOPLE; u += 1) shared[kind].set(u, new Set(Array.from({ length: 4 }, () => id(kind === 'contact' ? 4 : 9, below(kind === 'contact' ? CONTACTS : DEALS)))));
  for (const kind of ['contact', 'deal'] as const) await add('record_access', [...shared[kind]].flatMap(([u, s]) => [...s].map((rec) => ({ tenant_id: T, record_type: kind, record_id: rec, group_id: id(2, u), access: 'read', why: 'share' }))));
  // Deals go in and change one by one, so that the totals are kept up to date the way they are in real life.
  const make = (i: number): D => { const amount = r() < 0.9 ? below(100_000) / 4 : null; return { id: id(9, i), owner: r() < 0.95 ? below(PEOPLE) : null, stage: below(3), currency: amount === null ? null : ['EUR', 'USD'][below(2)]!, amount, month: r() < 0.9 ? `2027-0${1 + below(6)}-1${below(9)}` : null, gone: false, label: false }; };
  for (let i = 0; i < DEALS; i += 1) { const d = make(i); deals.push(d); await pg.query('insert into app.deal (tenant_id, id, name, account_id, stage_id, owner_id, amount, currency, close_date) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [T, d.id, `Deal ${i}`, id(6, 0), id(8, d.stage), d.owner === null ? null : id(2, d.owner), d.amount, d.currency, d.month]); }
  for (let k = 0; k < 500; k += 1) {
    const i = below(DEALS), d = deals[i]!, what = r();
    if (what < 0.2 && !d.label) { d.label = true; await pg.query(`insert into app.value_label (tenant_id, record_type, record_id, field, label) values ($1, 'deal', $2, 'amount', 'confidential')`, [T, d.id]); continue; }
    if (what < 0.3 && d.label) { d.label = false; await pg.query('delete from app.value_label where record_id = $1', [d.id]); continue; }
    if (what < 0.4) { d.gone = !d.gone; await pg.query(`update app.deal set deleted_at = ${d.gone ? 'now()' : 'null'} where id = $1`, [d.id]); continue; }
    Object.assign(d, { ...make(i), gone: d.gone, label: d.label });
    await pg.query('update app.deal set stage_id = $2, owner_id = $3, amount = $4, currency = $5, close_date = $6 where id = $1', [d.id, id(8, d.stage), d.owner === null ? null : id(2, d.owner), d.amount, d.currency, d.month]);
  }
}, 60_000);

/** The same rules once more, written in the plainest way: look at one row and one person. */
const underneath = (n: number): number[] => [n, ...Array.from({ length: PEOPLE }, (_, i) => i).filter((i) => managerOf(i) === n).flatMap(underneath)];
const ownersOf = (n: number) => new Set(reachOf(n) === 'managed' ? underneath(n) : reachOf(n) === 'team' ? Array.from({ length: PEOPLE }, (_, i) => i).filter((i) => teamOf(i) === teamOf(n)) : [n]);
const sees = (n: number, kind: 'contact' | 'deal', rec: { id: string; owner: number | null }) => { const o = ownersOf(n); return reachOf(n) === 'all' || (rec.owner !== null && o.has(rec.owner)) || [...o].some((u) => shared[kind].get(u)!.has(rec.id)); };

test('every way of building a list gives exactly the rows that a plain check gives, page after page', async () => {
  let pages = 0;
  for (let u = 0; u < PEOPLE; u += 1) for (const [sort, where, custom] of [['changed_at', '', 0], ['changed_at', 'DE', 0], ['name', '', 0], ['name', 'FR', 1], ['changed_at', '', 1]] as const) {
    const want = contacts.filter((c) => !c.gone && sees(u, 'contact', c) && (!where || c.country === where) && (!custom || (c.fit >= 20 && c.fit <= 45)))
      .sort((a, b) => (sort === 'name' ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.at > b.at ? -1 : a.at < b.at ? 1 : 0) || (a.id < b.id ? -1 : 1)).map((c) => c.id);
    await asApp(async () => {
      const v = await viewerOf(tx, id(2, u)), ways: (Way | undefined)[] = v.seesAll ? [undefined, 'order first'] : [undefined, 'owners first', 'order first', ...(custom ? ['matches first' as const] : [])];
      for (const way of ways) {
        const got: string[] = []; let after: List['after'];
        for (;;) {
          const q = listQuery(v, { table: 'contact', columns: ['name'], sort: { column: sort, down: sort === 'changed_at' }, limit: 17, ...(where ? { where: [{ column: 'country', is: '=', value: where }] } : {}), ...(custom ? { custom: { fieldId: id(5, 1), from: 20, to: 45 } } : {}), ...(after ? { after } : {}) }, way);
          const rows = ((await tx.query(q.text, q.params)) as { rows: { id: string; name: string; changed_at: Date }[] }).rows; pages += 1;
          got.push(...rows.map((x) => x.id)); if (rows.length < 17) break;
          const last = rows.at(-1)!; after = { value: sort === 'name' ? last.name : last.changed_at.toISOString(), id: last.id };
        }
        expect(got, `person ${u}, ${sort} ${where} ${custom}, ${way ?? 'chosen by the rule'}`).toEqual(want);
      }
    });
  }
  expect(pages).toBeGreaterThan(1000);
}, 120_000);

test('the total of every person equals the sum of the rows that this person may open', async () => {
  let labels = 0;
  for (let u = 0; u < PEOPLE; u += 1) {
    const want = new Map<string, [number, number]>();
    for (const d of deals) { if (d.gone || !sees(u, 'deal', d)) continue; if (d.label && reachOf(u) !== 'managed') { labels += 1; continue; } const k = `${id(8, d.stage)} ${d.currency ?? '---'}`, x = want.get(k) ?? [0, 0]; want.set(k, [x[0] + 1, x[1] + (d.amount ?? 0)]); }
    await asApp(async () => {
      const q = dealTotals(await viewerOf(tx, id(2, u))), rows = ((await tx.query(q.text, q.params)) as { rows: { stage_id: string; currency: string; deals: number; amount: string }[] }).rows;
      expect(new Map(rows.map((x) => [`${x.stage_id} ${x.currency}`, [x.deals, +x.amount]])), `person ${u}`).toEqual(new Map([...want].sort()));
    });
  }
  expect(labels).toBeGreaterThan(100);
}, 60_000);

test('search finds only what the person may open, and finds all of it', async () => {
  for (let u = 0; u < PEOPLE; u += 1) await asApp(async () => {
    const v = await viewerOf(tx, id(2, u));
    for (const find of ['anna', 'Carla 1', '7', '%', '_']) {
      const got = ((await tx.query('select record_id from app.search($1, $2, $3, 1000)', [find, v.groups, v.seesAll])) as { rows: { record_id: string }[] }).rows.map((x) => x.record_id).sort();
      expect(got, `person ${u} looks for ${find}`).toEqual(contacts.filter((c) => !c.gone && c.name.toLowerCase().includes(find.toLowerCase()) && sees(u, 'contact', c)).map((c) => c.id).sort());
    }
  });
}, 60_000);

test('a list never takes text from outside into its query', () => {
  const v = { owners: [id(2, 1)], groups: [id(2, 1)], roles: [], seesAll: false };
  expect(() => listQuery(v, { table: 'contact', columns: ['name; drop table app.contact'], sort: { column: 'name' }, limit: 5 })).toThrow(/not a column/);
  expect(() => listQuery(v, { table: 'contact', columns: [], sort: { column: 'name' }, limit: 5, where: [{ column: 'name', is: 'or 1=1' as never, value: 1 }] })).toThrow(/not a comparison/);
  expect(listQuery(v, { table: 'contact', columns: [], sort: { column: 'name' }, limit: 5, where: [{ column: 'name', is: '=', value: `' or 1=1` }] }).text).not.toContain('1=1');
});
