// The one door for every change. Screens, the API, automations, the sync and AI agents all call execute().
// SPEC.md section 3. Define a new action with src/core/define.ts. src/core/sample-actions.ts shows what stands behind it, step by step.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Question } from './ask.ts';
import type { ErrorCode } from './plan.ts';
import { decide, type Level, type Risk } from './policy.ts';
import { tableOf } from './names.ts';
import { tables } from './tables.ts';

export interface Tx { query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> }
export interface Db { transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> }

/** Who acts. An agent always acts for a person, and never gets more access than that person has. */
export interface Actor {
  kind: 'person' | 'agent' | 'system'; id: string; userId: string; runId?: string;
  /** Which door the call came through. It stands in the audit log. */
  via?: 'web' | 'phone' | 'api' | 'mcp' | 'slack' | 'teams' | 'email' | 'automation' | 'sequence' | 'connection' | 'job' | 'public' | 'support';
  /** How often automations have set each other off. */
  round?: number;
  /** What the key of another program allows. The rights of its person count on top. */
  may?: readonly string[];
}
/** The product itself, inside one customer. No request from outside can carry this number. */
export const NOBODY = '00000000-0000-0000-0000-000000000000';
export const system = (id: string = NOBODY, via: Actor['via'] = 'job', userId: string = NOBODY): Actor => ({ kind: 'system', id, userId, via });

export interface Ref { type: string; id: string; name?: string | undefined }
/** need: what the person has to be able to do with this record. A change needs write, and a question needs read, unless it says something else. */
export interface Touched extends Ref { need?: 'read' | 'write' }
/** quiet: kept for undo, and not worth a line on a card, such as an entry in an index. */
export interface Change { record: Ref; field: string; from: unknown; to: unknown; quiet?: true }
export interface Told { topic?: string; record: Ref }
/** What a run gives back: the main record, and more when it has more to say. */
export interface Ran extends Ref {
  /** The changes as they were really made. An action without a journal leaves them out, and its preview counts. */
  changes?: Change[];
  /** The records that this happened to, when there are several. Each one gets its own event and its own audit entry. */
  tell?: Told[];
  jobId?: string;
  /** A new key, for the person who asked for it. It stands in this one answer and is saved nowhere, so the same call again doesn't show it. */
  once?: Record<string, string>;
}
/** Outside systems, such as the file store or the calendar. Each module adds its own here. */
export interface Ports {}
export interface Around { permissions: Permissions; runId: string; /** Reads from the database while a question asks another system. */ look?: <T>(work: (tx: Tx) => Promise<T>) => Promise<T>; /** The name of the action that runs. */ name?: string; ports?: Partial<Ports>; /** Every action of the product, for those that run others. */ actions?: ReadonlyMap<string, Action<any, any>>; /** Every question, for those that ask others. */ questions?: ReadonlyMap<string, Question<any, any>>; /** Every event that the product can send. */ topics?: ReadonlySet<string>; /** Does real work in a transaction of its own that is always taken back, so a question can show what would happen. */ rehearse?: <T>(work: (tx: Tx) => Promise<T>) => Promise<T>; /** Set while the work is only rehearsed. Then nothing may leave the transaction. */ trying?: boolean; /** Gives a customer what each module starts with: every module, or only those that are named. */ setUp?(w: any, start: any, only?: readonly string[]): Promise<void>; /** The modules that bring something for the start. */ parts?: readonly string[]; /** What higher modules add to the screen of a record. */ panels?(tx: Tx, ref: Ref, userId: string): Promise<Record<string, unknown>>; /** Asks the rules of higher modules before something happens. */ guard?(name: string, w: any, refs: readonly Ref[]): Promise<Record<string, unknown>> }

export interface Action<I, O> {
  name: string;
  title: string;
  /** Plain words that an AI model can follow: what it does, when to use it, what it needs. */
  description: string;
  risk: Risk;
  /** The kind of work in agent/autonomy.json that sets the agent's level. */
  work: string;
  input: z.ZodType<I>;
  /** What stands inside the rows and maps of the input. */
  shapes?: Readonly<Record<string, z.ZodType>>;
  output: z.ZodType<O>;
  /** The records this input touches. The permission service is asked about each one. */
  touches(input: I): Touched[];
  /** The dry run: exactly what would change. It must not write. */
  preview(tx: Tx, input: I, actor: Actor, around: Around): Promise<Change[]>;
  run(tx: Tx, input: I, actor: Actor, around: Around): Promise<Ran>;
  /** Loads the saved record. Every result and confirmation comes from here. */
  read(tx: Tx, ref: Ref): Promise<O>;
  /** Names each part of the request that the saved record doesn't show. Empty means the work is right. */
  differences(input: I, saved: O): string[];
  /** Puts the old values back. Leave it out only when undo is impossible, and give a compensating action instead. */
  undo?(tx: Tx, changes: Change[], actor: Actor): Promise<unknown>;
  /** After so many days, the way back is closed. */
  undoDays?: number;
  event: string;
  /** Only a person can do this, never an agent, whatever its level. */
  peopleOnly?: boolean;
  /** Only our own connections do this, when something comes in from outside. */
  connectionOnly?: boolean;
  /** It starts a long job. */
  long?: boolean;
  /** Why there is no undo. */
  noUndo?: string;
  /** Where the request goes, when it leaves the system for an address that somebody chose, such as a webhook. */
  goesTo?(input: I): string | undefined;
  /** A reply in the same conversation that uses only help articles and that customer's own records. */
  safeReply?(tx: Tx, input: I, actor: Actor): Promise<boolean>;
  /** The changes come out of run() itself, so nothing has to be worked out before it for a person. */
  journal?: boolean;
}

/** The permission service. Both questions use the same rules: one for a single record, one as a filter inside a query. */
export interface Permissions {
  mayDo(tx: Tx, userId: string, action: string, records: Touched[], actor?: Actor): Promise<string | Refused | null>;
  /** Which fields of these records this person may not see. */
  hidden?(tx: Tx, userId: string, records: Ref[]): Promise<(record: Ref, field: string) => boolean>;
}

export type Outcome<O> =
  | { status: 'preview'; changes: Change[] }
  | { status: 'needs a yes'; from: 'person' | 'admin'; batch: boolean; why: string; approvalId: string; changes: Change[] }
  | { status: 'suggestion'; changes: Change[] }
  | { status: 'done'; runId: string; result: O; repeated: boolean; record: Ref; version?: number; jobId?: string };

export interface Details { fields?: { field: string; why: string }[]; rule?: string; why?: string; version?: number; retryAfter?: number }
/** A no, with one of the codes in plan/errors.json. The text is for people, and the code is for programs. */
export class Refused extends Error {
  readonly code: ErrorCode; readonly details: Details;
  constructor(message: string, code: ErrorCode = 'not_allowed', details: Details = {}) { super(message); this.code = code; this.details = details; }
}
export class NotSaved extends Error { readonly code = 'not_saved' as const; readonly details: Details = {}; }
/** The product itself, or the company that runs it. An automation also counts as a system, but it works for a person of the customer, so it isn't us. */
export const isUs = (actor: Actor): boolean => actor.kind === 'system' && actor.userId === NOBODY;
export const notFound = (what: string) => new Refused(`there is no such ${what}`, 'not_found');
export const wrong = (field: string, why: string) => new Refused(`${field}: ${why}`, 'input_wrong', { fields: [{ field, why }] });
export const broken = (rule: string, fields?: { field: string; why: string }[]) => new Refused(rule, 'rule_broken', { rule, ...(fields ? { fields } : {}) });

/** What the input has to look like. Every wrong field is named, so that one answer is enough to repair the call. */
export function parse<I>(type: z.ZodType<I>, input: unknown, at = ''): I {
  const r = type.safeParse(input ?? {});
  if (r.success) return r.data;
  const fields = r.error.issues.map((i) => ({ field: [...(at ? [at] : []), ...i.path].join('.') || (i.code === 'unrecognized_keys' ? i.keys.join(', ') : ''), why: i.code === 'unrecognized_keys' ? 'this field doesn\'t exist here' : i.message }));
  throw new Refused(`the request doesn't fit: ${fields.map((f) => `${f.field || 'input'}: ${f.why}`).join('; ')}`, 'input_wrong', { fields });
}
/** The database says no in its own words. Here they become one of our answers. Everything unknown stays an error of ours. */
export function known(e: unknown): unknown {
  if (e instanceof Refused || e instanceof NotSaved || typeof e !== 'object' || e === null || !('code' in e)) return e;
  const x = e as { code: string; message: string; constraint?: string; detail?: string; table?: string };
  switch (x.code) {
    case '23505': return broken(`this already exists${x.table ? `: ${x.table.replaceAll('_', ' ')}` : ''}`);
    case '23503': return broken('this points at a record that doesn\'t exist, or something still points at it');
    case '23514': return broken(x.constraint ? `this breaks a rule of ${(x.table ?? 'the data').replaceAll('_', ' ')}: ${x.constraint.replace(`${x.table}_`, '').replace(/_check\d*$/, '').replaceAll('_', ' ')}` : x.message);
    case '23502': return broken(`something that is needed is missing${x.table ? ` in ${x.table.replaceAll('_', ' ')}` : ''}`);
    case 'P0001': return broken(x.message);
    case '22P02': case '22007': case '22008': case '22003': return new Refused(x.message, 'input_wrong', { fields: [] });
    case '55P03': return new Refused('somebody else is changing the same record right now', 'still_running', { retryAfter: 2 });
    case '57014': return new Refused('this took too long', 'too_slow');
    default: return e;
  }
}
const again = (e: unknown) => typeof e === 'object' && e !== null && 'code' in e && ['40001', '40P01'].includes(String(e.code));

export interface Call {
  tenantId: string; actor: Actor; input: unknown; retryKey: string; dryRun?: boolean; approvalId?: string;
  /** Why the agent wants this, and what it read before. Both stand on the card that asks a person for a yes. */
  reason?: string; evidence?: readonly unknown[];
}
interface Kept<O> { saved: O; record: Ref; version?: number; jobId?: string }

export async function execute<I, O>(db: Db, permissions: Permissions, action: Action<I, O>, call: Call, more: Omit<Around, 'permissions' | 'runId'> = {}): Promise<Outcome<O>> {
  const input = parse(action.input, call.input), hash = hashOf(action.name, input), actor = call.actor;
  for (let tries = 1; ; tries += 1) try {
    return await db.transaction((tx) => once(tx, permissions, action, call, input, hash, more));
  } catch (caught) {
    if (again(caught) && tries < 4) continue;   // two changes got in each other's way, and the database chose this one to wait
    const e = known(caught);
    if (e instanceof Refused || e instanceof NotSaved) {
      // The failed attempt is on record too, in its own transaction.
      await db.transaction(async (tx) => {
        await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]);
        await audit(tx, actor, action.name, e instanceof Refused ? 'refused' : 'failed', action.touches(input)[0], undefined, { why: e.message, code: e.code });
      });
    }
    throw e;
  }
}

async function once<I, O>(tx: Tx, permissions: Permissions, action: Action<I, O>, call: Call, input: I, hash: string, more: Omit<Around, 'permissions' | 'runId'>): Promise<Outcome<O>> {
  const actor = call.actor;
  await tx.query(`select set_config('app.tenant_id', $1, true), set_config('lock_timeout', '10s', true)`, [call.tenantId]); // for this transaction only

  // 1. The same retry key never does the work twice.
  let runId = '';
  if (!call.dryRun) {
    const made = await tx.query<{ id: string }>(
      `insert into app.action_run (tenant_id, action, actor_kind, actor_id, for_user_id, retry_key, input_hash, agent_run_id) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7)
       on conflict (tenant_id, actor_id, action, retry_key) do nothing returning id`,
      [action.name, actor.kind, actor.id, actor.userId, call.retryKey, hash, actor.runId ?? null]);
    if (!made.rows[0]) {
      const old = (await tx.query<{ id: string; input_hash: string; result: Kept<O> }>('select id, input_hash, result from app.action_run where actor_id = $1 and action = $2 and retry_key = $3', [actor.id, action.name, call.retryKey])).rows[0]!;
      if (old.input_hash !== hash) throw new Refused('this retry key was already used for a different request', 'key_used');
      const { saved, ...rest } = old.result;
      return { status: 'done', runId: old.id, ...rest, result: await shown(tx, permissions, actor, rest.record, action.output.parse(saved)), repeated: true };
    }
    runId = made.rows[0].id;
  }

  // 2. The permission service decides, for the person that the agent acts for.
  if (action.peopleOnly && actor.kind !== 'person') throw new Refused('only a person can do this, never an agent', 'not_allowed', { rule: 'people only' });
  if (action.connectionOnly && !isUs(actor)) throw new Refused('only the side that runs the product does this', 'not_allowed', { rule: 'connections only' });
  const refusal = await permissions.mayDo(tx, actor.userId, action.name, action.touches(input), actor);
  if (refusal) throw refusal instanceof Refused ? refusal : new Refused(refusal);

  // 3. The dry run. A person's change needs none, because its journal says afterwards what really happened.
  const around: Around = { ...more, permissions, runId, name: action.name }, agent = actor.kind === 'agent';
  const planned = call.dryRun || agent || !action.journal ? await action.preview(tx, input, actor, around) : [];
  if (call.dryRun) return { status: 'preview', changes: await seen(tx, permissions, actor, planned) };

  // 4. An agent may need a yes first.
  const goesTo = action.goesTo?.(input);
  if (agent || goesTo !== undefined) {
    const state = agent ? await agentState(tx, actor, action.work) : { level: 5 as Level, readOutside: false, changed: 0, places: [] as string[] };
    const approved = agent ? await useApproval(tx, call.approvalId, action.name, hash, actor) : undefined;
    const places = goesTo === undefined ? [] : await allowedPlaces(tx);
    const verdict = decide({
      risk: action.risk, actor: actor.kind, level: state.level, records: state.changed + new Set(planned.filter((c) => !c.quiet).map((c) => c.record.id)).size, readOutside: state.readOutside, canUndo: Boolean(action.undo), allowedPlaces: places,
      ...(goesTo === undefined ? {} : { goesTo }), ...(approved?.is === 'yes' ? { approved: approved.kind } : {}), ...(agent && action.safeReply ? { safeReply: await action.safeReply(tx, input, actor) } : {}),
    });
    if (verdict.decision === 'refuse') throw new Refused(verdict.why, 'not_allowed', { rule: 'allowed places' });
    if (verdict.decision !== 'allow') {
      await tx.query('delete from app.action_run where id = $1', [runId]); // nothing was done, so the key stays free
      const changes = await seen(tx, permissions, actor, planned);
      if (verdict.decision === 'suggest only') return { status: 'suggestion', changes };
      const admin = verdict.decision === 'ask an admin', batch = verdict.decision === 'ask for batch', from = admin ? 'admin' as const : 'person' as const;
      if (approved?.is === 'waiting') return { status: 'needs a yes', from, batch, why: verdict.why, approvalId: approved.id, changes };
      const a = await tx.query<{ id: string }>(
        `insert into app.approval (tenant_id, action, input_hash, input, preview, why, kind, needs_admin, asked_by, record_versions, approver_id, evidence) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7, $8, $9, (select u.id from app.app_user u where u.id = $10), $11) returning id`,
        [action.name, hash, JSON.stringify(input), JSON.stringify(planned.filter((c) => !c.quiet)), call.reason ? `${call.reason.slice(0, 2000)} (${verdict.why})` : verdict.why, batch ? 'batch' : 'one', admin, actor.id, JSON.stringify(await versionsOf(tx, [...action.touches(input), ...planned.map((c) => c.record)])), admin ? null : actor.userId, JSON.stringify((call.evidence ?? []).slice(0, 50))]);
      await tell(tx, actor, 'approval.asked', { type: 'approval', id: a.rows[0]!.id }, actor.runId ?? a.rows[0]!.id);
      return { status: 'needs a yes', from, batch, why: verdict.why, approvalId: a.rows[0]!.id, changes };
    }
  }

  // 5. Do it, then read it back. A difference undoes everything, because the transaction ends in an error.
  const { changes = planned, tell: told, jobId, once: secret, ...main } = await action.run(tx, input, actor, around), ref: Ref = { type: main.type, id: main.id };
  if (secret && agent) throw new Refused('a new key is shown to a person only, so a person has to do this', 'not_allowed', { rule: 'keys' });
  await tx.query('set constraints all immediate');
  const saved = action.output.parse(await action.read(tx, ref));
  const differs = action.differences(input, saved);
  if (differs.length) throw new NotSaved(`the saved record is different: ${differs.join(', ')}`);

  // 6. The audit entry and the event are saved together with the change, or not at all.
  const version = (saved as { version?: unknown } | null)?.version, kept: Kept<O> = { saved, record: ref, ...(typeof version === 'number' ? { version } : {}), ...(jobId ? { jobId } : {}) };
  await tx.query(`update app.action_run set status = 'done', changes = $2, result = $3 where id = $1`, [runId, JSON.stringify(changes), JSON.stringify(kept)]);
  const fields = [...new Set(changes.filter((c) => !c.quiet).map((c) => c.field))], records = told?.length ? [...new Map(told.map((x) => [`${x.record.type} ${x.record.id}`, x.record])).values()] : [ref];
  for (const r of records) await audit(tx, actor, action.name, 'done', r, runId, { fields, ...(records.length > 1 ? { together: records.length } : {}) });
  for (const x of told?.length ? told : [{ record: ref } as Told]) await tell(tx, actor, x.topic ?? action.event, x.record, runId);
  await tx.query(`select pg_notify('crm_work', $1)`, [call.tenantId]);
  return { status: 'done', runId, record: ref, ...(kept.version === undefined ? {} : { version: kept.version }), ...(jobId ? { jobId } : {}), result: secret ? { ...(await shown(tx, permissions, actor, ref, saved)), ...secret } : await shown(tx, permissions, actor, ref, saved), repeated: false };
}

/** Puts an event into the outbox. It names the record and holds none of its values. */
export const tell = (tx: Tx, actor: Actor, topic: string, record: Ref | undefined, run: string) =>
  tx.query('insert into app.outbox (tenant_id, topic, payload) values (app.tenant(), $1, $2)', [topic, JSON.stringify({ ...(record ? { record: { type: record.type, id: record.id } } : {}), run, by: actor.kind, ...(actor.round ? { round: actor.round } : {}) })]);

/** Hidden fields leave the answer at the very end, so that the check of the saved record still sees them. */
async function shown<O>(tx: Tx, permissions: Permissions, actor: Actor, ref: Ref, saved: O): Promise<O> {
  if (!permissions.hidden || typeof saved !== 'object' || saved === null || Array.isArray(saved)) return saved;
  const hide = await permissions.hidden(tx, actor.userId, [ref]);
  return Object.fromEntries(Object.entries(saved).filter(([field]) => !hide(ref, field))) as O;
}
async function seen(tx: Tx, permissions: Permissions, actor: Actor, changes: Change[]): Promise<Change[]> {
  const open = changes.filter((c) => !c.quiet);
  if (!permissions.hidden || !open.length) return open;
  const hide = await permissions.hidden(tx, actor.userId, open.map((c) => c.record));
  return open.filter((c) => !hide(c.record, c.field));
}

/** Puts back everything that one run changed, unless somebody changed the same record since. The product uses the action run.undo, which also asks the permission service. */
export async function undo(db: Db, actions: Map<string, Action<any, any>>, call: { tenantId: string; actor: Actor; runId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('app.tenant_id', $1, true)`, [call.tenantId]);
    await takeBack(tx, actions, call.actor, call.runId);
  });
}
export async function takeBack(tx: Tx, actions: ReadonlyMap<string, Action<any, any>>, actor: Actor, runId: string): Promise<{ action: Action<any, any>; changes: Change[] }> {
  const run = (await tx.query<{ action: string; status: string; changes: Change[]; days: number }>('select action, status, changes, extract(epoch from now() - created_at)::float8 / 86400 as days from app.action_run where id = $1 for update', [runId])).rows[0];
  const action = run && actions.get(run.action);
  if (!run || !action) throw new Refused('there is no such run', 'not_found');
  if (run.status !== 'done') throw new Refused('this run was already undone', 'no_undo', { why: 'already undone' });
  if (!action.undo) throw new Refused(`this action has no undo${action.noUndo ? `: ${action.noUndo}` : ''}`, 'no_undo', { why: action.noUndo ?? 'this action has no undo' });
  if (action.undoDays !== undefined && run.days > action.undoDays) throw new Refused(`this can be undone for ${action.undoDays} days, and it was ${Math.floor(run.days)} days ago`, 'no_undo', { why: 'too long ago' });
  await action.undo(tx, run.changes, actor);
  await tx.query(`update app.action_run set status = 'undone', undone_at = now() where id = $1`, [runId]);
  await audit(tx, actor, run.action, 'undone', run.changes[0]?.record, runId, {});
  return { action, changes: run.changes };
}

type Approval = { is: 'yes'; kind: 'one' | 'batch' | 'admin' } | { is: 'waiting'; id: string } | undefined;
/** Looks for the yes to exactly this request. With a number it has to be there. Without one, the same request finds its own approval again. */
async function useApproval(tx: Tx, id: string | undefined, action: string, hash: string, actor: Actor): Promise<Approval> {
  const a = (await tx.query<{ id: string; kind: 'one' | 'batch'; needs_admin: boolean; status: string; record_versions: Record<string, number> }>(
    `select id, kind, needs_admin, status, record_versions from app.approval where (id = $1 or ($1::uuid is null and asked_by = $4)) and action = $2 and input_hash = $3 and expires_at > now() and status in ('approved', 'waiting') order by status = 'approved' desc, created_at desc limit 1 for update`, [id ?? null, action, hash, actor.id])).rows[0];
  if (!a || (id && a.status !== 'approved')) { if (id) throw new Refused('this approval is missing, used, expired or was given for a different request', 'not_allowed', { rule: 'approval' }); return undefined; }
  if (a.status === 'waiting') return { is: 'waiting', id: a.id };
  const refs = Object.keys(a.record_versions).map((k) => { const i = k.indexOf(' '); return { type: k.slice(0, i), id: k.slice(i + 1) }; });
  const now = await versionsOf(tx, refs), changed = Object.entries(a.record_versions).find(([k, v]) => now[k] !== v);
  if (changed) throw new Refused('a record changed after the yes, so it counts no more. Ask again', 'changed_meanwhile', now[changed[0]] === undefined ? {} : { version: now[changed[0]]! });
  await tx.query(`update app.approval set status = 'used' where id = $1`, [a.id]);
  return { is: 'yes', kind: a.needs_admin ? 'admin' : a.kind };
}
/** The versions of these records, for every kind that counts its changes. */
export async function versionsOf(tx: Tx, refs: Ref[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {}, by = new Map<string, Set<string>>();
  for (const r of refs) if (tables[tableOf(r.type)].version && /^[0-9a-f-]{36}$/.test(r.id)) by.set(r.type, (by.get(r.type) ?? new Set()).add(r.id));
  for (const [type, ids] of by) for (const row of (await tx.query<{ id: string; v: number }>(`select id, ${tables[tableOf(type)].version} as v from app."${tableOf(type)}" where id = any ($1::uuid[])`, [[...ids]])).rows) out[`${type} ${row.id}`] = row.v;
  return out;
}
/** Hosts that the customer allows for webhooks, web pages and log streams. */
async function allowedPlaces(tx: Tx): Promise<string[]> {
  const s = (await tx.query<{ places: unknown }>(`select settings -> 'allowed_places' as places from app.tenant`)).rows[0]?.places;
  return Array.isArray(s) ? s.map(String) : [];
}

export async function agentState(tx: Tx, actor: Actor, work: string): Promise<{ level: Level; readOutside: boolean; changed: number }> {
  const a = (await tx.query<{ is_on: boolean; level: Level | null }>(
    'select a.is_on, l.level from app.agent a left join app.agent_level l on l.tenant_id = a.tenant_id and l.agent_id = a.id and l.work = $2 where a.id = $1', [actor.id, work])).rows[0];
  if (!a?.is_on) throw new Refused('this agent is switched off', 'stopped');
  const r = (await tx.query<{ read_outside: boolean; for_user_id: string; n: number }>(
    `select r.read_outside, r.for_user_id, (select count(distinct c -> 'record' ->> 'id')::int from app.action_run x, jsonb_array_elements(x.changes) c where x.agent_run_id = r.id and x.status = 'done' and not c ? 'quiet') as n from app.agent_run r where r.id = $1 and r.agent_id = $2 and r.status = 'running'`, [actor.runId, actor.id])).rows[0];
  if (!r || r.for_user_id !== actor.userId) throw new Refused('this agent has no running job for this person', 'stopped');
  return { level: a.level ?? 1, readOutside: r.read_outside, changed: r.n };
}

const isUuid = (s: string | undefined) => s !== undefined && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const audit = (tx: Tx, actor: Actor, action: string, outcome: 'done' | 'refused' | 'failed' | 'undone' | 'viewed', record: Ref | undefined, runId: string | undefined, details: object) =>
  tx.query('insert into app.audit_entry (tenant_id, actor_kind, actor_id, action, outcome, record_type, record_id, action_run_id, details) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7, $8)',
    [actor.kind, actor.id, action, outcome, record?.type ?? null, isUuid(record?.id) ? record!.id : null, runId ?? null, JSON.stringify({ ...details, ...(actor.via ? { via: actor.via } : {}), ...(actor.kind === 'agent' || actor.userId !== actor.id ? { for: actor.userId } : {}) })]);

/** The same input always gives the same text, whatever the order of its keys. */
export const hashOf = (action: string, input: unknown): string => createHash('sha256').update(JSON.stringify([action, stable(input)])).digest('hex');
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, stable(x)]));
  return v;
}
