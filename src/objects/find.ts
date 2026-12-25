// Lists, search results and single records. The permission filter is always inside the query, so pages, counts and sums are right.
// The ways and their limits were measured with 10 million contacts: docs/reports/database.md and src/access/lists.ts.
import { hiderFor, neverSees, reachOf, strip, viewerFor } from '../access/reach.ts';
import { FEW_OWNERS, type Viewer } from '../access/lists.ts';
import { clause, isKnown, REACHED, ruleOf } from '../access/rules.ts';
import { Refused, wrong, type Change, type Ref, type Tx } from '../core/action.ts';
import { pageAfter, pageFrom, pageSize } from '../core/define.ts';
import { fieldsOf as named, type Filter, type MaybeFilter } from '../core/filter.ts';
import { columnsOf, KINDS, present, titles, whoIs } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { tables } from '../core/tables.ts';
import { alive, columnOf, COMPUTED, dense, extraFields, where, type Column, type Extra, type Guard, type Sort } from '../core/where.ts';
import { fieldsOf, type Def } from './fields.ts';
import { canBeFound, search } from './search.ts';

export type Row = Record<string, unknown>;
/** Words that people and other programs use for a kind of record. */
const ALSO: Readonly<Record<string, string>> = { case: 'support_case', company: 'account', person: 'contact', task: 'activity', entry: 'activity', user: 'app_user', colleague: 'app_user', view: 'saved_view', field: 'field_def', object: 'object_type', approval_card: 'approval' };
export async function kindOf(tx: Tx, type: string): Promise<string> {
  const t = ALSO[type] ?? type;
  if (!isKnown(t) || (isCustom(t) && !(await tx.query('select 1 from app.object_type where name = $1', [t])).rows.length)) throw wrong('type', `there is no kind of record called ${type.slice(0, 60)}`);
  return t;
}

/** The records of one kind that one person may see, as a piece of SQL over the row r. Lists, exports, reports and segments all start here. */
export interface Scope {
  type: string; table: string; v: Viewer; extra: ReadonlyMap<string, Extra>; params: unknown[]; p(x: unknown): string;
  /** The filter, and nothing about access. */
  cond: string;
  /** Who may see what. */
  may: string;
  /** A field as SQL, if this person may see it at all. */
  column(name: string, use: string): Column;
  /** The same, empty in each row whose value carries a label that isn't meant for this person. */
  open(name: string, use: string): Column;
}
export async function scope(tx: Tx, userId: string, action: string, given: string, filter: MaybeFilter | null | undefined, today = new Date()): Promise<Scope> {
  const type = await kindOf(tx, given), v = await viewerFor(tx, userId, action), { never } = await neverSees(tx, userId), extra = await extraFields(tx, type), params: unknown[] = [], p = (x: unknown) => `$${params.push(x)}`, rule = ruleOf(type);
  if (rule?.by === 'right' && !(v.can?.(rule.right) ?? v.seesAll)) throw new Refused(`this person's role doesn't show ${nameOf(type)} records`, 'not_allowed', { rule: 'role' });
  const guard: Guard = (to, row) => clause(to, v, 'read', p, row);
  const column = (name: string, use: string): Column => {
    const col = columnOf(type, name, extra, 'r', guard), i = name.indexOf('.'), to = i > 0 ? KINDS[type]?.fields.find((f) => f.kind === 'link' && f.name === `${name.slice(0, i)}_id`)?.to ?? '' : type, plain = i > 0 ? name.slice(i + 1) : name;
    const shown = KINDS[to]?.fields.find((f) => columnsOf(f).includes(plain))?.name ?? plain;
    // A hidden field gives the same answer as one that doesn't exist, so nobody can guess its values with a filter.
    if (!col || never.has(`${to}.${shown}`) || never.has(`${to}.*`)) throw wrong(use, `there is no field called ${name.slice(0, 60)} here`);
    return col;
  };
  const locked = (name: string) => `exists (select 1 from app.value_label l join app.label n on n.name = l.label where l.record_type = ${p(type)} and l.record_id = r.id and l.field = ${p(name)} and not n.roles && ${p(v.roles)}::uuid[])`;
  const open = (name: string, use: string): Column => { const c = column(name, use); return v.labels && !name.includes('.') ? { ...c, sql: `(case when ${locked(name)} then null else ${c.sql} end)` } : c; };
  const mine = own(filter, v), fields = [...new Set(named(mine))];
  for (const f of fields) column(f, f);
  const bin = fields.includes('deleted_at') ? alive(type).replace('r.deleted_at is null', 'true') : alive(type);
  const cond = [bin, where(type, mine, extra, params, today, guard), ...(v.labels ? fields.filter((f) => !f.includes('.')).map((f) => `not ${locked(f)}`) : [])].filter((c) => c !== 'true').join(' and ') || 'true';
  return { type, table: tableOf(type), v, extra, params, p, cond, may: clause(type, v, 'read', p), column, open };
}
/** "@me" and "@my team" in a shared view mean whoever looks at it. */
function own(f: MaybeFilter | null | undefined, v: Viewer): MaybeFilter | null | undefined {
  if (!f) return f;
  if ('all' in f && Array.isArray(f.all)) return { all: f.all.map((x) => own(x, v) as Filter) };
  if ('any' in f && Array.isArray(f.any)) return { any: f.any.map((x) => own(x, v) as Filter) };
  const c = f as { value?: unknown };
  return c.value === '@me' ? { ...f, value: v.self ?? null } as Filter : c.value === '@my team' ? { ...f, is: 'in', value: v.owners } as Filter : f;
}

const CAST: Readonly<Record<Sort, string>> = { text: 'text', number: 'numeric', date: 'date', time: 'timestamptz', bool: 'boolean', id: 'uuid', list: 'text' };
/** Columns that always hold something. Only these can use an index in both directions. */
const FULL = new Set(['id', 'created_at', 'changed_at', 'happened_at', 'opened_at', 'number', 'made_at']);
export const titleOf = (type: string): string => (isCustom(type) ? 'name' : KINDS[type]?.title ?? ['name', 'title', 'subject', 'number', 'email', 'slug', 'code'].find((c) => c in tables[tableOf(type)].columns) ?? tables[tableOf(type)].key[0] ?? 'id');
export const MOST_COUNTED = 10_000;
export interface Find { type: string; words?: string | undefined; filter?: MaybeFilter | undefined; sort?: { field: string; down?: boolean | undefined } | undefined; columns?: string[] | undefined; limit?: number | undefined; after?: string | undefined; /** A bigger page without a count, for exports and reports that go through everything. */ page?: number }
export interface Found { rows: Row[]; next?: string; count: number; countIsExact: boolean }

export async function find(tx: Tx, userId: string, q: Find, action = 'record.find'): Promise<Found> {
  if (q.type === 'any') return everywhere(tx, userId, q, action);
  const s = await scope(tx, userId, action, q.type, q.filter), t = tables[tableOf(s.type)], limit = q.page ?? pageSize(q.limit), by = titleOf(s.type), words = q.words?.trim();
  let cond = s.cond, rank = '';
  if (words) {
    if (canBeFound(s.type)) {
      const hits = await search(tx, s.v, words, [s.type], 1000, await onlyNames(tx, userId, s.v, s.type)), ids = s.p(hits.map((h) => h.id));
      cond += ` and r.id = any (${ids}::uuid[])`;
      if (!q.sort) rank = `array_position(${ids}::uuid[], r.id)`;
      if (s.v.labels) cond += ` and not exists (select 1 from app.value_label l join app.label n on n.name = l.label where l.record_type = ${s.p(s.type)} and l.record_id = r.id and l.field = ${s.p(by)} and not n.roles && ${s.p(s.v.roles)}::uuid[])`;
    } else cond += ` and position(lower(${s.p(words)}) in lower(r."${by}"::text)) > 0`;
  }
  const at = q.sort?.field ?? (by in t.columns ? by : t.key[0] ?? Object.keys(t.columns).find((c) => c !== 'tenant_id')!), col = rank ? { sql: rank, is: 'number' as Sort } : s.open(at, 'sort'), down = !rank && (q.sort?.down ?? false), dir = down ? 'desc' : 'asc';
  if (col.is === 'list') throw wrong('sort', 'a list of values has no order');
  const kept = !rank && !s.v.labels && (FULL.has(at) || Boolean(KINDS[s.type]?.fields.some((f) => f.name === at && f.needed)) || (isCustom(s.type) && at === 'name'));
  // Rows with the same number of a row are told apart by their key, so no page skips one or shows it twice.
  const keys = t.key.length ? t.key.map((k) => `r."${k}"`) : ['r.tenant_id'], tie = keys.length === 1 ? keys[0]! : `(${keys.join(` || '/' || `).replaceAll('r."', 'r."')})`, tieSql = keys.length === 1 ? tie : `concat_ws('/', ${keys.join(', ')})`, tieCast = keys.length === 1 && t.columns[t.key[0] ?? ''] !== 'text' ? 'uuid' : 'text';
  const count = q.page ? { count: 0, countIsExact: false } : await counted(tx, s, cond);
  const last = pageFrom<[string | null, string]>(q.after);
  if (q.after && (!Array.isArray(last) || last.length !== 2)) throw wrong('after', 'this is not the end of a page');
  let more = '';
  if (last) {
    const [value, id] = last, idAt = `${s.p(id)}::${tieCast}`;
    if (value === null) more = ` and ${col.sql} is null and ${tieSql} > ${idAt}`;
    else { const x = `${s.p(value)}::${CAST[col.is]}`; more = ` and (${col.sql} ${down ? '<' : '>'} ${x} or (${col.sql} = ${x} and ${tieSql} > ${idAt})${kept ? '' : ` or ${col.sql} is null`})`; }
  }
  const order = (k: string, i: string) => `order by ${k} ${dir}${kept ? '' : ' nulls last'}, ${i}`, n = limit + 1;
  const few = REACHED.has(s.type) && !s.v.seesAll && !rank && s.v.owners.length <= FEW_OWNERS && !s.v.labels;
  const slim = (from: string) => `(select r.id, ${col.sql} as k from ${from} ${order(col.sql, 'r.id')} limit ${n})`;
  let sql: string;
  if (few) {
    // A short list for each owner beats one long scan when there are only a few owners.
    const owners = s.p(s.v.owners), groups = s.p(s.v.groups), all = `${cond}${more}`;
    sql = `with top as (select id, k from (select x.* from unnest(${owners}::uuid[]) as o (id) cross join lateral ${slim(`app."${s.table}" r where ${all} and r.owner_id = o.id`)} x
        union ${slim(`app."${s.table}" r where ${all} and r.id = any (array(select a.record_id from app.record_access a where a.record_type = '${s.type}' and a.group_id = any (${groups}::uuid[])))`)}) y ${order('k', 'id')} limit ${n})
      select r.*, top.k::text as "#k", r.id::text as "#i" from top join app."${s.table}" r on r.id = top.id ${order('top.k', 'top.id')}`;
  } else sql = `select r.*, (${col.sql})::text as "#k", (${tieSql})::text as "#i" from app."${s.table}" r where ${cond}${more} and ${s.may} ${order(col.sql, tieSql)} limit ${n}`;
  const rows = (await tx.query<Row>(...dense(sql, s.params))).rows, page = rows.slice(0, limit), end = rows.length > limit ? page.at(-1) : undefined;
  const wide = (q.columns ?? []).filter((c) => c.includes('.') || COMPUTED.has(c)).map((c) => ({ name: c, col: s.open(c, 'columns') })), far = new Map<string, Row>();
  if (wide.length && page.length) {
    const sql2 = `select r.id::text as id${wide.map((w, i) => `, ${w.col.is === 'date' ? `(${w.col.sql})::text` : w.col.sql} as "c${i}"`).join('')} from app."${s.table}" r where r.id = any (${s.p(page.map((r) => r['#i']))}::uuid[])`;
    for (const r of (await tx.query<Row>(...dense(sql2, s.params))).rows) far.set(String(r.id), Object.fromEntries(wide.map((w, i) => [w.name, r[`c${i}`] ?? null])));
  }
  for (const c of q.columns ?? []) if (!c.includes('.') && !COMPUTED.has(c) && c !== 'version') s.column(c, 'columns');
  const shown = await showRows(tx, userId, s.v, s.type, page.map((r) => { const { '#k': _k, '#i': i, ...row } = r; return { id: String(i), row: { ...present(s.type, row), ...far.get(String(i)) } }; }), q.columns);
  return { rows: shown, ...(end ? { next: pageAfter([end['#k'] ?? null, end['#i']]) } : {}), ...count };
}

/** A count stops at 10,000, and it stops as well when it takes too long. Then the list says "more than". */
async function counted(tx: Tx, s: Scope, cond: string): Promise<{ count: number; countIsExact: boolean }> {
  await tx.query('savepoint counting');
  try {
    await tx.query(`set local statement_timeout = '700ms'`);
    const sql = `select count(*)::int as n from (select 1 from app."${s.table}" r where ${cond} and ${s.may} limit ${MOST_COUNTED + 1}) x`, n = (await tx.query<{ n: number }>(...dense(sql, s.params))).rows[0]!.n;
    await tx.query('rollback to savepoint counting');                            // the limit of time goes back as well
    return { count: Math.min(n, MOST_COUNTED), countIsExact: n <= MOST_COUNTED };
  } catch (e) {
    await tx.query('rollback to savepoint counting');
    if ((e as { code?: string }).code !== '57014') throw e;
    return { count: MOST_COUNTED, countIsExact: false };
  }
}
/** Somebody who can't see a field of this kind may find records by their name alone. */
async function onlyNames(tx: Tx, userId: string, v: Viewer, type: string): Promise<boolean> { return Boolean(v.labels) || [...(await neverSees(tx, userId)).never].some((f) => f.startsWith(`${type}.`)); }

/** Rows as this person may see them, with the names of linked records next to their numbers. */
async function showRows(tx: Tx, userId: string, v: Viewer, type: string, rows: { id: string; row: Row }[], columns?: string[]): Promise<Row[]> {
  const hide = await hiderFor(tx, userId, rows.map((r) => ({ type, id: r.id }))), links = await linkFields(tx, type), refs: Ref[] = [];
  const kept = rows.map((r) => strip(hide, { type, id: r.id }, r.row));
  for (const r of kept) for (const l of links) if (typeof r[l.name] === 'string' && (!columns || columns.includes(l.name))) refs.push({ type: l.to, id: r[l.name] as string });
  const reach = await reachOf(tx, v, refs), names = await titles(tx, refs.filter((x) => reach.has(`${x.type} ${x.id}`)));
  return kept.map((r) => {
    const known = Object.fromEntries(links.flatMap((l) => { const n = typeof r[l.name] === 'string' ? names.get(`${l.to} ${r[l.name] as string}`) : undefined; return n === undefined ? [] : [[l.name, n]]; }));
    const out = columns ? Object.fromEntries(['id', ...columns, ...('version' in r ? ['version'] : [])].filter((c) => c in r).map((c) => [c, r[c]])) : r;
    return Object.keys(known).length ? { ...out, $names: known } : out;
  });
}
const linkCache = new WeakMap<object, Map<string, { name: string; to: string }[]>>();
export async function linkFields(tx: Tx, type: string): Promise<{ name: string; to: string }[]> {
  const kept = linkCache.get(tx) ?? new Map<string, { name: string; to: string }[]>(); linkCache.set(tx, kept);
  if (kept.has(type)) return kept.get(type)!;
  const own = [...(await fieldsOf(tx, type)).values()].flatMap((d) => (d.kind === 'link' && d.to ? [{ name: d.name, to: d.to }] : []));
  const fixed = Object.entries(tables[tableOf(type)].links ?? {}).flatMap(([name, to]) => (own.some((o) => o.name === name) || !tables[to as keyof typeof tables].key.includes('id') ? [] : [{ name, to: to as string }]));
  const out = [...own, ...fixed]; kept.set(type, out);
  return out;
}

/** Looks at every kind of record at once. */
async function everywhere(tx: Tx, userId: string, q: Find, action: string): Promise<Found> {
  const words = q.words?.trim();
  if (!words) throw wrong('words', 'needed to look at every kind of record');
  if (q.filter && Object.keys(q.filter).length) throw wrong('filter', 'needs one kind of record');
  const v = await viewerFor(tx, userId, action), { never } = await neverSees(tx, userId), limit = Math.min(pageSize(q.limit), 100), narrow = Boolean(v.labels) || never.size > 0;
  const hits = await search(tx, v, words, null, limit * 3, narrow), reach = await reachOf(tx, v, hits);
  // Quotes and contracts hang on a deal or a company. Somebody who reaches that one through a team finds them by their number.
  const extra: { type: string; id: string; title: string }[] = [];
  if (!v.seesAll) for (const type of ['quote', 'contract'] as const) {
    const params: unknown[] = [`${words.replace(/[\\%_]/g, '\\$&')}%`], may = clause(type, v, 'read', (x) => `$${params.push(x)}`);
    extra.push(...(await tx.query<{ type: string; id: string; title: string }>(`select '${type}' as type, r.id, r.number as title from app."${type}" r where r.number ilike $1 and r.deleted_at is null and ${may} limit 10`, params)).rows);
  }
  const seen = new Set<string>(), all = [...hits.filter((h) => reach.has(`${h.type} ${h.id}`)), ...extra].filter((h) => { const k = `${h.type} ${h.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const hide = await hiderFor(tx, userId, all.map((h) => ({ type: h.type, id: h.id }))), open = all.filter((h) => !hide({ type: h.type, id: h.id }, titleOf(h.type)));
  const rows = open.slice(0, limit).map((h) => { const i = h.title.indexOf(' · '), name = i < 0 ? h.title : h.title.slice(0, i); return { type: h.type, id: h.id, name, ...(i < 0 || narrow ? {} : { about: h.title.slice(i + 3) }) }; });
  return { rows, count: open.length, countIsExact: hits.length < limit * 3 };
}

// ---------- one record ----------
/** A merged record answers with the one that it went into. */
/** The record and everything that was merged into it. The history of all of them belongs to it now. */
export const withMerged = async (tx: Tx, ref: Ref): Promise<string[]> => [ref.id, ...(await tx.query<{ id: string }>('select old_id as id from app.record_redirect where record_type = $1 and new_id = $2 limit 100', [ref.type, ref.id])).rows.map((r) => r.id)];
export async function follow(tx: Tx, ref: Ref): Promise<Ref> {
  let at = ref;
  for (let i = 0; i < 10; i += 1) { const r = (await tx.query<{ id: string }>('select new_id as id from app.record_redirect where record_type = $1 and old_id = $2', [at.type, at.id])).rows[0]; if (!r) return at; at = { type: at.type, id: r.id }; }
  return at;
}
export interface Moment { at: string; kind: string; words: string; by: Ref; source?: Ref; /** What changed, so that a screen can show it in the language and the time zone of its reader. */ change?: { field: string; label: string; from: unknown; to: unknown } }
const show = (v: unknown): string => (v === null || v === undefined || v === '' ? 'nothing' : typeof v === 'object' ? ('amount' in v ? `${(v as { amount: string }).amount} ${(v as { currency?: string }).currency ?? ''}`.trim() : JSON.stringify(v)) : String(v));

export interface Said { record: Ref; field: string; label: string; from: string; to: string }
/** Changes in the words of the person who reads them: the names of fields and of linked records. What this person may not see stays out. */
export async function say(tx: Tx, userId: string, changes: readonly Change[], most = 300): Promise<Said[]> {
  const open = changes.filter((c) => !c.quiet && !['moved', 'removed'].includes(c.field)).slice(0, most * 4), v = await viewerFor(tx, userId, 'record.get'), hide = await hiderFor(tx, userId, open.map((c) => c.record)), defs = new Map<string, Map<string, Def>>(), linked: Ref[] = [];
  for (const t of new Set(open.map((c) => c.record.type))) defs.set(t, t in KINDS || isCustom(t) ? await fieldsOf(tx, t) : new Map());
  const def = (c: Change) => defs.get(c.record.type)?.get(c.field.replace(/^custom\./, ''));
  for (const c of open) { const d = def(c); if (d?.kind === 'link' && d.to) for (const x of [c.from, c.to]) if (typeof x === 'string') linked.push({ type: d.to, id: x }); }
  const real = (r: Ref) => /^[0-9a-f-]{36}$/.test(r.id), records = open.map((c) => c.record).filter(real), reach = await reachOf(tx, v, [...linked, ...records].filter((r) => isKnown(r.type))), names = await titles(tx, [...linked, ...records].filter((r) => reach.has(`${r.type} ${r.id}`)));
  const word = (d: Def | undefined, x: unknown) => (d?.kind === 'link' && typeof x === 'string' ? names.get(`${d.to ?? ''} ${x}`) ?? (x.startsWith('new-') ? 'the new record' : 'a record you can\'t see') : show(x));
  return open.filter((c) => !hide(c.record, c.field) && (!real(c.record) || !isKnown(c.record.type) || reach.has(`${c.record.type} ${c.record.id}`)))
    .map((c) => { const d = def(c); return { record: { type: c.record.type, id: c.record.id, name: names.get(`${c.record.type} ${c.record.id}`) ?? nameOf(c.record.type) }, field: c.field, label: d?.label ?? c.field.replace(/^custom\./, '').replaceAll('_', ' '), from: word(d, c.from).slice(0, 1000), to: c.field === 'created' ? 'added' : word(d, c.to).slice(0, 1000) }; }).slice(0, most);
}

/** What happened to a record, newest first: emails, calls, meetings, tasks and notes, changed values and files. */
export async function timeline(tx: Tx, userId: string, ref: Ref, limit = 50): Promise<Moment[]> {
  const v = await viewerFor(tx, userId, 'record.get'), params: unknown[] = [ref.type, ref.id], may = clause('activity', v, 'read', (x) => `$${params.push(x)}`);
  const entries = (await tx.query<{ id: string; kind: string; subject: string | null; body: string | null; at: string; owner: string | null; outside: boolean }>(`select r.id, r.kind, r.subject, left(r.body, 400) as body, r.happened_at as at, r.owner_id as owner, r.from_outside as outside
      from app.activity_link l join app.activity r on r.id = l.activity_id where l.record_type = $1 and l.record_id = $2 and ${may} order by r.happened_at desc limit ${limit}`, params)).rows;
  const changes = (await tx.query<{ id: string; field: string; was: unknown; is_now: unknown; by_kind: string; by_id: string | null; at: string }>(`select c.id, c.field, c.was, c.is_now, c.by_kind, c.by_id, uuid_extract_timestamp(c.id) as at from app.field_change c where c.record_type = $1 and c.record_id = any ($2::uuid[]) order by c.id desc limit ${limit}`, [ref.type, await withMerged(tx, ref)])).rows;
  const files = (await tx.query<{ id: string; name: string; made_by: string | null; at: string }>(`select f.id, f.name, f.made_by, f.made_at as at from app.file_link l join app.file f on f.id = l.file_id where l.record_type = $1 and l.record_id = $2 and f.deleted_at is null and f.scan <> 'infected' order by f.made_at desc limit ${limit}`, [ref.type, ref.id])).rows;
  const hide = await hiderFor(tx, userId, [ref]), defs = await fieldsOf(tx, ref.type), open = changes.filter((c) => !hide(ref, c.field)), linked: Ref[] = [];
  for (const c of open) { const d = defs.get(c.field); if (d?.kind === 'link' && d.to) for (const x of [c.was, c.is_now]) if (typeof x === 'string') linked.push({ type: d.to, id: x }); }
  const reach = await reachOf(tx, v, linked), names = await titles(tx, linked.filter((x) => reach.has(`${x.type} ${x.id}`)));
  const link = (field: string, x: unknown): string | undefined => { const d = defs.get(field); return d?.kind === 'link' && d.to && typeof x === 'string' ? d.to : undefined; };
  const word = (field: string, x: unknown) => { const to = link(field, x); return to ? names.get(`${to} ${x as string}`) ?? 'a record you can\'t see' : show(x); };
  const value = (field: string, x: unknown) => { const to = link(field, x), name = to && names.get(`${to} ${x as string}`); return to ? (name ? { type: to, id: x, name } : { type: to }) : typeof x === 'string' ? x.slice(0, 500) : x ?? null; };
  const who = await whoIs(tx, [...entries.map((e) => ({ kind: 'person', id: e.owner })), ...open.map((c) => ({ kind: c.by_kind, id: c.by_id })), ...files.map((f) => ({ kind: 'person', id: f.made_by }))]), nobody: Ref = { type: 'system', id: '00000000-0000-0000-0000-000000000000', name: 'The product' };
  return [
    ...entries.map((e): Moment => ({ at: e.at, kind: e.kind, words: [e.subject, e.body].filter(Boolean).join('\n').slice(0, 500) || e.kind, by: (e.owner && who.get(e.owner)) || nobody, source: { type: 'activity', id: e.id } })),
    ...open.map((c): Moment => ({ at: c.at, kind: 'change', words: `${defs.get(c.field)?.label ?? c.field}: ${word(c.field, c.was)} → ${word(c.field, c.is_now)}`.slice(0, 500), by: (c.by_id && who.get(c.by_id)) || nobody, change: { field: c.field, label: defs.get(c.field)?.label ?? c.field, from: value(c.field, c.was), to: value(c.field, c.is_now) } })),
    ...files.map((f): Moment => ({ at: f.at, kind: 'file', words: f.name, by: (f.made_by && who.get(f.made_by)) || nobody, source: { type: 'file', id: f.id } })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}

/** Records that belong to this one: those that it names, those that name it, and links that an admin added. Only those that this person reaches. */
export async function neighbours(tx: Tx, v: Viewer, ref: Ref, record: Row, most = 25): Promise<Ref[]> {
  const out: Ref[] = [];
  for (const l of await linkFields(tx, ref.type)) if (typeof record[l.name] === 'string' && l.to !== 'app_user') out.push({ type: l.to, id: record[l.name] as string });
  const children = Object.entries(KINDS).filter(([k]) => k !== 'activity').flatMap(([k, x]) => x.fields.filter((f) => f.kind === 'link' && f.to === ref.type).map((f) => ({ type: k, column: f.name })));
  for (const c of children) out.push(...(await tx.query<{ id: string }>(`select r.id from app."${tableOf(c.type)}" r where r."${c.column}" = $1 and r.deleted_at is null order by r.changed_at desc limit ${most}`, [ref.id])).rows.map((r) => ({ type: c.type, id: r.id })));
  if (ref.type === 'account' || ref.type === 'contact') { const me = `${ref.type}_id`, other = ref.type === 'account' ? 'contact' : 'account'; out.push(...(await tx.query<{ id: string }>(`select l.${other}_id as id from app.account_contact l join app.${other} r on r.id = l.${other}_id where l.${me} = $1 and r.deleted_at is null limit ${most}`, [ref.id])).rows.map((r) => ({ type: other, id: r.id }))); }
  for (const f of (await tx.query<{ type: string; name: string }>(`select object_type as type, name from app.field_def where kind = 'link' and settings ->> 'to' = $1 and deleted_at is null and not coalesce((settings ->> 'standard')::boolean, false)`, [ref.type])).rows)
    out.push(...(await tx.query<{ id: string }>(`select r.id from app."${tableOf(f.type)}" r where r.custom ->> $2 = $1 and ${alive(f.type)} limit ${most}`, [ref.id, f.name])).rows.map((r) => ({ type: f.type, id: r.id })));
  out.push(...(await tx.query<{ type: string; id: string }>(`select t.to_type as type, l.to_id as id from app.link l join app.link_type t on t.name = l.link_type where l.from_id = $1 and t.from_type = $2 and l.ended_at is null union select t.from_type, l.from_id from app.link l join app.link_type t on t.name = l.link_type where l.to_id = $1 and t.to_type = $2 and l.ended_at is null limit 100`, [ref.id, ref.type])).rows);
  const once = [...new Map(out.filter((r) => !(r.type === ref.type && r.id === ref.id)).map((r) => [`${r.type} ${r.id}`, r])).values()], reach = await reachOf(tx, v, once), open = once.filter((r) => reach.has(`${r.type} ${r.id}`)), names = await titles(tx, open);
  return open.map((r) => ({ ...r, name: names.get(`${r.type} ${r.id}`) ?? '' })).slice(0, 1000);
}
/** The action that changes fields of a kind of record. A person who may not use it sees the form without inputs. */
export const CHANGES_WITH: Readonly<Record<string, string>> = { account: 'account.update', contact: 'contact.update', lead: 'lead.update', deal: 'deal.update', support_case: 'case.update', quote: 'quote.update', product: 'product.save', campaign: 'campaign.save', activity: 'activity.update' };
export const changesWith = (type: string): string | undefined => (isCustom(type) ? 'custom_record.update' : CHANGES_WITH[type]);
