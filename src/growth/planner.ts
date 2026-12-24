// The goal planner. You give a goal and the limits of the team, and it finds the moves that bring the most expected revenue inside those limits.
// It also proves how close the plan is to the best possible one, and says which limit holds growth back.

export interface Opportunity { id: string; name: string; value: number; /** Chance to close in this period if nothing new is done. */ chance: number }
export interface Move {
  id: string; on: string; title: string;
  /** Chance and value after this move. Leave out what doesn't change. */
  chance?: number; value?: number;
  /** What it needs, such as { 'sales hours': 6, 'legal days': 2, 'discount': 12000 }. */
  uses: Record<string, number>;
  /** tested: a fair test showed it. seen: past deals suggest it. guess: nobody has measured it yet. */
  proof: 'tested' | 'seen' | 'guess';
}
export interface Plan {
  moves: { move: Move; adds: number }[];
  before: number; after: number;
  /** No plan inside these limits can bring more than this. */
  ceiling: number;
  used: Record<string, number>;
  /** What one more unit of each limit would add. The highest one is what holds growth back. */
  worth: Record<string, number>;
  /** Chance to reach the goal, without and with the plan. */
  reach: { before: number; after: number };
}

interface Option { move: Move; gain: number; uses: number[] }

export function planFor(goal: number, opportunities: readonly Opportunity[], moves: readonly Move[], limits: Record<string, number>, { more = {}, quick = false }: { /** The size of one more step for each limit, such as 10 hours. */ more?: Record<string, number>; /** Leaves out what one more unit is worth, for many plans in a row. */ quick?: boolean } = {}): Plan {
  const names = Object.keys(limits), caps = names.map((n) => limits[n]!), byId = new Map(opportunities.map((o) => [o.id, o]));
  const groups = new Map<string, Option[]>();
  for (const move of moves) {
    const o = byId.get(move.on);
    if (!o) throw new Error(`the move ${move.id} points to ${move.on}, which isn't an open opportunity`);
    for (const k of Object.keys(move.uses)) if (!names.includes(k)) throw new Error(`the move ${move.id} needs ${k}, and no limit was given for it`);
    const gain = (move.value ?? o.value) * (move.chance ?? o.chance) - o.value * o.chance, uses = names.map((n) => move.uses[n] ?? 0);
    if (gain > 0) (groups.get(o.id) ?? groups.set(o.id, []).get(o.id)!).push({ move, gain, uses });
  }
  const list = [...groups.values()], nodes = quick ? 4000 : 60000, best = solve(list, caps, nodes);
  const chosen = best.pick.flatMap((x) => (x ? [x] : [])).sort((a, b) => b.gain - a.gain);
  const before = opportunities.reduce((s, o) => s + o.value * o.chance, 0), changed = new Map(chosen.map((c) => [c.move.on, c.move]));
  const after = opportunities.map((o) => { const m = changed.get(o.id); return { value: m?.value ?? o.value, chance: m?.chance ?? o.chance }; });
  return {
    moves: chosen.map((c) => ({ move: c.move, adds: c.gain })),
    before, after: before + best.value, ceiling: before + Math.max(best.value, best.bound),
    used: Object.fromEntries(names.map((n, i) => [n, chosen.reduce((s, c) => s + c.uses[i]!, 0)])),
    worth: Object.fromEntries((quick ? [] : names).map((n, i) => { const step = more[n] ?? Math.max(1, caps[i]! * 0.1); return [n, Math.max(0, solve(list, caps.map((c, j) => (j === i ? c + step : c)), nodes).value - best.value) / step]; })),
    reach: { before: chanceToReach(goal, opportunities), after: chanceToReach(goal, after) },
  };
}

/** Picks at most one option of each group. First it finds a price for each limit, which gives a ceiling. Then it searches for a plan close to that ceiling. */
function solve(all: readonly Option[][], caps: readonly number[], most: number): { pick: (Option | null)[]; value: number; bound: number } {
  const groups = all.map((g) => g.filter((o) => o.uses.every((u, i) => u <= caps[i]!)));
  const R = caps.length, scale = caps.map((c) => (c > 0 ? c : 1));
  let price = caps.map(() => 0), bound = Infinity, bestPrice = price, value = 0, pickBest: (Option | null)[] = groups.map(() => null), step = 1.5, stale = 0;
  const net = (o: Option, p: readonly number[]) => o.uses.reduce((s, u, i) => s - (u / scale[i]!) * p[i]!, o.gain);
  const take = (order: readonly number[], p: readonly number[]) => { // a real plan from these prices: best first, as long as it fits, then fill what is left
    const left = [...caps], out: (Option | null)[] = groups.map(() => null);
    let v = 0;
    for (const pass of [p, caps.map(() => 0)]) for (const g of order) {
      if (out[g]) continue;
      let b: Option | null = null, bn = 0;
      for (const o of groups[g]!) { const n = net(o, pass); if (n > bn && o.uses.every((u, i) => u <= left[i]! + 1e-9)) { b = o; bn = n; } }
      if (b) { out[g] = b; v += b.gain; b.uses.forEach((u, i) => { left[i]! -= u; }); }
    }
    return { out, v, left };
  };
  for (let k = 0; k < 300; k += 1) {
    let dual = price.reduce((s, p, i) => s + (caps[i]! > 0 ? p : 0), 0);
    const slack = caps.map((c, i) => c / scale[i]!), score: number[] = [];
    groups.forEach((g, i) => { let b: Option | null = null, bn = 0; for (const o of g) { const n = net(o, price); if (n > bn) { b = o; bn = n; } } score[i] = bn; if (b) { dual += bn; b.uses.forEach((u, r) => { slack[r]! -= u / scale[r]!; }); } });
    if (dual < bound - 1e-9) { bound = dual; bestPrice = [...price]; stale = 0; } else if ((stale += 1) > 12) { step /= 2; stale = 0; }
    if (k % 10 === 0 || k > 280) { const t = take(groups.map((_, i) => i).sort((a, b) => score[b]! - score[a]!), price); if (t.v > value) { value = t.v; pickBest = t.out; } }
    const size = slack.reduce((s, x) => s + x * x, 0);
    if (size < 1e-12 || bound - value < 1e-6) break;
    price = price.map((p, i) => Math.max(0, p - (step * Math.max(dual - value, 1e-6) / size) * slack[i]!));
  }
  // Search: go through the groups, and leave out every branch whose ceiling is below the best plan so far.
  const order = groups.map((g, i) => ({ i, best: Math.max(0, ...g.map((o) => net(o, bestPrice))) })).sort((a, b) => b.best - a.best);
  const rest = new Array<number>(order.length + 1).fill(0);
  for (let k = order.length - 1; k >= 0; k -= 1) rest[k] = rest[k + 1]! + order[k]!.best;
  const out: (Option | null)[] = groups.map(() => null);
  let nodes = 0;
  const walk = (k: number, v: number, left: number[]) => {
    if ((nodes += 1) > most) return;
    if (v > value + 1e-9) { value = v; pickBest = [...out]; }
    if (k === order.length) return;
    const room = left.reduce((s, l, i) => s + (l / scale[i]!) * bestPrice[i]!, 0);
    if (v + room + rest[k]! <= value + 1e-9) return;
    const g = order[k]!.i;
    for (const o of [...groups[g]!].sort((a, b) => net(b, bestPrice) - net(a, bestPrice))) if (o.uses.every((u, i) => u <= left[i]! + 1e-9)) { out[g] = o; walk(k + 1, v + o.gain, left.map((l, i) => l - o.uses[i]!)); out[g] = null; }
    walk(k + 1, v, left);
  };
  if (R) walk(0, 0, [...caps]);
  if (nodes <= most) bound = value; // the search looked at everything, so nothing better exists
  return { pick: pickBest, value, bound };
}

/** Chance that the closed revenue reaches the goal. Good and bad quarters move all deals together, so three kinds of quarter are mixed. */
export function chanceToReach(goal: number, deals: readonly { value: number; chance: number }[], swing = 0.35): number {
  const odds = (p: number, by: number) => (p <= 0 || p >= 1 ? p : 1 / (1 + Math.exp(-(Math.log(p / (1 - p)) + by))));
  return [[-swing, 0.25], [0, 0.5], [swing, 0.25]].reduce((s, [by, share]) => s + share! * reached(goal, deals.map((d) => ({ value: d.value, chance: odds(d.chance, by!) }))), 0);
}
function reached(goal: number, deals: readonly { value: number; chance: number }[]): number {
  if (goal <= 0) return 1;
  const steps = 600, unit = goal / steps;
  let at = new Float64Array(steps + 1); // at[k]: chance that about k steps of the goal are closed. The last one means the goal or more
  at[0] = 1;
  for (const { value, chance } of deals) {
    if (value <= 0 || chance <= 0) continue;
    const jump = value / unit, low = Math.floor(jump), part = jump - low, next = new Float64Array(steps + 1);
    for (let k = 0; k <= steps; k += 1) { const p = at[k]!; if (!p) continue; next[k]! += p * (1 - chance); next[Math.min(steps, k + low)]! += p * chance * (1 - part); next[Math.min(steps, k + low + 1)]! += p * chance * part; }
    at = next;
  }
  return at[steps]!;
}
