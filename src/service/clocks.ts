// The answer times of a case: which promise counts, when its clock runs, when somebody is warned, and when a case moves up. SPEC.md 6.7.
// The counting itself stands in clock.ts. Here one step goes from what a clock knew to what it knows now, and it gives the same result however often it runs.
import type { Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import type { Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { after, between, type WorkHours } from './clock.ts';

export type Kind = 'first answer' | 'solved';
export const KINDS: readonly Kind[] = ['first answer', 'solved'];
/** What was promised for one priority. */
export interface Target { id: string; name: string; priority: string; kind: Kind; minutes: number; warnAt: number; stopsWhile: readonly string[]; escalateTo: string | null; isOn: boolean; hours: WorkHours }
export interface Hand { targetId: string; minutes: number; used: number; runningSince: Date | null; dueAt: Date | null; warnAt: Date | null; warnedAt: Date | null; metAt: Date | null; /** The moment when the time was over. */ missedAt: Date | null; /** When somebody was told about it. */ toldAt: Date | null }
export interface Facts { status: string; openedAt: Date; /** When this promise was kept: the first answer, or the solution. */ doneAt: Date | null; /** Nothing will be answered any more, such as after a merge. */ isOver: boolean }

/** One clock, one step further. old holds the hours that the clock counted with so far. */
export function turn(was: Hand | undefined, old: WorkHours | undefined, target: Target | undefined, c: Facts, at: Date): Hand | undefined {
  if (!was && (!target || c.doneAt || c.isOver)) return undefined;
  if (was?.metAt && c.doneAt) return +was.metAt === +c.doneAt ? was : { ...was, metAt: c.doneAt };
  // A case that is already open when its promise begins counts from its first moment.
  const h = target?.hours ?? old!, before = old ?? h, end = c.doneAt && c.doneAt < at ? c.doneAt : at;
  let { used, runningSince, missedAt, warnedAt, toldAt } = was ?? { used: 0, runningSince: c.openedAt, missedAt: null, warnedAt: null, toldAt: null };
  if (runningSince && was?.dueAt && was.dueAt <= end) missedAt ??= was.dueAt;
  const runs = !c.doneAt && !c.isOver && !(target?.stopsWhile ?? ['waiting']).includes(c.status), other = Boolean(was && target && target.id !== was.targetId);
  if (runningSince && (!runs || other)) { used += end > runningSince ? between(before, runningSince, end) : 0; runningSince = runs ? at : null; }
  else if (!runningSince && runs) runningSince = at;
  used = Math.round(used * 100) / 100;
  const minutes = target?.minutes ?? was!.minutes, targetId = target?.id ?? was!.targetId;
  if (c.doneAt) return { targetId, minutes, used, runningSince: null, dueAt: was!.dueAt, warnAt: null, warnedAt, metAt: c.doneAt, missedAt, toldAt };
  const share = target?.warnAt ?? 0.8, now = used + (runningSince ? between(h, runningSince, at) : 0), due = (m: number) => (target && runningSince ? after(h, runningSince, Math.max(0, m - used)) : null);
  // A new promise may give time back. A clock whose time is up stays missed, also after a pause.
  if (now < minutes) missedAt = toldAt = null;
  if (now < minutes * share) warnedAt = null;
  const dueAt = due(minutes);
  if (dueAt && dueAt <= at) missedAt ??= dueAt;
  return { targetId, minutes, used, runningSince, dueAt, warnAt: due(minutes * share), warnedAt, metAt: null, missedAt, toldAt };
}

export interface Promises { hours: ReadonlyMap<string, WorkHours>; targets: ReadonlyMap<string, Target>; /** The set that counts when a contract names none: the one of the oldest target that is on. */ standard: string | null }
export async function promises(tx: Tx): Promise<Promises> {
  const hours = new Map((await tx.query<{ id: string; time_zone: string; week: WorkHours['week']; holidays: string[] }>(
    `select h.id, h.time_zone, h.week, array(select d.day::text from app.holiday d where d.work_hours_id = h.id order by d.day) as holidays from app.work_hours h`)).rows.map((h): [string, WorkHours] => [h.id, { timeZone: h.time_zone, week: h.week, holidays: h.holidays }]));
  const targets = new Map((await tx.query<Rows['service_target']>('select * from app.service_target order by id')).rows.map((t): [string, Target] => [t.id, { id: t.id, name: t.name, priority: t.priority, kind: t.kind as Kind, minutes: t.minutes, warnAt: Number(t.warn_at), stopsWhile: t.stops_while, escalateTo: t.escalate_to, isOn: t.is_on, hours: hours.get(t.work_hours_id)! }]));
  return { hours, targets, standard: [...targets.values()].find((t) => t.isOn)?.name ?? null };
}
/** The promise for one case: the set of its contract, or the first set where that one says nothing. */
export function promised(p: Promises, level: string | null, priority: string, kind: Kind): Target | undefined {
  const of = (name: string | null) => (name ? [...p.targets.values()].find((t) => t.isOn && t.kind === kind && t.priority === priority && t.name.toLowerCase() === name.toLowerCase()) : undefined);
  return of(level) ?? of(p.standard);
}

type CaseRow = Pick<Rows['support_case'], 'id' | 'status' | 'priority' | 'opened_at' | 'first_answer_at' | 'solved_at' | 'merged_into_id'> & { level: string | null };
const moment = (v: string | Date | null): Date | null => (v === null ? null : new Date(v));
const handOf = (r: Rows['case_clock']): Hand => ({ targetId: r.target_id, minutes: r.minutes, used: Number(r.used_minutes), runningSince: moment(r.running_since), dueAt: moment(r.due_at), warnAt: moment(r.warn_at), warnedAt: moment(r.warned_at), metAt: moment(r.met_at), missedAt: moment(r.missed_at), toldAt: moment(r.told_at) });
export const factsOf = (c: CaseRow, kind: Kind): Facts => {
  const done = c.status === 'solved' || c.status === 'closed', merged = c.merged_into_id !== null;
  return { status: c.status, openedAt: new Date(c.opened_at), doneAt: kind === 'solved' ? (done && !merged ? moment(c.solved_at) : null) : moment(c.first_answer_at), isOver: merged || (kind === 'first answer' && done) };
};
/** Sets the clocks of these cases. Nothing is written when nothing changes, and the undo of an action brings a clock back as it was. */
export async function setClocks(w: Work, ids: readonly string[], known?: Promises): Promise<void> {
  if (!ids.length) return;
  const p = known ?? await promises(w.tx), at = await w.now();
  const cases = await w.rows<CaseRow>(`select c.id, c.status, c.priority, c.opened_at, c.first_answer_at, c.solved_at, c.merged_into_id, (select k.service_level from app.contract k where k.id = c.contract_id and k.status = 'active') as level from app.support_case c where c.id = any ($1::uuid[]) order by c.id`, [ids]);
  const have = new Map((await w.rows<Rows['case_clock']>('select * from app.case_clock where case_id = any ($1::uuid[]) for update', [ids])).map((r) => [`${r.case_id} ${r.kind}`, r]));
  for (const c of cases) for (const kind of KINDS) {
    const row = have.get(`${c.id} ${kind}`), was = row && handOf(row), old = was && p.targets.get(was.targetId)?.hours, next = turn(was, old, promised(p, c.level, c.priority, kind), factsOf(c, kind), at);
    if (!next || next === was) continue;
    const values = { target_id: next.targetId, minutes: next.minutes, used_minutes: next.used.toFixed(2), running_since: iso(next.runningSince), due_at: iso(next.dueAt), warn_at: iso(next.warnAt), warned_at: iso(next.warnedAt), met_at: iso(next.metAt), missed_at: iso(next.missedAt), told_at: iso(next.toldAt) };
    if (!was) { await w.add('case_clock', { case_id: c.id, kind, ...values }, { quiet: true }); continue; }
    const now = { target_id: was.targetId, minutes: was.minutes, used_minutes: was.used.toFixed(2), running_since: iso(was.runningSince), due_at: iso(was.dueAt), warn_at: iso(was.warnAt), warned_at: iso(was.warnedAt), met_at: iso(was.metAt), missed_at: iso(was.missedAt), told_at: iso(was.toldAt) };
    const change = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== now[k as keyof typeof now])) as Partial<typeof values>;
    if (Object.keys(change).length) await w.set('case_clock', { case_id: c.id, kind }, change, { quiet: true });
  }
}
const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

/** Every minute: warns before a promise is broken, and says when one was. A case whose time is up goes to the person that the target names. */
export async function watchClocks(tx: Tx, rt: Runtime, up: (w: Work, caseId: string, to: string, why: string) => Promise<void>): Promise<number> {
  const rows = (await tx.query<{ case_id: string; kind: Kind; late: boolean; warn: boolean; escalate_to: string | null }>(
    `select k.case_id, k.kind, (k.told_at is null and k.due_at <= now()) as late, (k.warned_at is null and k.warn_at <= now()) as warn, t.escalate_to
       from app.case_clock k join app.service_target t on t.id = k.target_id join app.support_case c on c.id = k.case_id and c.deleted_at is null
      where k.met_at is null and k.running_since is not null and ((k.told_at is null and k.due_at <= now()) or (k.warned_at is null and k.warn_at <= now())) order by k.due_at limit 200 for update of k skip locked`)).rows;
  if (rows.length) await byItself(tx, rt, 'duty', async (w) => {
    for (const r of rows) {
      const key = { case_id: r.case_id, kind: r.kind }, at = await w.now(), was = (await w.look('case_clock', key))!;
      // A warning that comes together with the miss would only be noise.
      await w.set('case_clock', key, { warned_at: was.warned_at ?? at, ...(r.late ? { missed_at: was.missed_at ?? was.due_at, told_at: at } : {}) }, { quiet: true });
      if (r.late && r.escalate_to) await up(w, r.case_id, r.escalate_to, r.kind === 'solved' ? 'The time to solve this case is over.' : 'The time for the first answer is over.');
      w.tell({ type: 'support_case', id: r.case_id }, r.late ? 'case.missed' : 'case.due_soon');
    }
  });
  return rows.length;
}
