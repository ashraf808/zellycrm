// What-if copies. They run the real actions inside a transaction that always ends in a rollback.
// So a copy has the same rules, permissions and links as the live data, and it can't change them.
// Nothing leaves the system either: an action only writes an event, a worker sends it later, and the rollback takes the event away.
import { randomUUID } from 'node:crypto';
import { execute, NotSaved, Refused, type Action, type Actor, type Change, type Db, type Permissions, type Tx } from './action.ts';

export interface Step { action: string; input: unknown }
export interface WhatIf<M> { steps: Step[]; changes: Change[]; before: M; after: M }
/** The numbers to compare, such as the forecast of each month. It only reads. */
export type Measure<M> = (tx: Tx) => Promise<M>;
type Actions = ReadonlyMap<string, Action<any, any>>;
interface Call { tenantId: string; actor: Actor; steps: Step[] }

export const MOST_STEPS = 50;
class Rollback extends Error { readonly value: unknown; constructor(value: unknown) { super('rollback'); this.value = value; } }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Tries the steps in a copy. An agent may try anything that its person may do, whatever its level, because nothing becomes real. */
export async function tryOut<M>(db: Db, permissions: Permissions, actions: Actions, measure: Measure<M>, call: Call): Promise<WhatIf<M>> {
  if (!call.steps.length || call.steps.length > MOST_STEPS) throw new Refused(`a what-if holds 1 to ${MOST_STEPS} steps`);
  try {
    await db.transaction(async (tx) => { throw new Rollback(await play(tx, permissions, actions, measure, call, `what-if ${randomUUID()}`)); });
  } catch (e) { if (e instanceof Rollback) return e.value as WhatIf<M>; throw e; }
  throw new Error('unreachable');
}

/** Makes a what-if real, after a yes. The result is exactly the one that was shown, or nothing is saved. */
export async function makeReal<M>(db: Db, permissions: Permissions, actions: Actions, measure: Measure<M>, shown: WhatIf<M>, call: Omit<Call, 'steps'> & { key: string }): Promise<WhatIf<M>> {
  if (call.actor.kind !== 'person') throw new Refused('a person has to say yes to a what-if');
  return db.transaction(async (tx) => {
    const now = await play(tx, permissions, actions, measure, { ...call, steps: shown.steps }, call.key);
    if (!same(now.changes, shown.changes) || !same(now.before, shown.before)) throw new Refused('live data changed since this what-if was tried. Try it again, and look at the new result');
    if (!same(now.after, shown.after)) throw new NotSaved('the result is different from the one that was shown');
    return now;
  });
}

async function play<M>(tx: Tx, permissions: Permissions, actions: Actions, measure: Measure<M>, call: Call, key: string): Promise<WhatIf<M>> {
  const person: Actor = { kind: 'person', id: call.actor.userId, userId: call.actor.userId }, inside: Db = { transaction: (work) => work(tx) };
  await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]);
  const before = await measure(tx), changes: Change[] = [];
  for (const [i, s] of call.steps.entries()) {
    const action = actions.get(s.action);
    if (!action) throw new Refused(`there is no action called ${s.action}`);
    const look = await execute(inside, permissions, action, { tenantId: call.tenantId, actor: person, input: s.input, retryKey: `${key} ${i}`, dryRun: true });
    if (look.status === 'preview') changes.push(...look.changes);
    await execute(inside, permissions, action, { tenantId: call.tenantId, actor: person, input: s.input, retryKey: `${key} ${i}` });
  }
  return { steps: call.steps, changes, before, after: await measure(tx) };
}
