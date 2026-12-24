// Writes hundreds of records at once with the same rules as a single save: forms of values, needed fields, unique values, validation rules, formulas and the index.
// Imports, migrations and the sync use it, because a million records one by one would take a day.
import { rowsWithRules } from './rows.ts';
import { Refused, type Tx } from '../core/action.ts';
import { columnsOf, KINDS, present } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { tables } from '../core/tables.ts';
import { alive } from '../core/where.ts';
import { titleOf } from './find.ts';
import { clean, defOf, fieldsOf, type Def } from './fields.ts';
import { formulas, indexed, uniqueForm } from './save.ts';

type Values = Record<string, unknown>;
export interface RowIn { /** Its place in the file or its number in the other system. */ at: number; values: Values; /** The record that it changes, when that is known already. */ id?: string | undefined }
export interface RowOut { at: number; result: 'added' | 'changed' | 'skipped' | 'failed'; id?: string; why?: string; /** What stood there before and what stands there now, for the undo. */ was?: Record<string, { was: unknown; is: unknown }> }
export interface BulkOptions {
  /** Who owns new records, and who is named in the history. */
  by: string | null; runId: string | null; source: string; sourceId?: string | undefined;
  /** Fields that say "this is the same record". */
  matchOn?: readonly string[]; now: Date; country?: string | null;
  /** Fields that nobody sets by hand, and that this caller may set, such as the stage of an imported deal. */
  open?: ReadonlySet<string>;
  /** Columns for every new record, such as the first stage. */
  columns?: Values;
  /** Which of the records that match may be changed. */
  mayChange?(ids: string[]): Promise<Set<string>>;
  /** What stands in the record already is worth more than an empty cell. */
  keepWhenEmpty?: boolean;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Links may come as a number, a name or an email address. Each name is looked up once, and two records with the same name are never guessed at. */
async function resolveLinks(tx: Tx, rows: readonly { values: Values; bad: string[] }[], defs: ReadonlyMap<string, Def>): Promise<void> {
  const want = new Map<Def, Set<string>>();
  for (const r of rows) for (const [name, v] of Object.entries(r.values)) { const d = defOf(defs, name); if (d?.kind === 'link' && d.to && typeof v === 'string' && v.trim()) want.set(d, (want.get(d) ?? new Set()).add(v.trim())); }
  for (const [d, all] of want) {
    const to = d.to!, table = tableOf(to), names = [...all].filter((x) => !UUID.test(x)).map((x) => x.toLowerCase()), ids = [...all].filter((x) => UUID.test(x)).map((x) => x.toLowerCase()), found = new Map<string, string | null>();
    const put = (k: string, id: string) => found.set(k, found.has(k) && found.get(k) !== id ? null : id);
    if (ids.length) for (const r of (await tx.query<{ id: string }>(`select id from app."${table}" r where id = any ($1::uuid[]) and ${alive(to)}`, [ids])).rows) put(r.id, r.id);
    if (names.length && to === 'app_user') for (const r of (await tx.query<{ id: string; name: string; email: string }>(`select id, lower(name) as name, lower(email) as email from app.app_user where status = 'active' and (lower(name) = any ($1) or lower(email) = any ($1))`, [names])).rows) { put(r.email, r.id); if (r.name !== r.email) put(r.name, r.id); }
    else if (names.length) {
      const by = titleOf(to), also = to === 'account' ? 'domain' : 'email' in tables[table].columns ? 'email' : null;
      for (const r of (await tx.query<{ id: string; k: string; also: string | null }>(`select r.id, lower(r."${by}"::text) as k, ${also ? `r."${also}"::text` : 'null::text'} as also from app."${table}" r where ${alive(to)} and (lower(r."${by}"::text) = any ($1)${also ? ` or r."${also}" = any ($1)` : ''})`, [names])).rows) { put(r.k, r.id); if (r.also && r.also !== r.k) put(r.also, r.id); }
    }
    for (const r of rows) for (const [name, v] of Object.entries(r.values)) if (defOf(defs, name) === d && typeof v === 'string' && v.trim()) {
      const hit = found.get(v.trim().toLowerCase());
      if (hit) r.values[name] = hit; else r.bad.push(`${d.label}: ${hit === null ? `more than one ${nameOf(to)} is called "${v.trim().slice(0, 60)}"` : `there is no ${nameOf(to)} called "${v.trim().slice(0, 60)}"`}`);
    }
  }
}

export async function writeMany(tx: Tx, type: string, input: readonly RowIn[], opt: BulkOptions): Promise<RowOut[]> {
  const table = tableOf(type), t = tables[table], defs = await fieldsOf(tx, type), out = new Map<number, RowOut>(), custom = 'custom' in t.columns;
  const rows = input.map((r) => ({ at: r.at, values: { ...r.values }, id: r.id, bad: [] as string[], clean: new Map<Def, unknown>() }));
  await resolveLinks(tx, rows, defs);
  for (const r of rows) {
    const country = typeof r.values.country === 'string' && /^[a-z]{2}$/i.test(r.values.country.trim()) ? r.values.country.trim() : opt.country ?? null;
    for (const [name, v] of Object.entries(r.values)) {
      const d = defOf(defs, name);
      if (!d) { r.bad.push(`there is no field called ${name.slice(0, 60)}`); continue; }
      if (d.fixed && !opt.open?.has(d.name)) { r.bad.push(`${d.label}: the product sets this itself`); continue; }
      if (r.bad.some((b) => b.startsWith(`${d.label}: `))) continue;
      try { r.clean.set(d, clean(d, v, country)); } catch (e) { if (e instanceof Refused) r.bad.push(`${d.label}: ${(e.details.fields?.[0] as { why?: string } | undefined)?.why ?? e.message}`); else throw e; }
    }
  }
  const fail = (at: number, why: string) => { if (!out.has(at)) out.set(at, { at, result: 'failed', why }); };
  for (const r of rows) if (r.bad.length) fail(r.at, r.bad.join('; '));

  // 1. Which rows mean a record that is there already. The same key twice in one batch means one record.
  const live = () => rows.filter((r) => !out.has(r.at)), keys = (opt.matchOn ?? []).map((m) => defOf(defs, m)).filter((d): d is Def => d !== undefined), seen = new Map<string, number>();
  for (const d of keys) {
    const values = [...new Set(live().filter((r) => !r.id && r.clean.get(d) != null).map((r) => uniqueForm(r.clean.get(d))))];
    if (!values.length) continue;
    const col = d.custom ? `lower(r.custom ->> '${d.name}')` : ['email', 'domain', 'phone'].includes(d.name) ? `r."${d.name}"` : `lower(r."${d.name}"::text)`, found = new Map<string, string | null>();
    for (const x of (await tx.query<{ id: string; k: string }>(`select r.id, ${col} as k from app."${table}" r where ${col} = any ($1) and ${alive(type)}`, [values])).rows) found.set(x.k, found.has(x.k) ? null : x.id);
    for (const r of live()) if (!r.id && r.clean.get(d) != null) { const hit = found.get(uniqueForm(r.clean.get(d))); if (hit === null) fail(r.at, `more than one ${nameOf(type)} has the ${d.label.toLowerCase()} ${String(r.clean.get(d)).slice(0, 80)}`); else if (hit) r.id = hit; }
  }
  for (const r of live()) for (const k of r.id ? [`id ${r.id}`] : keys.filter((d) => r.clean.get(d) != null).map((d) => `${d.name} ${uniqueForm(r.clean.get(d))}`)) {
    const first = seen.get(k);
    if (first !== undefined) { if (!out.has(r.at)) out.set(r.at, { at: r.at, result: 'skipped', why: `row ${first} is about the same ${nameOf(type)}` }); } else seen.set(k, r.at);
  }
  if (opt.mayChange) { const ids = live().flatMap((r) => r.id ?? []), may = ids.length ? await opt.mayChange(ids) : new Set<string>(); for (const r of live()) if (r.id && !may.has(r.id)) fail(r.at, `there is a ${nameOf(type)} like this that you can't change`); }

  // 2. The values as they will stand in the table.
  const old = new Map((await tx.query<Values & { id: string }>(`select * from app."${table}" where id = any ($1::uuid[]) for update`, [live().flatMap((r) => r.id ?? [])])).rows.map((x) => [x.id, x]));
  const fresh = live().filter((r) => !r.id).length, ids = fresh ? (await tx.query<{ id: string }>('select uuidv7() as id from generate_series(1, $1::int)', [fresh])).rows.map((x) => x.id) : [];
  interface Plan { at: number; id: string; add: boolean; columns: Values; custom: Values; was: Values; is: Values }
  let plans: Plan[] = [];
  for (const r of live()) {
    const row = r.id ? old.get(r.id) : undefined;
    if (r.id && !row) { fail(r.at, `there is no such ${nameOf(type)}`); continue; }
    const was: Values = row ? present(type, row) : {}, given = new Map(r.clean), add = !row;
    if (row) for (const [d, v] of given) if (v === null && (opt.keepWhenEmpty ?? true)) given.delete(d);
    const next: Values = { ...was }; for (const [d, v] of given) next[d.name] = v;
    if (add) for (const [k, v] of Object.entries(opt.columns ?? {})) next[k] ??= v;
    if (add && 'owner_id' in t.columns) next.owner_id ??= opt.by;
    const missing = [...defs.values()].filter((d) => d.needed && !d.fixed && next[d.name] == null && (add || given.has(d)) && (KINDS[type]?.fields.some((f) => f.name === d.name && f.needed) || d.name === 'name'));
    if (missing.length) { fail(r.at, `${missing.map((d) => d.label).join(', ')}: ${missing.length === 1 ? 'is' : 'are'} missing`); continue; }
    if (custom) Object.assign(next, formulas(defs, next, opt.now));
    const columns: Values = {}, inside: Values = {};
    for (const d of defs.values()) {
      if (same(next[d.name], was[d.name])) continue;
      if (d.custom) { inside[d.name] = next[d.name] ?? null; continue; }
      const std = KINDS[type]?.fields.find((f) => f.name === d.name);
      if (d.kind === 'money' && std) { const [a, c] = columnsOf(std) as [string, string], m = next[d.name] as { amount: string; currency: string } | null; columns[a] = m?.amount ?? null; columns[c] = m?.currency ?? null; continue; }
      columns[d.name] = next[d.name] ?? null;
      if (`${d.name}_as_typed` in t.columns) columns[`${d.name}_as_typed`] = next[d.name] == null ? null : String(Object.entries(r.values).find(([k]) => defOf(defs, k) === d)?.[1] ?? next[d.name]).trim();
    }
    if (add) for (const [k, v] of Object.entries(opt.columns ?? {})) if (!(k in columns) && k in t.columns) columns[k] = v;
    if (!add && !Object.keys(columns).length && !Object.keys(inside).length) { out.set(r.at, { at: r.at, result: 'skipped', id: r.id!, why: 'nothing is different' }); continue; }
    plans.push({ at: r.at, id: r.id ?? ids.pop()!, add, columns, custom: inside, was, is: next });
  }

  // 3. Values that may exist only once.
  const unique = [...defs.values()].filter((d) => d.id && d.unique), taken = new Map<string, string>();
  if (unique.length) {
    const want = plans.flatMap((p) => unique.filter((d) => p.is[d.name] != null && !same(p.is[d.name], p.was[d.name])).map((d) => ({ field: d.id!, value: uniqueForm(p.is[d.name]) })));
    for (const x of (await tx.query<{ field_id: string; value: string; record_id: string }>(`select u.field_id, u.value, u.record_id from app.unique_value u join jsonb_to_recordset($1::jsonb) as w (field uuid, value text) on w.field = u.field_id and w.value = u.value`, [JSON.stringify(want)])).rows) taken.set(`${x.field_id} ${x.value}`, x.record_id);
    plans = plans.filter((p) => { for (const d of unique) { const v = p.is[d.name]; if (v == null) continue; const k = `${d.id!} ${uniqueForm(v)}`, who = taken.get(k); if (who && who !== p.id) { fail(p.at, `${d.label}: another ${nameOf(type)} already has the value ${String(v).slice(0, 80)}`); return false; } taken.set(k, p.id); } return true; });
  }

  // 4. Into the table, all at once.
  const write = async (list: Plan[], add: boolean) => {
    if (!list.length) return;
    const cols = [...new Set(list.flatMap((p) => Object.keys(p.columns)))], typed = cols.map((c) => `"${c}" ${t.columns[c]}`), data = list.map((p) => { const before: Values = old.get(p.id) ?? {}; return { id: p.id, ...Object.fromEntries(cols.map((c) => [c, c in p.columns ? p.columns[c] : before[c] ?? null])), ...(custom ? { custom: p.custom } : {}) }; });
    const from = `jsonb_to_recordset($1::jsonb) as x (id uuid${typed.map((c) => `, ${c}`).join('')}${custom ? ', custom jsonb' : ''})`, params: unknown[] = [JSON.stringify(data)];
    if (add) {
      const more: [string, string][] = [...(custom ? [['custom', 'jsonb_strip_nulls(x.custom)'] as [string, string]] : []), ...(t.version ? [['created_by', `$${params.push(opt.by)}::uuid`], ['changed_by', `$${params.length}::uuid`]] as [string, string][] : []), ...(isCustom(type) ? [['object_type', `$${params.push(type)}::text`] as [string, string]] : [])];
      await tx.query(`insert into app."${table}" (tenant_id, id${cols.map((c) => `, "${c}"`).join('')}${more.map(([c]) => `, "${c}"`).join('')}) select app.tenant(), x.id${cols.map((c) => `, x."${c}"`).join('')}${more.map(([, v]) => `, ${v}`).join('')} from ${from}`, params);
    } else await tx.query(`update app."${table}" r set ${[...cols.map((c) => `"${c}" = x."${c}"`), ...(custom ? ['custom = jsonb_strip_nulls(r.custom || x.custom)'] : []), ...(t.version ? [`"${t.version}" = r."${t.version}" + 1`, 'changed_at = now()', `changed_by = $${params.push(opt.by)}::uuid`] : [])].join(', ')} from ${from} where r.id = x.id`, params);
  };
  await write(plans.filter((p) => p.add), true); await write(plans.filter((p) => !p.add), false);

  // 5. Rules that the admin wrote. The rows that break one are taken back, and the others stay.
  const broke = await rowsWithRules(tx, type, plans.map((p) => p.id), opt.now);
  if (broke.size) {
    const back = plans.filter((p) => broke.has(p.id));
    for (const p of back) fail(p.at, broke.get(p.id)!.join('; '));
    await tx.query(`delete from app."${table}" where id = any ($1::uuid[])`, [back.filter((p) => p.add).map((p) => p.id)]);
    for (const p of back.filter((x) => !x.add)) await tx.query(`update app."${table}" set (${Object.keys(t.columns).filter((c) => c !== 'id').map((c) => `"${c}"`).join(', ')}) = (select ${Object.keys(t.columns).filter((c) => c !== 'id').map((c) => `"${c}"`).join(', ')} from jsonb_populate_record(null::app."${table}", $2::jsonb)) where id = $1`, [p.id, JSON.stringify(old.get(p.id))]);
    plans = plans.filter((p) => !broke.has(p.id));
  }

  // 6. What stands beside the record: the index, unique values and the history.
  const indexRows: unknown[] = [], uniqueRows: unknown[] = [], gone: { field: string; record: string }[] = [], history: unknown[] = [];
  for (const p of plans) for (const d of defs.values()) {
    if (same(p.is[d.name], p.was[d.name])) continue;
    if (d.id && d.filterable && d.custom) { const v = indexed(d, p.is[d.name]); if (v) indexRows.push({ field_id: d.id, record_id: p.id, ...v }); else gone.push({ field: d.id, record: p.id }); }
    if (d.id && d.unique) { gone.push({ field: d.id, record: p.id }); if (p.is[d.name] != null) uniqueRows.push({ field_id: d.id, value: uniqueForm(p.is[d.name]), record_id: p.id }); }
    if (!p.add && d.history) history.push({ record_type: type, record_id: p.id, field: d.name, was: p.was[d.name] ?? null, is_now: p.is[d.name] ?? null });
  }
  if (gone.length) { const g = JSON.stringify(gone); for (const x of ['field_value', 'unique_value']) await tx.query(`delete from app."${x}" v using jsonb_to_recordset($1::jsonb) as g (field uuid, record uuid) where v.field_id = g.field and v.record_id = g.record`, [g]); }
  if (indexRows.length) await tx.query('insert into app.field_value (tenant_id, field_id, record_id, as_text, as_number, as_time) select app.tenant(), x.* from jsonb_to_recordset($1::jsonb) as x (field_id uuid, record_id uuid, as_text text, as_number float8, as_time timestamptz) on conflict (tenant_id, field_id, record_id) do update set as_text = excluded.as_text, as_number = excluded.as_number, as_time = excluded.as_time', [JSON.stringify(indexRows)]);
  if (uniqueRows.length) await tx.query('insert into app.unique_value (tenant_id, field_id, value, record_id) select app.tenant(), x.* from jsonb_to_recordset($1::jsonb) as x (field_id uuid, value text, record_id uuid)', [JSON.stringify(uniqueRows)]);
  if (history.length) await tx.query(`insert into app.field_change (tenant_id, record_type, record_id, field, was, is_now, by_kind, by_id, action_run_id) select app.tenant(), x.record_type, x.record_id, x.field, x.was, x.is_now, case when $2::uuid is null then 'system' else 'person' end, $2::uuid, $3::uuid from jsonb_to_recordset($1::jsonb) as x (record_type text, record_id uuid, field text, was jsonb, is_now jsonb)`, [JSON.stringify(history), opt.by, opt.runId]);
  for (const p of plans) out.set(p.at, { at: p.at, id: p.id, result: p.add ? 'added' : 'changed', ...(p.add ? {} : { was: Object.fromEntries([...defs.values()].filter((d) => !same(p.is[d.name], p.was[d.name]) && d.kind !== 'formula').map((d) => [d.name, { was: p.was[d.name] ?? null, is: p.is[d.name] ?? null }])) }) });
  return input.map((r) => out.get(r.at)!);
}
