// The growth engine on made-up cases where the truth is known. The seeds are fixed, so a result never changes by chance.
import { expect, test } from 'vitest';
import { findBottlenecks, type Step } from '../src/growth/bottleneck.ts';
import { findGrowth } from '../src/growth/finder.ts';
import { draw, judge, learn, sharedStart, sizeNeeded, START, wayFor, type Closed } from '../src/growth/lab.ts';
import { chanceToReach, planFor, type Move } from '../src/growth/planner.ts';
import { proveGrowth, staysWithout, together } from '../src/growth/proof.ts';
import { mean, normal, pick, random } from '../src/growth/random.ts';
import { wayTo, type Tie } from '../src/growth/ways.ts';
import { madeUp, year } from '../sim/year.ts';

const share = (n: number, yes: (i: number) => boolean) => Array.from({ length: n }, (_, i) => yes(i)).filter(Boolean).length / n;
const deals = (r: () => number, n: number, ways: number) => {
  const opportunities = Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `Deal ${i}`, value: 5000 + Math.floor(r() * 400000), chance: 0.05 + r() * 0.5 }));
  return { opportunities, moves: opportunities.flatMap((o) => Array.from({ length: ways }, (_, k): Move => ({ id: `${o.id} ${k}`, on: o.id, title: `way ${k}`, chance: Math.min(1, o.chance + r() * 0.25), uses: { hours: 1 + Math.floor(r() * 9), 'legal days': Math.floor(r() * 4) }, proof: 'guess' }))) };
};

test('the goal planner finds the best plan: compared with every possible plan in 200 small cases', () => {
  const r = random('small');
  for (let t = 0; t < 200; t += 1) {
    const { opportunities, moves } = deals(r, 6, 2), p = planFor(500000, opportunities, moves, { hours: 12, 'legal days': 5 }, { quick: true });
    let best = 0;
    const go = (i: number, v: number, h: number, l: number) => { if (h < 0 || l < 0) return; best = Math.max(best, v); if (i < 6) { go(i + 1, v, h, l); for (const m of moves.filter((x) => x.on === `d${i}`)) go(i + 1, v + opportunities[i]!.value * (m.chance! - opportunities[i]!.chance), h - m.uses.hours!, l - m.uses['legal days']!); } };
    go(0, 0, 12, 5);
    expect(p.after - p.before).toBeCloseTo(best, 4);
    expect(p.ceiling).toBeGreaterThanOrEqual(p.after - 1e-6);
  }
});
test('with 300 deals it keeps every limit and ends within 0.5% of the best possible plan', () => {
  const { opportunities, moves } = deals(random('large'), 300, 3), limits = { hours: 360, 'legal days': 60 }, p = planFor(3e7, opportunities, moves, limits);
  expect((p.ceiling - p.after) / (p.ceiling - p.before)).toBeLessThan(0.005);
  expect(p.used.hours).toBeLessThanOrEqual(360);
  expect(p.used['legal days']).toBeLessThanOrEqual(60);
  expect(new Set(p.moves.map((m) => m.move.on)).size).toBe(p.moves.length);
  expect(p.reach.after).toBeGreaterThan(p.reach.before);
});
test('it says which limit holds growth back, and refuses a plan with a gap in it', () => {
  const opportunities = [{ id: 'a', name: 'A', value: 100000, chance: 0.4 }, { id: 'b', name: 'B', value: 90000, chance: 0.4 }], move = (on: string): Move => ({ id: on, on, title: 'early legal review', chance: 0.6, uses: { hours: 2, 'legal days': 2 }, proof: 'guess' });
  const p = planFor(120000, opportunities, [move('a'), move('b')], { hours: 40, 'legal days': 2 }, { more: { hours: 2, 'legal days': 2 } });
  expect(p.moves.map((m) => m.move.on)).toEqual(['a']);
  expect(p.worth).toEqual({ hours: 0, 'legal days': expect.closeTo(9000, 3) }); // 18,000 more for two more days
  expect(planFor(120000, opportunities, [move('a')], { hours: 40, 'legal days': 0 }, { more: { 'legal days': 2 } }).worth['legal days']).toBeCloseTo(10000, 3); // also when nothing is left today
  expect(() => planFor(1, opportunities, [move('c')], { hours: 1, 'legal days': 1 })).toThrow(/isn't an open opportunity/);
  expect(() => planFor(1, opportunities, [move('a')], { hours: 1 })).toThrow(/no limit was given/);
});
test('the chance to reach a goal is right where it can be worked out by hand', () => {
  expect(chanceToReach(100, [{ value: 100, chance: 0.3 }], 0)).toBeCloseTo(0.3, 6);
  expect(chanceToReach(150, [{ value: 100, chance: 0.5 }, { value: 50, chance: 0.5 }], 0)).toBeCloseTo(0.25, 6);
  expect(chanceToReach(0, [], 0)).toBe(1);
});

test('the play lab may be looked at every day: it raises a false alarm in fewer than 5% of tests, and finds a real difference in most', () => {
  const r = random('lab'), run = (a: number, b: number, n: number) => { const old = { tried: 0, won: 0 }, fresh = { tried: 0, won: 0 }; let doubt = 1, j = judge(old, fresh); for (let i = 1; i <= n && j.verdict === 'keep testing'; i += 1) { old.tried += 1; fresh.tried += 1; old.won += Number(r() < a); fresh.won += Number(r() < b); if (i % 5 === 0) { j = judge(old, fresh, { doubtBefore: doubt }); doubt = j.doubt; } } return j.verdict; };
  expect(share(1000, () => run(0.2, 0.2, 1000) !== 'keep testing')).toBeLessThan(0.05);
  const n = sizeNeeded(0.2, 0.08), found = Array.from({ length: 300 }, () => run(0.2, 0.28, n));
  expect(found.filter((v) => v === 'new way wins').length / 300).toBeGreaterThan(0.7);
  expect(found.filter((v) => v === 'old way wins').length).toBe(0);
  expect(share(10000, (i) => wayFor('t', `account ${i}`, ['a', 'b']) === 'a')).toBeCloseTo(0.5, 1);
  expect(wayFor('t', 'account 7', ['a', 'b'])).toBe(wayFor('t', 'account 7', ['a', 'b']));
});
test('learning while selling finds the best way, also when every forecast is too hopeful', () => {
  const real: Record<string, number> = { a: 0.02, b: 0.14, c: 0.05 }, r = random('learn'), closed: Closed[] = [];
  let belief = learn([], ['a', 'b', 'c']);
  for (let i = 0; i < 2000; i += 1) { const d = Object.entries(belief).map(([w, b]) => [w, draw(b, r)] as const).sort((x, y) => y[1] - x[1])[0]![0], way = r() < 0.3 ? null : d, chance = 0.1 + 0.2 * r(); closed.push({ way, forecast: chance + 0.06, won: r() < chance + (way ? real[way]! : 0) }); if (i % 50 === 49) belief = learn(closed, ['a', 'b', 'c']); }
  expect(belief.b!.adds).toBeCloseTo(0.14, 1);
  expect(belief.b!.tried).toBeGreaterThan(2.5 * (belief.a!.tried + belief.c!.tried));
});
test('the range of a belief holds the truth in at least 9 of 10 cases, and gets narrow with enough deals', () => {
  const r = random('range'), beliefs = Array.from({ length: 400 }, () => { const real = 0.05 + 0.06 * normal(r), closed = Array.from({ length: 900 }, (): Closed => { const way = r() < 0.5 ? 'a' : null, chance = 0.15 + 0.2 * r(); return { way, forecast: chance + 0.04, won: r() < Math.max(0, chance + (way ? real : 0)) }; }); return { real, ...learn(closed, ['a']).a! }; });
  expect(beliefs.filter((b) => Math.abs(b.adds - b.real) < 1.96 * b.sd).length / 400).toBeGreaterThan(0.9);
  expect(Math.max(...beliefs.map((b) => b.sd))).toBeLessThan(0.035);
});
test('shared learning needs five customers, takes only numbers, and leaves room for a customer that is different', () => {
  const others = [0.09, 0.12, 0.1, 0.13, 0.11].map((adds) => ({ a: { adds, sd: 0.02, tried: 200 } }));
  expect(sharedStart(others.slice(1), ['a']).a).toEqual(START);
  const s = sharedStart(others, ['a', 'b']);
  expect(s.a!.adds).toBeCloseTo(0.11, 6);
  expect(s.a!.sd).toBeGreaterThan(0.015);
  expect(s.b).toEqual(START);
});

test('the growth proof rarely claims growth that isn\'t there, and its range holds the truth', () => {
  const company = (k: number, add: number) => { const r = random(`company ${k}`), all = Array.from({ length: 600 }, (_, i) => { const id = `${k}-${i}`, s = Math.exp(10 + 0.9 * normal(r)); let now = staysWithout(id) ? 0 : add; for (let m = 0; m < 12; m += 1) if (r() < 0.2 && r() < 0.22) now += s; return { id, now, earlier: s * 0.5 * Math.exp(0.4 * normal(r)) }; }); return proveGrowth(all.filter((a) => !staysWithout(a.id)), all.filter((a) => staysWithout(a.id))); };
  const nothing = Array.from({ length: 300 }, (_, k) => company(k, 0)), some = Array.from({ length: 300 }, (_, k) => company(k, 8000));
  expect(nothing.filter((p) => p.proven).length / 300).toBeLessThan(0.05);
  expect(some.filter((p) => p.low <= 8000 * p.accounts[0] && p.high >= 8000 * p.accounts[0]).length / 300).toBeGreaterThan(0.92);
  expect(together(nothing.slice(0, 40)).proven).toBe(false);
  expect(together(some.slice(0, 40)).proven).toBe(true);
  expect(() => proveGrowth([], [])).toThrow(/at least 20/);
});

test('the growth finder finds hidden purchases, more than twice as often as chance and close to the best possible', () => {
  const r = random('finder'), like: Record<string, number[]> = { paper: [1, 0.7, 0.2, 0.6, 0.1], food: [1, 0.3, 0.75, 0.2, 0.5], steel: [1, 0.6, 0.6, 0.1, 0.15], energy: [1, 0.2, 0.2, 0.7, 0.75] }, products = ['core', 'reports', 'forecast', 'mobile', 'link'], hidden = new Set<string>();
  const shown = Array.from({ length: 1000 }, (_, i) => { const industry = pick(r, Object.keys(like)), people = Math.round(Math.exp(5 + 1.2 * normal(r))) + 20, uses: Record<string, number> = {}; products.forEach((p, k) => { if (r() < like[industry]![k]!) { if (k && r() < 0.2) hidden.add(`${i}|${p}`); else uses[p] = 900 * (k + 1) * Math.sqrt(people); } }); return { id: String(i), name: `Customer ${i}`, industry, people, uses, ...(i % 50 === 0 ? { trouble: 'a case is three weeks late' } : {}) }; });
  const open = shown.flatMap((c) => products.filter((p) => !(p in c.uses)).map((p) => { const q = like[c.industry]![products.indexOf(p)]!; return { key: `${c.id}|${p}`, best: (q * 0.2) / (1 - q * 0.8) }; }));
  const finds = findGrowth(shown), hits = (keys: string[]) => keys.slice(0, 250).filter((k) => hidden.has(k)).length / 250, mine = hits([...finds].sort((a, b) => b.fits - a.fits).map((f) => `${f.customer}|${f.product}`));
  expect(mine).toBeGreaterThan((2 * hidden.size) / open.length);
  expect(mine).toBeGreaterThan(0.75 * hits(open.sort((a, b) => b.best - a.best).map((o) => o.key)));
  expect(finds.every((f) => !(f.product in shown[Number(f.customer)]!.uses))).toBe(true);
  expect(finds.findIndex((f) => f.first)).toBeGreaterThan(finds.findLastIndex((f) => !f.first)); // a customer with a problem comes after everyone else
});

test('the bottleneck finder names the step and what it hangs on, and stays silent when nothing stands out', () => {
  const steps = (seed: string, slow: number) => { const r = random(seed); return Array.from({ length: 900 }, (_, i): Step => { const step = pick(r, ['proposal', 'legal review', 'price approval', 'signature']), region = pick(r, ['EU', 'US', 'Asia']), start = Math.floor(r() * 400), days = 2 + r() * 6 + (step === 'legal review' && region === 'EU' ? slow * (0.7 + 0.6 * r()) : 0); return { deal: `d${i}`, step, start, ...(start + days < 400 ? { end: start + days } : {}), value: 40000, tags: { region, size: pick(r, ['big', 'small']) } }; }); };
  const [first] = findBottlenecks(steps('slow', 14), 400);
  expect(first).toMatchObject({ step: 'legal review', hangsOn: { tag: 'region', value: 'EU' } });
  expect(first!.costAYear).toBeGreaterThan(0);
  expect(share(100, (i) => findBottlenecks(steps(`even ${i}`, 0), 400).some((b) => b.hangsOn))).toBeLessThan(0.05);
});

test('ways to people: the strongest one wins, and a hidden person is never passed and never named', () => {
  const ties: Tie[] = [{ a: 'elin', b: 'howard', how: 'talk every week', talks: 5, last: 6 }, { a: 'howard', b: 'naomi', how: 'worked together' }, { a: 'jonas', b: 'naomi', how: 'met once', talks: 0, last: 700 }];
  expect(wayTo('naomi', ['elin', 'jonas'], ties)?.people).toEqual(['elin', 'howard', 'naomi']);
  expect(wayTo('naomi', ['elin', 'jonas'], ties, (p) => p !== 'howard')?.people).toEqual(['jonas', 'naomi']);
  expect(wayTo('naomi', ['elin'], ties, (p) => p !== 'howard')).toBeNull();
  expect(wayTo('naomi', ['elin'], ties, (p) => p !== 'naomi')).toBeNull();
});

test('the whole loop runs a year alone, and closes more than the usual way with the same people and hours', () => {
  const years = Array.from({ length: 6 }, (_, i) => year(`test ${i}`, madeUp(`test ${i}`), { accounts: 800, prove: false }));
  expect(years.filter((y) => y.agent > y.usual).length).toBeGreaterThanOrEqual(5);
  expect(mean(years.map((y) => y.agent / y.usual))).toBeGreaterThan(1.02);
  expect(years.every((y) => y.known >= y.agent * 0.999)).toBe(true); // nobody beats perfect knowledge, so nothing leaks to the engine
});
