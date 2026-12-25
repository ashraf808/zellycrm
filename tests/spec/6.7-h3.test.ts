// SPEC.md 6.7: "A customer replies to a closed case. It reopens within 14 days of closing. After that, a new linked case opens."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { duties } from '../../src/core/jobs.ts';
import { desk, outside, type Desk } from '../product/desk.ts';
import { awake, refused, world, type World } from '../product/world.ts';

const o = outside(); let w: World, d: Desk;
beforeAll(async () => { w = await world(o.ports); d = await desk(w, o.post); });
afterAll(() => w.close());
/** A case that was answered, solved and closed so long ago. */
async function closed(from: string, ago: string): Promise<{ id: string; letter: string }> {
  await d.c.make('contact.create', { name: from.split('@')[0]!, email: from, country: awake() }, 'ben');
  const id = (await d.mail(from, { subject: 'The door does not open' }))!; await d.c.act('case.reply', { caseId: id, body: 'Please try the other key.' }, 'ben'); await d.c.settle(); const letter = await d.lastLetter();
  await d.c.act('case.solve', { caseId: id, how: 'The other key' }, 'ben');
  // Three days later the product closes it by itself.
  await d.c.sql(`update app.support_case set solved_at = now() - interval '3 days 1 minute' where id = $1`, [id]); await d.c.sql('delete from app.duty'); await duties(w.rt, d.c.id, new Set(['service: close what is solved'])); await d.c.settle();
  expect((await d.c.sql('select name, error from app.duty where error is not null'))).toEqual([]); expect((await d.kase(id)).status).toBe('closed');
  await d.c.sql('update app.support_case set closed_at = now() - $2::interval where id = $1', [id, ago]); return { id, letter };
}

it('opens the same case again until 14 days after it was closed', async () => {
  const old = await closed('eva@berg.example', '13 days 23 hours'), before = await d.clock(old.id, 'solved');
  expect(await d.mail('eva@berg.example', { subject: 'Re: The door does not open', words: 'It is stuck again.', answers: old.letter })).toBe(old.id);
  const c = await d.kase(old.id); expect({ status: c.status, solved: c.solved_at, closed: c.closed_at, same: (await d.cases()).length }).toEqual({ status: 'open', solved: null, closed: null, same: 1 });
  // The clock for the solution goes on from the time that was used before.
  const k = (await d.clock(old.id, 'solved'))!; expect({ met: k.met_at, used: k.used_minutes, runs: k.running_since !== null }).toEqual({ met: null, used: before!.used_minutes, runs: true });
});
it('opens a new case after that, and links it to the old one', async () => {
  const old = await closed('tom@hill.example', '14 days 1 hour'), id = (await d.mail('tom@hill.example', { subject: 'Re: The door does not open', words: 'It is stuck again.', answers: old.letter }))!, was = await d.kase(old.id), c = await d.kase(id);
  expect(id).not.toBe(old.id); expect(was.status).toBe('closed');
  expect({ follows: c.follows_id, person: c.contact_id, subject: c.subject, queue: c.queue_id }).toEqual({ follows: old.id, person: was.contact_id, subject: 'The door does not open', queue: was.queue_id });
  expect(c.owner_id).not.toBeNull(); expect((await d.clock(id))!.due_at).not.toBeNull();
  // Later answers in the same conversation belong to the new case.
  expect(await d.mail('tom@hill.example', { subject: 'Re: The door does not open', words: 'Any news?', answers: old.letter })).toBe(id);
  expect((await d.c.ask('record.get', { type: 'support_case', id }, 'ben')).panels.case.follows).toMatchObject({ id: old.id });
  // By hand the rule is the same.
  expect((await refused(d.c.act('case.reopen', { caseId: old.id }, 'ben'))).message).toContain('closed more than 14 days ago');
});
it('takes a thank you without opening anything again', async () => {
  const old = await closed('kay@lake.example', '1 day'); expect(await d.mail('kay@lake.example', { subject: 'Re: The door does not open', words: 'Thank you!', answers: old.letter })).toBe(old.id); expect((await d.kase(old.id)).status).toBe('closed');
});
