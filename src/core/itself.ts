// The product at work by itself: in listeners, jobs and duties, where nobody asked for one certain change.
import { system, type Tx } from './action.ts';
import type { Runtime } from './runtime.ts';
import { Work } from './work.ts';

/** What it changes stands in the tables, and its events go out at the end. */
export async function byItself<T>(tx: Tx, rt: Runtime, run: string, work: (w: Work) => Promise<T>): Promise<T> {
  const w = new Work(tx, system(), { ...rt.around, permissions: rt.permissions, runId: '' }), r = await work(w);
  await w.send(run);
  return r;
}
