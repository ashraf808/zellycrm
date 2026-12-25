// SPEC.md 6.7: "Service targets with business hours, holidays, time zones, pauses and escalation".
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { duties } from '../../src/core/jobs.ts';
import { system } from '../../src/core/action.ts';
import { after, between, moment, type WorkHours } from '../../src/service/clock.ts';
import { turn, type Facts, type Hand, type Target } from '../../src/service/clocks.ts';
import { ALWAYS, desk, outside, WORKDAYS, type Desk } from '../product/desk.ts';
import { world, type World } from '../product/world.ts';

const o = outside(), MINUTE = 60_000; let w: World, d: Desk;
beforeAll(async () => { w = await world(o.ports); d = await desk(w, o.post); await d.hours('Europe/Berlin', ALWAYS); });
afterAll(() => w.close());
const topics = async (id: string) => (await d.c.sql<{ t: string }>(`select topic as t from app.outbox where payload -> 'record' ->> 'id' = $1 and topic in ('case.due_soon', 'case.missed', 'case.escalated') order by created_at, id`, [id])).map((r) => r.t);
/** Lets the given time pass for one case, as if everything about it had happened that much earlier. */
const pass = (id: string, minutes: number) => d.c.sql(`with c as (update app.support_case set opened_at = opened_at - make_interval(mins => $2), first_answer_at = first_answer_at - make_interval(mins => $2) where id = $1) update app.case_clock set running_since = running_since - make_interval(mins => $2), due_at = due_at - make_interval(mins => $2), warn_at = warn_at - make_interval(mins => $2) where case_id = $1`, [id, minutes]);
const watch = async () => { await d.c.sql('delete from app.duty'); await duties(w.rt, d.c.id, new Set(['service: watch the answer times'])); expect(await d.c.sql('select name, error from app.duty where error is not null')).toEqual([]); await d.c.settle(); };

describe('counting', () => {
  it('is right over a change of the clocks, over holidays and in three time zones', () => {
    const at = (zone: string, day: string, time: string) => new Date(moment(zone, day, time)), office = (timeZone: string, holidays: string[] = []): WorkHours => ({ timeZone, week: WORKDAYS as WorkHours['week'], holidays });
    // Berlin puts its clocks forward on 28 March 2027 and New York on 14 March. Working hours stay what the wall clock says.
    expect(after(office('Europe/Berlin'), at('Europe/Berlin', '2027-03-26', '17:00'), 120)).toEqual(at('Europe/Berlin', '2027-03-29', '10:00')); expect(at('Europe/Berlin', '2027-03-29', '10:00').toISOString()).toBe('2027-03-29T08:00:00.000Z');
    expect(after(office('America/New_York'), at('America/New_York', '2027-03-12', '17:00'), 120)).toEqual(at('America/New_York', '2027-03-15', '10:00')); expect(at('America/New_York', '2027-03-15', '10:00').toISOString()).toBe('2027-03-15T14:00:00.000Z');
    // A round-the-clock service loses an hour in that night, and gets one more in October.
    const always: WorkHours = { timeZone: 'Europe/Berlin', week: ALWAYS as WorkHours['week'] }; expect(after(always, at('Europe/Berlin', '2027-03-28', '00:00'), 180)).toEqual(at('Europe/Berlin', '2027-03-28', '04:00')); expect(after(always, at('Europe/Berlin', '2027-10-31', '00:00'), 240)).toEqual(at('Europe/Berlin', '2027-10-31', '03:00'));
    expect(after(office('Asia/Tokyo', ['2027-01-01', '2027-01-04']), at('Asia/Tokyo', '2026-12-31', '17:30'), 60)).toEqual(at('Asia/Tokyo', '2027-01-05', '09:30'));
  });
  it('gives the same result however often it is asked, for 1,000 random lives of a case', () => {
    let seed = 11; const random = (n: number) => { seed = (seed * 48_271) % 2_147_483_647; return seed % n; };
    const hours: WorkHours = { timeZone: 'Europe/Berlin', week: WORKDAYS as WorkHours['week'] }, target = (minutes: number): Target => ({ id: `t${minutes}`, name: 'Standard', priority: 'normal', kind: 'solved', minutes, warnAt: 0.8, stopsWhile: ['waiting'], escalateTo: null, isOn: true, hours });
    for (let i = 0; i < 1000; i += 1) {
      const openedAt = new Date(Date.UTC(2027, 1, 1) + random(200_000) * MINUTE); let at = openedAt, k: Hand | undefined, t = target(60 + random(3000)), status = 'open', worked = 0;
      const facts = (): Facts => ({ status, openedAt, doneAt: null, isOver: false });
      k = turn(undefined, undefined, t, facts(), at);
      for (let step = 0; step < 8; step += 1) {
        const next = new Date(at.getTime() + random(4000) * MINUTE); if (status !== 'waiting') worked += between(hours, at, next); at = next;
        const what = random(3); if (what === 0) status = status === 'waiting' ? 'open' : 'waiting'; else if (what === 1) t = target(60 + random(3000));
        k = turn(k, hours, t, facts(), at); expect(turn(k, hours, t, facts(), at)).toEqual(k);
        const used = k!.used + (k!.runningSince ? between(hours, k!.runningSince, at) : 0); expect(Math.abs(used - worked)).toBeLessThan(0.1);
        expect(k!.dueAt === null).toBe(status === 'waiting'); if (k!.dueAt && worked < t.minutes) expect(Math.round(between(hours, at, k!.dueAt))).toBe(Math.round(t.minutes - worked));
      }
    }
  });
});

describe('a promise that comes closer', () => {
  it('warns the owner first, then moves the case up when the time is over', async () => {
    await d.promise('first answer', 'high', 100, { warnAt: 0.5, escalateTo: d.c.people.noor }); const id = await d.c.make('case.create', { subject: 'Nothing works', channel: 'web', priority: 'high', fromEmail: 'a@b.example' }, system()); await d.c.settle(); const owner = (await d.kase(id)).owner_id;
    await watch(); expect(await topics(id)).toEqual([]); await pass(id, 55); await watch(); await watch(); expect(await topics(id)).toEqual(['case.due_soon']); expect((await d.kase(id)).owner_id).toBe(owner);
    await pass(id, 50); await watch(); await watch(); expect(await topics(id)).toEqual(['case.due_soon', 'case.escalated', 'case.missed'].sort((a, b) => (a === 'case.due_soon' ? -1 : b === 'case.due_soon' ? 1 : 0))); const c = await d.kase(id), k = (await d.clock(id))!;
    expect({ owner: c.owner_id, up: c.escalated_at !== null, missed: k.missed_at }).toEqual({ owner: d.c.people.noor, up: true, missed: k.due_at });
    // Whoever had it can still help, and the case says why it moved.
    expect((await d.c.ask('record.get', { type: 'support_case', id }, Object.keys(d.c.people).find((p) => d.c.people[p] === owner)!)).mayChange).toContain('priority');
    expect((await d.c.sql(`select a.subject, a.body from app.activity a join app.activity_link l on l.activity_id = a.id where l.record_id = $1 and a.kind = 'note'`, [id]))[0]).toEqual({ subject: 'Moved up to Noor', body: 'The time for the first answer is over.' });
  });
  it('moves a case up as well when its time ran out while nobody looked, and the customer writes again', async () => {
    await d.promise('solved', 'low', 60, { escalateTo: d.c.people.noor }); const id = await d.c.make('case.create', { subject: 'A small scratch', channel: 'web', priority: 'low', fromEmail: 'mo@berg.example' }, system()); await d.c.settle();
    // An hour too late somebody answers. The time is over, and the case waits for the customer, so nobody has to be told.
    await pass(id, 120); await d.c.act('case.reply', { caseId: id, body: 'May I see a picture?' }, 'ben'); await d.c.settle(); await watch(); expect((await d.clock(id, 'solved'))!).toMatchObject({ missed_at: expect.any(String), told_at: null }); expect((await topics(id)).filter((t) => t === 'case.escalated')).toEqual([]);
    await d.mail('mo@berg.example', { subject: 'Re: A small scratch', words: 'Here is the picture of the scratch.', answers: await d.lastLetter() }); await watch(); expect((await topics(id)).filter((t) => t === 'case.escalated')).toEqual(['case.escalated']); expect((await d.kase(id)).owner_id).toBe(d.c.people.noor); await watch(); expect((await topics(id)).filter((t) => t === 'case.escalated')).toEqual(['case.escalated']);
  });
  it('stands still while the case waits for the customer, and never warns then', async () => {
    await d.promise('solved', 'normal', 100, { warnAt: 0.5 }); const id = (await d.mail('uwe@berg.example', { subject: 'My key is lost' }))!; await d.c.act('case.reply', { caseId: id, body: 'Which door?' }, 'ben'); await d.c.settle();
    await pass(id, 5000); await watch(); expect(await topics(id)).toEqual([]); expect((await d.clock(id, 'solved'))!.missed_at).toBeNull(); expect((await d.c.ask('record.get', { type: 'support_case', id }, 'ben')).panels.case.clocks.find((k: any) => k.kind === 'solved')).toMatchObject({ isPaused: true, dueAt: null });
  });
  it('is kept by an answer in time, and stays broken when the answer came too late', async () => {
    const early = (await d.mail('kai@berg.example', { subject: 'Where is the manual' }))!; await d.c.act('case.reply', { caseId: early, body: 'Here it is.' }, 'ben'); expect(await d.clock(early)).toMatchObject({ met_at: expect.any(String), missed_at: null });
    const late = (await d.mail('ute@berg.example', { subject: 'Which paint is it' }))!; await pass(late, 6000); await d.c.act('case.reply', { caseId: late, body: 'It is white.' }, 'ben'); const k = (await d.clock(late))!; expect(k.met_at).not.toBeNull(); expect(k.missed_at).toBe(k.due_at);
  });
  it('counts an answer that somebody wrote in the mailbox itself, and none that a machine wrote', async () => {
    const id = (await d.mail('lin@berg.example', { subject: 'How do I open the box' }))!, was = await d.clock(id); expect(was!.met_at).toBeNull();
    const letter = (await d.c.sql<{ h: string }>(`select m.header_id as h from app.mail_message m join app.activity_link l on l.activity_id = m.activity_id where l.record_id = $1 and m.direction = 'in'`, [id]))[0]!.h, out = (to: string, more: object = {}) => d.c.act('mail.take', { mailboxId: d.box, outsideId: `o${Math.random()}`, headerId: `<${Math.random()}@ours.example>`, from: d.address, to: [to], subject: 'Re: How do I open the box', words: 'Pull the red tape.', sentAt: new Date().toISOString(), inReplyTo: letter, ...more }, system(d.box, 'connection'));
    await out('lin@berg.example', { isAutomatic: true }); await d.c.settle(); expect((await d.clock(id))!.met_at).toBeNull();
    await out('supplier@boxes.example'); await d.c.settle(); expect((await d.clock(id))!.met_at).toBeNull();
    await out('lin@berg.example'); await d.c.settle(); expect((await d.clock(id))!.met_at).not.toBeNull(); expect((await d.kase(id)).status).toBe('waiting');
  });
});

describe('the promise of a contract', () => {
  it('counts for the cases of this customer, from the moment the contract runs', async () => {
    const hours = (await d.c.sql<{ id: string }>('select id from app.work_hours limit 1'))[0]!.id; await d.c.make('service_target.save', { name: 'Gold', kind: 'first answer', priority: 'normal', minutes: 30, workHoursId: hours });
    const account = await d.c.make('account.create', { name: 'Gold Mine', domain: 'mine.example' }, 'ben'), id = (await d.mail('joe@mine.example', { subject: 'The pump stopped' }))!; expect((await d.kase(id)).account_id).toBe(account); expect((await d.clock(id))!.minutes).toBe(540);
    const contract = (await d.c.sql<{ id: string }>(`insert into app.contract (tenant_id, number, account_id, from_day, to_day, renews, currency, status, service_level) values (app.tenant(), 'C-1', $1, current_date - 10, current_date + 300, 'no', 'EUR', 'active', 'Gold') returning id`, [account]))[0]!.id;
    await d.c.act('service_target.save', { targetId: (await d.c.sql<{ id: string }>(`select id from app.service_target where name = 'Gold'`))[0]!.id, name: 'Gold', kind: 'first answer', priority: 'normal', minutes: 20, workHoursId: hours }); await d.c.settle();
    const again = (await d.mail('joe@mine.example', { subject: 'The lamp is dark as well', words: 'The light over the entrance is dark.' }))!; expect(again).not.toBe(id); expect(await d.kase(again)).toMatchObject({ contract_id: contract }); expect((await d.clock(again))!.minutes).toBe(20);
    // New hours count at once for everything that is open, and the time that was used stays used.
    const before = (await d.clock(again))!; await d.hours('Asia/Tokyo', WORKDAYS, [{ day: '2027-01-01', name: 'New Year' }]); await d.c.settle(); const now = (await d.clock(again))!; expect(now.minutes).toBe(20); expect(new Date(now.due_at!).getTime()).toBeGreaterThanOrEqual(new Date(before.due_at!).getTime() - MINUTE); await d.hours('Europe/Berlin', ALWAYS); await d.c.settle();
  });
});
