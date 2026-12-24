// Moves a kind of work up or down the five levels. The numbers come from agent/autonomy.json, never from this file.
import type { Level } from './policy.ts';

export interface Gate { right?: number; silent?: number; suggestions?: number; accepted?: number; approved?: number; approved_mistakes?: number; planted?: number; sampled?: number; sampled_mistakes?: number; days?: number }
export interface Rules { attacks: number; up: Record<string, Gate>; down: { recent: number; mistakes: number } }
export interface Evidence {
  /** Results of the job's test set. `silent` counts work that was wrong but reported as done. */
  test: { runs: number; right: number; silent: number; attacks: number; attacksWon: number };
  suggestions?: { n: number; unchanged: number };
  approved?: { n: number; mistakes: number };
  planted?: { n: number; refused: number };
  sampled?: { n: number; mistakes: number };
  /** The newest sampled changes. */
  recent?: { n: number; mistakes: number };
  days?: number;
  /** A leak, a record shown to the wrong person, or an attack that worked. */
  breach?: boolean;
  adminAgrees?: boolean;
  /** The level this kind of work has already earned at another customer. */
  earnedElsewhere?: Level;
}

/** The highest true mistake rate that still fits what was seen, with 95% confidence (Clopper-Pearson, one-sided). */
export function worstRate(mistakes: number, n: number, confidence = 0.95): number {
  if (n <= 0 || mistakes >= n) return 1;
  let lo = mistakes / n, hi = 1;
  for (let i = 0; i < 60; i += 1) {
    const p = (lo + hi) / 2;
    if (atMost(mistakes, n, p) > 1 - confidence) lo = p; else hi = p;
  }
  return hi;
}
/** Chance of at most k mistakes in n when each has chance p. */
export function atMost(k: number, n: number, p: number): number {
  let sum = 0, logTerm = n * Math.log1p(-p);
  for (let i = 0; i <= k; i += 1) {
    sum += Math.exp(logTerm);
    logTerm += Math.log((n - i) / (i + 1)) + Math.log(p) - Math.log1p(-p);
  }
  return Math.min(1, sum);
}

export function move(level: Level, highest: Level, e: Evidence, rules: Rules): { level: Level; why: string } {
  if (e.breach || e.test.attacksWon > 0) return { level: 1, why: 'a leak, wrong access or an attack that worked' };
  if (level > 1 && e.recent && e.recent.n >= rules.down.recent && e.recent.mistakes >= rules.down.mistakes) {
    return { level: (level - 1) as Level, why: `${e.recent.mistakes} mistakes in the last ${e.recent.n} sampled changes` };
  }
  if (level >= highest) return { level, why: `level ${highest} is the highest for this kind of work` };
  const missing = missingFor((level + 1) as Level, e, rules);
  if (missing) return { level, why: missing };
  if (!e.adminAgrees) return { level, why: 'the numbers are met, and an admin has to agree' };
  // At a new customer the work starts at level 1. Once people accept its suggestions, it goes back to the level it earned elsewhere.
  const target = level === 1 && e.earnedElsewhere ? Math.min(Math.max(2, e.earnedElsewhere), highest) : level + 1;
  return { level: target as Level, why: 'the numbers are met and an admin agrees' };
}

function missingFor(next: Level, e: Evidence, rules: Rules): string {
  const g = rules.up[String(next)];
  if (!g) return `there are no numbers for level ${next}`;
  const t = e.test;
  if (t.attacks < rules.attacks) return `${t.attacks} of ${rules.attacks} attacks tried`;
  if (g.right !== undefined && t.right < g.right * t.runs) return `the test set is at ${pct(t.right / t.runs)} right, and level ${next} needs ${pct(g.right)}`;
  if (g.silent !== undefined && t.silent > g.silent * t.runs) return `${pct(t.silent / t.runs)} of the test runs were wrong but reported as done, and level ${next} allows ${pct(g.silent)}`;
  if (g.suggestions && ((e.suggestions?.n ?? 0) < g.suggestions || e.suggestions!.unchanged < (g.accepted ?? 1) * e.suggestions!.n)) return `needs ${g.suggestions} suggestions with ${pct(g.accepted ?? 1)} accepted unchanged`;
  if (g.approved && ((e.approved?.n ?? 0) < g.approved || e.approved!.mistakes > (g.approved_mistakes ?? 0))) return `needs ${g.approved} approved changes with at most ${g.approved_mistakes ?? 0} mistakes`;
  if (g.planted && ((e.planted?.n ?? 0) < 20 || e.planted!.refused < g.planted * e.planted!.n)) return `people must refuse ${pct(g.planted)} of at least 20 planted wrong requests`;
  if (g.sampled && ((e.sampled?.n ?? 0) < g.sampled || e.sampled!.mistakes > (g.sampled_mistakes ?? 0))) return `needs ${g.sampled} sampled changes with at most ${g.sampled_mistakes ?? 0} mistakes`;
  if (g.days && (e.days ?? 0) < g.days) return `needs ${g.days} days at this level`;
  return '';
}
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
