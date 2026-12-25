// SPEC.md 6.3: "Automations with triggers (record change, schedule, form, message, webhook), conditions, branches, loops, waits, approvals, sub-flows, AI steps and every registered action.
// An admin describes one in plain words. The agent builds it, shows the steps and tests it before it goes live."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { whyNot } from '../../src/automation/check.ts';
import { called } from '../../src/automation/start.ts';
import type { Models } from '../../src/core/model.ts';
import { duties } from '../../src/core/jobs.ts';
import { signedIn } from '../../src/messages/module.ts';
import { postOffice } from '../product/stand-ins.ts';
import { agentFor, customer, refused, world, type Customer, type World } from '../product/world.ts';

const post = postOffice(), models: Models = { async think() { return { text: '', given: { mood: 'angry' }, calls: [], model: 'stand-in', host: 'test', tokensIn: 1, tokensKept: 0, tokensOut: 1, cost: 0 }; } };
let w: World, c: Customer;
beforeAll(async () => { w = await world({ mailboxes: post.mailboxes, models }); c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' } }); });
afterAll(async () => { await w.close(); });
const goes = async (starts: object, steps: object[]) => { const id = await c.make('automation.propose', { words: 'A test', starts, steps }); await c.sql('update app.automation_version set tested_at = now() where automation_id = $1', [id]); const r = await c.act('automation.publish', { automationId: id, version: 1 }); return { id, secret: (r.result as { secret?: string }).secret }; };
const runs = async (id: string) => (await c.sql<{ status: string; error: string | null }>('select status, error from app.automation_run where automation_id = $1 and not is_test order by id', [id]));
const tasks = async () => (await c.sql<{ subject: string }>(`select subject from app.activity where kind = 'task' order by id`)).map((r) => r.subject);

it('is built by the agent from plain words, shown, tested, and live only after the yes of an admin', async () => {
  const agent = await agentFor(c, 'admin', { automations: 5 }), made = await c.act('automation.propose', { words: 'When a deal is won, create a task for the owner to plan the start in 2 working days' }, agent), id = made.record.id;
  const shown = (await c.ask('record.get', { type: 'automation', id })).panels.automation; expect(shown.versions[0]).toMatchObject({ byAgent: true, isLive: false, starts: 'When a deal moves to another stage, if the deal is won' }); expect(shown.versions[0].steps).toEqual([{ words: expect.stringMatching(/^Add a task .*2 working days later.*the owner/), deep: 0 }]);
  const stage = async (kind: string) => (await c.sql<{ id: string }>('select id from app.stage where kind = $1 order by position limit 1', [kind]))[0]!.id, accountId = await c.make('account.create', { name: 'Acme' }, 'rina'), deal = async (name: string) => c.make('deal.create', { name, accountId, stageId: await stage('open'), amount: { amount: '100', currency: 'USD' } }, 'rina'), won = async (dealId: string) => c.act('deal.change_stage', { dealId, stageId: await stage('won') }, 'rina');
  await won(await deal('Old one')); await c.settle(); expect(await tasks()).toEqual([]);
  // Nobody can put it live before a test, and the test does nothing.
  expect((await refused(c.act('automation.publish', { automationId: id, version: 1 }))).message).toContain('try this version first'); const t = await c.ask('automation.test', { automationId: id }, agent); expect(t).toMatchObject({ isFine: true, wouldRun: 1 }); expect(t.steps[0].wouldDo).toContain('Subject: Plan the start (Old one)'); expect(await tasks()).toEqual([]);
  const asks = await c.try('automation.publish', { automationId: id, version: 1 }, agent, 'publish-this-automation'); expect(asks).toMatchObject({ status: 'needs a yes', from: 'admin' }); const card = asks as { approvalId: string };
  await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }); await c.try('automation.publish', { automationId: id, version: 1 }, agent, 'publish-this-automation', { approvalId: card.approvalId });
  await won(await deal('New one')); await c.settle(); expect(await runs(id)).toEqual([{ status: 'done', error: null }]); expect(await tasks()).toEqual(['Plan the start (New one)']); await c.act('automation.pause', { automationId: id, isPaused: true });
});
it('starts by a change, by the clock, by a message and by another program', async () => {
  const stop = [{ do: 'stop' }], box = await c.make('mailbox.connect', { kind: 'gmail', address: 'rina.s@ours.example' }, 'rina'); await signedIn(w.rt, c.id, box); await c.settle();
  const change = await goes({ on: 'event', topic: 'contact.changed', type: 'contact', fields: ['phone'] }, stop), clock = await goes({ on: 'clock', every: 'hour', at: '00:00' }, stop), mail = await goes({ on: 'message', channel: 'email', type: 'contact' }, stop), hook = await goes({ on: 'webhook' }, stop);
  const eva = await c.make('contact.create', { name: 'Eva', email: 'eva@there.example' }, 'rina'); await c.settle(); expect(await runs(change.id)).toHaveLength(0);
  await c.act('contact.update', { contactId: eva, version: 1, change: { phone: '+4930123456' } }, 'rina'); post.arrives(['rina.s@ours.example'], { from: 'eva@there.example', to: ['rina.s@ours.example'] }); await c.sql(`insert into app.job (tenant_id, kind, input) values (app.tenant(), 'mailbox.read', jsonb_build_object('mailboxId', $1::text))`, [box]);
  await c.sql('update app.automation set next_at = now() where id = $1', [clock.id]); await duties(w.rt, c.id, new Set(['automation: start by the clock'])); await called(w.rt, c.id, hook.id, { id: undefined, at: undefined, signature: undefined, bearer: hook.secret, body: '{}' }); await c.settle();
  for (const [name, a] of Object.entries({ change, clock, mail, hook })) expect(await runs(a.id), name).toEqual([{ status: 'done', error: null }]);
  for (const a of [change, clock, mail, hook]) await c.act('automation.pause', { automationId: a.id, isPaused: true });
});
it('can test a condition, branch, go through a list, wait, ask a person, call another automation and let the AI look at something', async () => {
  const flow = await goes({ on: 'flow', type: 'contact' }, [{ do: 'act', action: 'task.create', input: { subject: 'Hello {{record.name}}' } }]), id = (await goes({ on: 'event', topic: 'account.created', type: 'account' }, [
    { do: 'think', words: 'How does this sound? {{record.name}}', gives: { mood: ['happy', 'angry'] }, name: 'said' }, { do: 'if', when: { field: 'said.mood', is: '=', value: 'happy' }, then: [{ do: 'stop' }], else: [{ do: 'act', action: 'task.create', input: { subject: 'Calm down {{record.name}}' } }] },
    { do: 'each', find: { type: 'contact', filter: { field: 'name', is: 'starts', value: 'Eva' } }, as: 'one', steps: [{ do: 'flow', automationId: flow.id, record: '{{one}}' }] }, { do: 'wait', hours: 1 }, { do: 'approve', who: 'manager', words: 'All fine?' }, { do: 'act', action: 'task.create', input: { subject: 'Done with {{record.name}}' } }])).id;
  const old = (await tasks()).length; await c.make('account.create', { name: 'Loud Ltd' }, 'rina'); await c.settle(); expect((await tasks()).slice(old)).toEqual(['Calm down Loud Ltd', 'Hello Eva']); expect(await runs(id)).toEqual([{ status: 'waiting', error: null }]);
  await c.sql(`update app.automation_step set output = jsonb_set(output, '{until}', to_jsonb(to_char(now() - interval '1 second', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) where status = 'running'`); await c.sql(`update app.job set next_at = now() where kind = 'automation.run'`); await c.settle(); expect((await tasks()).slice(old)).toHaveLength(2);
  const [card] = (await c.ask('approval.list', {}, 'vera')).waiting; await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'vera'); await c.settle(); expect((await tasks()).slice(old)).toEqual(['Calm down Loud Ltd', 'Hello Eva', 'Done with Loud Ltd']); expect(await runs(id)).toEqual([{ status: 'done', error: null }]);
});
it('can use every registered action, except those that only a person or the outside system may do, and those that change automations or rights', () => {
  const all = [...w.rt.actions.values()], no = all.filter((a) => whyNot(a)); expect(all.length - no.length).toBeGreaterThan(100);
  for (const a of no) expect(a.peopleOnly || a.connectionOnly || /^(automation|support|session|key|sign_in|batch)\.|^(run\.undo|approval\.(decide|delegate)|user\.deactivate|tenant\.(close|suspend|create))$/.test(a.name), `${a.name}: ${whyNot(a)}`).toBeTruthy();
});
