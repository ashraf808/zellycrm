// The one door for every change. Screens, the API, automations, the sync and AI agents all call execute().
// SPEC.md section 3. Copy the pattern in src/core/sample-actions.ts for each new action.
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { decide, type Level, type Risk } from './policy.ts';

export interface Tx { query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> }
export interface Db { transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> }

/** Who acts. An agent always acts for a person, and never gets more access than that person has. */
export interface Actor { kind: 'person' | 'agent' | 'system'; id: string; userId: string; runId?: string }
export interface Ref { type: string; id: string }
export interface Change { record: Ref; field: string; from: unknown; to: unknown }

export interface Action<I, O> {
  name: string;
  title: string;
  /** Plain words that an AI model can follow: what it does, when to use it, what it needs. */
  description: string;
  risk: Risk;
  /** The kind of work in agent/autonomy.json that sets the agent's level. */
  work: string;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  /** The records this input touches. The permission service is asked about each one. */
  touches(input: I): Ref[];
  /** The dry run: exactly what would change. It must not write. */
  preview(tx: Tx, input: I): Promise<Change[]>;
  run(tx: Tx, input: I, actor: Actor): Promise<Ref>;
  /** Loads the saved record. Every result and confirmation comes from here. */
  read(tx: Tx, ref: Ref): Promise<O>;
  /** Names each part of the request that the saved record doesn't show. Empty means the work is right. */
  differences(input: I, saved: O): string[];
  /** Puts the old values back. Leave it out only when undo is impossible, and give a compensating action instead. */
  undo?(tx: Tx, changes: Change[]): Promise<void>;
  event: string;
}

/** The permission service. Both questions use the same rules: one for a single record, one as a filter inside a query. */
export interface Permissions {
  mayDo(tx: Tx, userId: string, action: string, records: Ref[]): Promise<string | null>;
}

export type Outcome<O> =
  | { status: 'preview'; changes: Change[] }
  | { status: 'needs a yes'; from: 'person' | 'admin'; batch: boolean; why: string; approvalId: string; changes: Change[] }
  | { status: 'suggestion'; changes: Change[] }
  | { status: 'done'; runId: string; result: O; repeated: boolean };

export class Refused extends Error {}
export class NotSaved extends Error {}

export interface Call { tenantId: string; actor: Actor; input: unknown; retryKey: string; dryRun?: boolean; approvalId?: string }

export async function execute<I, O>(db: Db, permissions: Permissions, action: Action<I, O>, call: Call): Promise<Outcome<O>> {
  const input = action.input.parse(call.input);
  const hash = createHash('sha256').update(JSON.stringify([action.name, stable(input)])).digest('hex');
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]); // for this transaction only

      // 1. The same retry key never does the work twice.
      let runId = '';
      if (!call.dryRun) {
        const made = await tx.query<{ id: string }>(
          `insert into app.action_run (tenant_id, action, actor_kind, actor_id, for_user_id, retry_key, input_hash, agent_run_id) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7)
           on conflict (tenant_id, actor_id, action, retry_key) do nothing returning id`,
          [action.name, call.actor.kind, call.actor.id, call.actor.userId, call.retryKey, hash, call.actor.runId ?? null]);
        if (!made.rows[0]) {
          const old = (await tx.query<{ id: string; input_hash: string; result: O }>('select id, input_hash, result from app.action_run where actor_id = $1 and action = $2 and retry_key = $3', [call.actor.id, action.name, call.retryKey])).rows[0]!;
          if (old.input_hash !== hash) throw new Refused('this retry key was already used for a different request');
          return { status: 'done', runId: old.id, result: action.output.parse(old.result), repeated: true };
        }
        runId = made.rows[0].id;
      }

      // 2. The permission service decides, for the person that the agent acts for.
      const records = action.touches(input);
      const refusal = await permissions.mayDo(tx, call.actor.userId, action.name, records);
      if (refusal) throw new Refused(refusal);

      // 3. The dry run.
      const changes = await action.preview(tx, input);
      if (call.dryRun) return { status: 'preview', changes };

      // 4. An agent may need a yes first.
      const approved = call.approvalId ? await useApproval(tx, call.approvalId, action.name, hash) : undefined;
      const agent = call.actor.kind === 'agent' ? await agentState(tx, call.actor, action.work) : { level: 5 as Level, readOutside: false, changed: 0 };
      const verdict = decide({ risk: action.risk, actor: call.actor.kind, level: agent.level, records: agent.changed + new Set(changes.map((c) => c.record.id)).size, readOutside: agent.readOutside, canUndo: Boolean(action.undo), allowedPlaces: [], ...(approved ? { approved } : {}) });
      if (verdict.decision === 'refuse') throw new Refused(verdict.why);
      if (verdict.decision !== 'allow') {
        await tx.query('delete from app.action_run where id = $1', [runId]); // nothing was done, so the key stays free
        if (verdict.decision === 'suggest only') return { status: 'suggestion', changes };
        const admin = verdict.decision === 'ask an admin', batch = verdict.decision === 'ask for batch';
        const a = await tx.query<{ id: string }>(
          `insert into app.approval (tenant_id, action, input_hash, input, preview, why, kind, needs_admin, asked_by) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
          [action.name, hash, JSON.stringify(input), JSON.stringify(changes), verdict.why, batch ? 'batch' : 'one', admin, call.actor.id]);
        return { status: 'needs a yes', from: admin ? 'admin' : 'person', batch, why: verdict.why, approvalId: a.rows[0]!.id, changes };
      }

      // 5. Do it, then read it back. A difference undoes everything, because the transaction ends in an error.
      const ref = await action.run(tx, input, call.actor);
      const saved = action.output.parse(await action.read(tx, ref));
      const wrong = action.differences(input, saved);
      if (wrong.length) throw new NotSaved(`the saved record is different: ${wrong.join(', ')}`);

      // 6. The audit entry and the event are saved together with the change, or not at all.
      await tx.query(`update app.action_run set status = 'done', changes = $2, result = $3 where id = $1`, [runId, JSON.stringify(changes), JSON.stringify(saved)]);
      await audit(tx, call.actor, action.name, 'done', ref, runId, { fields: changes.map((c) => c.field) });
      await tx.query('insert into app.outbox (tenant_id, topic, payload) values (app.tenant(), $1, $2)', [action.event, JSON.stringify({ record: ref, run: runId })]);
      return { status: 'done', runId, result: saved, repeated: false };
    });
  } catch (e) {
    if (e instanceof Refused || e instanceof NotSaved) {
      // The failed attempt is on record too, in its own transaction.
      await db.transaction(async (tx) => {
        await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]);
        await audit(tx, call.actor, action.name, e instanceof Refused ? 'refused' : 'failed', action.touches(input)[0], undefined, { why: e.message });
      });
    }
    throw e;
  }
}

/** Puts back everything that one run changed, unless somebody changed the same record since. */
export async function undo(db: Db, actions: Map<string, Action<any, any>>, call: { tenantId: string; actor: Actor; runId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]);
    const run = (await tx.query<{ action: string; status: string; changes: Change[] }>('select action, status, changes from app.action_run where id = $1 for update', [call.runId])).rows[0];
    const action = run && actions.get(run.action);
    if (!run || !action) throw new Refused('there is no such run');
    if (run.status !== 'done') throw new Refused('this run was already undone');
    if (!action.undo) throw new Refused('this action has no undo');
    await action.undo(tx, run.changes);
    await tx.query(`update app.action_run set status = 'undone', undone_at = now() where id = $1`, [call.runId]);
    await audit(tx, call.actor, run.action, 'undone', run.changes[0]?.record, call.runId, {});
  });
}

async function useApproval(tx: Tx, id: string, action: string, hash: string): Promise<'one' | 'batch' | 'admin'> {
  const a = (await tx.query<{ kind: 'one' | 'batch'; needs_admin: boolean }>(
    `update app.approval set status = 'used' where id = $1 and status = 'approved' and expires_at > now() and action = $2 and input_hash = $3 returning kind, needs_admin`, [id, action, hash])).rows[0];
  if (!a) throw new Refused('this approval is missing, used, expired or was given for a different request');
  return a.needs_admin ? 'admin' : a.kind;
}

export async function agentState(tx: Tx, actor: Actor, work: string): Promise<{ level: Level; readOutside: boolean; changed: number }> {
  const a = (await tx.query<{ is_on: boolean; level: Level | null }>(
    'select a.is_on, l.level from app.agent a left join app.agent_level l on l.tenant_id = a.tenant_id and l.agent_id = a.id and l.work = $2 where a.id = $1', [actor.id, work])).rows[0];
  if (!a?.is_on) throw new Refused('this agent is switched off');
  const r = (await tx.query<{ read_outside: boolean; for_user_id: string; n: number }>(
    `select r.read_outside, r.for_user_id, (select count(distinct c -> 'record' ->> 'id')::int from app.action_run x, jsonb_array_elements(x.changes) c where x.agent_run_id = r.id and x.status = 'done') as n from app.agent_run r where r.id = $1 and r.agent_id = $2 and r.status = 'running'`, [actor.runId, actor.id])).rows[0];
  if (!r || r.for_user_id !== actor.userId) throw new Refused('this agent has no running job for this person');
  return { level: a.level ?? 1, readOutside: r.read_outside, changed: r.n };
}

const audit = (tx: Tx, actor: Actor, action: string, outcome: string, record: Ref | undefined, runId: string | undefined, details: object) =>
  tx.query('insert into app.audit_entry (tenant_id, actor_kind, actor_id, action, outcome, record_type, record_id, action_run_id, details) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7, $8)',
    [actor.kind, actor.id, action, outcome, record?.type ?? null, record?.id ?? null, runId ?? null, JSON.stringify(details)]);

/** The same input always gives the same text, whatever the order of its keys. */
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, stable(x)]));
  return v;
}
