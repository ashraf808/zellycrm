// Writes a record with all of its rules, the same for standard and custom kinds: forms, needed fields, unique values, validation rules, formulas, the index of filterable fields, and the history.
import { broken, Refused, wrong, type Ref, type Tx } from '../core/action.ts';
import { columnsOf, KINDS, present } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { NOW, tables, type TableName, type Tables } from '../core/tables.ts';
import { meets } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { clean, defOf, fieldsOf, formulaOf, type Def } from './fields.ts';
import { work as calculate, type Value } from './formula.ts';

export interface SaveOptions {
  version?: number | undefined;
  /** Columns that only the module itself sets, such as the stage of a new deal. */
  columns?: Record<string, unknown>;
  /** The value came from somewhere else, such as an import or the old CRM. */
  source?: { name: string; id?: string };
  /** Values that come in from outside may miss a field that the admin wants. The record is saved, and the gap shows up in the list of things to repair. */
  lenient?: boolean;
  /** Somebody outside waits for an answer, such as a customer who wrote. No rule of the admin may stop the record. */
  always?: boolean;
}
type Values = Record<string, unknown>;

/** Sorts the given names into fields, brings each value into its form, and names every mistake at once. */
async function read(w: Work, type: string, id: string | null, values: Values, defs: ReadonlyMap<string, Def>, country: string | null | undefined): Promise<Map<Def, unknown>> {
  const out = new Map<Def, unknown>(), bad: { field: string; why: string }[] = [];
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) continue;
    const d = defOf(defs, name);
    if (!d) { bad.push({ field: name, why: `a ${nameOf(type)} has no such field` }); continue; }
    if (d.fixed) { bad.push({ field: d.name, why: 'the product sets this itself' }); continue; }
    if (d.name === 'owner_id' && id) { bad.push({ field: 'owner_id', why: 'use record.change_owner, so that everybody who has to know hears about it' }); continue; }
    try { out.set(d, clean(d, value, country)); } catch (e) { if (e instanceof Refused && e.details.fields) bad.push(...e.details.fields); else throw e; }
  }
  if (bad.length) throw new Refused(bad.map((b) => `${b.field}: ${b.why}`).join('; '), 'input_wrong', { fields: bad });
  if (w.by && out.size) {
    const hide = await w.around.permissions.hidden?.(w.tx, w.by, [{ type, id: id ?? '' }]);
    for (const d of out.keys()) if (hide?.({ type, id: id ?? '' }, d.name)) throw new Refused(`${d.label}: this person can't see this field, so they can't change it`, 'not_allowed', { rule: 'hidden field' });
  }
  // A link needs a record that exists and that this person can see. Both answers look the same.
  for (const [d, v] of out) if (d.kind === 'link' && v !== null && d.to) {
    const no = await w.around.permissions.mayDo(w.tx, w.actor.userId, w.around.name ?? 'record.get', [{ type: d.to, id: String(v), need: 'read' }], w.actor);
    if (no) throw wrong(d.name, `there is no such ${nameOf(d.to)}`);
    if (d.to === 'app_user' && !(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [v]))) throw wrong(d.name, 'this person was switched off');
  }
  return out;
}
/** How the values stand in the table. */
function toColumns(type: string, given: ReadonlyMap<Def, unknown>, raw: Values): { columns: Values; custom: Values } {
  const columns: Values = {}, custom: Values = {}, has = tables[tableOf(type)].columns;
  for (const [d, v] of given) {
    const std = KINDS[type]?.fields.find((f) => f.name === d.name);
    if (d.custom) { custom[d.name] = v; continue; }
    if (d.kind === 'money' && std) { const [a, c] = columnsOf(std) as [string, string], m = v as { amount: string; currency: string } | null; columns[a] = m?.amount ?? null; columns[c] = m?.currency ?? null; continue; }
    columns[d.name] = typeof v === 'number' && /^numeric/.test(has[d.name] ?? '') ? String(v) : v;
    const typed = `${d.name}_as_typed`;
    if (typed in has) { const text = Object.entries(raw).find(([k]) => k === d.name)?.[1]; columns[typed] = v === null ? null : String(text ?? v).trim(); }
  }
  return { columns, custom };
}
const plainValue = (v: unknown): Value => (v === null || v === undefined ? null : typeof v === 'object' ? ('amount' in v ? Number((v as { amount: string }).amount) : Array.isArray(v) ? v.join(', ') : String((v as { id?: unknown }).id ?? '')) : (v as Value));
/** Works out every formula of a record from its values. */
export function formulas(defs: ReadonlyMap<string, Def>, record: Values, today: Date): Values {
  const out: Values = {}, busy = new Set<string>();
  const valueOf = (name: string): Value => {
    const d = defs.get(name);
    if (d?.kind === 'formula') return plainValue(one(d));
    const money = /^(.+)\.(amount|currency)$/.exec(name);
    if (money && defs.get(money[1]!)?.kind === 'money') { const m = record[money[1]!] as { amount: string; currency: string } | null; return m ? (money[2] === 'amount' ? Number(m.amount) : m.currency) : null; }
    return plainValue(record[name]);
  };
  const one = (d: Def): unknown => {
    if (d.name in out) return out[d.name];
    if (busy.has(d.name)) return null;
    busy.add(d.name);
    const v = calculate(formulaOf(d), valueOf, today), gives = (d.settings.gives as string | undefined) ?? 'number';
    return (out[d.name] = v === null || v === '' ? null : gives === 'number' ? (Number.isFinite(Number(v)) ? Math.round(Number(v) * 1e10) / 1e10 : null) : gives === 'yes or no' ? Boolean(v) : String(v));
  };
  for (const d of defs.values()) if (d.kind === 'formula') one(d);
  return out;
}
/** The one row in the index for a filterable field. Text is kept in small letters. */
export function indexed(d: Def, v: unknown): { as_text: string | null; as_number: number | null; as_time: string | null } | undefined {
  if (v === null || v === undefined || Array.isArray(v)) return undefined;
  const kind = d.kind === 'formula' ? ((d.settings.gives as string | undefined) ?? 'number') : d.kind, none = { as_text: null, as_number: null, as_time: null };
  if (kind === 'number' || kind === 'money' || kind === 'roll-up') { const n = Number(typeof v === 'object' ? (v as { amount: string }).amount : v); return Number.isFinite(n) ? { ...none, as_number: n } : undefined; }
  if (kind === 'date') return { ...none, as_time: `${String(v)}T00:00:00.000Z` };
  if (kind === 'time') return { ...none, as_time: String(v) };
  return { ...none, as_text: String(v).toLowerCase().slice(0, 1000) };
}
export const uniqueForm = (v: unknown): string => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)).trim().toLowerCase();

async function sideRows(w: Work, type: string, id: string, defs: ReadonlyMap<string, Def>, was: Values | null, is: Values, opt: SaveOptions): Promise<void> {
  const changed = (name: string) => JSON.stringify(was?.[name] ?? null) !== JSON.stringify(is[name] ?? null);
  for (const d of defs.values()) {
    if (!changed(d.name)) continue;
    if (d.id && d.filterable && d.custom) {
      const key = { field_id: d.id, record_id: id }, next = indexed(d, is[d.name]), old = was ? await w.look('field_value', key) : undefined;
      if (next && old) await w.set('field_value', key, next, { quiet: true }); else if (next) await w.add('field_value', { ...key, ...next }, { quiet: true }); else if (old) await w.remove('field_value', key, { quiet: true });
    }
    if (d.id && d.unique) {
      const old = was && was[d.name] !== null && was[d.name] !== undefined ? uniqueForm(was[d.name]) : null, now = is[d.name] === null || is[d.name] === undefined ? null : uniqueForm(is[d.name]);
      if (now !== null && await w.row('select 1 from app.unique_value where field_id = $1 and value = $2 and record_id <> $3', [d.id, now, id])) throw broken(`${d.label}: another ${nameOf(type)} already has this value`, [{ field: d.name, why: 'this value is taken' }]);
      if (old !== null && await w.look('unique_value', { field_id: d.id, value: old })) await w.remove('unique_value', { field_id: d.id, value: old }, { quiet: true });
      if (now !== null) await w.add('unique_value', { field_id: d.id, value: now, record_id: id }, { quiet: true });
    }
    if (was && d.history) await remember(w, type, id, d.name, was[d.name] ?? null, is[d.name] ?? null);
    if (opt.source && d.name in is) {
      const key = { record_type: type, record_id: id, field: d.name }, row = { source: opt.source.name, source_id: opt.source.id ?? null, seen_at: NOW as typeof NOW, action_run_id: w.around.runId || null };
      if (await w.look('value_source', key)) await w.set('value_source', key, row, { quiet: true }); else await w.add('value_source', { ...key, ...row }, { quiet: true });
    }
  }
}
/** One line of the history. Lines are only ever added, so an undo adds one as well, and none goes away. */
export const remember = (w: Work, type: string, id: string, field: string, was: unknown, is: unknown): Promise<unknown> =>
  w.tx.query('insert into app.field_change (tenant_id, record_type, record_id, field, was, is_now, by_kind, by_id, action_run_id) values (app.tenant(), $1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)', [type, id, field, JSON.stringify(was ?? null), JSON.stringify(is ?? null), w.actor.kind, w.actor.kind === 'system' ? null : w.actor.id, w.around.runId || null]);
/** Writes an undo into the history of every record that it changed. */
export async function rememberUndo(w: Work): Promise<void> {
  const seen = new Map<string, Def[]>();
  for (const c of w.changes) {
    const { type, id } = c.record;
    if ((!(type in KINDS) && !isCustom(type)) || id.length !== 36 || ['created', 'removed', 'moved', 'deleted'].includes(c.field)) continue;
    const defs = seen.get(type) ?? [...(await fieldsOf(w.tx, type)).values()]; seen.set(type, defs);
    const name = c.field.replace(/^custom\./, ''), d = defs.find((x) => x.name === name);
    if (d?.history && !(d.kind === 'formula')) await remember(w, type, id, d.name, d.kind === 'money' && !d.custom ? { amount: c.from } : c.from, d.kind === 'money' && !d.custom ? { amount: c.to } : c.to);
  }
}

/** Rules that the admin wrote. The database answers, so the rule means the same as in a list. */
async function rules(w: Work, type: string, id: string): Promise<void> {
  const failed: string[] = [];
  for (const r of await w.rows<{ message: string; must_be_true: any }>('select message, must_be_true from app.validation_rule where object_type = $1 and is_on order by name', [type])) if (!(await meets(w.tx, type, id, r.must_be_true, await w.now()))) failed.push(r.message);
  if (failed.length) throw broken(failed.join('; '));
}

export async function createRecord(w: Work, type: string, values: Values, opt: SaveOptions = {}): Promise<string> {
  const table = tableOf(type), defs = await fieldsOf(w.tx, type), has = tables[table].columns;
  const given = await read(w, type, null, values, defs, (values.country as string | undefined) ?? null);
  const missing = [...defs.values()].filter((d) => d.needed && !d.fixed && !opt.columns?.[d.name] && (given.get(d) === null || given.get(d) === undefined) && !(d.name === 'owner_id' && w.by));
  const must = missing.filter((d) => !(opt.lenient || opt.always) || KINDS[type]?.fields.some((f) => f.name === d.name && f.needed) || d.name === 'name');
  if (must.length) throw broken(`${must.map((d) => d.label).join(', ')}: needed for a new ${nameOf(type)}`, must.map((d) => ({ field: d.name, why: 'is needed' })));
  const { columns, custom } = toColumns(type, given, values);
  if ('owner_id' in has && !('owner_id' in columns)) columns.owner_id = w.by;
  const plain = { ...Object.fromEntries([...given].map(([d, v]) => [d.name, v])), owner_id: columns.owner_id }, now = await w.now(), first = formulas(defs, plain, now);
  const all = Object.fromEntries(Object.entries({ ...custom, ...first }).filter(([, v]) => v !== null));
  const id = await w.add(table, { ...columns, ...(isCustom(type) ? { object_type: type } : {}), ...opt.columns, ...(Object.keys(all).length && 'custom' in has ? { custom: all } : {}) } as Tables[typeof table], isCustom(type) ? { as: type } : {});
  const row = await saved(w.tx, type, id), again = formulas(defs, row, now), late = Object.fromEntries(Object.entries(again).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(row[k] ?? null)));
  if (Object.keys(late).length) await w.set(table, id, { custom: late } as Partial<Tables[typeof table]>, { into: 'custom', quiet: true, ...(isCustom(type) ? { as: type } : {}) });
  await sideRows(w, type, id, defs, null, { ...row, ...late }, opt);
  if (!opt.always) await rules(w, type, id);
  return id;
}
/** The record as everybody sees it, inside this transaction. */
export async function saved(tx: Tx, type: string, id: string): Promise<Values> { return present(type, (await tx.query(`select * from app."${tableOf(type)}" where id = $1`, [id])).rows[0]!); }

export async function changeRecord(w: Work, type: string, id: string, change: Values, opt: SaveOptions = {}): Promise<void> {
  const table = tableOf(type), as = isCustom(type) ? { as: type } : {}, row = await w.take(table, id, { version: opt.version, ...as }) as Values, defs = await fieldsOf(w.tx, type);
  if (isCustom(type) && row.object_type !== type) throw new Refused(`there is no such ${nameOf(type)}`, 'not_found');
  const was = present(type, row), given = await read(w, type, id, change, defs, (change.country as string | undefined) ?? (row.country as string | null));
  if (!given.size && !opt.columns) throw wrong('change', 'names no field');
  const empty = [...given].filter(([d, v]) => v === null && d.needed);
  if (empty.length) throw broken(`${empty.map(([d]) => d.label).join(', ')}: can't be empty`, empty.map(([d]) => ({ field: d.name, why: 'is needed' })));
  const { columns, custom } = toColumns(type, given, change), next = { ...was, ...Object.fromEntries([...given].map(([d, v]) => [d.name, v])), ...opt.columns }, results = formulas(defs, next, await w.now());
  for (const [k, v] of Object.entries(results)) if (JSON.stringify(v) !== JSON.stringify(was[k] ?? null)) custom[k] = v;
  const put = { ...columns, ...opt.columns, ...(Object.keys(custom).length ? { custom } : {}) };
  await w.set(table, id, put as Partial<Tables[typeof table]>, { version: opt.version, ...(Object.keys(custom).length ? { into: 'custom' } : {}), ...as });
  await sideRows(w, type, id, defs, was, await saved(w.tx, type, id), opt);
  if (!opt.always) await rules(w, type, id);
}
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), nothing = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
/** Fields of a request that the saved record doesn't have, or has although they should be empty. The journal compares the values themselves in the database. */
export function forgotten(input: Values, record: Values): string[] {
  const inside = (input.change ?? input.custom ?? {}) as Values, out: string[] = [];
  for (const [k, v] of Object.entries(input)) if (k !== 'change' && k !== 'custom' && k !== 'version' && snake(k) in record && nothing(v) !== nothing(record[snake(k)])) out.push(snake(k));
  for (const [k, v] of Object.entries(inside)) { const name = k in record ? k : snake(k), have = record[name] ?? record[`${name}_id`]; if (nothing(v) !== nothing(have)) out.push(name); }
  return out.map((f) => f.replaceAll('_', ' '));
}

/** Works formulas and roll-ups out again for these records, outside of any edit. It doesn't count as a change by somebody, so nobody's open form runs into a conflict. */
export async function recalculate(tx: Tx, type: string, ids: readonly string[], now: Date): Promise<void> {
  if (!ids.length || !('custom' in tables[tableOf(type)].columns)) return;
  const defs = await fieldsOf(tx, type), ups = [...defs.values()].filter((d) => d.kind === 'roll-up');
  if (!ups.length && ![...defs.values()].some((d) => d.kind === 'formula')) return;
  const sums = new Map<string, Map<string, unknown>>();
  for (const d of ups) sums.set(d.name, await rollUp(tx, d, ids));
  for (const row of (await tx.query<Values & { id: string }>(`select * from app."${tableOf(type)}" where id = any ($1::uuid[]) for update`, [ids])).rows) {
    const was = present(type, row), next: Values = { ...was };
    for (const d of ups) next[d.name] = sums.get(d.name)!.get(row.id) ?? (d.settings.how === 'count' ? 0 : null);
    Object.assign(next, formulas(defs, next, now));
    const put = [...defs.values()].filter((d) => (d.kind === 'roll-up' || d.kind === 'formula') && JSON.stringify(next[d.name] ?? null) !== JSON.stringify(was[d.name] ?? null));
    if (!put.length) continue;
    await tx.query(`update app."${tableOf(type)}" set custom = jsonb_strip_nulls(custom || $2::jsonb) where id = $1`, [row.id, JSON.stringify(Object.fromEntries(put.map((d) => [d.name, next[d.name] ?? null])))]);
    for (const d of put) if (d.id && d.filterable) await index(tx, d, row.id, next[d.name]);
  }
}
/** Writes or clears one row of the index, outside of a journal. */
export async function index(tx: Tx, d: Def, recordId: string, value: unknown): Promise<void> {
  const v = indexed(d, value);
  if (!v) { await tx.query('delete from app.field_value where field_id = $1 and record_id = $2', [d.id, recordId]); return; }
  await tx.query('insert into app.field_value (tenant_id, field_id, record_id, as_text, as_number, as_time) values (app.tenant(), $1, $2, $3, $4, $5) on conflict (tenant_id, field_id, record_id) do update set as_text = excluded.as_text, as_number = excluded.as_number, as_time = excluded.as_time', [d.id, recordId, v.as_text, v.as_number, v.as_time]);
}
/** Where a child points at its parent: a column of its own, or one of the customer's link fields. */
export const linkSql = (child: string, via: string): string => (via in tables[tableOf(child)].columns ? `r."${via.replace(/[^a-z0-9_]/g, '')}"::text` : `r.custom ->> '${via.replace(/[^a-z0-9_]/g, '')}'`);
async function rollUp(tx: Tx, d: Def, ids: readonly string[]): Promise<Map<string, unknown>> {
  const { extraFields, where, alive, columnOf } = await import('../core/where.ts');
  const child = String(d.settings.of), extra = await extraFields(tx, child), params: unknown[] = [ids], via = linkSql(child, String(d.settings.via)), cond = where(child, d.settings.when, extra, params);
  const how = String(d.settings.how), field = d.settings.field ? columnOf(child, String(d.settings.field), extra) : undefined;
  if (how !== 'count' && !field) return new Map();
  const from = `from app."${tableOf(child)}" r where ${via} = any ($1::text[]) and ${alive(child)} and ${cond}`;
  if (how === 'count') return new Map((await tx.query<{ id: string; n: number }>(`select ${via} as id, count(*)::int as n ${from} group by 1`, params)).rows.map((r) => [r.id, r.n]));
  const sql = { sum: 'sum', min: 'min', max: 'max', average: 'avg' }[how as 'sum'];
  if (field!.kind === 'money') {
    // Sums of money meet in the currency that the customer reports in, at the newest rate. A closed deal keeps the rate of its day.
    const cur = field!.custom ? `r.custom -> '${field!.custom}' ->> 'currency'` : 'r.currency', kept = child === 'deal' ? 'r.closed_rate' : 'null::numeric';
    const rows = (await tx.query<{ id: string; amount: string | null; currency: string; gaps: number }>(`with x as (select ${via} as id, ${field!.sql} as amount, (${cur})::text as currency, ${kept} as kept ${from}), t as (select reporting_currency::text as c from app.tenant)
      select x.id, t.c as currency, ${sql}(x.amount * f.rate)::numeric(18, 4)::text as amount, count(*) filter (where x.amount is not null and f.rate is null)::int as gaps from x cross join t left join lateral (select case when x.currency = t.c then 1 when x.kept is not null then x.kept else (select rate from app.fx_rate r where r.from_currency = x.currency and r.to_currency = t.c order by day desc limit 1) end as rate) f on true group by x.id, t.c`, params)).rows;
    return new Map(rows.map((r) => [r.id, r.amount === null || r.gaps ? null : { amount: r.amount.replace(/\.?0+$/, ''), currency: r.currency }]));     // a sum with a missing rate would be wrong, so it stays empty
  }
  return new Map((await tx.query<{ id: string; v: unknown }>(`select ${via} as id, ${sql}(${field!.sql})::text as v ${from} group by 1`, params)).rows.map((r) => [r.id, field!.is === 'number' && r.v !== null ? Number(r.v) : r.v]));
}
export type { Def, Ref, TableName };
