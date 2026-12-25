// Works out ahead who belongs to which group, and which group reaches which record. Lists then need no rules at reading time.
// Access that is lost goes first. A test rebuilds both tables from scratch and compares.
import type { Ref, Tx } from '../core/action.ts';
import { isCustom, tableOf } from '../core/names.ts';
import { alive, extraFields, where } from '../core/where.ts';
import { ALSO_GIVEN, REACHED } from './rules.ts';

/** Every group a person counts for: themselves, their team, their roles, and everybody below them. Without a list it does all people. */
export async function rebuildGroups(tx: Tx, users: readonly string[] | null = null): Promise<{ lost: number; won: number }> {
  const want = `with recursive below (boss, person, path) as (
      select u.id, u.id, array[u.id] from app.app_user u where $1::uuid[] is null or u.id = any ($1)
      union all select b.boss, u.id, b.path || u.id from below b join app.app_user u on u.manager_id = b.person where not u.id = any (b.path) and cardinality(b.path) < 30),
    want as (
      select id as user_id, id as group_id, 'self' as why from app.app_user where $1::uuid[] is null or id = any ($1)
      union select boss, person, 'below' from below where boss <> person
      union select id, team_id, 'team' from app.app_user where team_id is not null and ($1::uuid[] is null or id = any ($1))
      union select user_id, role_id, 'role' from app.user_role where $1::uuid[] is null or user_id = any ($1))`;
  const lost = (await tx.query(`${want} delete from app.access_group g where g.why <> 'territory' and ($1::uuid[] is null or g.user_id = any ($1)) and not exists (select 1 from want w where w.user_id = g.user_id and w.group_id = g.group_id and w.why = g.why) returning 1`, [users])).rows.length;
  const won = (await tx.query(`${want} insert into app.access_group (tenant_id, user_id, group_id, why) select app.tenant(), user_id, group_id, why from want on conflict do nothing returning 1`, [users])).rows.length;
  return { lost, won };
}
/** Everybody above these people, because their groups change too. */
export const above = async (tx: Tx, users: readonly string[]): Promise<string[]> => (await tx.query<{ id: string }>(
  `with recursive up (id, path) as (select id, array[id] from app.app_user where id = any ($1::uuid[]) union all select u.manager_id, x.path || u.manager_id from up x join app.app_user u on u.id = x.id where u.manager_id is not null and not u.manager_id = any (x.path) and cardinality(x.path) < 30) select distinct id from up`, [users])).rows.map((r) => r.id);
/** The people of a territory. The sales module calls this when a plan goes live. */
export async function setTerritory(tx: Tx, territoryId: string, users: readonly string[]): Promise<void> {
  await tx.query(`delete from app.access_group where group_id = $1 and why = 'territory' and not user_id = any ($2::uuid[])`, [territoryId, users]);
  await tx.query(`insert into app.access_group (tenant_id, user_id, group_id, why) select app.tenant(), u, $1, 'territory' from unnest($2::uuid[]) u on conflict do nothing`, [territoryId, users]);
}
/** Conversations and sessions notice this number within seconds, and look at the rights again. */
export const noticeChange = (tx: Tx, users: readonly string[] | null): Promise<unknown> => tx.query('update app.app_user set access_version = access_version + 1 where $1::uuid[] is null or id = any ($1)', [users]);

/** Why somebody reaches a record that they don't own. $1 is the list of records, or null for all of them. */
const REASONS: Readonly<Record<string, readonly string[]>> = {
  account: [
    `select d.account_id, d.owner_id, 'read', 'has a deal there' from app.deal d where d.deleted_at is null and d.owner_id is not null and ($1::uuid[] is null or d.account_id = any ($1))`,
    `select d.account_id, m.user_id, 'read', 'works on a deal there' from app.deal d join app.deal_member m on m.deal_id = d.id where d.deleted_at is null and ($1::uuid[] is null or d.account_id = any ($1))`,
    `select c.account_id, c.owner_id, 'read', 'has a case there' from app.support_case c where c.deleted_at is null and c.owner_id is not null and c.account_id is not null and ($1::uuid[] is null or c.account_id = any ($1))`,
    // Whoever may take a case out of a queue has to know whose case it is, for as long as it isn't closed.
    `select c.account_id, m.user_id, 'read', 'works on a case there' from app.support_case c join app.queue_member m on m.queue_id = c.queue_id where c.deleted_at is null and c.status <> 'closed' and c.account_id is not null and ($1::uuid[] is null or c.account_id = any ($1))`,
    `select c.account_id, r.id, 'read', 'works on a case there' from app.support_case c join app.role r on r.actions && array['*', 'case.*', 'case.reply'] where c.deleted_at is null and c.status <> 'closed' and c.queue_id is not null and c.account_id is not null and not exists (select 1 from app.queue_member m where m.queue_id = c.queue_id) and ($1::uuid[] is null or c.account_id = any ($1))`,
    `select t.account_id, t.territory_id, 'write', 'territory' from app.account_territory t where (t.to_day is null or t.to_day >= current_date) and t.from_day <= current_date and ($1::uuid[] is null or t.account_id = any ($1))`,
  ],
  contact: [
    `select l.contact_id, a.owner_id, 'write', 'works at a company of theirs' from app.account_contact l join app.account a on a.id = l.account_id where a.deleted_at is null and a.owner_id is not null and ($1::uuid[] is null or l.contact_id = any ($1))`,
    `select l.contact_id, x.group_id, x.access, 'company: ' || x.why from app.account_contact l join app.record_access x on x.record_type = 'account' and x.record_id = l.account_id where $1::uuid[] is null or l.contact_id = any ($1)`,
    `select c.contact_id, c.owner_id, 'read', 'has a case of theirs' from app.support_case c where c.deleted_at is null and c.owner_id is not null and c.contact_id is not null and ($1::uuid[] is null or c.contact_id = any ($1))`,
    `select c.contact_id, m.user_id, 'read', 'works on a case of theirs' from app.support_case c join app.queue_member m on m.queue_id = c.queue_id where c.deleted_at is null and c.status <> 'closed' and c.contact_id is not null and ($1::uuid[] is null or c.contact_id = any ($1))`,
    `select c.contact_id, r.id, 'read', 'works on a case of theirs' from app.support_case c join app.role r on r.actions && array['*', 'case.*', 'case.reply'] where c.deleted_at is null and c.status <> 'closed' and c.queue_id is not null and c.contact_id is not null and not exists (select 1 from app.queue_member m where m.queue_id = c.queue_id) and ($1::uuid[] is null or c.contact_id = any ($1))`,
  ],
  deal: [
    `select m.deal_id, m.user_id, m.access, 'team of the deal' from app.deal_member m where $1::uuid[] is null or m.deal_id = any ($1)`,
    `select d.id, a.owner_id, 'read', 'owns the company' from app.deal d join app.account a on a.id = d.account_id where a.owner_id is not null and a.deleted_at is null and ($1::uuid[] is null or d.id = any ($1))`,
    `select d.id, t.territory_id, 'read', 'territory' from app.deal d join app.account_territory t on t.account_id = d.account_id where (t.to_day is null or t.to_day >= current_date) and t.from_day <= current_date and ($1::uuid[] is null or d.id = any ($1))`,
  ],
  support_case: [
    `select c.id, a.owner_id, 'read', 'owns the company' from app.support_case c join app.account a on a.id = c.account_id where a.owner_id is not null and a.deleted_at is null and ($1::uuid[] is null or c.id = any ($1))`,
    `select c.id, m.user_id, 'write', 'works in the queue' from app.support_case c join app.queue_member m on m.queue_id = c.queue_id where $1::uuid[] is null or c.id = any ($1)`,
    // A queue where nobody is named belongs to everybody who may answer cases.
    `select c.id, r.id, 'write', 'works in the queue' from app.support_case c join app.role r on r.actions && array['*', 'case.*', 'case.reply'] where c.queue_id is not null and not exists (select 1 from app.queue_member m where m.queue_id = c.queue_id) and ($1::uuid[] is null or c.id = any ($1))`,
  ],
};
/** Works out for these records which groups reach them, or for all records of the kind. Gives back how many entries went and came. */
export async function rebuildAccess(tx: Tx, type: string, ids: readonly string[] | null): Promise<{ lost: number; won: number }> {
  if (ids && !ids.length) return { lost: 0, won: 0 };
  const params: unknown[] = [ids, type], parts = [...(REASONS[type] ?? []), `select s.record_id, s.user_id, s.access, 'shared with them' from app.record_share s where s.record_type = $2 and ($1::uuid[] is null or s.record_id = any ($1))`];
  const rules = (await tx.query<{ id: string; name: string; when_true: any; share_with: string; access: string }>('select id, name, when_true, share_with, access from app.sharing_rule where record_type = $1 and is_on', [type])).rows, extra = rules.length ? await extraFields(tx, type) : new Map();
  for (const r of rules) { const cond = where(type, r.when_true, extra, params); parts.push(`select r.id, $${params.push(r.share_with)}::uuid, $${params.push(r.access)}::text, 'rule ' || $${params.push(r.id)}::text from app."${tableOf(type)}" r where ${alive(type)} and ($1::uuid[] is null or r.id = any ($1)) and ${cond}`); }
  const want = `want (record_id, group_id, access, why) as (select distinct on (1, 2, 4) x.* from (${parts.join(' union all ')}) x (a, b, c, d) where b is not null order by 1, 2, 4, 3 desc)`;
  const lost = (await tx.query(`with ${want} delete from app.record_access a where a.record_type = $2 and ($1::uuid[] is null or a.record_id = any ($1)) and not exists (select 1 from want w where w.record_id = a.record_id and w.group_id = a.group_id and w.why = a.why) returning 1`, params)).rows.length;
  const won = (await tx.query(`with ${want} insert into app.record_access as t (tenant_id, record_type, record_id, group_id, access, why) select app.tenant(), $2, record_id, group_id, access, why from want on conflict (tenant_id, record_type, record_id, group_id, why) do update set access = excluded.access where t.access <> excluded.access returning 1`, params)).rows.length;
  return { lost, won };
}
/** Records whose reach hangs on these ones. */
async function dependents(tx: Tx, type: string, ids: readonly string[]): Promise<Ref[]> {
  if (type === 'account') return (await tx.query<Ref>(`select 'contact' as type, contact_id as id from app.account_contact where account_id = any ($1::uuid[]) union all select 'deal', id from app.deal where account_id = any ($1) union all select 'support_case', id from app.support_case where account_id = any ($1)`, [ids])).rows;
  return [];
}
const accountsOf = async (tx: Tx, type: 'deal' | 'support_case', ids: readonly string[]): Promise<string[]> => (await tx.query<{ id: string }>(`select distinct account_id as id from app."${type}" where id = any ($1::uuid[]) and account_id is not null`, [ids])).rows.map((r) => r.id);


/** Brings everything up to date that these records touch. before: companies and people that a record belonged to until now. */
export async function refresh(tx: Tx, type: string, ids: readonly string[], before: readonly string[] = []): Promise<void> {
  await reach(tx, type, ids, before);
  // A person can write to us without any company, so the people of a case are looked at by themselves.
  if (type === 'support_case') await rebuildAccess(tx, 'contact', (await tx.query<{ id: string }>('select distinct contact_id as id from app.support_case where id = any ($1::uuid[]) and contact_id is not null union select id from app.contact where id = any ($2::uuid[])', [ids, before])).rows.map((r) => r.id));
}
async function reach(tx: Tx, type: string, ids: readonly string[], before: readonly string[]): Promise<void> {
  if (ALSO_GIVEN.has(type)) { await rebuildAccess(tx, type, ids); return; }
  if (!REACHED.has(type) && !isCustom(type)) return;
  const accounts = new Set(type === 'account' ? ids : type === 'deal' || type === 'support_case' ? [...(await accountsOf(tx, type, ids)), ...before] : []);
  if (type !== 'account') await rebuildAccess(tx, type, ids);
  if (!accounts.size) return;
  const change = await rebuildAccess(tx, 'account', [...accounts]);
  if (type !== 'account' && !change.lost && !change.won) return;   // nothing new at the company, so its people and deals stay as they are
  const rest = new Map<string, string[]>();
  for (const r of await dependents(tx, 'account', [...accounts])) rest.set(r.type, [...(rest.get(r.type) ?? []), r.id]);
  for (const [t, list] of rest) await rebuildAccess(tx, t, list);
}
