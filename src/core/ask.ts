// The door for everything that only reads. It is the twin of execute(): the same person, the same permissions and the same customer.
// The transaction is read-only, so a mistake in the code can't change anything. No proof is written, because agents read about three times as often as they change something.
import type { z } from 'zod';
import { agentState, known, parse, Refused, type Actor, type Around, type Db, type Permissions, type Touched, type Tx } from './action.ts';

export interface Question<I, O> {
  name: string;
  title: string;
  /** Plain words that an AI model can follow. */
  description: string;
  risk: 'read';
  work: string;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  /** The records that the input names. A list names none: there the filter inside the query decides. */
  touches(input: I): Touched[];
  /** True when the answer can hold text from outside the customer's company, such as an email or a web page. */
  outside?: boolean;
  /** After this time the database stops the query. A list is then built in another way, or the person gets it as a report. */
  milliseconds?: number;
  /** Asks another system first, such as a web page or a calendar. It runs after the permission check, and outside of any transaction. */
  fetch?(input: I, actor: Actor, around: Around, tenantId: string): Promise<unknown>;
  answer(tx: Tx, input: I, actor: Actor, around: Around, fetched?: any): Promise<O>;
  /** Leaves a working paper behind, such as a what-if that somebody can make real later. It never changes a record of the customer. */
  keep?(tx: Tx, input: I, answer: O, actor: Actor, fetched?: any): Promise<O>;
}

/** Real work in a transaction that never ends well: whatever happens in it is taken back, and only what the work gives back stays. */
const rehearsal = (db: Db, tenantId: string) => async <T>(work: (tx: Tx) => Promise<T>): Promise<T> => {
  const back = Symbol('taken back'); let gives: { it: T } | undefined;
  try {
    await db.transaction(async (tx) => {
      await tx.query(`select set_config('app.tenant_id', $1, true), set_config('statement_timeout', '10s', true), set_config('lock_timeout', '3s', true)`, [tenantId]);
      gives = { it: await work(tx) };
      throw back;
    });
  } catch (e) { if (e !== back) throw known(e); }
  return gives!.it;
};
export async function ask<I, O>(db: Db, permissions: Permissions, question: Question<I, O>, call: { tenantId: string; actor: Actor; input: unknown }, more: Omit<Around, 'permissions' | 'runId'> = {}): Promise<O> {
  const input = parse(question.input, call.input), { actor } = call, around: Around = { ...more, permissions, runId: '' };
  const reading = <T>(work: (tx: Tx) => Promise<T>) => db.transaction(async (tx) => {
    await tx.query('set transaction read only');
    await tx.query(`select set_config('app.tenant_id', $1, true), set_config('statement_timeout', $2, true)`, [call.tenantId, String(question.milliseconds ?? 5000)]);
    return work(tx);
  }).catch((e: unknown) => { throw known(e); });
  const may = async (tx: Tx) => {
    if (actor.kind === 'agent') await agentState(tx, actor, question.work); // switched on, and at work for this person
    const refusal = await permissions.mayDo(tx, actor.userId, question.name, question.touches(input).map((r) => ({ need: 'read' as const, ...r })), actor);
    if (refusal) throw refusal instanceof Refused ? refusal : new Refused(refusal);
  };
  let fetched: unknown;
  if (question.fetch) { await reading(may); fetched = await question.fetch(input, actor, { ...around, look: reading, rehearse: rehearsal(db, call.tenantId) }, call.tenantId); }
  let result: O = await reading(async (tx): Promise<any> => { await may(tx); return question.output.parse(await question.answer(tx, input, actor, around, fetched)); });
  const writing = <T>(work: (tx: Tx) => Promise<T>) => db.transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]); return work(tx); }).catch((e: unknown) => { throw known(e); });
  if (question.keep) result = question.output.parse(await writing((tx): Promise<any> => question.keep!(tx, input, result, actor, fetched)));
  // The run is marked before the agent sees the text. From then on, everything that it wants to send needs a yes.
  if (question.outside && actor.kind === 'agent') await writing(async (tx) => {
    const marked = await tx.query('update app.agent_run set read_outside = true where id = $1 returning id', [actor.runId ?? null]);
    if (!marked.rows.length) throw new Refused('the run could not be marked, so the text stays unread');
  });
  return result;
}
