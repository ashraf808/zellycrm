// Work that comes back every day, week, month or quarter. Each routine starts when its task is done, and runs once in each period.
const DAY = 86400000, date = (iso) => new Date(iso + 'T00:00:00Z');
/** The period that a day belongs to. A week starts on Monday. */
export function period(every, iso) {
  const d = date(iso);
  if (every === 'day') return iso;
  if (every === 'week') return new Date(d - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
  if (every === 'month') return iso.slice(0, 7);
  if (every === 'quarter') return `${iso.slice(0, 4)}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
  if (every === 'year') return iso.slice(0, 4);
  throw new Error(`unknown period ${every}`);
}
/** Routines that haven't run in the current period. A daily one rests at the weekend, unless it says otherwise. The one that waited longest comes first. */
export function due(routines, last, today, isDone) {
  const weekend = [0, 6].includes(date(today).getUTCDay());
  return routines.filter((r) => r.by !== 'code' && isDone(r.after) && !(weekend && r.every === 'day' && !r.weekend) && (!last[r.id] || period(r.every, last[r.id]) !== period(r.every, today)))
    .sort((a, b) => (last[a.id] ?? '').localeCompare(last[b.id] ?? '') || routines.indexOf(a) - routines.indexOf(b));
}
const RUNS = { day: 21, week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
/** What the routines cost in an average month, once all of these are running. */
export const aMonth = (routines) => routines.reduce((s, r) => s + (r.usd ?? 0) * (r.every === 'day' && r.weekend ? 30.4 : RUNS[r.every] ?? 0), 0);
