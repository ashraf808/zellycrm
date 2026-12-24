import { beforeEach, expect, test } from 'vitest';
import { execute, NotSaved, Refused, type Action, type Tx } from '../src/core/action.ts';
import { deleteDeal, setNextStep, simplePermissions } from '../src/core/sample-actions.ts';
import { makeReal, tryOut } from '../src/core/what-if.ts';
import { agent, freshDb, person } from './helpers.ts';

let t: Awaited<ReturnType<typeof freshDb>>;
beforeEach(async () => { t = await freshDb(); });
const actions = new Map<string, Action<any, any>>([[setNextStep.name, setNextStep], [deleteDeal.name, deleteDeal]]);
const pipeline = async (tx: Tx) => (await tx.query<{ open: string; deals: number }>('select coalesce(sum(amount), 0)::text as open, count(*)::int as deals from app.deal where deleted_at is null')).rows[0]!;
const steps = () => [{ action: 'deal.set_next_step', input: { dealId: t.a.deal, nextStep: 'Say goodbye' } }, { action: 'deal.delete', input: { dealId: t.a.deal } }];
const attempt = (over: object = {}) => tryOut(t.db, simplePermissions, actions, pipeline, { tenantId: t.a.tenant, actor: person(t.a, 'admin'), steps: steps(), ...over });
const real = (shown: Awaited<ReturnType<typeof attempt>>, over: object = {}) => makeReal(t.db, simplePermissions, actions, pipeline, shown, { tenantId: t.a.tenant, actor: person(t.a, 'admin'), key: 'yes-1', ...over });
const rows = (sql: string) => t.as(t.a.tenant, (q) => q(sql));

test('a what-if shows the result of real actions and changes nothing', async () => {
  const w = await attempt();
  expect(w).toMatchObject({ before: { open: '100000.0000', deals: 2 }, after: { open: '50000.0000', deals: 1 } });
  expect(w.changes.map((c) => c.field)).toEqual(['next_step', 'deleted_at']);
  expect(await rows(`select next_step from app.deal where id = '${t.a.deal}' and deleted_at is null`)).toEqual([{ next_step: 'Call Rina' }]);
  expect(await rows(`select 1 from app.outbox where topic like 'deal.%'`)).toHaveLength(0);
  expect(await rows(`select 1 from app.action_run where action like 'deal.%'`)).toHaveLength(0);
  expect((await t.pg.query('select 1 from app.deal')).rows).toHaveLength(0); // and the tenant doesn't stay on the connection
});
test('after a yes, the result is exactly the one that was shown', async () => {
  const w = await attempt(), r = await real(w);
  expect(r.after).toEqual(w.after);
  expect(await rows('select 1 from app.deal where deleted_at is null')).toHaveLength(1);
  expect(await rows(`select 1 from app.audit_entry where outcome = 'done' and action like 'deal.%'`)).toHaveLength(2);
});
test('when live data changed since, nothing is saved, whichever record it was', async () => {
  const w = await attempt();
  await execute(t.db, simplePermissions, setNextStep, { tenantId: t.a.tenant, actor: person(t.a, 'admin'), input: { dealId: t.a.deal, nextStep: 'Something new' }, retryKey: 'x' });
  await expect(real(w)).rejects.toThrow(/live data changed/);
  const again = await attempt();
  await execute(t.db, simplePermissions, deleteDeal, { tenantId: t.a.tenant, actor: person(t.a, 'admin'), input: { dealId: t.a.deal2 }, retryKey: 'y' }); // another deal, but the total moves
  await expect(real(again)).rejects.toThrow(/live data changed/);
  expect(await rows(`select 1 from app.deal where id = '${t.a.deal}' and deleted_at is null`)).toHaveLength(1);
});
test('a wrong step in the middle takes back the steps before it', async () => {
  const w = await attempt();
  await t.asOwner(() => t.pg.exec(`create function app.no() returns trigger language plpgsql as $$ begin new.deleted_at := null; return new; end $$; create trigger no before update of deleted_at on app.deal for each row execute function app.no()`));
  await expect(real(w)).rejects.toThrow(NotSaved);
  expect(await rows(`select next_step from app.deal where id = '${t.a.deal}'`)).toEqual([{ next_step: 'Call Rina' }]);
});
test('an agent may try at level 1, never beyond its person, and never says yes itself', async () => {
  const w = await attempt({ actor: agent(t.a) });
  expect(w.after.deals).toBe(1);
  await expect(attempt({ actor: agent(t.a), steps: [{ action: 'deal.delete', input: { dealId: t.a.deal2 } }] })).rejects.toThrow(/can't reach this record/);
  await expect(attempt({ steps: [{ action: 'deal.delete', input: { dealId: t.b.deal } }] })).rejects.toThrow(Refused);
  await expect(real(w, { actor: agent(t.a) })).rejects.toThrow(/a person has to say yes/);
  await expect(attempt({ steps: Array.from({ length: 51 }, () => steps()[0]) })).rejects.toThrow(/1 to 50 steps/);
});
test('nobody can move an account to the other group of a fair test', async () => {
  await expect(t.as(t.a.tenant, (q) => q(`update app.play_result set way = 'business case first'`))).rejects.toThrow(/permission denied/);
  await expect(t.as(t.a.tenant, (q) => q('delete from app.play_result'))).rejects.toThrow(/permission denied/);
  expect(await t.as(t.a.tenant, (q) => q('update app.play_result set won = true returning won'))).toEqual([{ won: true }]);
});
