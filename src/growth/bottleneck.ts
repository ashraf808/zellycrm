// The bottleneck finder. It shows where deals wait, what the waiting costs, who or what it hangs on, and whether the queue is growing.
import { quantile, sum } from './random.ts';

/** One step of one deal, such as a legal review. Times are days since any fixed date. `end` is missing while the deal still waits. */
export interface Step { deal: string; step: string; start: number; end?: number; /** Yearly value times the chance to close. */ value: number; tags: Record<string, string> }
export interface Bottleneck {
  step: string; deals: number; usual: number; good: number;
  /** Revenue that comes later than it could, in one year. */
  costAYear: number;
  /** Where the extra days come from: one tag that stands out. */
  hangsOn?: { tag: string; value: string; share: number; of: number; usual: number };
  /** New work each week against finished work, over the last 8 weeks. */
  queue: { inAWeek: number; outAWeek: number; waiting: number; grows: boolean };
}

export function findBottlenecks(steps: readonly Step[], today: number, { days = 365, weeks = 8 } = {}): Bottleneck[] {
  const out: Bottleneck[] = [];
  for (const name of new Set(steps.map((s) => s.step))) {
    const all = steps.filter((s) => s.step === name), done = all.filter((s) => s.end !== undefined && s.end > today - days);
    if (done.length < 12) continue; // too few to say anything
    const wait = (s: Step) => s.end! - s.start, waits = done.map(wait), good = quantile(waits, 0.25), extra = (s: Step) => Math.max(0, wait(s) - good);
    const total = sum(done.map(extra));
    let hangsOn: Bottleneck['hangsOn'];
    for (const tag of new Set(done.flatMap((s) => Object.keys(s.tags)))) for (const value of new Set(done.map((s) => s.tags[tag]))) {
      const part = done.filter((s) => s.tags[tag] === value), others = done.filter((s) => s.tags[tag] !== value);
      if (value === undefined || part.length < 6 || others.length < 6) continue;
      const share = sum(part.map(extra)) / total, of = part.length / done.length, usual = quantile(part.map(wait), 0.5);
      // It has to take clearly longer than the rest, and to cause much more of the waiting than its part of the deals.
      if (usual > quantile(others.map(wait), 0.5) * 1.4 && share > of * 1.3 && share > (hangsOn?.share ?? 0.3)) hangsOn = { tag, value, share, of, usual };
    }
    const from = today - weeks * 7, came = all.filter((s) => s.start > from).length, left = all.filter((s) => s.end !== undefined && s.end > from).length, waiting = all.filter((s) => s.end === undefined).length;
    out.push({ step: name, deals: done.length, usual: quantile(waits, 0.5), good, costAYear: (sum(done.map((s) => (extra(s) * s.value) / 365)) * 365) / days, ...(hangsOn ? { hangsOn } : {}), queue: { inAWeek: came / weeks, outAWeek: left / weeks, waiting, grows: came > left * 1.15 && came - left >= 4 } });
  }
  return out.sort((a, b) => b.costAYear - a.costAYear);
}
