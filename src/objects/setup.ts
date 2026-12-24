// What a new customer starts with: every standard kind of record with its fields and its form. An admin changes labels, adds fields and builds forms on top.
import { KINDS } from '../core/kinds.ts';
import type { Start } from '../core/runtime.ts';
import { takesFields } from '../core/kinds.ts';
import type { Work } from '../core/work.ts';

/** How the numbers of quotes and contracts look: letters, the year, and a number that counts up. */
export const NUMBER_FORMATS: Readonly<Record<string, string>> = { quote: 'Q-{year}-{0000}', contract: 'C-{year}-{0000}' };
export async function setUpObjects(w: Work, start: Start): Promise<void> {
  const kinds = Object.entries(KINDS).map(([name, k]) => ({ name, label: k.label, label_many: k.many, number_format: NUMBER_FORMATS[name] ?? null }));
  const fields = Object.entries(KINDS).flatMap(([type, k]) => k.fields.map((f, i) => ({ object_type: type, name: f.name, label: f.label, kind: f.kind, settings: { standard: true, ...(f.to ? { to: f.to } : {}), ...(f.choices ? { choices: f.choices } : {}), ...(f.fixed ? { fixed: true } : {}) }, is_needed: Boolean(f.needed), keeps_history: f.kind !== 'long text', personal: Boolean(f.personal), place: (i + 1) * 10 })));
  const forms = Object.entries(KINDS).map(([type, k]) => ({ object_type: type, name: k.label, sections: [{ title: 'Details', fields: k.fields.filter((f) => !f.fixed).map((f) => f.name) }, ...(k.fields.some((f) => f.fixed) ? [{ title: 'Set by the product', fields: k.fields.filter((f) => f.fixed).map((f) => f.name) }] : [])] }));
  await w.tx.query(`insert into app.object_type (tenant_id, name, label, label_many, is_standard, number_format, made_by) select app.tenant(), x.name, x.label, x.label_many, true, x.number_format, $2 from jsonb_to_recordset($1::jsonb) as x (name text, label text, label_many text, number_format text)`, [JSON.stringify(kinds), start.adminId]);
  await w.tx.query(`insert into app.field_def (tenant_id, object_type, name, label, kind, settings, is_needed, keeps_history, holds_personal_data, place) select app.tenant(), x.object_type, x.name, x.label, x.kind, x.settings, x.is_needed, x.keeps_history, x.personal, x.place from jsonb_to_recordset($1::jsonb) as x (object_type text, name text, label text, kind text, settings jsonb, is_needed boolean, keeps_history boolean, personal boolean, place integer)`, [JSON.stringify(fields)]);
  await w.tx.query(`insert into app.layout (tenant_id, object_type, name, sections) select app.tenant(), x.object_type, x.name, x.sections from jsonb_to_recordset($1::jsonb) as x (object_type text, name text, sections jsonb)`, [JSON.stringify(forms)]);
}
/** The kinds that an admin can add fields to. */
export const EXTENDABLE: readonly string[] = Object.keys(KINDS).filter(takesFields);
