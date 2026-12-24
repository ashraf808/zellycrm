// The play lab. It tests two ways of selling against each other in a fair way, so that the company learns what really works.
// Code draws the groups. The agent never picks who gets which way, because then it could make any idea look good.
import { mean, normal, sum, textHash, type Random } from './random.ts';

export interface Result { tried: number; won: number }

/** Which way an account gets. The same account always gets the same way in one test, on every server. */
export const wayFor = (testId: string, accountId: string, ways: readonly string[]): string => ways[textHash(`${testId}|${accountId}`) % ways.length]!;

/** Accounts needed in each group to see a difference of `add` in 4 of 5 cases, when `base` is the usual share of wins. Looking every day costs some extra, so it is included. */
export function sizeNeeded(base: number, add: number): number {
  const p = base + add, mid = (base + p) / 2, n = (1.96 * Math.sqrt(2 * mid * (1 - mid)) + 0.84 * Math.sqrt(base * (1 - base) + p * (1 - p))) ** 2 / add ** 2;
  return Math.ceil(n * 1.6);
}

export interface Judgement { verdict: 'new way wins' | 'old way wins' | 'keep testing'; adds: number; low: number; high: number; doubt: number }
/**
 * Compares the new way with the old one. You may look at it every day: the doubt is worked out so that daily looking can't create a false winner.
 * (A mixture sequential probability ratio test. An ordinary test would raise a false alarm far more often when you look daily.)
 * `doubtBefore` is the lowest doubt seen so far, because a result that was once clear stays clear.
 */
export function judge(old: Result, fresh: Result, { alarm = 0.05, usual = 0.06, atLeast = 30, doubtBefore = 1 } = {}): Judgement {
  const p0 = (old.won + 1) / (old.tried + 2), p1 = (fresh.won + 1) / (fresh.tried + 2), adds = p1 - p0;
  const v = (p0 * (1 - p0)) / (old.tried + 2) + (p1 * (1 - p1)) / (fresh.tried + 2), t = usual ** 2;
  const enough = old.tried >= atLeast && fresh.tried >= atLeast;
  const evidence = Math.sqrt(v / (v + t)) * Math.exp((adds ** 2 * t) / (2 * v * (v + t)));
  const doubt = Math.min(doubtBefore, enough ? Math.min(1, 1 / evidence) : 1);
  const width = Math.sqrt(((v * (v + t)) / t) * Math.log((v + t) / (v * alarm ** 2))); // the range is right at all times, not only at the end
  return { verdict: doubt > alarm ? 'keep testing' : adds > 0 ? 'new way wins' : 'old way wins', adds, low: Math.max(-1, adds - width), high: Math.min(1, adds + width), doubt };
}

// ---------- learning while selling ----------
// A fair test costs hours, because some deals get a way that nobody believes in. So for the daily plan the agent learns in a cheaper way.
// For each deal it draws one likely effect of every way, and the planner works with those draws. A way that may be the best is tried often, and a weak one soon stops.

/** What we believe about one way of selling: it adds about `adds`, give or take `sd`. */
export interface Belief { adds: number; sd: number; tried: number }
export const START: Belief = { adds: 0.05, sd: 0.06, tried: 0 };

/** One closed deal: the way it got, the chance that was forecast before, and the result. */
export interface Closed { way: string | null; forecast: number; won: boolean }
/** The belief after these results. Deals without any way show how far the forecast itself is off, and that part is taken out. */
export function learn(closed: readonly Closed[], ways: readonly string[], start: Readonly<Record<string, Belief>> = {}): Record<string, Belief> {
  const off = (list: readonly Closed[]) => list.reduce((s, c) => s + Number(c.won) - c.forecast, 0), plain = closed.filter((c) => c.way === null), wrong = off(plain) / (plain.length + 60), unsure = 0.17 / (plain.length + 60);
  return Object.fromEntries(ways.map((way) => {
    const list = closed.filter((c) => c.way === way), b = start[way] ?? START, n = list.length;
    if (!n) return [way, b];
    const p = Math.min(0.9, Math.max(0.1, list.filter((c) => c.won).length / n)), noise = (p * (1 - p)) / n + unsure, prior = b.sd ** 2; // unsure: how well we know the error of the forecast itself
    return [way, { adds: (b.adds * noise + (off(list) / n - wrong) * prior) / (noise + prior), sd: Math.sqrt((noise * prior) / (noise + prior)), tried: b.tried + n }];
  }));
}
export const draw = (b: Belief, r: Random): number => b.adds + b.sd * normal(r);
/** How a belief is shown to people. Only a fair test makes it "tested". */
export const proofOf = (b: Belief): 'seen' | 'guess' => (b.tried >= 30 ? 'seen' : 'guess');

/**
 * Shared learning: the starting belief for a new customer, from what other customers' agents have learned.
 * It takes only three numbers of each way from each customer that agreed, never a name, a deal or a person, and it needs at least five customers.
 */
export function sharedStart(others: readonly Readonly<Record<string, Belief>>[], ways: readonly string[], fewest = 5): Record<string, Belief> {
  return Object.fromEntries(ways.map((way) => {
    const list = others.flatMap((o) => (o[way] && o[way].tried >= 30 ? [o[way]] : []));
    if (list.length < fewest) return [way, START];
    const plain = mean(list.map((b) => b.adds)), within = mean(list.map((b) => b.sd ** 2)), spread = sum(list.map((b) => (b.adds - plain) ** 2)) / (list.length - 1);
    // Customers really differ from each other. That difference stays in the belief, so that a new customer's own results soon count more.
    return [way, { adds: plain, sd: Math.min(START.sd, Math.sqrt(Math.max(0.02 ** 2, spread - within / 2) + spread / list.length)), tried: 0 }];
  }));
}
