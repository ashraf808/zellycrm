// Builds the query behind every list, search result and total. The permission filter is always inside the query, so pages, counts and sums are right.
// SPEC.md sections 4 (traps), 6.1 and 10. The three ways and their limits were measured with 10 million contacts: docs/reports/database.md.
import type { Tx } from '../core/action.ts';

/** What one person may see. owners: themselves and everybody whose records they see. groups: the same, plus their teams, roles and territories. */
export interface Viewer { /** The person who looks. */ self?: string; /** Which actions their roles allow. */ can?(action: string): boolean; /** There are labels that are not meant for this person. */ labels?: boolean; owners: string[]; groups: string[]; roles: string[]; seesAll: boolean }

export async function viewerOf(tx: Tx, userId: string): Promise<Viewer> {
  const roles = (await tx.query<{ id: string; reach: string }>('select r.id, r.reach from app.role r join app.user_role ur on ur.role_id = r.id where ur.user_id = $1', [userId])).rows;
  const groups = (await tx.query<{ group_id: string; why: string }>('select group_id, why from app.access_group where user_id = $1', [userId])).rows;
  const reach = new Set(roles.map((r) => r.reach)), owners = new Set([userId]);
  if (reach.has('managed')) for (const g of groups) if (g.why === 'below') owners.add(g.group_id);
  if (reach.has('team')) for (const u of (await tx.query<{ id: string }>('select o.id from app.app_user me join app.app_user o on o.team_id = me.team_id where me.id = $1', [userId])).rows) owners.add(u.id);
  return { self: userId, owners: [...owners], groups: [...new Set([...owners, ...groups.filter((g) => g.why !== 'below' || owners.has(g.group_id)).map((g) => g.group_id)])], roles: roles.map((r) => r.id), seesAll: reach.has('all') };
}

export type Way = 'owners first' | 'matches first' | 'order first';
export interface List {
  table: 'account' | 'contact' | 'lead' | 'deal' | 'support_case' | 'quote' | 'contract';
  columns: string[];
  /** Conditions on real columns. */
  where?: { column: string; is: '=' | '<' | '>' | '<=' | '>='; value: string | number | boolean }[];
  /** A condition on one custom field that is marked filterable. */
  custom?: { fieldId: string; from?: number; to?: number; text?: string };
  sort: { column: string; down?: boolean };
  limit: number;
  /** The last row of the page before: the value of the sort column, and the ID. */
  after?: { value: string | number; id: string };
}

/** Up to here, one short list for each owner beats one long scan. With a custom field, the matches are few, so the limit is higher. */
export const FEW_OWNERS = 100, FEW_OWNERS_CUSTOM = 500;
const name = (s: string) => { if (!/^[a-z][a-z0-9_]{0,40}$/.test(s)) throw new Error(`not a column: ${s}`); return `"${s}"`; };

export function listQuery(v: Viewer, q: List, force?: Way): { text: string; params: unknown[]; way: Way } {
  const params: unknown[] = [], p = (x: unknown) => `$${params.push(x)}`;
  const way = force ?? (v.seesAll ? 'order first' : q.custom ? (v.owners.length <= FEW_OWNERS_CUSTOM ? 'matches first' : 'order first') : v.owners.length <= FEW_OWNERS ? 'owners first' : 'order first');
  const s = name(q.sort.column), dir = q.sort.down ? 'desc' : 'asc', t = `app.${name(q.table)}`, limit = Math.min(Math.max(1, Math.trunc(q.limit)), 200);
  const order = (a: string) => `order by ${a}.${s} ${dir}, ${a}.id`;
  const cols = [...new Set(['id', q.sort.column, ...q.columns])].map(name);
  let cond = 'r.deleted_at is null';
  for (const w of q.where ?? []) { if (!['=', '<', '>', '<=', '>='].includes(w.is)) throw new Error('not a comparison'); cond += ` and r.${name(w.column)} ${w.is} ${p(w.value)}`; }
  if (q.after) { const a = p(q.after.value), id = p(q.after.id); cond += ` and (r.${s} ${q.sort.down ? '<' : '>'} ${a} or (r.${s} = ${a} and r.id > ${id}))`; }
  const c = q.custom;
  const hits = c ? `select f.record_id from app.field_value f where f.field_id = ${p(c.fieldId)}${c.text !== undefined ? ` and f.as_text = ${p(c.text)}` : ''}${c.from !== undefined ? ` and f.as_number >= ${p(c.from)}` : ''}${c.to !== undefined ? ` and f.as_number <= ${p(c.to)}` : ''}` : '';
  const type = p(q.table), owners = v.seesAll ? '' : p(v.owners), groups = v.seesAll ? '' : p(v.groups);
  const shared = `select a.record_id from app.record_access a where a.record_type = ${type} and a.group_id = any (${groups}::uuid[])`;
  const pick = (from: string) => `(select r.${cols.join(', r.')} ${from} ${order('r')} limit ${limit})`;

  if (way === 'order first') {
    const may = v.seesAll ? `${type}::text is not null` : `(r.owner_id = any (${owners}::uuid[]) or exists (select 1 from app.record_access a where a.record_type = ${type} and a.record_id = r.id and a.group_id = any (${groups}::uuid[])))`;
    return { text: pick(`from ${t} r where ${cond} and ${may}${c ? ` and exists (${hits} and f.record_id = r.id)` : ''}`).slice(1, -1), params, way };
  }
  const lookedAt = v.seesAll ? null : owners;
  if (!lookedAt) throw new Error(`${way} needs a viewer who doesn't see everything`);
  if (way === 'owners first') {
    const own = `(select x.* from unnest(${owners}::uuid[]) as o (id) cross join lateral ${pick(`from ${t} r where ${cond} and r.owner_id = o.id${c ? ` and r.id in (${hits})` : ''}`)} x ${order('x')} limit ${limit})`;
    return { text: `select * from (${own} union ${pick(`from ${t} r where ${cond} and r.id = any (array(${shared}))${c ? ` and r.id in (${hits})` : ''}`)}) x ${order('x')} limit ${limit}`, params, way };
  }
  if (!c) throw new Error('matches first needs a custom field');
  // Find the numbers of the rows with the indexes alone, and load the rows at the very end.
  const slim = (from: string) => `(select r.id, r.${s} as by_this ${from} ${order('r')} limit ${limit})`;
  return { text: `with hit as materialized (${hits}), top as (select id, by_this from (${slim(`from ${t} r join hit on hit.record_id = r.id where ${cond} and r.owner_id = any (${owners}::uuid[])`)} union ${slim(`from (select hit.record_id from hit intersect ${shared}) h join ${t} r on r.id = h.record_id where ${cond}`)}) x order by by_this ${dir}, id limit ${limit})
    select r.${cols.join(', r.')} from top join ${t} r on r.id = top.id ${order('r')}`, params, way };
}

/** Counts and sums of all deals that this person may see, by stage and currency. The sums are worked out ahead by owner. Single deals that were shared, or whose amount carries a label, are added one by one. */
export function dealTotals(v: Viewer): { text: string; params: unknown[] } {
  // A label is met when the person has a role on its list.
  const label = `exists (select 1 from app.value_label l where l.record_type = 'deal' and l.record_id = d.id and l.field in ('amount', '*'))`;
  const mayRead = `not exists (select 1 from app.value_label l join app.label n on n.name = l.label where l.record_type = 'deal' and l.record_id = d.id and l.field in ('amount', '*') and not n.roles && $1::uuid[])`;
  const single = `select d.stage_id, coalesce(d.currency, '---') as currency, 1::bigint as deals, coalesce(d.amount, 0) as amount from app.deal d where d.deleted_at is null and ${mayRead}`;
  if (v.seesAll) return { params: [v.roles], text: `select stage_id, currency, sum(deals)::int as deals, sum(amount)::text as amount from (select stage_id, currency, deals, amount from app.deal_total union all ${single} and ${label}) x group by 1, 2 having sum(deals) <> 0 order by 1, 2` };
  const shared = `d.id = any (array(select a.record_id from app.record_access a where a.record_type = 'deal' and a.group_id = any ($3::uuid[])))`;
  return { params: [v.roles, v.owners, v.groups], text: `select stage_id, currency, sum(deals)::int as deals, sum(amount)::text as amount from (
    select stage_id, currency, deals, amount from app.deal_total where owner_id = any ($2::uuid[])
    union all ${single} and ${label} and d.owner_id = any ($2::uuid[])
    union all ${single} and not coalesce(d.owner_id = any ($2::uuid[]), false) and ${shared}) x group by 1, 2 having sum(deals) <> 0 order by 1, 2` };
}
