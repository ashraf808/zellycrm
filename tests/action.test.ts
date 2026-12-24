import { beforeEach, expect, test } from 'vitest';
import { execute, NotSaved, Refused, undo, type Action } from '../src/core/action.ts';
import { deleteDeal, setNextStep, simplePermissions } from '../src/core/sample-actions.ts';
import { agent, freshDb, person } from './helpers.ts';

let t: Awaited<ReturnType<typeof freshDb>>, n = 0;
beforeEach(async () => { t = await freshDb(); });
const step = (over: object = {}) => ({ tenantId: t.a.tenant, actor: person(t.a), input: { dealId: t.a.deal, nextStep: 'Send the offer on Friday' }, retryKey: `key-${n += 1}`, ...over });
const run = (over: object = {}) => execute(t.db, simplePermissions, setNextStep, step(over));
const deal = async (id = t.a.deal) => (await t.as(t.a.tenant, (q) => q('select next_step, version from app.deal where id = $1', [id])))[0];
const count = async (table: string, where = 'true') => (await t.as(t.a.tenant, (q) => q(`select 1 from app.${table} where ${where}`))).length;
const level = (l: number) => t.as(t.a.tenant, (q) => q('update app.agent_level set level = $1', [l]));

test('the dry run shows the change and saves nothing', async () => {
  const r = await run({ dryRun: true });
  expect(r).toEqual({ status: 'preview', changes: [{ record: { type: 'deal', id: t.a.deal }, field: 'next_step', from: 'Call Rina', to: 'Send the offer on Friday' }] });
  expect(await deal()).toEqual({ next_step: 'Call Rina', version: 1 });
});
test('a change is saved with its audit entry and its event', async () => {
  const r = await run();
  expect(r).toMatchObject({ status: 'done', repeated: false, result: { nextStep: 'Send the offer on Friday', version: 2 } });
  expect(await count('audit_entry', `action = 'deal.set_next_step' and outcome = 'done'`)).toBe(1);
  expect(await count('outbox', `topic = 'deal.changed'`)).toBe(1);
});
test('the tenant never stays on the connection after an action, not even after a refused one', async () => {
  await run();
  expect((await t.pg.query('select 1 from app.deal')).rows).toHaveLength(0);
  await expect(run({ input: { dealId: t.b.deal, nextStep: 'x' } })).rejects.toThrow(Refused);
  expect((await t.pg.query('select 1 from app.deal')).rows).toHaveLength(0);
});
test('a retry with the same key does the work once, even when both arrive together', async () => {
  const [x, y] = await Promise.all([run({ retryKey: 'same' }), run({ retryKey: 'same' })]);
  expect([x, y].map((r) => r.status === 'done' && r.repeated).sort()).toEqual([false, true]);
  expect((await deal()).version).toBe(2);
  await expect(run({ retryKey: 'same', input: { dealId: t.a.deal, nextStep: 'Something else' } })).rejects.toThrow(/different request/);
});
test('when the saved record is different, nothing is kept and the failure is on record', async () => {
  // Something behind the screen shortens the text, as a rule in another system could.
  await t.asOwner(() => t.pg.exec(`create function app.cut() returns trigger language plpgsql as $$ begin new.next_step := left(new.next_step, 10); return new; end $$; create trigger cut before update on app.deal for each row execute function app.cut()`));
  await expect(run()).rejects.toThrow(NotSaved);
  expect(await deal()).toEqual({ next_step: 'Call Rina', version: 1 });
  expect(await count('outbox', `topic = 'deal.changed'`)).toBe(0);
  expect(await count('audit_entry', `outcome = 'failed'`)).toBe(1);
});
test('undo puts the old value back, once, and never over a newer change', async () => {
  const actions = new Map<string, Action<any, any>>([[setNextStep.name, setNextStep]]);
  const r = await run(); if (r.status !== 'done') throw new Error();
  await undo(t.db, actions, { tenantId: t.a.tenant, actor: person(t.a), runId: r.runId });
  expect((await deal()).next_step).toBe('Call Rina');
  await expect(undo(t.db, actions, { tenantId: t.a.tenant, actor: person(t.a), runId: r.runId })).rejects.toThrow(/already undone/);
  const second = await run(); if (second.status !== 'done') throw new Error();
  await run({ input: { dealId: t.a.deal, nextStep: 'A newer step' } });
  await expect(undo(t.db, actions, { tenantId: t.a.tenant, actor: person(t.a), runId: second.runId })).rejects.toThrow(/changed this deal since/);
  expect((await deal()).next_step).toBe('A newer step');
});
test('two people edit one record, and the second sees the conflict', async () => {
  await run({ input: { dealId: t.a.deal, nextStep: 'First', version: 1 } });
  await expect(run({ input: { dealId: t.a.deal, nextStep: 'Second', version: 1 } })).rejects.toThrow(/version 1, and it is now 2/);
});
test('nobody changes a record they can\'t reach, and the attempt is on record', async () => {
  await expect(run({ input: { dealId: t.a.deal2, nextStep: 'x' } })).rejects.toThrow(Refused);
  await expect(run({ input: { dealId: t.b.deal, nextStep: 'x' } })).rejects.toThrow(Refused);
  expect(await count('audit_entry', `outcome = 'refused'`)).toBe(2);
  expect((await deal(t.a.deal2)).next_step).toBe('Call Rina');
});
test('an agent never gets more access than the person it acts for', async () => {
  await level(5);
  await expect(run({ actor: agent(t.a), input: { dealId: t.a.deal2, nextStep: 'x' } })).rejects.toThrow(/can't reach this record/);
  await expect(run({ actor: { ...agent(t.a), userId: t.a.admin }, input: { dealId: t.a.deal2, nextStep: 'x' } })).rejects.toThrow(/no running job for this person/);
});
test('level 1 suggests, level 2 asks, and one yes covers exactly one request', async () => {
  expect((await run({ actor: agent(t.a) })).status).toBe('suggestion');
  await level(2);
  const asked = await run({ actor: agent(t.a) }); if (asked.status !== 'needs a yes') throw new Error(asked.status);
  expect(asked).toMatchObject({ from: 'person', batch: false });
  expect((await deal()).next_step).toBe('Call Rina');
  await expect(run({ actor: agent(t.a), approvalId: asked.approvalId })).rejects.toThrow(/approval is missing/); // nobody has said yes yet
  await t.as(t.a.tenant, (q) => q(`update app.approval set status = 'approved', decided_by = $1 where id = $2`, [t.a.rep, asked.approvalId]));
  await expect(run({ actor: agent(t.a), approvalId: asked.approvalId, input: { dealId: t.a.deal, nextStep: 'Something else' } })).rejects.toThrow(/different request/);
  expect((await run({ actor: agent(t.a), approvalId: asked.approvalId })).status).toBe('done');
  await expect(run({ actor: agent(t.a), approvalId: asked.approvalId })).rejects.toThrow(/approval is missing, used/);
});
test('level 4 works alone, but a delete always goes to an admin', async () => {
  await level(5);
  expect((await run({ actor: agent(t.a) })).status).toBe('done');
  expect(await execute(t.db, simplePermissions, deleteDeal, step({ actor: agent(t.a), input: { dealId: t.a.deal } }))).toMatchObject({ status: 'needs a yes', from: 'admin' });
});
test('after 50 records in one run, the agent has to ask for a batch', async () => {
  await level(4);
  await t.as(t.a.tenant, (q) => q(`insert into app.action_run (tenant_id, action, actor_kind, actor_id, retry_key, input_hash, status, agent_run_id, changes)
    select $1, 'deal.set_next_step', 'agent', $2, 'bulk-' || i, 'x', 'done', $3, jsonb_build_array(jsonb_build_object('record', jsonb_build_object('type', 'deal', 'id', uuidv7()))) from generate_series(1, 49) i`, [t.a.tenant, t.a.agent, t.a.run]));
  expect((await run({ actor: agent(t.a) })).status).toBe('done');
  await t.as(t.a.tenant, (q) => q('insert into app.record_share (tenant_id, record_type, record_id, user_id, access) values ($1, $2, $3, $4, $5) on conflict (tenant_id, record_type, record_id, user_id) do update set access = excluded.access', [t.a.tenant, 'deal', t.a.deal2, t.a.rep, 'write']));
  expect(await run({ actor: agent(t.a), input: { dealId: t.a.deal2, nextStep: 'x' } })).toMatchObject({ status: 'needs a yes', batch: true });
});
test('an agent that is switched off does nothing', async () => {
  await level(5);
  await t.as(t.a.tenant, (q) => q('update app.agent set is_on = false'));
  await expect(run({ actor: agent(t.a) })).rejects.toThrow(/switched off/);
});
