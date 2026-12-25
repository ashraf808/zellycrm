import { NOBODY, system, type Change, type Ref, type Tx } from '../core/action.ts';
import { changesOf } from '../core/events.ts';
import type {} from '../core/vault.ts';
import { forJob, queue } from '../core/jobs.ts';
import { isCustom, tableOf } from '../core/names.ts';
import type { Event, Job, Module, Part, Runtime } from '../core/runtime.ts';
import { tables, type TableName } from '../core/tables.ts';
import { allowSupport, askSupport, createRole, deactivateUser, deleteSharingRule, endSession, endSupport, explainAccess, inviteUser, mapGroup, saveSharingRule, saveTeam, setProvider, setSignInRules, shareRecord, unshareRecord, updateRole, updateUser, whoAmI } from './actions.ts';
import { above, noticeChange, rebuildAccess, rebuildGroups, refresh } from './groups.ts';
import { proofAt } from './identity.ts';
import { REACHED } from './rules.ts';
import { setUpAccess } from './setup.ts';

/** Above this many records, a rule is worked out as a long job, so that it holds nothing up. */
const MANY = 20_000;
const uuids = (...v: unknown[]): string[] => v.filter((x): x is string => typeof x === 'string' && x.length === 36);

/** Works out again what this change may have moved. Lost access goes first: src/access/groups.ts deletes before it adds. */
async function workOut(tx: Tx, e: Event): Promise<void> {
  const list = await changesOf(tx, e.run), of = (type: string) => list.filter((c) => c.record.type === type);
  // People, teams and roles: their groups, and those of everybody above them, before and after.
  const users = new Set<string>();
  for (const c of of('app_user')) if (['created', 'manager_id', 'team_id'].includes(c.field)) for (const u of uuids(c.record.id, ...(c.field === 'manager_id' ? [c.from, c.to] : []))) users.add(u);
  for (const c of of('user_role')) for (const u of uuids(c.record.id.split('/')[0])) users.add(u);
  if (users.size) { const all = [...new Set([...users, ...(await above(tx, [...users]))])]; await rebuildGroups(tx, all); await noticeChange(tx, all); }
  // A role that does or reaches something else, or a label that somebody else may read.
  const roles = [...new Set(of('role').map((c) => c.record.id))];
  if (roles.length) await noticeChange(tx, (await tx.query<{ user_id: string }>('select distinct user_id from app.user_role where role_id = any ($1::uuid[])', [roles])).rows.map((r) => r.user_id));
  if (list.some((c) => ['label', 'value_label', 'sharing_rule', 'record_share', 'deal_member'].includes(c.record.type))) await noticeChange(tx, null);
  // Rules: every record of their kind, before and after.
  const kinds = new Set(of('sharing_rule').flatMap((c) => (c.field === 'record_type' ? [c.from, c.to] : c.field === 'removed' ? [(c.from as { record_type?: string }).record_type] : [])).filter((x): x is string => typeof x === 'string'));
  for (const id of new Set(of('sharing_rule').map((c) => c.record.id))) { const r = (await tx.query<{ record_type: string }>('select record_type from app.sharing_rule where id::text = $1', [id])).rows[0]; if (r) kinds.add(r.record_type); }
  for (const kind of kinds) await wholeKind(tx, kind, e.run);
  // Somebody joined or left a queue, or a role may answer cases from now on.
  const queues = [...new Set(of('queue_member').map((c) => c.record.id.split('/')[0]!))], byRole = of('role').some((c) => c.field === 'actions');
  const cases = queues.length || byRole ? (await tx.query<{ id: string }>(`select c.id from app.support_case c where c.queue_id = any ($1::uuid[])${byRole ? ' or (c.queue_id is not null and not exists (select 1 from app.queue_member m where m.queue_id = c.queue_id))' : ''} limit ${MANY + 1}`, [queues])).rows.map((r) => r.id) : [];
  if (cases.length > MANY) for (const kind of ['support_case', 'account']) await wholeKind(tx, kind, e.run); else if (cases.length) await refresh(tx, 'support_case', cases);
  // Records whose owner, company or team changed. A company that a deal left has to be worked out too.
  const touched = new Map<string, Set<string>>(), before = new Set<string>(), add = (type: string, id: string) => touched.set(type, (touched.get(type) ?? new Set()).add(id));
  for (const c of list) {
    const parts = c.record.id.split('/');
    if (c.record.type === 'record_share' && parts.length === 3) add(decodeURIComponent(parts[0]!), parts[1]!);
    if (c.record.type === 'deal_member') add('deal', parts[0]!);
    if (c.record.type === 'account_contact') add('contact', parts[1]!);
    if (c.record.type === 'account_territory') add('account', parts[0]!);
    if ((REACHED.has(c.record.type) || (isCustom(c.record.type) && c.record.id.length === 36)) && MATTERS(c)) add(c.record.type, c.record.id);
    if (c.field === 'account_id' && (c.record.type === 'deal' || c.record.type === 'support_case') || c.field === 'contact_id' && c.record.type === 'support_case') for (const a of uuids(c.from)) before.add(a);
  }
  if (e.record && (REACHED.has(e.record.type) || isCustom(e.record.type))) add(e.record.type, e.record.id);
  for (const [type, ids] of touched) await refresh(tx, type, [...ids], type === 'deal' || type === 'support_case' ? [...before] : []);
}
/** A sharing rule may look at any field, so every change of a record counts where there is a rule for its kind. */
const MATTERS = (c: Change) => !c.quiet || c.field === 'owner_id';
async function wholeKind(tx: Tx, kind: string, run: string): Promise<void> {
  const n = (await tx.query<{ n: number }>(`select count(*)::int as n from (select 1 from app."${tableOf(kind)}" ${isCustom(kind) ? 'where object_type = $1' : ''} limit ${MANY + 1}) x`, isCustom(kind) ? [kind] : [])).rows[0]!.n;
  if (n > MANY) { await queue(tx, 'access.rebuild', { kind }, { run: run.length === 36 ? run : null }); return; }
  await rebuildAccess(tx, kind, null);
  // Whoever reaches a company reaches its people.
  if (kind === 'account') await wholeKind(tx, 'contact', run);
}

/** Looks into the DNS of each domain. Every ten minutes on the first day, then every hour, for two weeks. */
async function prove(job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const { providerId } = job.input as { providerId: string }, look = <T>(work: (tx: Tx) => Promise<T>) => rt.for(tenantId, work), n = (job.cursor as { n?: number }).n ?? 0;
  const p = await look(async (tx) => (await tx.query<{ kind: 'saml' | 'oidc'; name: string; domains: string[]; settings: Record<string, unknown>; proof: string | null; is_on: boolean }>('select kind, name, domains, settings, proof, is_on from app.sign_in_provider where id = $1', [providerId])).rows[0]);
  if (!p || !rt.ports.names) return { finished: true };
  const missing: string[] = [];
  if (!p.is_on) for (const d of p.domains) if (!(await rt.ports.names.txt(proofAt(d))).includes(p.proof ?? '')) missing.push(d);
  if (missing.length) {
    await look((tx) => tx.query('update app.sign_in_provider set looked_at = now() where id = $1', [providerId]));
    return n > 24 * 14 + 144 ? { finished: true, problems: missing.map((d) => ({ why: `${d} never showed the proof` })) } : { cursor: { n: n + 1 }, wait: n < 144 ? 600 : 3600 };
  }
  const taken = await look(async (tx) => { for (const d of p.domains) if (!(await tx.query<{ ok: boolean }>('select ops.claim_domain($1, app.tenant(), $2) as ok', [d, providerId])).rows[0]!.ok) return d; return undefined; });
  if (taken) return { finished: true, problems: [{ why: `${taken} belongs to another customer already` }] };
  const secretName = p.settings.secretName, secret = typeof secretName === 'string' ? await rt.ports.vault?.get(tenantId, secretName) : undefined;
  await rt.ports.identity?.connect({ tenantId, providerId, kind: p.kind, name: p.name, domains: p.domains, settings: p.settings, secret });
  await look((tx) => tx.query('update app.sign_in_provider set is_on = true, proved_at = coalesce(proved_at, now()), looked_at = now() where id = $1', [providerId]));
  return { finished: true, did: p.domains.length };
}

/** Every table whose rows belong to a person. A new table with an owner is handed over without anybody thinking of it.
    An automation works with the rights of its owner, so its own module looks for somebody who has them. */
const PERSONAL = new Set<TableName>(['what_if', 'automation']);
export const OWNED: readonly TableName[] = (Object.keys(tables) as TableName[]).filter((t) => 'owner_id' in tables[t].columns && tables[t].key.includes('id') && !PERSONAL.has(t));


export const access: Module = {
  id: 'access',
  setUp: setUpAccess,
  actions: [inviteUser, updateUser, deactivateUser, createRole, updateRole, shareRecord, unshareRecord, saveSharingRule, deleteSharingRule, saveTeam, mapGroup, setProvider, setSignInRules, endSession, askSupport, allowSupport, endSupport],
  questions: [explainAccess, whoAmI],
  listeners: [
    { name: 'access: work out who sees what', module: 'access', on: ['record.owner_changed', 'access.changed', 'user.changed', 'territory.applied', 'record.merged', 'deal.created', 'deal.changed', 'tenant.created', 'account.*', 'contact.*', 'lead.*', 'case.*', 'record.*', 'service.changed'], within: 5, run: workOut },
    { name: 'access: apply a block', module: 'access', on: ['tenant.changed', 'tenant.closing'], within: 5, run: (tx) => noticeChange(tx, null) },
    { name: 'access: end sessions of somebody who left', module: 'access', on: ['user.deactivated'], within: 5, async run(tx, e) {
      if (!e.record) return;
      const u = (await tx.query<{ status: string }>('select status from app.app_user where id = $1', [e.record.id])).rows[0];
      if (u?.status !== 'deactivated') return;
      await tx.query('update app.user_session set ended_at = now() where user_id = $1 and ended_at is null', [e.record.id]);
      await noticeChange(tx, [e.record.id]);
    } },
    { name: 'access: tell the identity server about somebody new', module: 'access', on: ['user.changed', 'tenant.created'], within: 60, async run(tx, e, rt) {
      if (!rt.ports.identity) return;
      for (const c of await changesOf(tx, e.run)) if (c.record.type === 'app_user' && c.field === 'created') await queue(tx, 'identity.invite', { userId: c.record.id }, { record: { type: 'app_user', id: c.record.id }, run: e.run });
    } },
    { name: 'access: end support by itself', module: 'access', on: ['support.allowed'], within: 60, async run(tx, e) {
      const g = e.record && (await tx.query<{ ends_at: string }>('select ends_at from app.support_grant where id = $1 and ended_at is null and ends_at is not null', [e.record.id])).rows[0];
      if (g) await queue(tx, 'support.end', { grantId: e.record!.id }, { at: g.ends_at, record: e.record!, run: e.run });
    } },
  ],
  jobs: [
    { kind: 'access.rebuild', module: 'access', async part(tx, job) {
      const { kind } = job.input as { kind: string }, after = (job.cursor as { after?: string }).after ?? '00000000-0000-0000-0000-000000000000';
      const ids = (await tx.query<{ id: string }>(`select id from app."${tableOf(kind)}" where id > $1 ${isCustom(kind) ? 'and object_type = $2' : ''} order by id limit 5000`, isCustom(kind) ? [after, kind] : [after])).rows.map((r) => r.id);
      if (!ids.length) { if (kind === 'account') await wholeKind(tx, 'contact', ''); return { finished: true }; }
      await rebuildAccess(tx, kind, ids);
      return { did: ids.length, cursor: { after: ids.at(-1) } };
    } },
    { kind: 'support.end', module: 'access', async part(tx, job, rt, tenantId) {
      const { grantId } = job.input as { grantId: string }, open = (await tx.query('select 1 from app.support_grant where id = $1 and ended_at is null', [grantId])).rows.length;
      if (open) await rt.act('support.end', { tenantId, actor: forJob(job.id), input: { grantId }, retryKey: `support-end-${grantId}` }, tx);
      return { finished: true, did: 1 };
    } },
    { kind: 'sign_in.prove', module: 'access', outside: prove },
    { kind: 'identity.invite', module: 'access', async outside(job, rt, tenantId) {
      const u = await rt.for(tenantId, async (tx) => (await tx.query<{ email: string; name: string }>(`select email, name from app.app_user where id = $1 and status = 'active'`, [(job.input as { userId: string }).userId])).rows[0]);
      if (u) await rt.ports.identity?.invite(u);
      return { finished: true, did: u ? 1 : 0 };
    } },
    // Hands over everything that somebody owned, 200 records at a time. Each part is an ordinary change of owner, so it stands in the log, tells everybody, and can be undone.
    { kind: 'user.hand_over', module: 'access', async part(tx, job, rt, tenantId) {
      const { from, to } = job.input as { from: string; to: string }, at = (job.cursor as { table?: number; n?: number }), t = at.table ?? 0, n = at.n ?? 0;
      if (job.total === null) return { total: await countOwned(tx, from), cursor: { table: 0, n: 0 } };
      const table = OWNED[t];
      if (!table) return { finished: true, result: { handedOver: job.done } };
      const refs = await owned(tx, table, from);
      if (!refs.length) return { cursor: { table: t + 1, n } };
      await rt.act('record.change_owner', { tenantId, actor: forJob(job.id), input: { records: refs, ownerId: to }, retryKey: `hand-over-${job.id}-${n}` }, tx);
      return { did: refs.length, cursor: { table: t, n: n + 1 } };
    } },
    { kind: 'user.hand_back', module: 'access', async part(tx, job, rt, tenantId) {
      const { job: first } = job.input as { job: string }, j = (await tx.query<{ state: string }>('select state from app.job where id = $1 for update', [first])).rows[0];
      if (j && j.state !== 'done' && j.state !== 'failed') await tx.query(`update app.job set state = 'failed', error = 'taken back', ended_at = now() where id = $1`, [first]);
      const run = (await tx.query<{ id: string; n: number }>(`select id, jsonb_array_length(changes) as n from app.action_run where actor_id = $1 and action = 'record.change_owner' and status = 'done' order by id desc limit 1`, [first])).rows[0];
      if (!run) return { finished: true, result: { handedBack: job.done } };
      await rt.act('run.undo', { tenantId, actor: forJob(job.id), input: { runId: run.id }, retryKey: `hand-back-${run.id}` }, tx);
      return { did: 1 };
    } },
  ],
};
/** A closed deal stays with the person who won or lost it, also after they left. */
const open = (t: TableName) => (t === 'deal' ? ' and closed_on is null' : '');
async function countOwned(tx: Tx, userId: string): Promise<number> { let n = 0; for (const t of OWNED) n += (await tx.query<{ n: number }>(`select count(*)::int as n from app."${t}" where owner_id = $1${open(t)}`, [userId])).rows[0]!.n; return n; }
async function owned(tx: Tx, table: TableName, userId: string): Promise<Ref[]> {
  return (await tx.query<{ id: string; type: string }>(`select id, ${table === 'custom_record' ? 'object_type' : `'${table}'`} as type from app."${table}" where owner_id = $1${open(table)} order by id limit 200`, [userId])).rows.map((r) => ({ type: r.type, id: r.id }));
}

