// What uses which field. Automations, reports, views, forms and rules write it down here, so nobody deletes a field that something still needs.
import { broken } from '../core/action.ts';
import { fieldsOf as named, type MaybeFilter } from '../core/filter.ts';
import type { Work } from '../core/work.ts';
import { fieldsOf, formulaOf } from './fields.ts';

export interface User { kind: string; id: string; name: string }
const NOTHING = '00000000-0000-0000-0000-000000000000';
/** Remembers which of the customer's own fields this automation, report or view needs. What it needed before and doesn't need any more is taken out. */
export async function useFields(w: Work, by: User, type: string, names: Iterable<string>): Promise<void> {
  const defs = await fieldsOf(w.tx, type), want = new Set([...names].map((n) => n.replace(/\.(amount|currency)$/, '')).filter((n) => defs.get(n)?.custom).map((n) => `${type}.${n}`));
  const have = await w.rows<{ used_id: string }>(`select used_id from app.used_by where used_kind = 'field' and by_kind = $1 and by_id = $2 and used_id like $3`, [by.kind, by.id, `${type.replace(/_/g, '\\_')}.%`]);
  for (const h of have) if (!want.has(h.used_id)) await w.remove('used_by', { used_kind: 'field', used_id: h.used_id, by_kind: by.kind, by_id: by.id }, { quiet: true });
  for (const id of want) if (!have.some((h) => h.used_id === id)) await w.add('used_by', { used_kind: 'field', used_id: id, by_kind: by.kind, by_id: by.id, by_name: by.name }, { quiet: true });
}
/** The automation, report or view is gone, so it needs nothing any more. */
export async function forgetUses(w: Work, by: { kind: string; id: string }): Promise<void> {
  for (const h of await w.rows<{ used_kind: string; used_id: string }>('select used_kind, used_id from app.used_by where by_kind = $1 and by_id = $2', [by.kind, by.id])) await w.remove('used_by', { used_kind: h.used_kind, used_id: h.used_id, by_kind: by.kind, by_id: by.id }, { quiet: true });
}
/** Everything that would break without this field, in words. */
export async function usersOf(w: Work, type: string, field: string): Promise<string[]> {
  const out = (await w.rows<{ by_kind: string; by_name: string }>(`select by_kind, by_name from app.used_by where used_kind = 'field' and used_id = $1 order by by_kind, by_name`, [`${type}.${field}`])).map((r) => `${r.by_kind} "${r.by_name}"`);
  for (const r of await w.rows<{ name: string; f: MaybeFilter }>('select name, must_be_true as f from app.validation_rule where object_type = $1', [type])) if (named(r.f).includes(field)) out.push(`rule "${r.name}"`);
  for (const r of await w.rows<{ name: string; f: MaybeFilter }>('select name, when_true as f from app.sharing_rule where record_type = $1', [type])) if (named(r.f).includes(field)) out.push(`sharing rule "${r.name}"`);
  for (const d of (await fieldsOf(w.tx, type)).values()) if (d.kind === 'formula' && formulaOf(d).fields.some((n) => n === field || n.startsWith(`${field}.`))) out.push(`formula "${d.label}"`);
  for (const r of await w.rows<{ label: string; settings: Record<string, any> }>(`select label, settings from app.field_def where kind = 'roll-up' and deleted_at is null and settings ->> 'of' = $1`, [type])) if (r.settings.via === field || r.settings.field === field || named(r.settings.when as MaybeFilter).includes(field)) out.push(`roll-up "${r.label}"`);
  return out;
}
export async function nothingUses(w: Work, type: string, field: string, label: string): Promise<void> {
  const users = await usersOf(w, type, field);
  if (users.length) throw broken(`${label} is still used by ${users.length === 1 ? users[0]! : `${users.slice(0, -1).join(', ')} and ${users.at(-1)!}`}. Take it out there first`, [{ field, why: `used by ${users.length}` }]);
}
export { NOTHING };
