// Values in double braces, such as {{record.name}}, {{record.owner.manager_id}} or {{today + 3 days at 09:00}}.
// This is the whole language: a path into a record or an earlier step, and a span of time. It can't reach files, the network or anything that the person behind the automation may not see.
import { Refused, system, wrong, type Around, type Ref, type Tx } from '../core/action.ts';
import { fits, plain, type Condition, type Filter, type MaybeFilter } from '../core/filter.ts';
import { KINDS, readBack, titles } from '../core/kinds.ts';
import { firstName, isCustom, nameOf, tableOf } from '../core/names.ts';
import { tables } from '../core/tables.ts';
import { extraFields, factsOf } from '../core/where.ts';
import { Work } from '../core/work.ts';
import { addDays, clockAt, homeZone, isZone, moment, weekdayOf } from '../core/zones.ts';
import type { Names } from './steps.ts';

export { moment };

const PLACE = /\{\{\s*([^{}]{1,200}?)\s*\}\}/g, ONLY = /^\s*\{\{\s*([^{}]{1,200}?)\s*\}\}\s*$/;
const PATH = /^([a-z][a-z0-9_]*)((?:\.[A-Za-z0-9_]+)*)(?:\s*([+-])\s*(\d{1,4})\s+(minute|hour|day|week|working day)s?)?(?:\s+at\s+(([01]?\d|2[0-3]):[0-5]\d))?$/;
export type Unit = 'minute' | 'hour' | 'day' | 'week' | 'working day';
export interface Path { root: string; rest: string; plus?: { n: number; unit: Unit }; at?: string }
export function pathOf(text: string): Path | undefined {
  const m = PATH.exec(text.trim());
  return m ? { root: m[1]!, rest: m[2]!.slice(1), ...(m[4] ? { plus: { n: (m[3] === '-' ? -1 : 1) * Number(m[4]), unit: m[5] as Unit } } : {}), ...(m[6] ? { at: m[6].padStart(5, '0') } : {}) } : undefined;
}
/** Everything that stands in double braces, wherever it is. */
export function placesIn(v: unknown): string[] {
  if (typeof v === 'string') return [...v.matchAll(PLACE)].map((m) => m[1]!);
  if (Array.isArray(v)) return v.flatMap(placesIn);
  return v && typeof v === 'object' ? Object.values(v).flatMap(placesIn) : [];
}
/** Names that always mean the same. No step may take one of them. */
export const ROOTS: ReadonlySet<string> = new Set(['record', 'start', 'input', 'now', 'today', 'admin', 'company', 'item']);
/** Kinds of record that are people. They have a first name, which is part of their name. */
export const PEOPLE: ReadonlySet<string> = new Set(['contact', 'lead', 'app_user']);
/** An email or a call has no name of its own. These mean the person, the company or the deal that it belongs to. */
export const BESIDE: ReadonlySet<string> = new Set(['lead', 'contact', 'account', 'deal', 'support_case', 'quote', 'contract', 'campaign']);

/** When people work here. The service module knows the real hours and holidays. Without it, Monday to Friday count. */
export interface Office { zone: string; days: readonly number[]; holidays: ReadonlySet<string> }
export async function officeOf(tx: Tx, around: Around): Promise<Office> {
  const o = (await new Work(tx, system(), { ...around, runId: '' }).ask('office.hours')) as { zone?: string; days?: number[]; holidays?: string[] };
  return { zone: o.zone && isZone(o.zone) ? o.zone : await homeZone(tx), days: o.days?.length ? o.days : [1, 2, 3, 4, 5], holidays: new Set(o.holidays ?? []) };
}
const hm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
/** So many working days later, at the same time of day. What comes in on a Sunday counts from the start of Monday. */
export function workingDays(o: Office, from: Date, n: number): Date {
  const open = (day: string) => o.days.includes(weekdayOf(day)) && !o.holidays.has(day), c = clockAt(o.zone, from), step = n < 0 ? -1 : 1;
  let day = c.date, minutes = c.minutes;
  if (!open(day)) { minutes = 0; for (let i = 0; !open(day) && i < 400; i += 1) day = addDays(day, 1); }
  for (let left = Math.abs(n), i = 0; left > 0 && i < 4000; i += 1) { day = addDays(day, step); if (open(day)) left -= 1; }
  return new Date(moment(o.zone, day, hm(minutes)));
}

/** What a step can see while it runs. */
export interface Scene {
  tx: Tx; around: Around; automation: { id: string; ownerId: string };
  start: Record<string, unknown>; input: unknown; names: Names; record: Ref | null; office: Office; now: Date;
  /** Rows that were read in this step already. */
  seen: Map<string, Record<string, unknown>>;
}
const isRef = (v: unknown): v is Ref => typeof v === 'object' && v !== null && typeof (v as Ref).type === 'string' && typeof (v as Ref).id === 'string';
export const asRef = (v: unknown): Ref | undefined => (isRef(v) ? { type: v.type, id: v.id } : undefined);

/** Where a link field leads: the owner of a deal, the manager of a person, or a link that the customer added. */
export async function linkOf(tx: Tx, type: string, head: string): Promise<{ field: string; to: string } | undefined> {
  const f = KINDS[type]?.fields.find((x) => x.kind === 'link' && (x.name === `${head}_id` || x.name === head)); if (f?.to) return { field: f.name, to: f.to };
  const links = tables[tableOf(type)].links as Record<string, string> | undefined; if (!isCustom(type) && links?.[`${head}_id`]) return { field: `${head}_id`, to: links[`${head}_id`]! };
  if (!isCustom(type) && type === 'app_user' && head === 'manager') return { field: 'manager_id', to: 'app_user' };
  const own = (await extraFields(tx, type)).get(head); return own?.kind === 'link' && typeof own.settings.to === 'string' ? { field: head, to: own.settings.to } : undefined;
}
/** Reads a value of a record with the eyes of the person behind the automation. */
export async function read(s: Scene, ref: Ref, rest: string): Promise<unknown> {
  if (!rest) return { type: ref.type, id: ref.id };
  if (rest === 'id' || rest === 'type') return ref[rest];
  const who = s.automation.ownerId, key = `${ref.type} ${ref.id}`, dot = rest.indexOf('.'), head = dot < 0 ? rest : rest.slice(0, dot);
  let row = s.seen.get(key);
  if (!row) {
    const no = await s.around.permissions.mayDo(s.tx, who, 'record.get', [{ type: ref.type, id: ref.id, need: 'read' }], system(s.automation.id, 'automation', who));
    if (no) throw new Refused(`the person who looks after this automation can't see this ${nameOf(ref.type)}`, 'not_allowed', { rule: 'reach' });
    row = await readBack(s.tx, ref); if (row.deleted) throw new Refused(`this ${nameOf(ref.type)} isn't there any more`, 'not_found');
    s.seen.set(key, row);
  }
  if (dot >= 0) {
    const link = await linkOf(s.tx, ref.type, head); if (!link) throw wrong(rest, `a ${nameOf(ref.type)} has no ${head.replaceAll('_', ' ')}`);
    const to = await read(s, ref, link.field); return typeof to === 'string' ? read(s, { type: link.to, id: to }, rest.slice(dot + 1)) : null;
  }
  const hide = await s.around.permissions.hidden?.(s.tx, who, [ref]);
  if (hide?.(ref, head)) throw new Refused(`the person who looks after this automation may not see ${head.replaceAll('_', ' ')}`, 'not_allowed', { rule: 'hidden fields' });
  if (head === 'first_name' && PEOPLE.has(ref.type) && typeof row.name === 'string') return firstName(row.name);
  if (head in row) return row[head];
  const facts = await factsOf(s.tx, ref.type, ref.id, [head]); if (facts && head in facts) return facts[head];
  // A field of the customer's own that is empty isn't in the row.
  if ((await extraFields(s.tx, ref.type)).has(head)) return null;
  throw wrong(rest, `a ${nameOf(ref.type)} has no ${head.replaceAll('_', ' ')}`);
}
/** The records that something belongs to: the lead of an email, the deal of a quote. */
export async function beside(tx: Tx, ref: Ref): Promise<Ref[]> {
  if (ref.id.length !== 36) return [];
  if (ref.type === 'activity') return (await tx.query<Ref>('select record_type as type, record_id as id from app.activity_link where activity_id = $1 order by record_type, record_id', [ref.id])).rows;
  if (ref.type === 'chat') return (await tx.query<{ id: string | null }>('select contact_id as id from app.chat where id = $1', [ref.id])).rows.flatMap((r) => (r.id ? [{ type: 'contact', id: r.id }] : []));
  if (ref.type === 'form_entry') return (await tx.query<{ id: string | null }>('select lead_id as id from app.form_entry where id = $1', [ref.id])).rows.flatMap((r) => (r.id ? [{ type: 'lead', id: r.id }] : []));
  const links = (KINDS[ref.type]?.fields ?? []).filter((f) => f.kind === 'link' && f.to && f.to in KINDS);
  if (!links.length || isCustom(ref.type)) return [];
  const row = (await tx.query<Record<string, string | null>>(`select ${links.map((l) => `"${l.name}"`).join(', ')} from app."${tableOf(ref.type)}" where id = $1`, [ref.id])).rows[0];
  return row ? links.flatMap((l) => (row[l.name] ? [{ type: l.to!, id: row[l.name]! }] : [])) : [];
}
const into = (v: unknown, rest: string): unknown => (rest ? rest.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), v) : v);

async function base(s: Scene, p: Path): Promise<unknown> {
  if (p.root in s.names) { const v = s.names[p.root], ref = asRef(v); return ref ? read(s, ref, p.rest) : into(v, p.rest); }
  switch (p.root) {
    case 'now': return s.now.toISOString();
    case 'today': return clockAt(s.office.zone, s.now).date;
    case 'start': return into(s.start, p.rest);
    case 'input': return into(s.input, p.rest);
    case 'admin': return read(s, { type: 'app_user', id: s.automation.ownerId }, p.rest);
    case 'company': return into({ name: (await s.tx.query<{ name: string | null }>(`select settings ->> 'name' as name from app.tenant`)).rows[0]?.name ?? null }, p.rest || 'name');
    case 'record': if (!s.record) throw wrong('record', 'this automation runs without a record'); return read(s, s.record, p.rest);
  }
  if (BESIDE.has(p.root) && s.record) { const to = s.record.type === p.root ? s.record : (await beside(s.tx, s.record)).find((r) => r.type === p.root); return to ? read(s, to, p.rest) : null; }
  throw wrong(p.root, 'nothing here has this name');
}
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
export function later(o: Office, v: string, plus: { n: number; unit: Unit }): string {
  const { n, unit } = plus;
  if (isDay(v) && (unit === 'day' || unit === 'week')) return addDays(v, unit === 'week' ? 7 * n : n);
  const from = isDay(v) ? new Date(moment(o.zone, v, '00:00')) : new Date(v);
  if (unit === 'working day') { const at = workingDays(o, from, n); return isDay(v) ? clockAt(o.zone, at).date : at.toISOString(); }
  // A day later means the same time on the clock, also when the clocks change in between.
  if (unit === 'day' || unit === 'week') { const c = clockAt(o.zone, from); return new Date(moment(o.zone, addDays(c.date, unit === 'week' ? 7 * n : n), hm(c.minutes)) + (from.getTime() % 60_000)).toISOString(); }
  return new Date(from.getTime() + n * (unit === 'hour' ? 3_600_000 : 60_000)).toISOString();
}
export async function valueOf(s: Scene, text: string): Promise<unknown> {
  const p = pathOf(text); if (!p) throw wrong(text, 'can\'t be read as a value');
  let v = await base(s, p);
  if (v === null || v === undefined || (!p.plus && !p.at)) return v ?? null;
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw wrong(text, 'only a day or a moment can move in time');
  if (p.plus) v = later(s.office, v, p.plus);
  return p.at ? new Date(moment(s.office.zone, isDay(v as string) ? v as string : clockAt(s.office.zone, new Date(v as string)).date, p.at)).toISOString() : v;
}
/** A value inside a sentence, as people write it. */
export async function asText(s: Scene, v: unknown): Promise<string> {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) { const out: string[] = []; for (const x of v.slice(0, 50)) out.push(await asText(s, x)); return out.filter(Boolean).join(', '); }
  const ref = asRef(v); if (ref) return (await titles(s.tx, [ref])).get(`${ref.type} ${ref.id}`) ?? '';
  if (typeof v === 'object') return 'amount' in v ? `${Number((v as { amount: string }).amount).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${(v as { currency?: string }).currency ?? ''}`.trim() : JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const t = String(v);
  if (isDay(t)) return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${t}T00:00:00Z`));
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t)) return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: s.office.zone }).format(new Date(t));
  return t;
}
/** Fills in every value. One that stands alone keeps its kind, such as a sum of money, and is left out when it is empty. */
export async function fillIn(s: Scene, v: unknown, deep = 0): Promise<unknown> {
  if (typeof v === 'string') {
    // An input of its own that is empty is left out. Inside a change, empty means that the field gets empty.
    const only = ONLY.exec(v); if (only) return (await valueOf(s, only[1]!)) ?? (deep > 1 ? null : undefined);
    let out = '', at = 0;
    for (const m of v.matchAll(PLACE)) { out += v.slice(at, m.index) + await asText(s, await valueOf(s, m[1]!)); at = m.index + m[0].length; }
    return out + v.slice(at);
  }
  if (Array.isArray(v)) { const out: unknown[] = []; for (const x of v) { const y = await fillIn(s, x, 1); if (y !== undefined) out.push(...(typeof x === 'string' && Array.isArray(y) && ONLY.test(x) ? y : [y])); } return out; }
  if (v && typeof v === 'object') { const out: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) { const y = await fillIn(s, x, deep + 1); if (y !== undefined) out[k] = y; } return out; }
  return v;
}

/** A condition names record.country or a step. A field alone means the record. */
export const longName = (field: string, names: Names | ReadonlySet<string>): string => { const root = field.split('.')[0]!; return ROOTS.has(root) || BESIDE.has(root) || (names instanceof Set ? names.has(root) : root in names) ? field : `record.${field}`; };
/** Is the condition true at this moment? */
export async function isTrue(s: Scene, when: MaybeFilter): Promise<boolean> {
  const facts: Record<string, unknown> = {};
  const one = async (f: Filter): Promise<Filter> => {
    if ('all' in f || 'any' in f) { const out: Filter[] = []; for (const x of 'all' in f ? f.all : (f as { any: Filter[] }).any) out.push(await one(x)); return 'all' in f ? { all: out } : { any: out }; }
    const c = f as Condition, field = longName(c.field, s.names);
    facts[field] = plain(await valueOf(s, field)); return { field, is: c.is, ...(c.value === undefined ? {} : { value: await fillIn(s, c.value) }) };
  };
  return Object.keys(when).length === 0 || fits(await one(when as Filter), facts, s.now);
}
