// SPEC.md 6.7: "A case with a 4-hour target opens on Friday at 17:50. Business hours are Monday to Friday, 09:00 to 18:00. It is due on Monday at 12:50."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { moment, weekdayOf } from '../../src/core/zones.ts';
import { after, between, type WorkHours } from '../../src/service/clock.ts';
import { desk, outside, WORKDAYS, type Desk } from '../product/desk.ts';
import { world, type World } from '../product/world.ts';

const o = outside(); let w: World, d: Desk;
beforeAll(async () => { w = await world(o.ports); d = await desk(w, o.post); });
afterAll(() => w.close());
/** The last Friday that is over, with the Monday after it, as days in Berlin. */
const lastFriday = (weeks = 1): [string, string] => { const now = Date.now(); for (let back = weeks * 7; ; back += 1) { const day = new Date(now - back * 86_400_000).toISOString().slice(0, 10); if (weekdayOf(day) === 5) return [day, new Date(Date.parse(day) + 3 * 86_400_000).toISOString().slice(0, 10)]; } };

it('is due on Monday at 12:50 when the email came on Friday at 17:50', async () => {
  await d.hours('Europe/Berlin', WORKDAYS); await d.promise('first answer', 'normal', 240);
  const [friday, monday] = lastFriday(), id = (await d.mail('eva@berg.example', { subject: 'The printer is broken', sentAt: new Date(moment('Europe/Berlin', friday, '17:50')) }))!;
  const c = await d.kase(id), k = (await d.clock(id))!;
  expect(new Date(c.opened_at)).toEqual(new Date(moment('Europe/Berlin', friday, '17:50')));
  expect({ minutes: k.minutes, due: new Date(k.due_at!) }).toEqual({ minutes: 240, due: new Date(moment('Europe/Berlin', monday, '12:50')) });
  // The screen, the list and other programs see the same moment.
  expect((await d.c.ask('record.get', { type: 'support_case', id }, 'ben')).panels.case.clocks[0]).toMatchObject({ kind: 'first answer', target: 'Standard', minutes: 240, dueAt: k.due_at, isPaused: false });
  expect((await d.c.ask('record.find', { type: 'support_case', columns: ['number', 'next_due_at'], filter: { field: 'id', is: '=', value: id } }, 'ben')).rows[0]).toMatchObject({ number: c.number, next_due_at: k.due_at });
});
it('is right for 2,000 random targets in five time zones, compared with a count of every single minute', () => {
  // This calendar knows nothing of the code under test: it asks the clock of each zone for every quarter of an hour of a year and a half, and counts.
  const zones = ['Europe/Berlin', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe', 'America/Sao_Paulo'], first = Date.UTC(2027, 0, 1), QUARTER = 900_000, quarters = 550 * 96, HOLIDAYS = ['2027-05-06', '2027-12-24', '2028-01-01'];
  let seed = 7; const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  for (const zone of zones) {
    const hours: WorkHours = { timeZone: zone, week: { ...WORKDAYS, sat: [['10:00', '12:30']] } as WorkHours['week'], holidays: HOLIDAYS }, clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    // worked[q]: the working minutes from the beginning until the quarter q. Hours begin and end on the quarter in all of these zones.
    const worked = new Float64Array(quarters + 1), isOpen = new Uint8Array(quarters);
    for (let q = 0; q < quarters; q += 1) {
      const p = Object.fromEntries(clock.formatToParts(first + q * QUARTER).map((x) => [x.type, x.value])), at = Number(p.hour) * 60 + Number(p.minute), day = `${p.year}-${p.month}-${p.day}`;
      isOpen[q] = !HOLIDAYS.includes(day) && (p.weekday === 'Sat' ? at >= 600 && at < 750 : p.weekday !== 'Sun' && at >= 540 && at < 1080) ? 1 : 0; worked[q + 1] = worked[q]! + (isOpen[q] ? 15 : 0);
    }
    const count = (minute: number) => { const q = Math.floor(minute / 15); return worked[q]! + (isOpen[q] ? minute - q * 15 : 0); };
    for (let i = 0; i < 400; i += 1) {
      const start = Math.floor(random() * 500_000), target = 1 + Math.floor(random() * 5_000), due = after(hours, new Date(first + start * 60_000), target), minute = (due.getTime() - first) / 60_000;
      expect({ zone, start, target, used: count(minute) - count(start), before: count(minute - 1) - count(start) }).toEqual({ zone, start, target, used: target, before: target - 1 });
      expect(between(hours, new Date(first + start * 60_000), due)).toBe(target);
    }
  }
});
