// Which company belongs to which territory, and who owns it there. The preview and the change use the same lines, so nothing moves that the preview didn't show.
import { wrong, type Ref, type Tx } from '../core/action.ts';
import { forJob } from '../core/jobs.ts';
import type { Job, Part, Runtime } from '../core/runtime.ts';
import { refresh, setTerritory } from '../access/groups.ts';
import type { Rows } from '../core/tables.ts';
import { alive, extraFields, where } from '../core/where.ts';

interface Area { id: string; parent_id: string | null; when_true: any }
/** The smallest parts come first, so a company lands in the finest one that fits. */
async function areas(tx: Tx, planId: string): Promise<Area[]> {
  const all = (await tx.query<Area>('select id, parent_id, when_true from app.territory where plan_id = $1 order by id', [planId])).rows, depth = (a: Area): number => { let n = 0; for (let p = a.parent_id; p && n < 50; n += 1) p = all.find((x) => x.id === p)?.parent_id ?? null; return n; };
  return all.map((a) => [depth(a), a] as const).sort((a, b) => b[0] - a[0] || (a[1].id < b[1].id ? -1 : 1)).map(([, a]) => a);
}
export interface Placed { id: string; owner_id: string | null; territory_id: string | null; open_deals: number; closed_deals: number }
/** The next companies with the territory that fits each one. */
export async function place(tx: Tx, planId: string, more: { after?: string; ids?: readonly string[]; most: number }): Promise<Placed[]> {
  const list = await areas(tx, planId), extra = await extraFields(tx, 'account'), params: unknown[] = [more.after ?? '00000000-0000-0000-0000-000000000000', more.ids ?? null, more.most];
  const cases = list.map((a) => `when ${where('account', a.when_true, extra, params)} then '${a.id}'::uuid`).join(' ');
  return (await tx.query<Placed>(`select r.id, r.owner_id, ${cases ? `case ${cases} end` : 'null::uuid'} as territory_id, (select count(*)::int from app.deal d where d.account_id = r.id and d.deleted_at is null and d.closed_on is null) as open_deals, (select count(*)::int from app.deal d where d.account_id = r.id and d.deleted_at is null and d.closed_on is not null) as closed_deals
    from app.account r where ${alive('account')} and r.id > $1::uuid and ($2::uuid[] is null or r.id = any ($2)) order by r.id limit $3`, params)).rows;
}
interface People { of: Map<string, { user_id: string; job: string }[]> }
const peopleOf = async (tx: Tx, planId: string): Promise<People> => { const of: People['of'] = new Map(); for (const m of (await tx.query<{ territory_id: string; user_id: string; job: string }>(`select m.territory_id, m.user_id, m.job from app.territory_member m join app.territory t on t.id = m.territory_id join app.app_user u on u.id = m.user_id and u.status = 'active' where t.plan_id = $1 order by m.user_id`, [planId])).rows) of.set(m.territory_id, [...(of.get(m.territory_id) ?? []), m]); return { of }; };

/** Works the preview out in parts. Who works there already keeps the company, and the others get the next one in turn. */
export async function prepare(tx: Tx, job: Job): Promise<Part> {
  const { planId } = job.input as { planId: string }, c = job.cursor as { after?: string; load?: Record<string, number> }, load = { ...c.load };
  if (!c.after) await tx.query('delete from app.territory_move where plan_id = $1 and applied_at is null', [planId]);
  const rows = await place(tx, planId, { ...(c.after ? { after: c.after } : {}), most: 1000 }), { of } = await peopleOf(tx, planId), moves: unknown[] = [];
  for (const r of rows) {
    const team = r.territory_id ? of.get(r.territory_id) ?? [] : [], owners = team.filter((m) => m.job === 'owner');
    if (r.owner_id && team.some((m) => m.user_id === r.owner_id)) { load[r.owner_id] = (load[r.owner_id] ?? 0) + 1; continue; }
    if (!owners.length) continue;                                                 // nobody would own it there, so it stays where it is
    const to = owners.reduce((a, b) => ((load[b.user_id] ?? 0) < (load[a.user_id] ?? 0) ? b : a)).user_id; load[to] = (load[to] ?? 0) + 1;
    moves.push({ account_id: r.id, from_owner: r.owner_id, to_owner: to, open_deals: r.open_deals, closed_deals_that_stay: r.closed_deals });
  }
  if (moves.length) await tx.query('insert into app.territory_move (tenant_id, plan_id, account_id, from_owner, to_owner, open_deals, closed_deals_that_stay) select app.tenant(), $1, x.account_id, x.from_owner, x.to_owner, x.open_deals, x.closed_deals_that_stay from jsonb_to_recordset($2::jsonb) x (account_id uuid, from_owner uuid, to_owner uuid, open_deals int, closed_deals_that_stay int)', [planId, JSON.stringify(moves)]);
  return rows.length < 1000 ? { did: rows.length, finished: true, cursor: { load } } : { did: rows.length, cursor: { after: rows.at(-1)!.id, load } };
}
/** Puts the live plan and its people into the tables that say who sees what. */
async function goLive(tx: Tx, planId: string, day: string): Promise<void> {
  const old = (await tx.query<{ id: string }>(`update app.territory_plan set status = 'old' where status = 'live' and id <> $1 returning id`, [planId])).rows[0];
  if (old) { await tx.query(`update app.account_territory x set to_day = $2::date - 1 from app.territory t where t.id = x.territory_id and t.plan_id = $1 and x.to_day is null`, [old.id, day]); for (const t of (await tx.query<{ id: string }>('select id from app.territory where plan_id = $1', [old.id])).rows) await setTerritory(tx, t.id, []); }
  await tx.query(`update app.territory_plan set status = 'live' where id = $1`, [planId]);
  for (const t of (await tx.query<{ id: string; people: string[] }>(`select t.id, array(select m.user_id from app.territory_member m where m.territory_id = t.id) as people from app.territory t where t.plan_id = $1`, [planId])).rows) await setTerritory(tx, t.id, t.people);
}
export async function putInto(tx: Tx, rows: readonly Placed[], day: string): Promise<void> {
  const at = rows.filter((r) => r.territory_id);
  if (at.length) await tx.query(`insert into app.account_territory (tenant_id, account_id, territory_id, from_day) select app.tenant(), x.a, x.t, $3::date from unnest($1::uuid[], $2::uuid[]) x (a, t) on conflict (tenant_id, account_id, territory_id, from_day) do update set to_day = null`, [at.map((r) => r.id), at.map((r) => r.territory_id), day]);
}
/** Moves the companies and their open deals. Closed deals keep the person who closed them. */
export async function apply(tx: Tx, job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const { planId, day } = job.input as { planId: string; day: string }, c = job.cursor as { phase?: 'place' | 'move'; after?: string; n?: number }, n = (c.n ?? 0) + 1;
  if (!c.phase) { await goLive(tx, planId, day); return { cursor: { phase: 'place', n } }; }
  if (c.phase === 'place') {
    const rows = await place(tx, planId, { ...(c.after ? { after: c.after } : {}), most: 1000 }); await putInto(tx, rows, day); await refresh(tx, 'account', rows.map((r) => r.id));
    return { cursor: rows.length < 1000 ? { phase: 'move', n } : { phase: 'place', after: rows.at(-1)!.id, n } };
  }
  const moves = (await tx.query<{ account_id: string; to_owner: string; from_owner: string | null; owner_id: string | null }>('select m.account_id, m.to_owner, m.from_owner, a.owner_id from app.territory_move m join app.account a on a.id = m.account_id and a.deleted_at is null where m.plan_id = $1 and m.applied_at is null order by m.to_owner, m.account_id limit 50', [planId])).rows;
  if (!moves.length) { await tx.query('update app.territory_move set applied_at = now() where plan_id = $1 and applied_at is null', [planId]); return { finished: true }; }
  const to = moves[0]!.to_owner, now = moves.filter((m) => m.to_owner === to), right = now.filter((m) => m.owner_id === m.from_owner), changed = now.filter((m) => m.owner_id !== m.from_owner);
  // An account that somebody gave to another person after the preview stays with that person.
  const deals = right.length ? (await tx.query<{ id: string }>(`select id from app.deal where account_id = any ($1::uuid[]) and deleted_at is null and closed_on is null and owner_id is distinct from $2 and owner_id is not distinct from (select owner_id from app.account a where a.id = deal.account_id) order by id limit 900`, [right.map((m) => m.account_id), to])).rows : [];
  const refs: Ref[] = [...right.map((m) => ({ type: 'account', id: m.account_id })), ...deals.map((d) => ({ type: 'deal', id: d.id }))];
  if (refs.length) await rt.act('record.change_owner', { tenantId, actor: forJob(job.id), input: { records: refs, ownerId: to }, retryKey: `territory-${job.id}-${n}` }, tx);
  await tx.query('update app.territory_move set applied_at = now() where plan_id = $1 and account_id = any ($2::uuid[])', [planId, now.map((m) => m.account_id)]);
  return { did: right.length, cursor: { phase: 'move', n }, problems: changed.map((m) => ({ record: m.account_id, why: 'somebody changed its owner after the preview, so it stays' })) };
}
/** The way back: the old plan is live again. The owners go back through the undo of each step. */
export async function goBack(tx: Tx, planId: string, oldId: string | null, day: string): Promise<void> {
  for (const t of (await tx.query<{ id: string }>('select id from app.territory where plan_id = $1', [planId])).rows) await setTerritory(tx, t.id, []);
  const rows = (await tx.query<{ id: string }>('delete from app.account_territory x using app.territory t where t.id = x.territory_id and t.plan_id = $1 returning x.account_id as id', [planId])).rows;
  await tx.query(`update app.territory_plan set status = 'draft' where id = $1`, [planId]); await tx.query('update app.territory_move set applied_at = null where plan_id = $1', [planId]);
  if (oldId) { await goLive(tx, oldId, day); await tx.query(`update app.account_territory x set to_day = null from app.territory t where t.id = x.territory_id and t.plan_id = $1 and x.to_day = $2::date - 1`, [oldId, day]); }
  for (let i = 0; i < rows.length; i += 1000) await refresh(tx, 'account', rows.slice(i, i + 1000).map((r) => r.id));
}
/** A company that is new, or that changed, finds its place in the live plan. */
export async function placeAgain(tx: Tx, ids: readonly string[]): Promise<void> {
  const live = (await tx.query<{ id: string }>(`select id from app.territory_plan where status = 'live'`)).rows[0];
  if (!live || !ids.length) return;
  const day = (await tx.query<{ d: string }>('select current_date::text as d')).rows[0]!.d, moved: Placed[] = [];
  for (const r of await place(tx, live.id, { ids, most: ids.length })) {
    const has = (await tx.query<{ territory_id: string }>('select territory_id from app.account_territory where account_id = $1 and to_day is null', [r.id])).rows[0]?.territory_id ?? null;
    if (has === r.territory_id) continue;
    if (has) await tx.query(`update app.account_territory set to_day = greatest(from_day, current_date - 1) where account_id = $1 and to_day is null`, [r.id]);
    moved.push(r);
  }
  await putInto(tx, moved, day); await refresh(tx, 'account', moved.map((r) => r.id));
}
export async function draftPlan(tx: Tx, id: string): Promise<Rows['territory_plan']> {
  const p = (await tx.query<Rows['territory_plan']>('select * from app.territory_plan where id = $1 for update', [id])).rows[0];
  if (!p) throw wrong('planId', 'there is no such plan');
  return p;
}
