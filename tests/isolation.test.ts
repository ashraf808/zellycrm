import { randomUUID } from 'node:crypto';
import { beforeAll, expect, test } from 'vitest';
import { freshDb } from './helpers.ts';

let t: Awaited<ReturnType<typeof freshDb>>, tables: string[];
beforeAll(async () => {
  t = await freshDb();
  tables = (await t.pg.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'app' order by 1`)).rows.map((r) => r.tablename);
});

test('the test data reaches every table of both tenants', async () => {
  await t.asOwner(async () => {
    for (const name of tables) for (const s of [t.a, t.b]) expect((await t.pg.query(`select 1 from app.${name} where tenant_id = $1`, [s.tenant])).rows.length, name).toBeGreaterThan(0);
  });
  expect(tables.length).toBeGreaterThan(35);
});

test('tenant A can\'t read, change, delete or add a row of tenant B, in any table', async () => {
  const rows = new Map<string, object>();
  await t.asOwner(async () => { for (const name of tables) rows.set(name, (await t.pg.query<{ row: object }>(`select to_jsonb(x) as row from app.${name} x where tenant_id = $1 limit 1`, [t.b.tenant])).rows[0]!.row); });
  for (const name of tables) {
    await t.as(t.a.tenant, async (q) => {
      expect(await q(`select 1 from app.${name} where tenant_id = $1`, [t.b.tenant]), `read ${name}`).toHaveLength(0);
      expect((await q(`select 1 from app.${name}`)).length, `own rows of ${name}`).toBeGreaterThan(0);
    });
    if ((await t.pg.query<{ yes: boolean }>(`select has_table_privilege('crm_app', 'app.${name}', 'delete') as yes`)).rows[0]!.yes) { // the audit log and the draws of a fair test can only be added to
      await t.as(t.a.tenant, async (q) => { expect(await q(`update app.${name} set tenant_id = tenant_id where tenant_id = $1 returning 1`, [t.b.tenant]), `change ${name}`).toHaveLength(0); });
      await t.as(t.a.tenant, async (q) => { expect(await q(`delete from app.${name} where tenant_id = $1 returning 1`, [t.b.tenant]), `delete ${name}`).toHaveLength(0); });
    }
    const copy = { ...rows.get(name)!, ...('id' in rows.get(name)! ? { id: randomUUID() } : {}) };
    await expect(t.as(t.a.tenant, (q) => q(`insert into app.${name} select * from jsonb_populate_record(null::app.${name}, $1)`, [JSON.stringify(copy)])), `add to ${name}`).rejects.toThrow(/row-level security/);
  }
});

test('without a tenant nobody sees anything, and a tenant never carries over to the next transaction', async () => {
  await t.as(t.a.tenant, async (q) => { expect((await q('select 1 from app.deal')).length).toBe(2); });
  for (const name of tables) expect((await t.pg.query(`select 1 from app.${name}`)).rows, name).toHaveLength(0);
});

test('even the owner of a table is held by the policy', async () => {
  await t.asOwner(async () => {
    await t.pg.exec('create role table_owner; grant usage on schema app to table_owner; alter table app.deal owner to table_owner; set role table_owner');
    expect((await t.pg.query('select 1 from app.deal')).rows).toHaveLength(0);
    await t.pg.exec('reset role');
  });
});

test('a record can\'t point at a record of another tenant', async () => {
  await expect(t.as(t.a.tenant, (q) => q(`insert into app.deal (tenant_id, name, account_id, stage_id) values ($1, 'x', $2, $3)`, [t.a.tenant, t.b.account, t.a.open]))).rejects.toThrow(/foreign key/);
});

test('a table that breaks the rules is caught', async () => {
  await t.asOwner(async () => {
    const problems = async () => (await t.pg.query<{ table_name: string; problem: string }>('select * from app.unsafe_tables()')).rows.map((r) => `${r.table_name}: ${r.problem}`).join('\n');
    expect(await problems()).toBe('');
    await t.pg.exec('begin; create table app.bad (id uuid primary key)');
    expect(await problems()).toMatch(/bad: no tenant_id[\s\S]*bad: row-level security is off[\s\S]*bad: no policy/);
    await t.pg.exec('rollback; begin; alter table app.deal no force row level security');
    expect(await problems()).toBe('deal: row-level security is off or not forced');
    await t.pg.exec('rollback; begin; create policy extra on app.deal using (true)');
    expect(await problems()).toMatch(/deal: no policy, or a policy that is not the tenant rule/);
    await t.pg.exec('rollback; begin; create table app.free (id uuid primary key); alter table app.deal add constraint loose foreign key (account_id) references app.free (id) not valid');
    expect(await problems()).toMatch(/deal: the key loose does not include tenant_id/);
    await t.pg.exec('rollback');
  });
});
