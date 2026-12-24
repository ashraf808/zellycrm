// When an answer is due, counted in working time. SPEC.md 6.7: four working hours from Friday 17:50 end on Monday at 12:50.
export type Day = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
export interface WorkHours { timeZone: string; week: Partial<Record<Day, [from: string, to: string][]>>; holidays?: string[] }
const DAYS: Day[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], MINUTE = 60_000, DAY = 86_400_000;

const formats = new Map<string, Intl.DateTimeFormat>();
/** What the clock on the wall shows in a time zone, written as if it were UTC. */
function shown(zone: string, at: number): number {
  let f = formats.get(zone);
  if (!f) formats.set(zone, f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
}
/** The moment when the clock on the wall shows this day and time. A time that is skipped in spring counts as the moment after the gap, and one that comes twice as the first. */
export function moment(zone: string, day: string, time: string): number {
  const [h, m] = time.split(':').map(Number) as [number, number], wall = Date.parse(`${day}T00:00:00Z`) + (h * 60 + m) * MINUTE;
  const before = wall - (shown(zone, wall - DAY) - (wall - DAY)), after = wall - (shown(zone, wall + DAY) - (wall + DAY));
  for (const t of [Math.min(before, after), Math.max(before, after)]) if (shown(zone, t) === wall) return t;
  return Math.max(before, after);
}
const dayOf = (zone: string, at: number) => new Date(shown(zone, at)).toISOString().slice(0, 10);

/** The working times from one moment on, in order. */
function* open(h: WorkHours, from: number): Generator<[number, number]> {
  let d = Date.parse(`${dayOf(h.timeZone, from)}T00:00:00Z`) - DAY;
  for (let empty = 0; empty < 800; d += DAY) {
    const day = new Date(d).toISOString().slice(0, 10), times = h.holidays?.includes(day) ? [] : h.week[DAYS[new Date(d).getUTCDay()]!] ?? [];
    empty = times.length ? 0 : empty + 1;
    for (const [a, b] of times) {
      const start = Math.max(from, moment(h.timeZone, day, a)), end = moment(h.timeZone, day, b);
      if (end > start) yield [start, end];
    }
  }
}
/** The moment when so many working minutes have passed. */
export function after(h: WorkHours, from: Date, minutes: number): Date {
  let left = minutes * MINUTE;
  for (const [a, b] of open(h, +from)) { if (left <= b - a) return new Date(a + left); left -= b - a; }
  throw new Error('these working hours never open');
}
/** The working minutes between two moments. */
export function between(h: WorkHours, from: Date, to: Date): number {
  let sum = 0;
  if (to > from) for (const [a, b] of open(h, +from)) { if (a >= +to) break; sum += Math.min(b, +to) - a; }
  return sum / MINUTE;
}

/** One running target of a case, as in app.case_clock. */
export interface Clock { minutes: number; used: number; runningSince: Date | null }
export const usedAt = (h: WorkHours, c: Clock, at: Date) => c.used + (c.runningSince ? between(h, c.runningSince, at) : 0);
export const pause = (h: WorkHours, c: Clock, at: Date): Clock => ({ ...c, used: usedAt(h, c, at), runningSince: null });
export const go = (c: Clock, at: Date): Clock => (c.runningSince ? c : { ...c, runningSince: at });
/** A new priority brings a new target. The time that was used stays used. */
export const newTarget = (h: WorkHours, c: Clock, at: Date, minutes: number): Clock => ({ minutes, used: usedAt(h, c, at), runningSince: c.runningSince ? at : null });
export const dueAt = (h: WorkHours, c: Clock): Date | null => (c.runningSince ? after(h, c.runningSince, Math.max(0, c.minutes - c.used)) : null);
