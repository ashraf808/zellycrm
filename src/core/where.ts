// Turns a condition into SQL. fits() in filter.ts answers for one record, and this answers for millions. A test compares both on the same records.
import { wrong, type Tx } from './action.ts';
import { dayOf, isEmpty, plain, span, type Condition, type Filter, type MaybeFilter } from './filter.ts';
import { columnsOf, KINDS, takesFields, type FieldKind } from './kinds.ts';
import { isCustom, tableOf } from './names.ts';
import { tables } from './tables.ts';

export type Sort = 'text' | 'number' | 'date' | 'time' | 'bool' | 'id' | 'list';
/** One field as SQL. The row is called r. */
export interface Column { sql: string; is: Sort; label: string; kind: FieldKind; custom?: string }
export interface Extra { id: string; name: string; label: string; kind: FieldKind; settings: Record<string, any>; is_needed: boolean; is_unique: boolean; can_filter: boolean; keeps_history: boolean; holds_personal_data: boolean; place: number; help: string | null }

/** The customer's own fields of one kind of record. */
export async function extraFields(tx: Tx, type: string): Promise<Map<string, Extra>> {
  if (!takesFields(type)) return new Map();
  return new Map((await tx.query<Extra>(`select id, name, label, kind, settings, is_needed, is_unique, can_filter, keeps_history, holds_personal_data, place, help from app.field_def where object_type = $1 and deleted_at is null and not coalesce((settings ->> 'standard')::boolean, false) order by place, name`, [type])).rows.map((f) => [f.name, f]));
}
const sortOf = (kind: FieldKind): Sort => (kind === 'number' || kind === 'money' || kind === 'roll-up' ? 'number' : kind === 'date' ? 'date' : kind === 'time' ? 'time' : kind === 'yes or no' ? 'bool' : kind === 'choices' ? 'list' : 'text');
const ofType = (t: string): Sort => (t === 'uuid' ? 'id' : t.endsWith('[]') ? 'list' : t === 'date' ? 'date' : t.startsWith('timestamp') ? 'time' : t === 'boolean' ? 'bool' : /^(integer|smallint|bigint|numeric|double)/.test(t) ? 'number' : 'text');
const kindOf = (is: Sort): FieldKind => ({ text: 'text', number: 'number', date: 'date', time: 'time', bool: 'yes or no', id: 'link', list: 'choices' } as const)[is];
const HIDDEN = new Set(['tenant_id', 'key_hash', 'secret_hash', 'wrapped', 'wrapped_key', 'secret_name', 'sealed', 'custom']);
const LAST = new Set(['account', 'contact', 'lead', 'deal', 'support_case']);
/** Fields that are worked out while a list is read. They stand in no column. */
export const COMPUTED: ReadonlySet<string> = new Set(['last_activity_at', 'last_reply_at', 'next_due_at']);

/** What a person may see of a linked record, as a condition over the row that it names. Without it nothing is filtered. */
export type Guard = (type: string, row: string) => string;
/** Finds a field: a standard one, one of the customer's own, or one of a linked record such as account.country. */
export function columnOf(type: string, name: string, extra: ReadonlyMap<string, Extra>, row = 'r', guard?: Guard): Column | undefined {
  const table = tableOf(type), t = tables[table], standard = KINDS[type]?.fields.find((f) => f.name === name), col = standard ? columnsOf(standard)[0]! : name;
  if (t.columns[col] && !HIDDEN.has(col)) { const is = ofType(t.columns[col]); return { sql: `${row}."${col}"`, is, label: standard?.label ?? col.replaceAll('_', ' '), kind: standard?.kind ?? kindOf(is) }; }
  const own = extra.get(name);
  if (own) {
    const at = `${row}.custom -> '${own.name}'`, text = `${row}.custom ->> '${own.name}'`, is = own.kind === 'formula' ? sortOf((own.settings.gives as FieldKind | undefined) ?? 'text') : sortOf(own.kind);
    const sql = own.kind === 'money' ? `(${at} ->> 'amount')::numeric` : is === 'number' ? `(${text})::numeric` : is === 'date' ? `(${text})::date` : is === 'time' ? `(${text})::timestamptz` : is === 'bool' ? `(${text})::boolean` : is === 'list' ? `(select coalesce(array_agg(v), '{}') from jsonb_array_elements_text(case when jsonb_typeof(${at}) = 'array' then ${at} else '[]' end) v)` : `(${text})`;
    return { sql, is, label: own.label, kind: own.kind, custom: own.name };
  }
  if (name === 'last_activity_at' && LAST.has(type) && row === 'r') return { sql: `(select max(a.happened_at) from app.activity_link l join app.activity a on a.tenant_id = l.tenant_id and a.id = l.activity_id where l.record_type = '${type}' and l.record_id = r.id and a.happened_at <= now())`, is: 'time', label: 'Last contact', kind: 'time' };
  // Our side wrote, called or met them. A draft that nobody sent and an entry in the diary for next week don't count.
  if (name === 'last_reply_at' && LAST.has(type) && row === 'r') return { sql: `(select max(a.happened_at) from app.activity_link l join app.activity a on a.tenant_id = l.tenant_id and a.id = l.activity_id where l.record_type = '${type}' and l.record_id = r.id and not a.from_outside and a.kind in ('email', 'call', 'meeting', 'message') and (a.kind <> 'email' or a.done_at is not null) and a.happened_at <= now())`, is: 'time', label: 'Last answer', kind: 'time' };
  // The next moment by which a case needs something: the first answer, or the solution. Empty while its clocks stand still.
  if (name === 'next_due_at' && type === 'support_case' && row === 'r') return { sql: `(select min(k.due_at) from app.case_clock k where k.tenant_id = r.tenant_id and k.case_id = r.id and k.met_at is null and k.running_since is not null)`, is: 'time', label: 'Due', kind: 'time' };
  const i = name.indexOf('.');
  if (i < 0 || row !== 'r') return undefined;
  const head = name.slice(0, i), rest = name.slice(i + 1), link = KINDS[type]?.fields.find((f) => f.kind === 'link' && (f.name === `${head}_id` || f.name === head)), to = link?.to;
  if (!to || !t.columns[link!.name]) return undefined;
  const there = columnOf(to, rest, new Map(), 'x');
  return there && { ...there, sql: `(select ${there.sql} from app."${tableOf(to)}" x where x.id = r."${link!.name}"${guard ? ` and ${guard(to, 'x')}` : ''})`, label: `${link!.label}: ${there.label}` };
}

/** Gives the condition as SQL over the row r. Every value goes in as a parameter, and every field has to exist. */
export function where(type: string, filter: MaybeFilter | null | undefined, extra: ReadonlyMap<string, Extra>, params: unknown[], today: Date = new Date(), guard?: Guard): string {
  if (!filter || isEmpty(filter)) return 'true';
  const p = (v: unknown) => `$${params.push(v)}`;
  const one = (f: Filter): string => {
    if ('all' in f) return `(${f.all.map(one).join(' and ')})`;
    if ('any' in f) return `(${f.any.map(one).join(' or ')})`;
    return condition(f);
  };
  const condition = (c: Condition): string => {
    const col = columnOf(type, c.field, extra, 'r', guard);
    if (!col) throw wrong(c.field, 'there is no such field here');
    // Emails and web domains are kept in small letters, so their index can be used.
    const x = col.sql, want = plain(c.value), low = col.is === 'text' && !/^r\."(email|domain)"$/.test(x) ? `lower(${x})` : x, list = () => (Array.isArray(want) ? want.map(plain) : typeof want === 'string' ? want.split(',').map((s) => s.trim()) : [want]);
    const num = (v: unknown) => { if (!/^-?\d+(\.\d+)?$/.test(String(v).trim())) throw wrong(c.field, `"${String(v)}" is not a number`); return `${p(String(v))}::numeric`; };
    const moment = (v: unknown) => { const d = new Date(String(dayOf(v, today))); if (Number.isNaN(d.getTime())) throw wrong(c.field, `"${String(v)}" is not a date`); return `${p(d.toISOString())}::timestamptz`; };
    const at = col.is === 'date' ? `(${x}::timestamp at time zone 'utc')` : x;
    const id = (v: unknown) => { if (!/^[0-9a-f-]{36}$/i.test(String(v))) throw wrong(c.field, 'needs the number of a record'); return `${p(String(v))}::uuid`; };
    const value = (v: unknown): string => (col.is === 'number' ? num(v) : col.is === 'date' || col.is === 'time' ? moment(v) : col.is === 'bool' ? `${p(String(v) === 'true')}::boolean` : col.is === 'id' ? id(v) : `lower(${p(String(v))})`);
    const left = col.is === 'date' ? at : low, none = want === null || want === undefined || want === '';
    if (c.is === 'empty') return col.is === 'list' ? `coalesce(cardinality(${x}), 0) = 0` : col.is === 'text' ? `coalesce(${x}, '') = ''` : `${x} is null`;
    if (c.is === 'filled') return col.is === 'list' ? `coalesce(cardinality(${x}), 0) > 0` : col.is === 'text' ? `coalesce(${x}, '') <> ''` : `${x} is not null`;
    if (col.is === 'list') {
      const inside = (v: unknown) => `exists (select 1 from unnest(${x}) v where lower(v::text) = lower(${p(String(v))}))`;
      if (c.is === 'has' || c.is === '=') return inside(want);
      if (c.is === 'in') return `(${list().map(inside).join(' or ') || 'false'})`;
      throw wrong(c.field, `a list can't be compared with ${c.is}`);
    }
    if (none && (c.is === '=' || c.is === '!=')) return col.is === 'text' ? `coalesce(${x}, '') ${c.is === '=' ? '=' : '<>'} ''` : `${x} is ${c.is === '=' ? '' : 'not '}null`;
    const own = col.custom ? extra.get(col.custom) : undefined;
    if (own?.can_filter && own.settings.indexed && ['=', '<', '<=', '>', '>=', 'in'].includes(c.is) && ['text', 'number', 'date', 'time'].includes(col.is)) {
      const as = col.is === 'text' ? 'as_text' : col.is === 'number' ? 'as_number' : 'as_time', v = (y: unknown) => (col.is === 'number' ? num(y).replace('::numeric', '::float8') : value(y));
      const test = c.is === 'in' ? list().map((y) => `f.${as} = ${v(y)}`).join(' or ') || 'false' : `f.${as} ${c.is} ${v(want)}`;
      return `r.id in (select f.record_id from app.field_value f where f.field_id = ${p(own.id)}::uuid and (${test}))`;
    }
    switch (c.is) {
      case '=': return `coalesce(${left} = ${value(want)}, false)`;
      case '!=': return `${left} is distinct from ${value(want)}`;
      case '<': case '<=': case '>': case '>=': return `coalesce(${left} ${c.is} ${value(want)}, false)`;
      case 'has': return `coalesce(position(lower(${p(String(want ?? ''))}) in lower(${x}::text)) > 0, false)`;
      case 'starts': return `coalesce(starts_with(lower(${x}::text), lower(${p(String(want ?? ''))})), false)`;
      case 'in': { const l = list(); return l.length ? `coalesce(${left} in (${l.map(value).join(', ')}), false)` : 'false'; }
      case 'within': {
        if (col.is !== 'date' && col.is !== 'time') throw wrong(c.field, 'only a date can lie within a span of time');
        let s: [Date, Date]; try { s = span(want, today); } catch (e) { throw wrong(c.field, (e as Error).message); }
        return `coalesce(${at} >= ${p(s[0].toISOString())}::timestamptz and ${at} < ${p(s[1].toISOString())}::timestamptz, false)`;
      }
    }
  };
  return one(filter as Filter);
}
/** Only the values that a query names go along with it, because PostgreSQL refuses a parameter that nobody uses. */
export function dense(sql: string, params: readonly unknown[]): [string, unknown[]] {
  const at = new Map<string, number>(), out: unknown[] = [];
  return [sql.replace(/\$(\d+)/g, (_, n: string) => { if (!at.has(n)) { out.push(params[Number(n) - 1]); at.set(n, out.length); } return `$${at.get(n)!}`; }), out];
}
/** The rows of one kind that are not in the recycle bin. */
export const alive = (type: string, row = 'r'): string => { const t = tables[tableOf(type)]; return [t.bin ? `${row}.deleted_at is null` : 'true', ...(isCustom(type) ? [`${row}.object_type = '${type.replace(/[^a-z0-9_]/g, '')}'`] : [])].join(' and '); };
/** One record with every value that a condition may look at, for fits(). */
export async function factsOf(tx: Tx, type: string, id: string, fields: readonly string[]): Promise<Record<string, unknown> | undefined> {
  const extra = await extraFields(tx, type), cols = fields.flatMap((f) => { const c = columnOf(type, f, extra); return c ? [[f, c] as const] : []; });
  const row = (await tx.query<Record<string, unknown>>(`select 1 as "#"${cols.map(([, c], i) => `, ${c.is === 'date' ? `${c.sql}::text` : c.sql} as "f${i}"`).join('')} from app."${tableOf(type)}" r where r.id = $1`, [id])).rows[0];
  return row && Object.fromEntries(cols.map(([f], i) => { const v = row[`f${i}`]; return [f, v instanceof Date ? v.toISOString() : v]; }));
}
/** Does this record meet the condition right now? The database answers, so it is the same answer as in a list. */
export async function meets(tx: Tx, type: string, id: string, filter: MaybeFilter | null | undefined, today?: Date): Promise<boolean> {
  if (!filter || isEmpty(filter)) return true;
  const p: unknown[] = [id], sql = where(type, filter, await extraFields(tx, type), p, today);
  return (await tx.query(`select 1 from app."${tableOf(type)}" r where r.id = $1 and ${sql}`, p)).rows.length > 0;
}
/** Refuses a condition that names a field which doesn't exist, before it is saved anywhere. */
export async function sound(tx: Tx, type: string, filter: MaybeFilter | null | undefined): Promise<void> { where(type, filter, await extraFields(tx, type), []); }
