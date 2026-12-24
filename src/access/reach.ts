// The permission service. It answers two questions with the same rules: may this person do this to this record, and which records may this person see.
// SPEC.md 6.1. The rules stand in rules.ts. The second question is a filter inside the query: lists.ts.
import { NOBODY, Refused, type Actor, type Permissions, type Ref, type Touched, type Tx } from '../core/action.ts';
import { KINDS, columnsOf } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { changes } from '../core/plan.ts';
import { tables } from '../core/tables.ts';
import { keyOf } from '../core/work.ts';
import type { Viewer } from './lists.ts';
import { clause, isKnown, type Level } from './rules.ts';

export interface RoleRights { id: string; actions: string[]; reach: 'own' | 'team' | 'managed' | 'all'; hidden: string[] }
export interface Rights { person: 'active' | 'deactivated'; tenant: 'active' | 'suspended' | 'closing'; roles: RoleRights[] }
/** A role names actions one by one, or all of a kind: "deal.*" and "*". */
export const allows = (list: readonly string[], action: string): boolean => list.includes(action) || list.includes('*') || list.includes(`${action.split('.')[0]}.*`);

/** What a blocked customer can still do: take its data away, and end the contract or take that back. */
const STILL = new Set(['tenant.export_all', 'job.get', 'file.get_link', 'usage.get', 'tenant.close', 'run.undo', 'session.end']);
/** Nothing else leaves a blocked customer, not even by itself. The last bill still has to go out. */
const LEAVES = new Set(Object.entries(changes).filter(([name, a]) => a.risk === 'external' && name !== 'bill.send').map(([name]) => name));

export async function rightsOf(tx: Tx, userId: string): Promise<Rights | undefined> {
  const rows = (await tx.query<{ person: Rights['person']; tenant: Rights['tenant']; id: string | null; actions: string[]; reach: RoleRights['reach']; hidden: string[] }>(
    `select u.status as person, (select t.status from app.tenant t) as tenant, r.id, r.actions, r.reach, r.hidden_fields as hidden from app.app_user u left join app.user_role ur on ur.user_id = u.id left join app.role r on r.id = ur.role_id where u.id = $1`, [userId])).rows;
  return rows[0] && { person: rows[0].person, tenant: rows[0].tenant, roles: rows.flatMap((r) => (r.id ? [{ id: r.id, actions: r.actions, reach: r.reach, hidden: r.hidden }] : [])) };
}
/** The people and groups that count for this person, as far as these roles reach. */
export async function viewerFrom(tx: Tx, userId: string, all: readonly RoleRights[], counted: readonly RoleRights[] = all): Promise<Viewer> {
  const reach = new Set(counted.map((r) => r.reach)), owners = new Set([userId]);
  const groups = (await tx.query<{ group_id: string; why: string }>('select group_id, why from app.access_group where user_id = $1', [userId])).rows;
  if (reach.has('managed')) for (const g of groups) if (g.why === 'below') owners.add(g.group_id);
  if (reach.has('team')) for (const u of (await tx.query<{ id: string }>('select o.id from app.app_user me join app.app_user o on o.team_id = me.team_id where me.id = $1', [userId])).rows) owners.add(u.id);
  const mine = groups.filter((g) => g.why !== 'below').map((g) => g.group_id), labels = (await tx.query('select 1 from app.label where not roles && $1::uuid[] limit 1', [all.map((r) => r.id)])).rows.length > 0;
  return { self: userId, labels, owners: [...owners], groups: [...new Set([...owners, ...mine, ...all.map((r) => r.id)])], roles: all.map((r) => r.id), seesAll: reach.has('all'), can: (action) => all.some((r) => allows(r.actions, action)) };
}
/** The product itself, inside one customer. */
export const EVERYTHING: Viewer = { owners: [], groups: [], roles: [], seesAll: true, can: () => true };
/** Who sees what when this action runs for this person. Lists, searches, reports and exports start here. */
export async function viewerFor(tx: Tx, userId: string, action: string): Promise<Viewer> {
  if (userId === NOBODY) return EVERYTHING;
  const r = await rightsOf(tx, userId);
  return viewerFrom(tx, userId, r?.roles ?? [], (r?.roles ?? []).filter((x) => allows(x.actions, action)));
}

const key = (r: Ref) => `${r.type} ${r.id}`, isId = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
/** What this person may do with each of these records. A record that is missing in the answer looks the same as one that doesn't exist. */
export async function reachOf(tx: Tx, v: Viewer, refs: readonly Ref[]): Promise<Map<string, Level>> {
  const out = new Map<string, Level>(), by = new Map<string, Set<string>>();
  for (const r of refs) by.set(r.type, (by.get(r.type) ?? new Set()).add(isId(r.id) ? r.id.toLowerCase() : r.id));
  for (const [type, set] of by) {
    const ids = [...set];
    if (type === 'person') {
      const as = await reachOf(tx, v, ids.flatMap((id) => [{ type: 'contact', id }, { type: 'lead', id }]));
      for (const id of ids) { const c = as.get(`contact ${id}`), l = as.get(`lead ${id}`); if (c ?? l) out.set(`person ${id}`, c === 'write' || l === 'write' ? 'write' : 'read'); }
      continue;
    }
    const table = tableOf(type), t = tables[table], col = t.key.length === 1 ? t.key[0]! : undefined;
    if (!isKnown(type)) continue;
    if (!col) {                                                                   // a row with several key columns, or the one row of the customer itself
      for (const id of ids) {
        const params: unknown[] = [], p = (x: unknown) => `$${params.push(x)}`, k = keyOf(t, id), at = t.key.length ? t.key.map((c) => `r."${c}" = ${p(k[c])}::${t.columns[c]}`).join(' and ') : `r.tenant_id = ${p(id)}::uuid`;
        const r = (await tx.query<{ w: boolean }>(`select ${clause(type, v, 'write', p)} as w from app."${table}" r where ${at} and ${clause(type, v, 'read', p)}`, params)).rows[0];
        if (r) out.set(`${type} ${id}`, r.w ? 'write' : 'read');
      }
      continue;
    }
    const isUuid = t.columns[col] === 'uuid', params: unknown[] = [isUuid ? ids.filter(isId) : ids], p = (x: unknown) => `$${params.push(x)}`;
    const own = isCustom(type) ? ` and r.object_type = ${p(type)}` : '', read = clause(type, v, 'read', p), write = clause(type, v, 'write', p);
    for (const r of (await tx.query<{ id: string; w: boolean }>(`select r."${col}"::text as id, ${write} as w from app."${table}" r where r."${col}" = any ($1::${isUuid ? 'uuid' : 'text'}[])${own} and ${read}`, params)).rows) out.set(`${type} ${r.id}`, r.w ? 'write' : 'read');
  }
  return out;
}

export const permissions: Permissions = {
  async mayDo(tx: Tx, userId: string, action: string, records: Touched[], actor?: Actor) {
    if (userId === NOBODY) {
      if (actor?.kind !== 'system') return new Refused('nobody is signed in', 'not_signed_in');
      if (LEAVES.has(action) && (await tx.query(`select 1 from app.tenant where status <> 'active'`)).rows.length) return new Refused('this customer is blocked, so nothing goes out', 'tenant_blocked');
      const there = records.length ? await reachOf(tx, EVERYTHING, records) : undefined, gone = records.find((r) => there && !there.has(key({ type: r.type, id: isId(r.id) ? r.id.toLowerCase() : r.id })));
      return gone ? new Refused(`there is no such ${nameOf(gone.type)}`, 'not_found') : null;
    }
    const r = await rightsOf(tx, userId);
    if (!r) return new Refused('there is no such person here', 'not_allowed', { rule: 'unknown person' });
    if (r.person !== 'active') return new Refused('this person was switched off', 'not_allowed', { rule: 'switched off' });
    if (r.tenant !== 'active' && !STILL.has(action)) return new Refused(r.tenant === 'closing' ? 'this customer is closing' : 'this customer is blocked', 'tenant_blocked');
    if (actor?.may && !allows(actor.may, action)) return new Refused(`this key doesn't allow ${action}`, 'not_allowed', { rule: 'key' });
    if (actor?.kind === 'agent') {
      const a = (await tx.query<{ actions: string[] }>('select r.actions from app.agent a join app.role r on r.id = a.role_id where a.id = $1', [actor.id])).rows[0];
      if (!a || !allows(a.actions, action)) return new Refused(`the role of this agent doesn't allow ${action}`, 'not_allowed', { rule: 'role of the agent' });
    }
    const counted = r.roles.filter((x) => allows(x.actions, action));
    if (!counted.length) return new Refused(`this person's role doesn't allow ${action}`, 'not_allowed', { rule: 'role' });
    if (!records.length) return null;
    const got = await reachOf(tx, await viewerFrom(tx, userId, r.roles, counted), records);
    for (const rec of records) {
      const level = got.get(key({ type: rec.type, id: isId(rec.id) ? rec.id.toLowerCase() : rec.id }));
      // A record that is hidden and one that doesn't exist get the same words.
      if (!level) return new Refused(`there is no such ${nameOf(rec.type)}, or this person can't reach this record`, 'not_found');
      if ((rec.need ?? 'write') === 'write' && level === 'read') return new Refused(`this person may read this ${nameOf(rec.type)}, but not change it`, 'not_allowed', { rule: 'read only' });
    }
    return null;
  },
  async hidden(tx: Tx, userId: string, records: Ref[]) { return userId === NOBODY ? () => false : hiderFor(tx, userId, records); },
};
const plainField = (type: string, field: string): string => { const f = field.startsWith('custom.') ? field.slice(7) : field; return KINDS[type]?.fields.find((x) => columnsOf(x).includes(f))?.name ?? f; };
/** The fields that all roles of this person hide, such as deal.margin. */
export async function neverSees(tx: Tx, userId: string): Promise<{ never: Set<string>; roles: string[] }> {
  if (userId === NOBODY) return { never: new Set(), roles: [] };
  const roles = (await tx.query<{ id: string; hidden: string[] }>('select r.id, r.hidden_fields as hidden from app.role r join app.user_role ur on ur.role_id = r.id where ur.user_id = $1', [userId])).rows;
  return { never: new Set(roles[0]?.hidden.filter((f) => roles.every((r) => r.hidden.includes(f))) ?? []), roles: roles.map((r) => r.id) };
}
/** Which fields this person may not see: those that all of their roles hide, and those with a label that is meant for others. */
export async function hiderFor(tx: Tx, userId: string, records: readonly Ref[]): Promise<(record: Ref, field: string) => boolean> {
  const { never, roles } = await neverSees(tx, userId), ids = [...new Set(records.map((r) => r.id).filter(isId))];
  const labels = !ids.length || userId === NOBODY ? [] : (await tx.query<{ k: string; field: string }>(
    `select v.record_type || ' ' || v.record_id as k, v.field from app.value_label v join app.label l on l.name = v.label where v.record_id = any ($1::uuid[]) and not l.roles && $2::uuid[]`, [ids, roles])).rows;
  const locked = new Map<string, Set<string>>(), kinds = [...new Set(records.map((r) => r.type))];
  for (const l of labels) locked.set(l.k, (locked.get(l.k) ?? new Set()).add(l.field));
  // A field that an admin removed keeps its values for the undo, and nobody sees them any more.
  const gone = new Set(!kinds.length ? [] : (await tx.query<{ f: string }>(`select object_type || '.' || name as f from app.field_def where object_type = any ($1::text[]) and deleted_at is not null`, [kinds])).rows.map((r) => r.f));
  return (record, field) => {
    const f = plainField(record.type, field), on = locked.get(key(record));
    if (['id', 'version', 'created', 'deleted'].includes(f)) return false;
    return gone.has(`${record.type}.${f}`) || never.has(`${record.type}.${f}`) || never.has(`${record.type}.*`) || Boolean(on && (on.has(f) || on.has('*')));
  };
}
/** Takes hidden fields out of a record that is about to be shown. */
export const strip = (hide: (record: Ref, field: string) => boolean, ref: Ref, record: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(record).filter(([f]) => !hide(ref, f)));
export type { Level };
