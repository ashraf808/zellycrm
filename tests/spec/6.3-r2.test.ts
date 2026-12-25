// SPEC.md 6.3: "Versions, a test mode that uses real records without side effects, run history with inputs and outputs, and retry from the failed step."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { tables } from '../../src/core/tables.ts';
import { signedIn } from '../../src/messages/module.ts';
import { postOffice } from '../product/stand-ins.ts';
import { awake, customer, refused, world, type Customer, type World } from '../product/world.ts';

const post = postOffice(); let w: World;
beforeAll(async () => { w = await world({ mailboxes: post.mailboxes }); });
afterAll(async () => { await w.close(); });
const starts = { on: 'event', topic: 'contact.created', type: 'contact' }, tasks = async (c: Customer) => (await c.sql<{ subject: string }>(`select subject from app.activity where kind = 'task' order by id`)).map((r) => r.subject);
/** How every table of this customer looks, apart from the test's own history and the log. */
const picture = async (c: Customer) => Object.fromEntries((await c.sql<{ t: string; h: string }>(Object.keys(tables).filter((t) => !['automation_run', 'automation_step', 'automation_version', 'duty', 'audit_entry', 'audit_seal'].includes(t)).map((t) => `select '${t}' as t, md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text), '')) as h from app."${t}" x`).join(' union all '))).map((r) => [r.t, r.h]));

it('tries every step on a real record, and leaves nothing behind', async () => {
  const c = await customer(w, { rina: 'Sales' }), box = await c.make('mailbox.connect', { kind: 'gmail', address: 'ada.r2@ours.example' }); await signedIn(w.rt, c.id, box); await c.settle(); const eva = await c.make('contact.create', { name: 'Eva Berg', email: 'eva@there.example', country: awake() }); await c.act('consent.record', { personId: eva, channel: 'email', purpose: 'sales', given: true, wording: 'Yes, write to me', place: 'fair' }); await c.settle();
  const id = await c.make('automation.propose', { words: 'x', starts, steps: [{ do: 'act', action: 'contact.update', input: { contactId: '{{record.id}}', change: { phone: '+4930123456' } } }, { do: 'if', when: { field: 'phone', is: '=', value: '+4930123456' }, then: [{ do: 'act', action: 'mail.draft', input: { to: ['{{record.email}}'], subject: 'Hello {{record.first_name}}', body: 'Your number is {{record.phone}}' }, name: 'mail' }, { do: 'act', action: 'mail.send', input: { draftId: '{{mail.id}}' } }] }, { do: 'wait', days: 2 }, { do: 'approve', who: 'owner', words: 'Fine?' }, { do: 'act', action: 'record.delete', input: { record: '{{record}}' } }] });
  const before = await picture(c), calls = post.trouble.calls, t = await c.ask('automation.test', { automationId: id, record: { type: 'contact', id: eva } });
  // Each step sees what the one before it did: the email holds the new number, and only then the person is deleted.
  expect(t.steps.map((s: { problem?: string }) => s.problem ?? 'fine')).toEqual(Array(7).fill('fine')); expect(t.steps[2].wouldDo).toContain('Hello Eva'); expect(t.isFine).toBe(true); expect(await picture(c)).toEqual(before); expect(post.trouble.calls).toBe(calls); expect(post.of('ada.r2@ours.example').drafts.size + post.of('ada.r2@ours.example').sent.length).toBe(0);
  expect((await c.sql('select status, is_test from app.automation_run'))).toEqual([{ status: 'done', is_test: true }]); expect((await c.ask('automation.list_runs', { automationId: id })).runs).toEqual([]);
});
it('keeps every version, and a published one can be taken back', async () => {
  const c = await customer(w), step = (n: number) => [{ do: 'act', action: 'task.create', input: { subject: `Version ${n}: {{record.name}}` } }], id = await c.make('automation.propose', { words: 'One', starts, steps: step(1) }), live = async () => (await c.ask('record.get', { type: 'automation', id })).panels.automation.versions.filter((v: { isLive: boolean }) => v.isLive).map((v: { version: number }) => v.version);
  expect((await refused(c.act('automation.publish', { automationId: id, version: 1 }))).code).toBe('rule_broken'); await c.make('contact.create', { name: 'Eva' }); await c.settle(); await c.ask('automation.test', { automationId: id }); await c.act('automation.publish', { automationId: id, version: 1 });
  await c.act('automation.propose', { words: 'Two', automationId: id, starts, steps: step(2) }); expect(await live()).toEqual([1]); await c.make('contact.create', { name: 'Tom' }); await c.settle(); await c.ask('automation.test', { automationId: id }); const two = await c.act('automation.publish', { automationId: id, version: 2 }); expect(await live()).toEqual([2]); await c.make('contact.create', { name: 'Kim' }); await c.settle();
  await c.undo(two.runId); expect(await live()).toEqual([1]); await c.make('contact.create', { name: 'Lee' }); await c.settle(); expect(await tasks(c)).toEqual(['Version 1: Tom', 'Version 2: Kim', 'Version 1: Lee']); expect((await refused(c.act('automation.publish', { automationId: id, version: 9 }))).details).toMatchObject({ version: 2 });
  await expect(c.sql(`update app.automation_version set steps = '[]'`)).rejects.toThrow(/version/);
});
it('shows what went in and came out of each step, and goes on from the one that failed', async () => {
  const c = await customer(w);
  const id = await c.make('automation.propose', { words: 'x', starts, steps: [{ do: 'act', action: 'task.create', input: { subject: 'First {{record.name}}' }, name: 'first' }, { do: 'act', action: 'mail.draft', input: { to: ['{{record.email}}'], subject: 'Hi', body: 'Hi' } }, { do: 'act', action: 'task.create', input: { subject: 'Last {{record.name}}' } }] }); await c.sql('update app.automation_version set tested_at = now()'); await c.act('automation.publish', { automationId: id, version: 1 });
  const eva = await c.make('contact.create', { name: 'Eva', phone: '+4930123456' }); await c.settle(); const [r] = (await c.ask('automation.list_runs', { automationId: id })).runs; expect(r).toMatchObject({ state: 'failed', failedAt: expect.stringContaining('email'), record: { id: eva, name: 'Eva' }, version: 1 }); expect(r.why).toBeTruthy();
  const history = async () => (await c.ask('record.get', { type: 'automation_run', id: r.runId })).panels.steps.steps as { n: number; state: string; input: any; output: any; at: string }[]; let h = await history(); expect(h.map((s) => s.state)).toEqual(['done', 'done', 'failed']); expect(h[0]!.output).toMatchObject({ topic: 'contact.created', record: { type: 'contact', id: eva } }); expect(h[1]!.input).toEqual({ subject: 'First Eva' }); expect(h[1]!.output).toMatchObject({ type: 'activity', id: expect.any(String) }); expect(h[2]!.output.why).toBeTruthy();
  // The address was missing. With it, the run goes on at the second step, and the first one isn't done again.
  const box = await c.make('mailbox.connect', { kind: 'gmail', address: 'ada.h@ours.example' }); await signedIn(w.rt, c.id, box); await c.act('contact.update', { contactId: eva, version: 1, change: { email: 'eva.r@there.example' } }); await c.act('automation.retry', { runId: r.runId }); await c.settle();
  h = await history(); expect(h.map((s) => [s.n, s.state])).toEqual([[0, 'done'], [1, 'done'], [2, 'done'], [3, 'done']]); expect(h[2]!.input).toMatchObject({ to: ['eva.r@there.example'] }); expect(await tasks(c)).toEqual(['First Eva', 'Last Eva']);
});
