// What an admin builds without a software release: kinds of record, fields, forms, rules, kinds of link and labels. No change to the database is needed for any of it.
import { z } from 'zod';
import { broken, notFound, wrong } from '../core/action.ts';
import { action, When } from '../core/define.ts';
import type { MaybeFilter } from '../core/filter.ts';
import { KINDS, type FieldKind } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { NOW, tables } from '../core/tables.ts';
import { sound } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { CUSTOM_BASE, fieldsOf, soundSettings } from './fields.ts';
import { EXTENDABLE } from './setup.ts';
import { nothingUses, useFields } from './uses.ts';

const FIELD_KINDS: readonly FieldKind[] = ['text', 'long text', 'number', 'money', 'date', 'time', 'yes or no', 'choice', 'choices', 'link', 'email', 'phone', 'web address', 'formula', 'roll-up'];
const PLAIN = /^[a-z][a-z0-9_]{1,40}$/, MOST_FIELDS = 500, MOST_KINDS = 200;
/** What the rows of an input look like. The checks themselves stand in addField() and soundSections(), because they need the other fields. */
const Settings = z.object({
  choices: z.array(z.string()).optional(), to: z.string().meta({ is: 'kind' }).optional(), formula: z.string().optional(), gives: z.enum(['number', 'text', 'date', 'yes or no']).optional(), of: z.string().meta({ is: 'kind' }).optional(), via: z.string().optional(),
  how: z.enum(['sum', 'count', 'min', 'max', 'average']).optional(), field: z.string().optional(), when: When.optional(), min: z.number().optional(), max: z.number().optional(), unique: z.boolean().optional(),
});
const FieldIn = z.object({ name: z.string(), label: z.string(), kind: z.enum(FIELD_KINDS as [FieldKind, ...FieldKind[]]), settings: Settings.optional(), isNeeded: z.boolean().optional(), canFilter: z.boolean().optional(), holdsPersonalData: z.boolean() });
const Sections = z.array(z.object({ title: z.string(), fields: z.array(z.string()).meta({ is: 'fields' }), showWhen: When.optional() })).min(1);
/** Names that already mean something on every record. */
const TAKEN = new Set(['id', 'version', 'created', 'deleted', 'custom', 'record', 'object_type', 'tenant_id', 'owner', 'last_activity_at', 'created_at', 'changed_at', 'deleted_at', 'created_by', 'changed_by']);
/** Words that people use for a standard kind, so a new kind can't take them. */
const WORDS = new Set(['any', 'case', 'company', 'person', 'task', 'entry', 'user', 'colleague', 'view', 'field', 'object', 'system', 'people', 'record', 'records']);

async function known(w: Work, type: string): Promise<void> {
  if (!(await w.look('object_type', { name: type }))) throw wrong('type', `there is no kind of record called ${type.slice(0, 60)}`);
  if (!isCustom(type) && !EXTENDABLE.includes(type)) throw wrong('type', `a ${nameOf(type)} can't have more fields`);
}
interface NewField { name?: unknown; label?: unknown; kind?: unknown; settings?: unknown; isNeeded?: unknown; canFilter?: unknown; holdsPersonalData?: unknown }
async function addField(w: Work, type: string, f: NewField, place: number): Promise<string> {
  const name = String(f.name ?? '').trim(), label = String(f.label ?? '').trim(), kind = String(f.kind ?? '') as FieldKind, settings = { ...(typeof f.settings === 'object' && f.settings !== null && !Array.isArray(f.settings) ? f.settings as Record<string, any> : {}) };
  if (!PLAIN.test(name)) throw wrong('name', `"${name.slice(0, 50)}" needs small letters, digits and _ only, and begins with a letter`);
  if (TAKEN.has(name) || name in tables[tableOf(type)].columns || KINDS[type]?.fields.some((x) => x.name === name || x.name === `${name}_id`)) throw wrong('name', `${name} is there on every ${nameOf(type)} already`);
  if (!label) throw wrong('label', 'needs the words that people see');
  if (!FIELD_KINDS.includes(kind)) throw wrong('kind', `choose one of ${FIELD_KINDS.join(', ')}`);
  const old = await w.row<{ gone: boolean }>('select deleted_at is not null as gone from app.field_def where object_type = $1 and name = $2', [type, name]);
  if (old) throw wrong('name', old.gone ? `there was a field called ${name}, and its values are kept. Undo its removal, or choose another name` : `there is a field called ${name} already`);
  delete settings.standard; delete settings.indexed;
  const defs = await fieldsOf(w.tx, type);
  if (defs.size >= MOST_FIELDS) throw broken(`a kind of record has at most ${MOST_FIELDS} fields`);
  soundSettings(kind, settings, defs, name);
  if (kind === 'link' && !(await w.look('object_type', { name: String(settings.to) })) && settings.to !== 'app_user') throw wrong('settings.to', `there is no kind of record called ${String(settings.to).slice(0, 60)}`);
  if (kind === 'roll-up') await soundRollUp(w, type, settings);
  const worked = kind === 'formula' || kind === 'roll-up', filterable = f.canFilter === true;
  if (filterable && (kind === 'long text' || kind === 'choices')) throw wrong('canFilter', `a field of the kind "${kind}" can't have an index`);
  if (settings.unique === true && !['text', 'number', 'email', 'phone', 'web address'].includes(kind)) throw wrong('settings.unique', `a field of the kind "${kind}" can't be unique`);
  const unique = settings.unique === true; delete settings.unique;
  // A new field is empty everywhere, so its index is complete from the start. A formula and a roll-up get their values from a job first.
  return w.add('field_def', { object_type: type, name, label, kind, settings: { ...settings, ...(filterable && !worked ? { indexed: true } : {}) }, is_needed: f.isNeeded === true && !worked, is_unique: unique, can_filter: filterable, keeps_history: kind !== 'long text' && !worked, holds_personal_data: f.holdsPersonalData !== false, place });
}
async function soundRollUp(w: Work, type: string, s: Record<string, any>): Promise<void> {
  const of = String(s.of);
  if (!(await w.look('object_type', { name: of }))) throw wrong('settings.of', `there is no kind of record called ${of.slice(0, 60)}`);
  const child = await fieldsOf(w.tx, of), via = child.get(String(s.via));
  if (via?.kind !== 'link' || via.to !== type) throw wrong('settings.via', `needs the field of a ${nameOf(of)} that points at a ${nameOf(type)}`);
  if (s.how !== 'count') { const f = child.get(String(s.field)); if (!f || !['number', 'money', 'formula', 'roll-up', ...(s.how === 'min' || s.how === 'max' ? ['date', 'time'] : [])].includes(f.kind)) throw wrong('settings.field', `${String(s.field)} can't be added up`); if (of === type && s.field === s.name) throw wrong('settings.field', 'a roll-up can\'t need itself'); }
  await sound(w.tx, of, s.when as MaybeFilter);
}
const needs = (f: { kind: string; settings: Record<string, any> }): { type: string; fields: string[] } | undefined => (f.kind === 'roll-up' ? { type: String(f.settings.of), fields: [String(f.settings.via), ...(f.settings.field ? [String(f.settings.field)] : [])] } : undefined);

export const createObject = action('object.create', {
  shapes: { fields: z.array(FieldIn).max(50) },
  description: 'Adds a kind of record of the customer\'s own, such as project or vehicle, with its fields, a form and a list. Every record of it has a name and an owner by itself. No software release is needed.',
  touches: () => [],
  async run(w, i) {
    const name = i.name.trim();
    if (!PLAIN.test(name) || name.length < 2) throw wrong('name', 'needs small letters, digits and _ only, and begins with a letter');
    if (!isCustom(name) || WORDS.has(name) || name in KINDS) throw wrong('name', `${name} means something else here already`);
    if (await w.look('object_type', { name })) throw wrong('name', `there is a kind of record called ${name} already`);
    if ((await w.row<{ n: number }>('select count(*)::int as n from app.object_type where not is_standard'))!.n >= MOST_KINDS) throw broken(`a customer has at most ${MOST_KINDS} kinds of record of their own`);
    await w.add('object_type', { name, label: i.label.trim(), label_many: i.labelMany.trim(), made_by: w.by });
    let place = 0;
    for (const f of CUSTOM_BASE) await w.add('field_def', { object_type: name, name: f.name, label: f.label, kind: f.kind, settings: { standard: true, ...(f.to ? { to: f.to } : {}) }, is_needed: Boolean(f.needed), keeps_history: true, holds_personal_data: false, place: (place += 10) }, { quiet: true });
    const fields = i.fields ?? [];
    for (const f of fields) await addField(w, name, f, (place += 10));
    await w.add('layout', { object_type: name, name: i.label.trim(), sections: [{ title: 'Details', fields: ['name', ...fields.map((f) => String(f.name)), 'owner_id'] }] }, { quiet: true });
    return { type: 'object_type', id: name };
  },
  differences: false,
});
export const updateObject = action('object.update', {
  description: 'Changes what a kind of record is called, for one and for many, and how its numbers look. A number format holds {year} and a row of zeros, such as Q-{year}-{0000}.',
  touches: () => [],
  async run(w, i) {
    const t = await w.look('object_type', { name: i.type });
    if (!t) throw notFound('kind of record');
    if (i.numberFormat !== undefined) {
      if (i.type !== 'quote' && i.type !== 'contract') throw wrong('numberFormat', 'only quotes and contracts have a number of their own');
      if ((i.numberFormat.match(/\{0+\}/g) ?? []).length !== 1 || /\{(?!0+\}|year\}|month\})/.test(i.numberFormat) || i.numberFormat.length > 40) throw wrong('numberFormat', 'needs one row of zeros in brackets, such as Q-{year}-{0000}');
    }
    await w.set('object_type', { name: i.type }, { label: i.label?.trim(), label_many: i.labelMany?.trim(), number_format: i.numberFormat });
    return { type: 'object_type', id: i.type };
  },
  differences: false,
});
export const deleteObject = action('object.delete', {
  description: 'Removes a kind of record that the customer added. It is refused while any record of it is left, in the recycle bin too, and while a field, a rule or a link still points at it.',
  touches: () => [],
  async run(w, i) {
    const t = await w.look('object_type', { name: i.type });
    if (!t) throw notFound('kind of record');
    if (t.is_standard) throw broken('a standard kind of record can\'t be removed');
    const n = (await w.row<{ n: number }>('select count(*)::int as n from app.custom_record where object_type = $1', [i.type]))!.n;
    if (n) throw broken(`${n} ${n === 1 ? t.label : t.label_many} still use this kind of record`);
    const users = [...(await w.rows<{ x: string }>(`select 'field "' || label || '"' as x from app.field_def where deleted_at is null and object_type <> $1 and (settings ->> 'to' = $1 or settings ->> 'of' = $1)`, [i.type])), ...(await w.rows<{ x: string }>(`select 'link "' || name || '"' as x from app.link_type where from_type = $1 or to_type = $1`, [i.type])),
      ...(await w.rows<{ x: string }>(`select 'sharing rule "' || name || '"' as x from app.sharing_rule where record_type = $1`, [i.type])), ...(await w.rows<{ x: string }>(`select distinct by_kind || ' "' || by_name || '"' as x from app.used_by where used_id like $1 or (used_kind = 'object' and used_id = $2)`, [`${i.type.replace(/_/g, '\\_')}.%`, i.type]))].map((r) => r.x);
    if (users.length) throw broken(`${users.join(', ')} still ${users.length === 1 ? 'needs' : 'need'} this kind of record`);
    for (const v of await w.rows<{ id: string }>('select id from app.saved_view where object_type = $1', [i.type])) await w.remove('saved_view', v.id, { quiet: true });
    for (const v of await w.rows<{ id: string }>('select id from app.validation_rule where object_type = $1', [i.type])) await w.remove('validation_rule', v.id, { quiet: true });
    for (const v of await w.rows<{ id: string }>('select id from app.layout where object_type = $1', [i.type])) await w.remove('layout', v.id, { quiet: true });
    for (const v of await w.rows<{ field_id: string; value: string }>('select u.field_id, u.value from app.unique_value u join app.field_def f on f.id = u.field_id where f.object_type = $1', [i.type])) await w.remove('unique_value', v, { quiet: true });
    for (const v of await w.rows<{ field_id: string; record_id: string }>('select u.field_id, u.record_id from app.field_value u join app.field_def f on f.id = u.field_id where f.object_type = $1', [i.type])) await w.remove('field_value', v, { quiet: true });
    for (const v of await w.rows<{ id: string }>('select id from app.field_def where object_type = $1', [i.type])) await w.remove('field_def', v.id, { quiet: true });
    await w.remove('object_type', { name: i.type });
    return { type: 'object_type', id: i.type };
  },
  differences: (_i, s) => (s.deleted ? [] : ['deleted']),
});

export const createField = action('field.create', {
  shapes: { settings: Settings },
  description: `Adds a field to a kind of record. The kind is one of ${FIELD_KINDS.join(', ')}. Settings: choices for a choice, to for a link, formula and gives for a formula, of, via, how, field and when for a roll-up, min and max for a number, unique for a value that may exist only once. Say whether it holds personal data, because that decides what happens when somebody asks to be deleted.`,
  touches: () => [],
  async run(w, i) {
    await known(w, i.type);
    const last = (await w.row<{ n: number }>('select coalesce(max(place), 0)::int as n from app.field_def where object_type = $1', [i.type]))!.n, id = await addField(w, i.type, i, last + 10), n = needs({ kind: i.kind, settings: i.settings ?? {} });
    if (n) await useFields(w, { kind: 'roll-up', id, name: i.label }, n.type, n.fields);
    // It shows up at the end of the first section of the form for everybody.
    const form = await w.row<{ id: string; sections: { title: string; fields: string[] }[] }>(`select id, sections from app.layout where object_type = $1 and for_roles = '{}' order by id limit 1 for update`, [i.type]), first = form?.sections[0];
    if (form && first) await w.set('layout', form.id, { sections: [{ ...first, fields: [...first.fields, i.name.trim()] }, ...form.sections.slice(1)] as never }, { quiet: true });
    return { type: 'field_def', id };
  },
  differences: false,
});
export const updateField = action('field.update', {
  shapes: { settings: Settings },
  description: 'Changes the label or the rules of a field: whether it is needed, can be searched, keeps its history, and its settings, such as the choices. The kind of a field never changes, because its values would no longer fit.',
  touches: () => [],
  async run(w, i) {
    const f = await w.look('field_def', i.fieldId);
    if (!f || f.deleted_at) throw notFound('field');
    const standard = f.settings.standard === true, worked = f.kind === 'formula' || f.kind === 'roll-up';
    if (standard && (i.settings !== undefined || i.canFilter !== undefined)) throw broken('a standard field keeps its settings. Its label, and whether it is needed, can be changed');
    if (i.isNeeded && worked) throw wrong('isNeeded', 'the product works this field out itself');
    if (i.isNeeded === false && KINDS[f.object_type]?.fields.some((x) => x.name === f.name && x.needed)) throw wrong('isNeeded', `every ${nameOf(f.object_type)} needs this field`);
    if (i.canFilter && (f.kind === 'long text' || f.kind === 'choices')) throw wrong('canFilter', `a field of the kind "${f.kind}" can't have an index`);
    let settings: Record<string, any> | undefined, unique: boolean | undefined;
    if (i.settings !== undefined) {
      const next: Record<string, any> = { ...f.settings, ...i.settings }; delete next.standard; delete next.unique; delete next.indexed;
      if (f.kind === 'link' && next.to !== f.settings.to) throw wrong('settings.to', 'a link keeps the kind of record that it points at');
      soundSettings(f.kind as FieldKind, next, await fieldsOf(w.tx, f.object_type), f.name);
      if (f.kind === 'roll-up') { await soundRollUp(w, f.object_type, next); const n = needs({ kind: f.kind, settings: next })!; await useFields(w, { kind: 'roll-up', id: f.id, name: i.label ?? f.label }, n.type, n.fields); }
      if (typeof i.settings.unique === 'boolean') unique = i.settings.unique;
      settings = next;
    }
    // Until the job has filled the index, lists look at the records themselves.
    const filter = i.canFilter ?? f.can_filter, refill = !standard && ((i.canFilter === true && !f.can_filter) || (i.canFilter === false && f.can_filter) || (settings !== undefined && worked));
    const { indexed, ...rest } = settings ?? f.settings, put = refill || settings ? { ...rest, ...(!refill && f.settings.indexed && filter ? { indexed: true } : {}) } : undefined;
    void indexed;
    await w.set('field_def', i.fieldId, { label: i.label?.trim(), is_needed: i.isNeeded, can_filter: i.canFilter, keeps_history: i.keepsHistory, settings: put, is_unique: unique });
    return { type: 'field_def', id: i.fieldId };
  },
  differences: false,
});
export const deleteField = action('field.delete', {
  description: 'Removes a field that nothing uses any more. While an automation, a report, a rule or a formula needs it, the answer names each of them. The values are kept, so an undo brings the field back with everything in it.',
  touches: () => [],
  async run(w, i) {
    const f = await w.look('field_def', i.fieldId);
    if (!f || f.deleted_at) throw notFound('field');
    if (f.settings.standard === true) throw broken('a standard field can\'t be removed. Take it off the form instead');
    await nothingUses(w, f.object_type, f.name, f.label);
    for (const l of await w.rows<{ id: string; sections: { title: string; fields: string[] }[] }>('select id, sections from app.layout where object_type = $1 for update', [f.object_type])) if (l.sections.some((s) => s.fields.includes(f.name))) await w.set('layout', l.id, { sections: l.sections.map((s) => ({ ...s, fields: s.fields.filter((x) => x !== f.name) })) as never }, { quiet: true });
    if (f.kind === 'roll-up') await useFields(w, { kind: 'roll-up', id: f.id, name: f.label }, String(f.settings.of), []);
    await w.set('field_def', i.fieldId, { deleted_at: NOW as typeof NOW });
    return { type: 'field_def', id: i.fieldId };
  },
  differences: (_i, s) => (s.deleted ? [] : ['deleted']),
});

async function soundSections(w: Work, type: string, sections: readonly Record<string, unknown>[]): Promise<{ title: string; fields: string[]; showWhen?: unknown }[]> {
  const defs = await fieldsOf(w.tx, type), seen = new Set<string>();
  if (!sections.length) throw wrong('sections', 'a form needs at least one section');
  const out: { title: string; fields: string[]; showWhen?: unknown }[] = [];
  for (const [n, s] of sections.entries()) {
    const at = `sections.${n}`, title = String(s.title ?? '').trim(), fields = Array.isArray(s.fields) ? s.fields.map(String) : [];
    if (!title) throw wrong(`${at}.title`, 'needs a title');
    for (const f of fields) { if (!defs.has(f)) throw wrong(`${at}.fields`, `there is no field called ${f.slice(0, 60)}`); if (seen.has(f)) throw wrong(`${at}.fields`, `${f} stands on this form twice`); seen.add(f); }
    if (s.showWhen) await sound(w.tx, type, s.showWhen as MaybeFilter);
    out.push({ title, fields, ...(s.showWhen ? { showWhen: s.showWhen } : {}) });
  }
  const missing = [...defs.values()].filter((d) => d.needed && !d.fixed && !seen.has(d.name));
  if (missing.length) throw wrong('sections', `${missing.map((d) => d.label).join(', ')} ${missing.length === 1 ? 'is' : 'are'} needed, so the form has to show ${missing.length === 1 ? 'it' : 'them'}`);
  return out;
}
async function rolesExist(w: Work, ids: readonly string[]): Promise<void> { const n = (await w.row<{ n: number }>('select count(*)::int as n from app.role where id = any ($1::uuid[])', [ids]))!.n; if (n !== new Set(ids).size) throw notFound('role'); }
export const createLayout = action('layout.create', {
  shapes: { sections: Sections },
  description: 'Adds a form that only some roles see for one kind of record. Each section has a title, its fields and, if you like, a condition for when it shows. Everybody else keeps the standard form.',
  touches: () => [],
  async run(w, i) {
    await known(w, i.type); await rolesExist(w, i.forRoles);
    if (!i.forRoles.length) throw wrong('forRoles', 'the form for everybody is there already. Change it with layout.update');
    return { type: 'layout', id: await w.add('layout', { object_type: i.type, name: i.name.trim(), for_roles: i.forRoles, sections: await soundSections(w, i.type, i.sections) as never }) };
  },
  differences: false,
});
export const updateLayout = action('layout.update', {
  shapes: { sections: Sections },
  description: 'Changes a form: its sections, the order of the fields in them, and when a section shows. A field that is needed has to stay on the form.',
  touches: () => [],
  async run(w, i) {
    const l = await w.take('layout', i.layoutId);
    if (i.forRoles) { await rolesExist(w, i.forRoles); if ((l.for_roles.length === 0) !== (i.forRoles.length === 0)) throw wrong('forRoles', l.for_roles.length ? 'this form needs at least one role' : 'this form is the one for everybody. Add another one for single roles'); }
    await w.set('layout', i.layoutId, { sections: await soundSections(w, l.object_type, i.sections) as never, for_roles: i.forRoles });
    return { type: 'layout', id: i.layoutId };
  },
  differences: false,
});

export const saveRule = action('validation_rule.save', {
  description: 'Adds or changes a rule that has to hold before a record is saved. For example: a deal above 50,000 needs a next step. People see the message when it doesn\'t hold. Records that are there already stay as they are until somebody saves them.',
  touches: () => [],
  async run(w, i) {
    await known(w, i.type); await sound(w.tx, i.type, i.mustBeTrue);
    if (!Object.keys(i.mustBeTrue).length) throw wrong('mustBeTrue', 'an empty rule always holds');
    const values = { object_type: i.type, name: i.name.trim(), must_be_true: i.mustBeTrue as never, message: i.message.trim() };
    if (i.ruleId) { const r = await w.take('validation_rule', i.ruleId); if (r.object_type !== i.type) throw wrong('type', 'a rule stays with its kind of record'); await w.set('validation_rule', i.ruleId, values); return { type: 'validation_rule', id: i.ruleId }; }
    return { type: 'validation_rule', id: await w.add('validation_rule', values) };
  },
  differences: false,
});
export const deleteRule = action('validation_rule.delete', {
  description: 'Removes a rule that had to hold before a record is saved. Records stay as they are.',
  touches: () => [],
  async run(w, i) { await w.take('validation_rule', i.ruleId); await w.remove('validation_rule', i.ruleId); return { type: 'validation_rule', id: i.ruleId }; },
  differences: (_i, s) => (s.deleted ? [] : ['deleted']),
});
export const createLinkType = action('link_type.create', {
  description: 'Adds a kind of link between two kinds of record, with the words for both directions. For example: account to account, "pays for" and "is paid by". Then link.create can link single records with it.',
  touches: () => [],
  async run(w, i) {
    if (!PLAIN.test(i.name)) throw wrong('name', 'needs small letters, digits and _ only, and begins with a letter');
    if (await w.look('link_type', { name: i.name })) throw wrong('name', `there is a kind of link called ${i.name} already`);
    for (const [field, t] of [['fromType', i.fromType], ['toType', i.toType]] as const) if (!(await w.look('object_type', { name: t }))) throw wrong(field, `there is no kind of record called ${t.slice(0, 60)}`);
    await w.add('link_type', { name: i.name, from_type: i.fromType, to_type: i.toType, words: i.words.trim(), words_back: i.wordsBack.trim(), made_by: w.by });
    return { type: 'link_type', id: i.name };
  },
  differences: false,
});

export const saveLabel = action('label.save', {
  description: 'Adds a label, such as confidential, or changes which roles see the values that carry it. Everybody without one of these roles no longer sees such a value: not in lists, search, reports, exports or answers of the agent.',
  touches: () => [],
  async run(w, i) {
    const name = i.name.trim(); await rolesExist(w, i.forRoles);
    if (await w.look('label', { name })) await w.set('label', { name }, { roles: i.forRoles }); else await w.add('label', { name, roles: i.forRoles });
    return { type: 'label', id: encodeURIComponent(name) };
  },
  differences: false,
});
export const setLabel = action('label.set', {
  description: 'Puts a label on one value of a record, or on the whole record, or takes it off. Only the roles of the label see it from then on.',
  touches: (i) => [{ ...i.record, need: 'write' }],
  async run(w, i) {
    if (!(await w.look('label', { name: i.label }))) throw wrong('label', `there is no label called ${i.label.slice(0, 60)}. Add it with label.save`);
    if (i.field && !(await fieldsOf(w.tx, i.record.type)).has(i.field)) throw wrong('field', 'there is no such field here');
    const key = { record_type: i.record.type, record_id: i.record.id, field: i.field ?? '*', label: i.label }, have = await w.look('value_label', key);
    if (i.isOn && !have) await w.add('value_label', key); else if (!i.isOn && have) await w.remove('value_label', key);
    return { type: i.record.type, id: i.record.id };
  },
  differences: false,
});
