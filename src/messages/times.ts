// Free times and meetings. Working hours come from the calendar of each person, or from the page where others book.
import { z } from 'zod';
import { broken, type Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import { clockAt, zonesOf } from './consent.ts';
import type { OpenHours, Span } from './ports.ts';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export const WORKDAYS: OpenHours = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, [['09:00', '17:00']]])) as OpenHours;
const Spans = z.array(z.tuple([z.string(), z.string()])).optional();
/** The open hours of a week, day by day, each with a start and an end such as "09:00". */
export const Hours = z.object({ mon: Spans, tue: Spans, wed: Spans, thu: Spans, fri: Spans, sat: Spans, sun: Spans }).meta({ is: 'hours' });
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Hours as people write them, such as {"mon": [["09:00", "12:00"], ["13:00", "17:00"]]}. */
export function soundHours(given: unknown): OpenHours {
  const out: OpenHours = {};
  for (const [day, spans] of Object.entries((given ?? {}) as Record<string, unknown>)) {
    if (!(DAYS as readonly string[]).includes(day) || !Array.isArray(spans)) throw broken('open hours look like {"mon": [["09:00", "17:00"]]}, with mon, tue, wed, thu, fri, sat or sun');
    out[day as 'mon'] = spans.map((s) => { const [a, b] = Array.isArray(s) ? s : []; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(a)) || !/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(String(b)) || minutes(String(a)) >= minutes(String(b))) throw broken(`the hours of ${day} need a beginning and a later end, such as ["09:00", "17:00"]`); return [String(a), String(b)] as [string, string]; });
  }
  if (!Object.values(out).some((x) => x!.length)) throw broken('at least one day needs open hours');
  return out;
}
/** Does this span lie in the open hours, seen from this time zone? It may not run over midnight. */
export function isOpen(hours: OpenHours, zone: string, from: Date, to: Date): boolean {
  const a = clockAt(zone, from), b = clockAt(zone, new Date(to.getTime() - 60_000));
  return a.date === b.date && (hours[DAYS[a.weekday]!] ?? []).some(([x, y]) => a.minutes >= minutes(x) && b.minutes < minutes(y));
}
const overlaps = (a: Span, from: Date, to: Date) => new Date(a.from) < to && new Date(a.to) > from;
export interface Side { hours: OpenHours; zones: readonly string[]; busy: readonly Span[] }
export const guestSide = (country: string | null): Side | undefined => { const z = zonesOf(country); return z.length ? { hours: WORKDAYS, zones: z.length > 4 ? [z[0]!, z.at(-1)!] : z, busy: [] } : undefined; };
/** Times that fit, at most two a day, so that somebody has a real choice between days. fitsAll says that it lies in the working hours of everybody. */
export function freeTimes(host: Side, guests: readonly Side[], q: { minutes: number; from: Date; to: Date; now: Date; most: number; step?: number }): { startsAt: string; minutes: number; fitsAll: boolean }[] {
  const out: { startsAt: string; minutes: number; fitsAll: boolean }[] = [], step = (q.step ?? 30) * 60_000, day = new Map<string, number>(), spare: typeof out = [];
  const first = Math.max(q.from.getTime(), q.now.getTime() + 2 * 3_600_000);          // nobody can come in ten minutes
  for (let t = Math.ceil(first / step) * step; t + q.minutes * 60_000 <= q.to.getTime() && out.length < q.most; t += step) {
    const from = new Date(t), to = new Date(t + q.minutes * 60_000);
    if (!host.zones.every((z) => isOpen(host.hours, z, from, to)) || host.busy.some((b) => overlaps(b, from, to)) || guests.some((g) => g.busy.some((b) => overlaps(b, from, to)))) continue;
    const fitsAll = guests.every((g) => g.zones.every((z) => isOpen(g.hours, z, from, to))), d = clockAt(host.zones[0]!, from).date, x = { startsAt: from.toISOString(), minutes: q.minutes, fitsAll };
    if ((day.get(d) ?? 0) >= 2) continue;
    if (fitsAll) { out.push(x); day.set(d, (day.get(d) ?? 0) + 1); t += 3 * 3_600_000 - step; } else if (spare.length < q.most) spare.push(x);
  }
  return [...out, ...spare.slice(0, Math.max(0, q.most - out.length))].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
/** Every meeting in the CRM in which this person is host or guest. */
export const meetingsOf = async (tx: Tx, userId: string, from: Date, to: Date, but?: string): Promise<Span[]> => (await tx.query<{ from: string; to: string }>(
  `select m.starts_at as "from", m.ends_at as "to" from app.meeting m join app.activity a on a.id = m.activity_id where m.status in ('planned', 'moved') and m.starts_at < $3 and m.ends_at > $2 and ($4::uuid is null or m.activity_id <> $4)
     and (a.owner_id = $1 or exists (select 1 from app.meeting_guest g where g.activity_id = m.activity_id and g.user_id = $1 and g.answer <> 'no')) order by 1`, [userId, from.toISOString(), to.toISOString(), but ?? null])).rows;
/** Two bookings for one slot are impossible: whoever comes second waits for the first and then sees it. */
export async function holdTime(tx: Tx, userId: string, from: Date, to: Date, but?: string): Promise<void> {
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 4711))', [`meeting ${userId}`]);
  const there = (await meetingsOf(tx, userId, from, to, but))[0];
  if (there) throw broken('this time is taken by another meeting');
}
export const spanOf = (m: Pick<Rows['meeting'], 'starts_at' | 'ends_at'>): number => Math.round((new Date(m.ends_at).getTime() - new Date(m.starts_at).getTime()) / 60_000);
