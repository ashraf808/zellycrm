// SPEC.md 6.7: "A case's priority changes halfway. The new target counts the time already used."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { ALWAYS, desk, outside, type Desk } from '../product/desk.ts';
import { world, type World } from '../product/world.ts';

const o = outside(), MINUTE = 60_000; let w: World, d: Desk;
beforeAll(async () => { w = await world(o.ports); d = await desk(w, o.post); await d.hours('Europe/Berlin', ALWAYS); for (const kind of ['first answer', 'solved'] as const) { await d.promise(kind, 'normal', 480); await d.promise(kind, 'urgent', 180); await d.promise(kind, 'low', 2880); } });
afterAll(() => w.close());
const version = async (id: string) => (await d.kase(id)).version, near = (a: string | null, b: number) => Math.abs(new Date(a!).getTime() - b) < 20_000;

it('leaves one of three hours when two of eight were used', async () => {
  const opened = Date.now() - 120 * MINUTE, id = (await d.mail('eva@berg.example', { subject: 'No picture on the screen', sentAt: new Date(opened) }))!;
  expect(near((await d.clock(id))!.due_at, opened + 480 * MINUTE)).toBe(true);
  const run = await d.c.act('case.update', { caseId: id, version: await version(id), change: { priority: 'urgent' } }, 'ben'), k = (await d.clock(id))!;
  expect({ minutes: k.minutes, used: Math.round(Number(k.used_minutes)), inAnHour: near(k.due_at, opened + 180 * MINUTE) }).toEqual({ minutes: 180, used: 120, inAnHour: true });
  // The way back brings the old promise back, and the time that has passed still counts.
  await d.c.undo(run.runId, 'ben'); await d.c.settle(); expect((await d.clock(id))!.minutes).toBe(480); expect(near((await d.clock(id))!.due_at, opened + 480 * MINUTE)).toBe(true);
});
it('doesn\'t count the time in which the case waited for the customer', async () => {
  const id = (await d.mail('tom@hill.example', { subject: 'Where is the invoice of May', sentAt: new Date(Date.now() - 60 * MINUTE) }))!;
  await d.c.act('case.reply', { caseId: id, body: 'Which company is it for?' }, 'ben'); await d.c.settle(); expect((await d.kase(id)).status).toBe('waiting');
  const paused = (await d.clock(id, 'solved'))!; expect({ due: paused.due_at, runs: paused.running_since, used: Math.round(Number(paused.used_minutes)) }).toEqual({ due: null, runs: null, used: 60 });
  // The customer takes a day. A higher priority in the meantime starts nothing.
  await d.c.act('case.update', { caseId: id, version: await version(id), change: { priority: 'urgent' } }, 'ben'); expect((await d.clock(id, 'solved'))!.due_at).toBeNull();
  await d.mail('tom@hill.example', { subject: 'Re: Where is the invoice of May', words: 'For Hill Limited', answers: await d.lastLetter() });
  const k = (await d.clock(id, 'solved'))!; expect({ status: (await d.kase(id)).status, minutes: k.minutes, used: Math.round(Number(k.used_minutes)), rest: near(k.due_at, Date.now() + 120 * MINUTE) }).toEqual({ status: 'open', minutes: 180, used: 60, rest: true });
});
it('says at once that the time is over when more was used than the new promise allows', async () => {
  const id = (await d.mail('kay@lake.example', { subject: 'Nobody can sign in', sentAt: new Date(Date.now() - 300 * MINUTE) }))!;
  await d.c.act('case.update', { caseId: id, version: await version(id), change: { priority: 'urgent' } }, 'ben'); const k = (await d.clock(id))!; expect(new Date(k.due_at!).getTime()).toBeLessThanOrEqual(Date.now());
});
