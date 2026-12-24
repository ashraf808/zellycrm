// The one language for conditions: lists, segments, forms, sharing rules, routing, approval policies and automations all use it.
// It is data and never code, so nobody can make the product run something with it.
import { z } from 'zod';

export const COMPARISONS = ['=', '!=', '<', '<=', '>', '>=', 'has', 'starts', 'in', 'empty', 'filled', 'within'] as const;
export type Comparison = (typeof COMPARISONS)[number];
export interface Condition { field: string; is: Comparison; value?: unknown }
export type Filter = Condition | { all: Filter[] } | { any: Filter[] };

export const Filter: z.ZodType<Filter> = z.lazy(() => z.union([
  z.strictObject({ field: z.string().max(100), is: z.enum(COMPARISONS), value: z.unknown().optional() }) as z.ZodType<Condition>,
  z.strictObject({ all: z.array(Filter).min(1).max(50) }),
  z.strictObject({ any: z.array(Filter).min(1).max(50) }),
]));

/** Settings store {} for "always". */
export type MaybeFilter = Filter | Record<string, never>;
export const isEmpty = (f: MaybeFilter | null | undefined): boolean => !f || Object.keys(f).length === 0;
/** The names of all fields that a filter looks at. */
export function fieldsOf(f: MaybeFilter | null | undefined): string[] {
  if (!f || isEmpty(f)) return [];
  if ('all' in f) return [...new Set((f as { all: Filter[] }).all.flatMap(fieldsOf))];
  if ('any' in f) return [...new Set((f as { any: Filter[] }).any.flatMap(fieldsOf))];
  return [(f as Condition).field];
}

/** Does this record fit? A value may be plain, an amount with its currency, a link to a record, or a list. */
export function fits(f: MaybeFilter | null | undefined, record: Record<string, unknown>, today: Date = new Date()): boolean {
  if (!f || isEmpty(f)) return true;
  if ('all' in f) return (f as { all: Filter[] }).all.every((x) => fits(x, record, today));
  if ('any' in f) return (f as { any: Filter[] }).any.some((x) => fits(x, record, today));
  const c = f as Condition, have = plain(record[c.field]), dated = typeof have === 'string' && /^\d{4}-\d{2}-\d{2}/.test(have), want = dated && c.is !== 'within' ? dayOf(plain(c.value), today) : plain(c.value);
  const nothing = have === null || have === undefined || have === '' || (Array.isArray(have) && have.length === 0);
  if (c.is === 'empty') return nothing;
  if (c.is === 'filled') return !nothing;
  if (c.is === '=' && (want === null || want === undefined || want === '')) return nothing;
  if (c.is === '!=') return nothing ? !(want === null || want === undefined || want === '') : compare(have, want) !== 0;
  if (nothing) return false;
  if (Array.isArray(have)) return c.is === 'has' || c.is === '=' ? have.some((x) => compare(x, want) === 0) : c.is === 'in' ? have.some((x) => asList(want).some((y) => compare(x, y) === 0)) : false;
  switch (c.is) {
    case '=': return compare(have, want) === 0;
    case '<': return compare(have, want) < 0;
    case '<=': return compare(have, want) <= 0;
    case '>': return compare(have, want) > 0;
    case '>=': return compare(have, want) >= 0;
    case 'has': return String(have).toLowerCase().includes(String(want ?? '').toLowerCase());
    case 'starts': return String(have).toLowerCase().startsWith(String(want ?? '').toLowerCase());
    case 'in': return asList(want).some((x) => compare(have, x) === 0);
    case 'within': { const [from, to] = span(want, today), at = new Date(String(have)); return !Number.isNaN(at.getTime()) && at >= from && at < to; }
  }
}
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v.map(plain) : typeof v === 'string' ? v.split(',').map((x) => x.trim()) : [v]);
/** An amount counts with its number, and a link with its ID. */
export function plain(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(plain);
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object') { const o = v as Record<string, unknown>; return 'amount' in o ? o.amount : 'id' in o ? o.id : v; }
  return v;
}
/** Below 0, 0 or above 0. Numbers compare as numbers, times as times, and everything else as text without caring about capitals. */
export function compare(a: unknown, b: unknown): number {
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b) ? 0 : 1;
  const isNumber = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()));
  if (isNumber(a) && isNumber(b)) return Number(a) - Number(b);
  const isTime = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
  if (isTime(a) && isTime(b)) return new Date(String(a)).getTime() - new Date(String(b)).getTime();
  const x = String(a ?? '').toLowerCase(), y = String(b ?? '').toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}
/** Words for a day count from today, so that a saved view stays right: "today", "yesterday", "tomorrow", "14 days ago", "in 30 days". Anything else stays as it is. */
export function dayOf(value: unknown, today: Date = new Date()): unknown {
  if (typeof value !== 'string') return value;
  const m = /^(?:(today)|(yesterday)|(tomorrow)|(\d{1,4}) days? ago|in (\d{1,4}) days?)$/i.exec(value.trim()); if (!m) return value;
  const n = m[1] ? 0 : m[2] ? -1 : m[3] ? 1 : m[4] ? -Number(m[4]) : Number(m[5]);
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + n)).toISOString().slice(0, 10);
}
/** "within" takes { from, to }, or words such as "last 30 days", "next 14 days", "this month", "last quarter", "today". The end is the first moment after it. */
export function span(value: unknown, today: Date = new Date()): [Date, Date] {
  if (value && typeof value === 'object' && 'from' in value && 'to' in value) return [new Date(String((value as { from: unknown }).from)), new Date(String((value as { to: unknown }).to))];
  const words = String(value ?? '').trim().toLowerCase(), day = 86_400_000, start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const n = /^(last|next) (\d{1,4}) days?$/.exec(words);
  if (n) return n[1] === 'last' ? [new Date(start.getTime() - Number(n[2]) * day), new Date(start.getTime() + day)] : [start, new Date(start.getTime() + (Number(n[2]) + 1) * day)];
  if (words === 'today') return [start, new Date(start.getTime() + day)];
  const unit = /^(last|this|next) (week|month|quarter|year)$/.exec(words);
  if (!unit) throw new RangeError(`"${String(value)}" is not a span of time. Use a period, or words such as "last 30 days" or "this month"`);
  const by = unit[1] === 'last' ? -1 : unit[1] === 'next' ? 1 : 0, y = today.getUTCFullYear(), m = today.getUTCMonth();
  if (unit[2] === 'week') { const monday = new Date(start.getTime() - ((start.getUTCDay() + 6) % 7) * day); return [new Date(monday.getTime() + by * 7 * day), new Date(monday.getTime() + (by + 1) * 7 * day)]; }
  const size = unit[2] === 'month' ? 1 : unit[2] === 'quarter' ? 3 : 12, first = Math.floor(m / size) * size + by * size;
  return [new Date(Date.UTC(y, first, 1)), new Date(Date.UTC(y, first + size, 1))];
}
