// Time as people see it on the wall: the time zones of a country, days and hours. The database keeps every moment in UTC.
import type { Tx } from './action.ts';

const DAY = 86_400_000, zones = new Map<string, string[]>();
export function zonesOf(country: string | null): string[] {
  if (!country) return [];
  let z = zones.get(country);
  if (!z) { const l = new Intl.Locale(`und-${country}`) as Intl.Locale & { getTimeZones?(): string[] | undefined; timeZones?: string[] }; z = (l.getTimeZones?.() ?? l.timeZones ?? []).filter((x) => !x.startsWith('Antarctica/')); zones.set(country, z); }
  return z;
}
/** Where most offices of a wide country are. In every other country the first zone is the right one. */
const MAIN: Readonly<Record<string, string>> = {
  US: 'America/New_York', CA: 'America/Toronto', MX: 'America/Mexico_City', BR: 'America/Sao_Paulo', AR: 'America/Argentina/Buenos_Aires', CL: 'America/Santiago', EC: 'America/Guayaquil', AU: 'Australia/Sydney', NZ: 'Pacific/Auckland', RU: 'Europe/Moscow', ID: 'Asia/Jakarta', KZ: 'Asia/Almaty',
  CN: 'Asia/Shanghai', MN: 'Asia/Ulaanbaatar', MY: 'Asia/Kuala_Lumpur', UZ: 'Asia/Tashkent', ES: 'Europe/Madrid', PT: 'Europe/Lisbon', DE: 'Europe/Berlin', UA: 'Europe/Kiev', CY: 'Asia/Nicosia', CD: 'Africa/Kinshasa', PG: 'Pacific/Port_Moresby', GL: 'America/Nuuk',
};
export const mainZone = (country: string | null): string => (country ? MAIN[country] ?? zonesOf(country)[0] ?? 'UTC' : 'UTC');
export const isZone = (zone: string): boolean => { try { new Intl.DateTimeFormat('en-GB', { timeZone: zone }); return true; } catch { return false; } };
/** The time zone of the customer's own office. */
export async function homeZone(tx: Tx): Promise<string> {
  const s = (await tx.query<{ zone: string | null; country: string | null }>(`select settings ->> 'zone' as zone, settings ->> 'country' as country from app.tenant`)).rows[0];
  return s?.zone && isZone(s.zone) ? s.zone : mainZone(s?.country ?? null);
}

const clocks = new Map<string, Intl.DateTimeFormat>();
/** The day of the week, 0 for Sunday, and the minutes since midnight in one time zone. */
export function clockAt(zone: string, at: Date): { weekday: number; minutes: number; date: string } {
  let f = clocks.get(zone);
  if (!f) { f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); clocks.set(zone, f); }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value])) as Record<string, string>;
  return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!), minutes: Number(p.hour) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}
const formats = new Map<string, Intl.DateTimeFormat>();
/** What the clock on the wall shows in a time zone, written as if it were UTC. */
export function shown(zone: string, at: number): number {
  let f = formats.get(zone);
  if (!f) formats.set(zone, f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
}
/** The moment when the clock on the wall shows this day and time. A time that is skipped in spring counts as the moment after the gap, and one that comes twice as the first. */
export function moment(zone: string, day: string, time: string): number {
  const [h, m] = time.split(':').map(Number) as [number, number], wall = Date.parse(`${day}T00:00:00Z`) + (h * 60 + m) * 60_000;
  const before = wall - (shown(zone, wall - DAY) - (wall - DAY)), after = wall - (shown(zone, wall + DAY) - (wall + DAY));
  for (const t of [Math.min(before, after), Math.max(before, after)]) if (shown(zone, t) === wall) return t;
  return Math.max(before, after);
}
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** 0 for Sunday. */
export const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();
