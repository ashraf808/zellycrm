// The permission service. It answers two questions with the same rules: may this person do this to this record, and which records may this person see.
// SPEC.md 6.1. The second question is a filter inside the query: src/access/lists.ts.
import { NOBODY, Refused, type Actor, type Permissions, type Ref, type Touched, type Tx } from '../core/action.ts';
import { KINDS, columnsOf } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { tables } from '../core/tables.ts';
import type { Viewer } from './lists.ts';

export interface RoleRights { id: string; actions: string[]; reach: 'own' | 'team' | 'managed' | 'all'; hidden: string[] }
export interface Rights { person: 'active' | 'deactivated'; tenant: 'active' | 'suspended' | 'closing'; roles: RoleRights[] }
/** A role names actions one by one, or all of a kind: "deal.*" and "*". */
export const allows = (list: readonly string[], action: string): boolean => list.includes(action) || list.includes('*') || list.includes(`${action.split('.')[0]}.*`);

/** What a blocked customer can still do: take its data away. */
const STILL = new Set(['tenant.export_all', 'job.get', 'file.get_link', 'usage.get', 'tenant.suspend', 'session.end']);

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
  const mine = groups.filter((g) => g.why !== 'below').map((g) => g.group_id);
  return { self: userId, owners: [...owners], groups: [...new Set([...owners, ...mine, ...all.map((r) => r.id)])], roles: all.map((r) => r.id), seesAll: reach.has('all') };
}
/** Who sees what when this action runs for this person. Lists, searches, reports and exports start here. */
export async function viewerFor(tx: Tx, userId: string, action: string): Promise<Viewer> {
  if (userId === NOBODY) return { self: userId, owners: [], groups: [], roles: [], seesAll: true };
  const r = await rightsOf(tx, userId);
  return viewerFrom(tx, userId, r?.roles ?? [], (r?.roles ?? []).filter((x) => allows(x.actions, action)));
}

export type Level = 'read' | 'write';
const key = (r: Ref) => `${r.type} ${r.id}`;
const better = (a: Level | undefined, b: Level | undefined): Level | undefined => (a === 'write' || b === 'write' ? 'write' : a ?? b);
/** Kinds whose reach comes from the record that they belong to. */
const PARENT: Readonly<Record<string, readonly [column: string, type: string]>> = { quote: ['deal_id', 'deal'], contract: ['account_id', 'account'], signature: ['quote_id', 'quote'], renewal: ['contract_id', 'contract'], quote_version: ['quote_id', 'quote'] };
/** Kinds that somebody keeps for themselves and may share. */
const SHARED = new Set(['report', 'saved_view', 'dashboard']);
const PRIVATE: Readonly<Record<string, string>> = { what_if: 'owner_id', conversation: 'user_id', notice: 'user_id', agent_run: 'for_user_id', job: 'for_user_id' };
const OWNED = new Set(['account', 'contact', 'lead', 'deal', 'support_case']);

/** What this person may do with each of these records. A record that is missing in the answer looks the same as one that doesn't exist. */
export async function reachOf(tx: Tx, v: Viewer, refs: readonly Ref[], depth = 0): Promise<Map<string, Level>> {
  const out = new Map<string, Level>(), by = new Map<string, Set<string>>();
  for (const r of refs) if (/^[0-9a-f-]{36}$/i.test(r.id)) by.set(r.type, (by.get(r.type) ?? new Set()).add(r.id));
  for (const [type, set] of by) {
    const ids = [...set], table = tableOf(type);
    if (type === 'person') {
      const as = await reachOf(tx, v, ids.flatMap((id) => [{ type: 'contact', id }, { type: 'lead', id }]), depth);
      for (const id of ids) { const l = better(as.get(`contact ${id}`), as.get(`lead ${id}`)); if (l) out.set(`person ${id}`, l); }
    } else if (OWNED.has(type) || isCustom(type)) {
      const rows = (await tx.query<{ id: string; mine: boolean; given: string | null }>(
        `select r.id, $2::boolean or coalesce(r.owner_id = any ($3::uuid[]), false) as mine, (select max(a.access) from app.record_access a where a.record_type = $4 and a.record_id = r.id and a.group_id = any ($5::uuid[])) as given from app."${table}" r where r.id = any ($1::uuid[])${isCustom(type) ? ' and r.object_type = $4' : ''}`, [ids, v.seesAll, v.owners, type, v.groups])).rows;
      for (const r of rows) { const l: Level | undefined = r.mine ? 'write' : (r.given as Level | null) ?? undefined; if (l) out.set(`${type} ${r.id}`, l); }
    } else if (PARENT[type]) {
      const [col, parent] = PARENT[type]!, idCol = tables[table].key.includes('id') ? 'id' : tables[table].key[0]!;
      const rows = (await tx.query<{ id: string; up: string }>(`select "${idCol}" as id, "${col}" as up from app."${table}" where "${idCol}" = any ($1::uuid[])`, [ids])).rows, up = await reachOf(tx, v, rows.map((r) => ({ type: parent, id: r.up })), depth + 1);
      for (const r of rows) { const l = up.get(`${parent} ${r.up}`); if (l) out.set(`${type} ${r.id}`, l); }
    } else if (SHARED.has(type)) {
      for (const r of (await tx.query<{ id: string; mine: boolean; given: boolean }>(`select id, $2::boolean or owner_id = $3 as mine, shared_with && $4::uuid[] as given from app."${table}" where id = any ($1::uuid[])`, [ids, v.seesAll, v.self ?? null, v.groups])).rows) if (r.mine || r.given) out.set(`${type} ${r.id}`, r.mine ? 'write' : 'read');
    } else if (PRIVATE[type]) {
      for (const r of (await tx.query<{ id: string }>(`select id from app."${table}" where id = any ($1::uuid[]) and "${PRIVATE[type]}" = $2`, [ids, v.self ?? null])).rows) out.set(`${type} ${r.id}`, 'write');
    } else if (type === 'activity' || type === 'file' || type === 'chat') {
      await linked(tx, v, type, ids, out, depth);
    } else if (tables[table].key.length === 1) {
      // Settings belong to the whole customer. The role decides, and here only counts whether the row exists.
      const col = tables[table].key[0]!;
      for (const r of (await tx.query<{ id: string }>(`select "${col}"::text as id from app."${table}" where "${col}"::text = any ($1::text[])`, [ids])).rows) out.set(`${type} ${r.id}`, 'write');
    } else for (const id of ids) out.set(`${type} ${id}`, 'write');
  }
  return out;
}
/** An entry on the timeline, a file or a chat: its owner, or whoever reaches a record that it belongs to. A private entry is only for its owner. */
async function linked(tx: Tx, v: Viewer, type: 'activity' | 'file' | 'chat', ids: string[], out: Map<string, Level>, depth: number): Promise<void> {
  const rows = type === 'activity' ? (await tx.query<{ id: string; owner: string | null; is_private: boolean }>('select id, owner_id as owner, is_private from app.activity where id = any ($1::uuid[])', [ids])).rows
    : type === 'chat' ? (await tx.query<{ id: string; owner: string | null; is_private: boolean }>('select id, owner_id as owner, false as is_private from app.chat where id = any ($1::uuid[])', [ids])).rows
      : (await tx.query<{ id: string; owner: string | null; is_private: boolean }>('select id, made_by as owner, false as is_private from app.file where id = any ($1::uuid[]) and deleted_at is null', [ids])).rows;
  const links = depth > 3 ? [] : type === 'activity' ? (await tx.query<{ id: string; type: string; to: string }>('select activity_id as id, record_type as type, record_id as "to" from app.activity_link where activity_id = any ($1::uuid[])', [ids])).rows
    : type === 'chat' ? (await tx.query<{ id: string; type: string; to: string }>(`select id, 'contact' as type, contact_id as "to" from app.chat where id = any ($1::uuid[]) and contact_id is not null`, [ids])).rows
      : (await tx.query<{ id: string; type: string; to: string }>('select file_id as id, record_type as type, record_id as "to" from app.file_link where file_id = any ($1::uuid[])', [ids])).rows;
  const up = await reachOf(tx, v, links.map((l) => ({ type: l.type, id: l.to })), depth + 1);
  for (const r of rows) {
    const mine = r.owner !== null && (r.is_private ? r.owner === v.self : v.owners.includes(r.owner));
    let level: Level | undefined = mine || (v.seesAll && !r.is_private) || (type === 'chat' && r.owner === null) ? 'write' : undefined;
    if (!r.is_private) for (const l of links) if (l.id === r.id) level = better(level, up.get(`${l.type} ${l.to}`));
    if (level) out.set(`${type} ${r.id}`, level);
  }
}

export const permissions: Permissions = {
  async mayDo(tx: Tx, userId: string, action: string, records: Touched[], actor?: Actor) {
    if (userId === NOBODY) return actor?.kind === 'system' ? null : new Refused('nobody is signed in', 'not_signed_in');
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
      const level = got.get(key(rec));
      // A record that is hidden and one that doesn't exist get the same words.
      if (!level) return new Refused(`there is no such ${nameOf(rec.type)}, or this person can't reach this record`, 'not_found');
      if ((rec.need ?? 'write') === 'write' && level === 'read') return new Refused(`this person may read this ${nameOf(rec.type)}, but not change it`, 'not_allowed', { rule: 'read only' });
    }
    return null;
  },
  async hidden(tx: Tx, userId: string, records: Ref[]) {
    if (userId === NOBODY) return () => false;
    return hiderFor(tx, userId, records);
  },
};
const plainField = (type: string, field: string): string => { const f = field.startsWith('custom.') ? field.slice(7) : field; return KINDS[type]?.fields.find((x) => columnsOf(x).includes(f))?.name ?? f; };
/** Which fields this person may not see: those that all of their roles hide, and those with a label that is meant for others. */
export async function hiderFor(tx: Tx, userId: string, records: readonly Ref[]): Promise<(record: Ref, field: string) => boolean> {
  const roles = (await tx.query<{ id: string; hidden: string[] }>('select r.id, r.hidden_fields as hidden from app.role r join app.user_role ur on ur.role_id = r.id where ur.user_id = $1', [userId])).rows;
  const never = new Set(roles[0]?.hidden.filter((f) => roles.every((r) => r.hidden.includes(f))) ?? []), ids = [...new Set(records.map((r) => r.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  const labels = !ids.length ? [] : (await tx.query<{ k: string; field: string }>(
    `select v.record_type || ' ' || v.record_id as k, v.field from app.value_label v join app.label l on l.name = v.label where v.record_id = any ($1::uuid[]) and not l.roles && $2::uuid[]`, [ids, roles.map((r) => r.id)])).rows;
  const locked = new Map<string, Set<string>>();
  for (const l of labels) locked.set(l.k, (locked.get(l.k) ?? new Set()).add(l.field));
  return (record, field) => {
    const f = plainField(record.type, field), on = locked.get(key(record));
    if (['id', 'version', 'created', 'deleted'].includes(f)) return false;
    return never.has(`${record.type}.${f}`) || never.has(`${record.type}.*`) || Boolean(on && (on.has(f) || on.has('*')));
  };
}
/** Takes hidden fields out of a record that is about to be shown. */
export const strip = (hide: (record: Ref, field: string) => boolean, ref: Ref, record: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(record).filter(([f]) => !hide(ref, f)));
