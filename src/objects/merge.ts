// Two records become one. Everything that hangs on the second one moves over, its values fill the gaps, and it stays in the recycle bin.
// Which tables point at a record comes from the database itself (src/core/tables.ts), so a table that is added later is moved as well.
import { broken, wrong } from '../core/action.ts';
import { present } from '../core/kinds.ts';
import { nameOf, tableOf } from '../core/names.ts';
import { tables, type TableName } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { fieldsOf } from './fields.ts';
import { changeRecord } from './save.ts';

/** Tables whose rows stay where they are: proof, things that are worked out again, and links to other systems. The sync follows app.record_redirect instead. */
const STAYS: ReadonlySet<string> = new Set(['audit_entry', 'field_change', 'record_access', 'record_score', 'search_entry', 'record_redirect', 'crm_link', 'sync_change', 'job', 'automation_run', 'account_territory', 'territory_move', 'account_without', 'play_result', 'privacy_request', 'legal_hold', 'forgotten_person', 'person_key', 'outbound', 'value_source', 'deal_total', 'case_total', 'activity_total', 'pipeline_snapshot']);
const has = (t: TableName, ...columns: string[]) => columns.every((c) => c in tables[t].columns);
/** Everything that points at one record points at another one from now on. without names links that the caller looks after itself. */
export async function moveLinks(w: Work, type: string, from: string, to: string, without: ReadonlySet<string> = new Set()): Promise<void> {
  const table = tableOf(type);
  for (const [name, t] of Object.entries(tables) as [TableName, (typeof tables)[TableName]][]) {
    if (STAYS.has(name) || without.has(name)) continue;
    for (const [column, target] of Object.entries(t.links ?? {})) if (target === table && !(name === table && t.key.includes(column))) await w.moveAll(name, column, from, to, name === table ? { sql: 'r.id <> $1', params: [to] } : undefined);
    if (has(name, 'record_type', 'record_id')) await w.moveAll(name, 'record_id', from, to, { sql: 'r.record_type = $1', params: [type] });
    if (has(name, 'about_type', 'about_id')) await w.moveAll(name, 'about_id', from, to, { sql: 'r.about_type = $1', params: [type] });
    if ((type === 'contact' || type === 'lead') && has(name, 'person_id')) await w.moveAll(name, 'person_id', from, to, has(name, 'person_type') ? { sql: 'r.person_type = $1', params: [type] } : undefined);
  }
  for (const [side, kind] of [['from_id', 'from_type'], ['to_id', 'to_type']] as const) await w.moveAll('link', side, from, to, { sql: `exists (select 1 from app.link_type t where t.name = r.link_type and t.${kind} = $1)`, params: [type] });
  await w.moveAll('record_redirect', 'new_id', from, to, { sql: 'r.record_type = $1', params: [type] });
}

export async function merge(w: Work, type: string, keepId: string, otherId: string, chosen: Record<string, unknown> = {}): Promise<void> {
  if (keepId === otherId) throw wrong('otherId', 'a record can\'t be merged with itself');
  const table = tableOf(type), as = type === table ? {} : { as: type }, [first, second] = [keepId, otherId].sort();
  await w.take(table, first!, as); await w.take(table, second!, as);                                       // always in the same order, so two merges never wait for each other
  // The rule for duplicates says which value wins, and what the person chose wins over the rule.
  const values = { ...(await w.ask('record.merge', { type, id: keepId }, { type, id: otherId })), ...chosen };
  const defs = await fieldsOf(w.tx, type), keepRow = (await w.look(table, keepId))! as Record<string, unknown>, otherRow = (await w.look(table, otherId))! as Record<string, unknown>;
  if (type !== table && (keepRow.object_type !== type || otherRow.object_type !== type)) throw broken('both records have to be of the same kind');
  const keep = present(type, keepRow), other = present(type, otherRow), empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

  // 1. Values that may exist only once have to be free before the other record can take them over.
  for (const u of await w.rows<{ field_id: string; value: string }>('select field_id, value from app.unique_value where record_id = $1', [otherId])) await w.remove('unique_value', u, { quiet: true });
  // 2. A company can't belong to itself, so the two are taken apart first.
  for (const d of defs.values()) if (d.kind === 'link' && d.to === type && !d.custom && keep[d.name] === otherId) await w.set(table, keepId, { [d.name]: other[d.name] === keepId ? null : other[d.name] ?? null } as never, as);

  // 3. Everything that points at the other record.
  await moveLinks(w, type, otherId, keepId);
  // 4. The customer's own fields that point at it.
  for (const f of await w.rows<{ object_type: string; name: string }>(`select object_type, name from app.field_def where kind = 'link' and settings ->> 'to' = $1 and not coalesce((settings ->> 'standard')::boolean, false)`, [type])) {
    const t = tableOf(f.object_type), own = f.object_type === t, found = await w.rows<{ id: string }>(`select id from app."${t}" where custom ->> $1 = $2 and id::text <> $2${own ? '' : ' and object_type = $3'} for update`, own ? [f.name, otherId] : [f.name, otherId, f.object_type]);
    for (const r of found) await w.set(t, r.id, { custom: { [f.name]: keepId } } as never, { into: 'custom', quiet: true, gone: true, ...(own ? {} : { as: f.object_type }) });
  }

  // 5. The colleague who owned the other record keeps access.
  if (typeof otherRow.owner_id === 'string' && otherRow.owner_id !== keepRow.owner_id && await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [otherRow.owner_id])) {
    const key = { record_type: type, record_id: keepId, user_id: otherRow.owner_id }, have = await w.look('record_share', key);
    if (!have) await w.add('record_share', { ...key, access: 'write' }); else if (have.access !== 'write') await w.set('record_share', key, { access: 'write' });
  }
  // 6. The chosen values, and the other record's values where this one has none.
  const change: Record<string, unknown> = {}, lost: Record<string, unknown> = {};
  for (const d of defs.values()) if (!d.fixed && d.name !== 'owner_id' && !(d.name in values) && !empty(other[d.name])) { if (empty(keep[d.name])) { if (other[d.name] !== keepId) change[d.name] = other[d.name]; } else if (JSON.stringify(keep[d.name]) !== JSON.stringify(other[d.name])) lost[d.name] = other[d.name]; }
  await w.remove(table, otherId, as);
  if (Object.keys({ ...change, ...values }).length) await changeRecord(w, type, keepId, { ...change, ...values }, { lenient: true });
  await w.add('record_redirect', { record_type: type, old_id: otherId, new_id: keepId, undo: { run: w.around.runId, notKept: lost } }, { quiet: true });
}
/** The words for a merge that can't be put together. */
export const cantMerge = (type: string): string => `a ${nameOf(type)} can't be merged`;
export const CAN_MERGE: ReadonlySet<string> = new Set(['account', 'contact', 'lead']);
