// SPEC.md 6.3: "An approver is on leave. The request goes to their delegate."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { customer, refused, world, type World } from '../product/world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(async () => { await w.close(); });
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

it('asks the person who stands in, for a rule of the company and for a step of an automation', async () => {
  const c = await customer(w, { vera: 'Sales manager', otto: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' } }), stageId = (await c.sql<{ id: string }>(`select id from app.stage where name = 'New'`))[0]!.id, accountId = await c.make('account.create', { name: 'Acme' }, 'rina');
  await c.act('approval_policy.save', { type: 'deal', name: 'Big deals', when: { field: 'amount', is: '>', value: 1000 }, steps: [{ who: 'manager', looksAt: ['amount'] }] });
  const id = await c.make('automation.propose', { words: 'Ask first', starts: { on: 'event', topic: 'deal.created', type: 'deal' }, steps: [{ do: 'approve', who: 'manager', words: 'May {{record.name}} go on?' }, { do: 'act', action: 'task.create', input: { subject: 'Go on with {{record.name}}' } }] }); await c.sql('update app.automation_version set tested_at = now()'); await c.act('automation.publish', { automationId: id, version: 1 });
  const deal = (name: string) => c.make('deal.create', { name, accountId, stageId, amount: { amount: '5000', currency: 'USD' } }, 'rina'), cards = async (who: string) => (await c.ask('approval.list', {}, who)).waiting as { approvalId: string; title: string }[];

  // Vera is here: both questions are hers.
  const first = await deal('Before'); await c.act('approval.request', { record: { type: 'deal', id: first } }, 'rina'); await c.settle(); expect(await cards('vera')).toHaveLength(2); expect(await cards('otto')).toHaveLength(0);
  // Vera is on leave from today, and Otto stands in. What was already waiting goes to Otto too.
  await c.act('approval.delegate', { standInId: c.people.otto, fromDay: day(0), toDay: day(10) }, 'vera'); await c.settle(); const second = await deal('During'); await c.act('approval.request', { record: { type: 'deal', id: second } }, 'rina'); await c.settle();
  const his = await cards('otto'); expect(his).toHaveLength(4); expect(his.filter((x) => x.title.includes('go on?')).map((x) => x.title).sort()).toEqual(['May Before go on?', 'May During go on?']);
  for (const x of his) await c.act('approval.decide', { approvalId: x.approvalId, answer: 'yes' }, 'otto'); await c.settle();
  expect((await c.sql<{ status: string }>('select distinct status from app.approval')).map((r) => r.status)).toEqual(['approved']); expect((await c.sql<{ subject: string }>(`select subject from app.activity where kind = 'task' order by subject`)).map((r) => r.subject)).toEqual(['Go on with Before', 'Go on with During']);
  // Nobody else can say yes in Otto's place.
  await deal('Third'); await c.settle(); const [third] = await cards('otto'); expect((await refused(c.act('approval.decide', { approvalId: third!.approvalId, answer: 'yes' }, 'sam'))).code).toMatch(/not_allowed|not_found/);
});
