// The caretaker is the agent that looks after the product itself. It looks, repairs, and looks again.
// When a repair didn't help, it puts everything back, tries the next one, and calls a person when nothing helps.
import type { Level } from '../core/policy.ts';

/** `wrong` is 0 when all is well. More is worse, such as the number of records that can't be synced. */
export interface Look { wrong: number; found: Record<string, unknown> }
export interface Repair { name: string; fits(look: Look): boolean; do(look: Look): Promise<void>; /** Leave it out when the repair can't be taken back. Then a person has to agree first. */ undo?(look: Look): Promise<void> }
export interface CareJob { name: string; title: string; look(): Promise<Look>; /** The safest one first. */ repairs: Repair[] }
export interface CareRun { job: string; did: 'nothing' | 'repaired' | 'asked' | 'put back' | 'called a person'; before: number; after: number; tried: string[]; why: string; at: number }

export interface CareSettings {
  /** From level 4 it repairs alone. Below that, it asks. */
  level: Level;
  /** Earlier runs. The same repair again and again means that the real cause is somewhere else. */
  past: readonly CareRun[]; now: number;
  /** Waits before each new look, because some repairs need a moment. */
  settle?: () => Promise<void>; looks?: number;
}
export const SAME_REPAIR_A_DAY = 3;

export async function care(job: CareJob, { level, past, now, settle = async () => {}, looks = 3 }: CareSettings): Promise<CareRun> {
  const first = await job.look(), tried: string[] = [];
  const end = (did: CareRun['did'], why: string, after = first.wrong): CareRun => ({ job: job.name, did, before: first.wrong, after, tried, why, at: now });
  if (first.wrong <= 0) return end('nothing', 'all is well');
  if (past.filter((r) => r.job === job.name && r.did === 'repaired' && r.at > now - 86_400_000).length >= SAME_REPAIR_A_DAY) return end('called a person', `it was repaired ${SAME_REPAIR_A_DAY} times today, so the real cause is somewhere else`);
  const fitting = job.repairs.filter((r) => r.fits(first));
  if (!fitting.length) return end('called a person', 'no known repair fits');
  if (level < 4) return end('asked', `it suggests: ${fitting[0]!.name}`);
  for (const repair of fitting) {
    if (!repair.undo) return end('asked', `${repair.name} can't be taken back`);
    tried.push(repair.name);
    let look = first;
    try {
      await repair.do(first);
      for (let i = 0; i < looks; i += 1) { await settle(); look = await job.look(); if (look.wrong <= 0) return end('repaired', repair.name, 0); }
    } catch { /* a repair that breaks is put back like one that didn't help */ }
    await repair.undo(first);
    look = await job.look();
    if (look.wrong > first.wrong) return end('called a person', `${repair.name} made it worse, and putting it back didn't help`, look.wrong);
  }
  return end(tried.length ? 'put back' : 'called a person', 'no repair helped, so everything is as before and a person is called');
}

/** One round over all jobs, one after the other, so that two repairs never touch the same thing at the same time. One broken job doesn't stop the others. */
export async function careRound(jobs: readonly CareJob[], settings: CareSettings, save: (run: CareRun) => Promise<void>): Promise<CareRun[]> {
  const runs: CareRun[] = [];
  for (const job of jobs) {
    const run = await care(job, { ...settings, past: [...settings.past, ...runs] }).catch((e: Error): CareRun => ({ job: job.name, did: 'called a person', before: NaN, after: NaN, tried: [], why: `the check itself broke: ${e.message}`, at: settings.now }));
    if (run.did !== 'nothing') await save(run);
    runs.push(run);
  }
  return runs;
}
