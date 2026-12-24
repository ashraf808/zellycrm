// Which approvals start again after an edit. SPEC.md 6.6: only those that the change affects.
import { createHash } from 'node:crypto';

export interface Step { n: number; branch: number; looksAt: string[]; status: 'later' | 'waiting' | 'approved' | 'refused' | 'starts again'; seenHash?: string; round: number }

/** A fingerprint of the fields that one approver looked at. */
export function seen(record: Readonly<Record<string, unknown>>, fields: readonly string[]): string {
  const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, stable(x)])) : v ?? null);
  return createHash('sha256').update(JSON.stringify([...fields].sort().map((f) => [f, stable(record[f])]))).digest('hex');
}
/** The steps that wait now: the first number that isn't finished, with all of its branches. */
export function open(steps: readonly Step[]): Step[] {
  const live = steps.filter((s) => s.status !== 'starts again'), n = Math.min(...live.filter((s) => s.status !== 'approved').map((s) => s.n));
  return live.map((s) => (s.status === 'approved' || s.status === 'refused' ? s : { ...s, status: s.n === n ? 'waiting' : 'later' }));
}
/** After an edit, a yes stays when the approver's fields are as they were. Otherwise the old yes is kept as history, and a new round begins for that step alone. */
export function afterEdit(steps: readonly Step[], record: Readonly<Record<string, unknown>>): { steps: Step[]; again: Step[] } {
  const again: Step[] = [], old: Step[] = [], next: Step[] = [];
  for (const s of steps) {
    if (s.status !== 'approved' || s.seenHash === seen(record, s.looksAt)) { (s.status === 'starts again' ? old : next).push(s); continue; }
    old.push({ ...s, status: 'starts again' });
    const { seenHash: _, ...rest } = s, fresh: Step = { ...rest, status: 'later', round: s.round + 1 };
    again.push(fresh); next.push(fresh);
  }
  return { steps: [...old, ...open(next)], again };
}
/** Everybody has said yes, and to exactly this state of the record. */
export const allAgreed = (steps: readonly Step[], record: Readonly<Record<string, unknown>>) => { const live = steps.filter((s) => s.status !== 'starts again'); return live.length > 0 && live.every((s) => s.status === 'approved' && s.seenHash === seen(record, s.looksAt)); };
