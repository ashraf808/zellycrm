// One year in a made-up company, run by the growth engine alone: it plans, tests, learns and proves, and nobody helps it.
// We made up the company and how well each way of selling works in it. So this shows that the parts work together. It says nothing about how much a real company will grow.
//   npm run sim          40 made-up companies, about 3 minutes. The result goes to sim/result.json
import fs from 'node:fs';
import { draw, learn, proofOf, sharedStart, wayFor, type Belief, type Closed } from '../src/growth/lab.ts';
import { planFor, type Move } from '../src/growth/planner.ts';
import { proveGrowth, staysWithout, together, type AccountResult, type Proof } from '../src/growth/proof.ts';
import { normal, random } from '../src/growth/random.ts';

export const WAYS = ['business case', 'expert workshop', 'meeting with the sponsor', 'early legal review', 'visit'] as const;
const USES: Record<string, Record<string, number>> = { 'business case': { hours: 6 }, 'expert workshop': { hours: 8, 'expert days': 1 }, 'meeting with the sponsor': { hours: 4 }, 'early legal review': { hours: 2, 'legal days': 2 }, visit: { hours: 10 } };
interface Deal { id: string; account: string; value: number; chance: number; /** What the company believes the chance is. It is too hopeful, and never exact. */ forecast: number; month: number; luck: number }
export interface Year { usual: number; agent: number; known: number; proof: Proof; truth: number; base: number; learned: Record<string, Belief> }

export function year(seed: string, real: Record<string, number>, { accounts = 1500, months = 12, start = {}, prove = true }: { accounts?: number; months?: number; start?: Record<string, Belief>; prove?: boolean } = {}): Year {
  const r = random(seed), size = Array.from({ length: accounts }, () => Math.exp(10 + 0.9 * normal(r))), deals: Deal[] = [];
  for (let m = 0; m < months; m += 1) size.forEach((s, i) => { if (r() < 0.2) deals.push({ id: `${m}-${i}`, account: `${seed}-${i}`, value: s * Math.exp(0.3 * normal(r)), ...chances(), month: m, luck: r() }); });
  function chances() { const chance = 0.1 + 0.25 * r(); return { chance, forecast: Math.min(0.9, Math.max(0.02, chance + 0.04 + 0.06 * normal(r))) }; }
  const limitsFor = (n: number) => ({ hours: n * 1.6, 'expert days': n * 0.06, 'legal days': n * 0.12 }); // enough for about a third of the deals
  const after = (d: Deal, way?: string) => Math.min(0.95, Math.max(0.01, d.chance + (way ? real[way]! : 0)));

  // As usual: the biggest deals first, and each one gets the way that its seller likes.
  const usual = (list: Deal[], left: Record<string, number>) => {
    const done = new Map<string, string>();
    for (const d of [...list].sort((a, b) => b.value - a.value)) { const way = wayFor(`${seed} habit`, d.account, WAYS), u = USES[way]!; if (Object.keys(u).every((k) => u[k]! <= left[k]!)) { done.set(d.id, way); for (const k of Object.keys(u)) left[k]! -= u[k]!; } }
    return done;
  };
  // The agent: the same hours go where the plan says. It learns from every closed deal, and tries the ways that may be the best.
  const agent = (inIt: (d: Deal) => boolean, effects?: Record<string, number>) => {
    const done = new Map<string, string>(), closed: Closed[] = [], dice = random(`${seed} draws`);
    let belief = learn([], WAYS, start);
    for (let m = 0; m < months; m += 1) {
      const list = deals.filter((d) => d.month === m && inIt(d));
      const moves = list.flatMap((d) => WAYS.map((w): Move => ({ id: `${d.id} ${w}`, on: d.id, title: w, chance: Math.min(0.95, Math.max(0, d.forecast + (effects ? effects[w]! : draw(belief[w]!, dice)))), uses: USES[w]!, proof: proofOf(belief[w]!) })));
      for (const { move } of planFor(0, list.map((d) => ({ id: d.id, name: d.id, value: d.value, chance: d.forecast })), moves, limitsFor(list.length), { quick: true }).moves) done.set(move.on, move.title);
      for (const d of list) closed.push({ way: done.get(d.id) ?? null, forecast: d.forecast, won: d.luck < after(d, done.get(d.id)) });
      belief = learn(closed, WAYS, start);
    }
    return { done, belief };
  };
  const expected = (list: Deal[], done: Map<string, string>) => list.reduce((s, d) => s + d.value * after(d, done.get(d.id)), 0);
  const byMonth = (inIt: (d: Deal) => boolean) => {
    const done = new Map<string, string>(), left: Record<string, number> = { hours: 0, 'expert days': 0, 'legal days': 0 };
    for (let m = 0; m < months; m += 1) {
      const list = deals.filter((d) => d.month === m && inIt(d));
      // What is left over stays for the next month. Without this, a small group loses half a day here and there, looks weaker than it is, and the agent looks better than it is.
      for (const [k, v] of Object.entries(limitsFor(list.length))) left[k]! += v;
      for (const [id, way] of usual(list, left)) done.set(id, way);
    }
    return done;
  };
  const all = () => true, asUsual = byMonth(all), byAgent = agent(all), byKnowing = agent(all, real);

  // The proof: one account in ten stays with the usual way, and keeps its share of the hours. Then only the results are compared, as in a real company.
  const out = (d: Deal) => staysWithout(d.account), inside = (d: Deal) => !out(d), done = prove ? agent(inside).done : new Map<string, string>(), kept = byMonth(out);
  const now = new Map<string, number>();
  for (const d of deals) if (d.luck < after(d, (out(d) ? kept : done).get(d.id))) now.set(d.account, (now.get(d.account) ?? 0) + d.value);
  const results = size.map((s, i): AccountResult => ({ id: `${seed}-${i}`, now: now.get(`${seed}-${i}`) ?? 0, earlier: s * months * 0.2 * 0.25 * Math.exp(0.4 * normal(r)) }));
  const group = deals.filter(inside), base = expected(group, byMonth(inside));
  return { usual: expected(deals, asUsual), agent: expected(deals, byAgent.done), known: expected(deals, byKnowing.done), learned: byAgent.belief, proof: proveGrowth(results.filter((a) => !staysWithout(a.id)), results.filter((a) => staysWithout(a.id))), truth: expected(group, done) - base, base };
}
/** How well each way really works. Half of it is the same in every company, and half is the company's own. The engine never sees these numbers. */
export const madeUp = (seed: string, world = 'world'): Record<string, number> => { const all = random(`${world} truth`), own = random(`${seed} truth`); return Object.fromEntries(WAYS.map((w) => [w, Math.max(-0.04, 0.05 + 0.042 * normal(all) + 0.042 * normal(own))])); };

if (import.meta.main) {
  const n = 40, names = Array.from({ length: n }, (_, i) => `company ${i + 1}`), pct = (x: number) => `${(100 * x).toFixed(1)}%`, middle = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]!;
  const world = (s: string) => `world ${Math.floor(names.indexOf(s) / 8)}`; // five worlds of eight companies, so that one lucky world can't decide the result
  const gain = (y: Year) => y.agent / y.usual - 1, years = names.map((s) => year(s, madeUp(s, world(s)))), more = years.map(gain);
  const alone = names.map((s) => gain(year(`${s}b`, madeUp(s, world(s)), { prove: false })));
  const shared = names.map((s, i) => gain(year(`${s}b`, madeUp(s, world(s)), { start: sharedStart(years.filter((_, k) => k !== i && world(names[k]!) === world(s)).map((y) => y.learned), WAYS), prove: false })));
  const second = names.map((s, i) => gain(year(`${s}c`, madeUp(s, world(s)), { start: years[i]!.learned, prove: false })));
  const all = together(years.map((y) => y.proof)), total = (k: 'truth' | 'base') => years.reduce((s, y) => s + y[k], 0);
  const r = {
    companies: n, better: more.filter((x) => x > 0).length, middle: pct(middle(more)), least: pct(Math.min(...more)), most: pct(Math.max(...more)), knowing: pct(middle(years.map((y) => y.known / y.usual - 1))), secondYear: pct(middle(second)), startAlone: pct(middle(alone)), startShared: pct(middle(shared)),
    proofRight: years.filter((y) => y.proof.low <= y.truth && y.truth <= y.proof.high).length, provenAlone: years.filter((y) => y.proof.proven).length, together: pct(all.share), low: pct(all.low), high: pct(all.high), truth: pct(total('truth') / total('base')),
    each: more.map((x) => Math.round(x * 1000) / 10).sort((x, y) => x - y),
  };
  fs.writeFileSync(new URL('result.json', import.meta.url), `${JSON.stringify(r, null, 1)}\n`);
  console.log(`${n} made-up companies, with 1,500 accounts and about 300 deals a month each. Same people and same hours in every comparison.
First year: the engine closed more than the usual way in ${r.better} of ${n}. Middle: ${r.middle} more, from ${r.least} to ${r.most}. Second year: ${r.secondYear}.
If every effect were known from the first day: ${r.knowing}.
Shared learning: a new customer that starts with what 7 others learned gets ${r.startShared} in its first year, and ${r.startAlone} when it starts alone.
Growth proof: the true number was inside the range in ${r.proofRight} of ${n}. Alone, ${r.provenAlone} of ${n} could prove growth after one year. All ${n} together: ${r.together}, range ${r.low} to ${r.high}, truth ${r.truth}.`);
}
