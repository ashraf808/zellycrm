// Checks many records against the rules of the customer with one question for each rule.
import type { Tx } from '../core/action.ts';
import type { MaybeFilter } from '../core/filter.ts';
import { tableOf } from '../core/names.ts';
import { dense, extraFields, where } from '../core/where.ts';

/** The records that break a rule, with the words that the admin wrote for it. */
export async function rowsWithRules(tx: Tx, type: string, ids: readonly string[], now: Date): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  const rules = (await tx.query<{ message: string; f: MaybeFilter }>('select message, must_be_true as f from app.validation_rule where object_type = $1 and is_on order by name', [type])).rows;
  if (!rules.length) return out;
  const extra = await extraFields(tx, type);
  for (const r of rules) {
    const params: unknown[] = [ids], cond = where(type, r.f, extra, params, now);
    for (const x of (await tx.query<{ id: string }>(...dense(`select r.id from app."${tableOf(type)}" r where r.id = any ($1::uuid[]) and (${cond}) is not true`, params))).rows) out.set(x.id, [...(out.get(x.id) ?? []), r.message]);
  }
  return out;
}
