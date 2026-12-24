// The door for everything that only reads. It is the twin of execute(): the same person, the same permissions and the same customer.
// The transaction is read-only, so a mistake in the code can't change anything. No proof is written, because agents read about three times as often as they change something.
import type { z } from 'zod';
import { agentState, Refused, type Actor, type Db, type Permissions, type Ref, type Tx } from './action.ts';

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
  touches(input: I): Ref[];
  /** True when the answer can hold text from outside the customer's company, such as an email or a web page. */
  outside?: boolean;
  /** After this time the database stops the query. A list is then built in another way, or the person gets it as a report. */
  milliseconds?: number;
  answer(tx: Tx, input: I, actor: Actor): Promise<O>;
}

export async function ask<I, O>(db: Db, permissions: Permissions, question: Question<I, O>, call: { tenantId: string; actor: Actor; input: unknown }): Promise<O> {
  const input = question.input.parse(call.input);
  const result = await db.transaction(async (tx) => {
    await tx.query('set transaction read only');
    await tx.query(`select set_config('app.tenant_id', $1, true), set_config('statement_timeout', $2, true)`, [call.tenantId, String(question.milliseconds ?? 5000)]);
    if (call.actor.kind === 'agent') await agentState(tx, call.actor, question.work); // switched on, and at work for this person
    const refusal = await permissions.mayDo(tx, call.actor.userId, question.name, question.touches(input));
    if (refusal) throw new Refused(refusal);
    return question.output.parse(await question.answer(tx, input, call.actor));
  });
  // The run is marked before the agent sees the text. From then on, everything that it wants to send needs a yes.
  if (question.outside && call.actor.kind === 'agent') await db.transaction(async (tx) => {
    await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]);
    const marked = await tx.query('update app.agent_run set read_outside = true where id = $1 returning id', [call.actor.runId ?? null]);
    if (!marked.rows.length) throw new Refused('the run could not be marked, so the text stays unread');
  });
  return result;
}
