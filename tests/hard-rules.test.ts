// The hard rules of SPEC.md section 6 that are pure arithmetic: working time, prices, forecast and approvals.
import { expect, test } from 'vitest';
import { afterEdit, allAgreed, open, seen, type Step } from '../src/approvals/again.ts';
import { random } from '../src/growth/random.ts';
import { lineTotal, months, quoteTotal, text, units, type Line } from '../src/quotes/price.ts';
import { cut, rollUp, type Deal } from '../src/sales/rollup.ts';
import { after, between, dueAt, go, moment, newTarget, pause, usedAt, type WorkHours } from '../src/service/clock.ts';

const office: WorkHours = { timeZone: 'Europe/Berlin', week: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, [['09:00', '18:00']]])) as WorkHours['week'], holidays: ['2027-12-24'] };
const berlin = (day: string, time: string) => new Date(moment('Europe/Berlin', day, time));

test('four working hours from Friday 17:50 end on Monday at 12:50', () => {
  expect(after(office, berlin('2027-06-04', '17:50'), 240)).toEqual(berlin('2027-06-07', '12:50'));
});
test('a new priority counts the time that is already used, and a pause stops the clock', () => {
  const start = berlin('2027-06-07', '10:00');
  let c = { minutes: 480, used: 0, runningSince: start as Date | null };
  c = newTarget(office, c, berlin('2027-06-07', '12:00'), 180);                          // two of eight hours are used, and now three count
  expect(dueAt(office, c)).toEqual(berlin('2027-06-07', '13:00'));
  c = pause(office, c, berlin('2027-06-07', '12:30'));
  expect(dueAt(office, c)).toBeNull(); expect(usedAt(office, c, berlin('2027-06-09', '12:00'))).toBe(150);
  expect(dueAt(office, go(c, berlin('2027-06-08', '17:45')))).toEqual(berlin('2027-06-09', '09:15'));
  expect(dueAt(office, newTarget(office, go(c, berlin('2027-06-08', '10:00')), berlin('2027-06-08', '10:00'), 60))).toEqual(berlin('2027-06-08', '10:00'));   // already late
});
test('holidays, the change of the clocks and other time zones are right', () => {
  expect(after(office, berlin('2027-12-23', '17:00'), 120)).toEqual(berlin('2027-12-27', '10:00'));
  const always: WorkHours = { timeZone: 'Europe/Berlin', week: Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, [['00:00', '24:00']]])) as WorkHours['week'] };
  expect(between(always, berlin('2027-03-28', '00:00'), berlin('2027-03-29', '00:00'))).toBe(23 * 60);
  expect(between(always, berlin('2027-10-31', '00:00'), berlin('2027-11-01', '00:00'))).toBe(25 * 60);
  expect(new Date(moment('Asia/Kolkata', '2027-01-01', '09:00')).toISOString()).toBe('2027-01-01T03:30:00.000Z');
  expect(new Date(moment('Europe/Berlin', '2027-03-28', '02:30')).toISOString()).toBe('2027-03-28T01:30:00.000Z');       // this time doesn't exist, so it is 03:30
  expect(() => after({ timeZone: 'UTC', week: {} }, new Date(0), 1)).toThrow(/never open/);
});
test('for 2,000 random targets, the working time until the due moment is exactly the target', () => {
  const r = random('clock'), zones = ['Europe/Berlin', 'America/New_York', 'Asia/Tokyo', 'Australia/Lord_Howe', 'America/Sao_Paulo'];
  for (let i = 0; i < 2000; i += 1) {
    const h: WorkHours = { ...office, timeZone: zones[i % zones.length]! }, start = new Date(Date.UTC(2027, 0, 1) + Math.floor(r() * 525_600) * 60_000), minutes = 1 + Math.floor(r() * 5000), due = after(h, start, minutes);
    expect(between(h, start, due)).toBe(minutes); expect(between(h, start, new Date(+due - 60_000))).toBe(minutes - 1);
  }
});

const month = (amount: string, more: object = {}) => ({ per: 'month' as const, amount, ...more });
test('twenty seats more at the start of month 5 cost $8,000 for the last 8 months', () => {
  const contract: Line = { quantity: '100', price: month('50'), fromDay: '2027-01-01', toDay: '2028-01-01' }, more: Line = { quantity: '20', price: month('50'), fromDay: '2027-05-01', toDay: '2028-01-01' };
  expect(text(lineTotal(contract).net)).toBe('60000.00'); expect(text(lineTotal(more).net)).toBe('8000.00');
});
test('a price by the year counts parts of a year by their months and days', () => {
  const net = (fromDay: string, toDay: string) => text(lineTotal({ quantity: '10', price: { per: 'year', amount: '120' }, fromDay, toDay }).net);
  expect([net('2027-01-01', '2028-01-01'), net('2027-01-01', '2027-07-01'), net('2027-04-01', '2027-04-16'), net('2027-01-01', '2030-01-01')]).toEqual(['1200.00', '600.00', '50.00', '3600.00']);
  expect(() => lineTotal({ quantity: '1', price: { per: 'year', amount: '1' } })).toThrow(/needs a first and a last day/);
});
test('tiers, discounts, margins and coins', () => {
  const steps = [{ from: '11', amount: '9' }, { from: '101', amount: '8' }], one = (q: string, tiers: 'volume' | 'graduated') => text(lineTotal({ quantity: q, price: { per: 'once', amount: '10', tiers, steps } }).net);
  expect([one('10', 'volume'), one('11', 'volume'), one('150', 'volume')]).toEqual(['100.00', '99.00', '1200.00']);
  expect([one('10', 'graduated'), one('11', 'graduated'), one('150', 'graduated')]).toEqual(['100.00', '109.00', '1310.00']);
  expect(quoteTotal([{ quantity: '1', price: { per: 'once', amount: '1000', cost: '600' }, discount: '0.25' }]).margin).toBeCloseTo(0.2);
  expect(text(lineTotal({ quantity: '3', price: { per: 'once', amount: '33.3333' } }, 0).net, 0)).toBe('100');
  expect(months('2027-01-31', '2027-02-28')).toEqual([31n, 31n]); expect(months('2027-04-01', '2027-04-16')).toEqual([15n, 30n]);
  for (const bad of ['1e3', '1.23456', ' 1', '']) expect(() => units(bad)).toThrow(/not an amount/);
  expect(() => lineTotal({ quantity: '1', price: { per: 'once', amount: '1' }, discount: '1.1' })).toThrow(/between 0 and 1/);
});
test('for 3,000 random quotes, no cent is lost or made up', () => {
  const r = random('price'), day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
  for (let i = 0; i < 3000; i += 1) {
    const digits = [2, 2, 0][i % 3]!, l = (): Line => { const from = Math.floor(r() * 300); return { quantity: String(1 + Math.floor(r() * 500)), price: { per: (['once', 'month', 'year'] as const)[Math.floor(r() * 3)]!, amount: (r() * 900).toFixed(4), cost: '1' }, discount: (r() * 0.9).toFixed(5), fromDay: day(from), toDay: day(from + 1 + Math.floor(r() * 700)) }; };
    const lines = [l(), l(), l()], t = quoteTotal(lines, digits), parts = lines.map((x) => lineTotal(x, digits)), coin = 10n ** BigInt(4 - digits);
    expect(t.net).toBe(t.list - t.discount); expect(t.net).toBe(parts.reduce((a, b) => a + b.net, 0n)); expect(t.net % coin).toBe(0n); expect(t.net >= 0n).toBe(true);
    // Cutting a period into two never changes the price by more than one coin for each part.
    const x = { ...lines[0]!, discount: '0', price: { ...lines[0]!.price, per: 'month' as const }, fromDay: day(0), toDay: day(365) }, cutAt = `2027-${String(2 + (i % 10)).padStart(2, '0')}-01`;
    const whole = lineTotal(x, digits).net, two = lineTotal({ ...x, toDay: cutAt }, digits).net + lineTotal({ ...x, fromDay: cutAt }, digits).net;
    expect(whole - two <= 2n * coin && two - whole <= 2n * coin).toBe(true);
  }
});

test('a deal that is split 60 to 40 counts once for every manager above both', () => {
  const chain = new Map<string, string | null>([['ceo', null], ['vp', 'ceo'], ['north', 'vp'], ['south', 'vp'], ['ann', 'north'], ['bob', 'south']]);
  const s = rollUp([{ id: '1', amount: 100_000n, splits: [{ userId: 'ann', share: 0.6 }, { userId: 'bob', share: 0.4 }] }], chain);
  expect(Object.fromEntries([...s].map(([u, x]) => [u, Number(x.team)]))).toEqual({ ceo: 100_000, vp: 100_000, north: 60_000, south: 40_000, ann: 60_000, bob: 40_000 });
});
test('for 300 random teams, the total at the top is the sum of all deals, to the cent', () => {
  const r = random('team');
  for (let i = 0; i < 300; i += 1) {
    const n = 2 + Math.floor(r() * 30), chain = new Map<string, string | null>(Array.from({ length: n }, (_, u) => [String(u), u === 0 ? null : String(Math.floor(r() * u))]));
    const deals: Deal[] = Array.from({ length: 20 }, (_, d) => { const k = 1 + Math.floor(r() * 3), cuts = Array.from({ length: k }, () => 1 + Math.floor(r() * 9)), all = cuts.reduce((a, b) => a + b, 0), shares = cuts.map((c) => Math.floor(c / all * 100_000)); shares[0]! += 100_000 - shares.reduce((a, b) => a + b, 0); return { id: String(d), amount: BigInt(Math.floor(r() * 1e7)), splits: shares.map((s) => ({ userId: String(Math.floor(r() * n)), share: s / 100_000 })) }; });
    const s = rollUp(deals, chain); expect(s.get('0')!.team).toBe(deals.reduce((a, d) => a + d.amount, 0n));
  }
  expect(cut(100n, [0.33333, 0.33333, 0.33334])).toEqual([33n, 33n, 34n]); expect(() => cut(100n, [0.5, 0.4])).toThrow(/add up to 1/);
  expect(() => rollUp([], new Map([['a', 'b'], ['b', 'a']]))).toThrow(/circle/);
});

test('after an edit, only the approvals that the change affects start again', () => {
  const quote = { discount: 0.2, months: 12, terms: 'standard', region: 'EU' }, yes = (n: number, looksAt: string[], branch = 1): Step => ({ n, branch, looksAt, status: 'approved', seenHash: seen(quote, looksAt), round: 1 });
  const steps: Step[] = [yes(1, ['discount']), yes(2, ['terms', 'months']), { n: 3, branch: 1, looksAt: ['discount', 'region'], status: 'waiting', round: 1 }];
  const edited = { ...quote, months: 24 }, r = afterEdit(steps, edited);
  expect(r.again.map((s) => s.n)).toEqual([2]);
  expect(r.steps.map((s) => [s.n, s.round, s.status])).toEqual([[2, 1, 'starts again'], [1, 1, 'approved'], [2, 2, 'waiting'], [3, 1, 'later']]);
  expect(allAgreed(steps, quote)).toBe(false); expect(afterEdit(steps, { ...quote, note: 'x' }).again).toEqual([]);
  const done = [yes(1, ['discount']), yes(1, ['terms'], 2)]; expect(allAgreed(done, quote)).toBe(true); expect(allAgreed(done, { ...quote, terms: 'special' })).toBe(false);
  expect(open([yes(1, ['a']), { n: 2, branch: 1, looksAt: [], status: 'later', round: 1 }, { n: 2, branch: 2, looksAt: [], status: 'later', round: 1 }]).map((s) => s.status)).toEqual(['approved', 'waiting', 'waiting']);
});
