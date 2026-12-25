// SPEC.md 6.3: "Two automations keep changing the same field. The loop stops after 10 rounds and an admin is told."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { customer, world, type World } from '../product/world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(async () => { await w.close(); });

it('stops the loop after ten rounds and tells an admin', async () => {
  const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' } }), accountId = await c.make('account.create', { name: 'Acme' }, 'rina'), stageId = (await c.sql<{ id: string }>(`select id from app.stage where name = 'New'`))[0]!.id;
  const flip = async (from: string, to: string) => { const id = await c.make('automation.propose', { words: `${from} to ${to}`, starts: { on: 'event', topic: 'deal.changed', type: 'deal', fields: ['next_step'], when: { field: 'next_step', is: '=', value: from } }, steps: [{ do: 'act', action: 'deal.set_next_step', input: { dealId: '{{record.id}}', nextStep: to } }] }); await c.sql('update app.automation_version set tested_at = now()'); await c.act('automation.publish', { automationId: id, version: 1 }); return id; };
  const [a, b] = [await flip('Ping', 'Pong'), await flip('Pong', 'Ping')], deal = await c.make('deal.create', { name: 'Table tennis', accountId, stageId }, 'rina'); await c.settle(); expect(await c.sql('select 1 from app.automation_run')).toHaveLength(0);
  await c.act('deal.set_next_step', { dealId: deal, nextStep: 'Ping' }, 'rina'); await c.settle();

  const runs = await c.sql<{ automation_id: string; round: number; status: string; error: string | null }>('select automation_id, round, status, error from app.automation_run order by round');
  expect(runs.map((r) => r.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); expect(new Set(runs.map((r) => r.automation_id))).toEqual(new Set([a, b]));
  expect(runs.at(-1)).toMatchObject({ status: 'stopped', error: expect.stringContaining('after 10 rounds') });
  const told = await c.sql<{ subject: string; owner_id: string }>(`select subject, owner_id from app.activity where kind = 'task'`); expect(told).toHaveLength(1); expect(told[0]!.owner_id).toBe(c.admin); expect(told[0]!.subject).toMatch(/Ping|Pong/);
  // The next change by a person starts a new count. It stops again, and nothing else stands still.
  await c.act('deal.set_next_step', { dealId: deal, nextStep: 'Call Eva' }, 'rina'); await c.settle(); expect(await c.sql('select 1 from app.automation_run')).toHaveLength(10);
  await c.act('deal.set_next_step', { dealId: deal, nextStep: 'Pong' }, 'rina'); await c.settle(); expect(await c.sql('select 1 from app.automation_run')).toHaveLength(20);
});
