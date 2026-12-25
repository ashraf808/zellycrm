// Long jobs and work that comes back by the clock. A job runs in small parts, and each part saves its place together with its work.
// So a worker can be killed at any moment: the next one goes on after the last part, and nothing happens twice.
import { known, Refused, system, tell, type Actor, type Ref, type Tx } from './action.ts';
import { dispatch, holding, waitAfter } from './events.ts';
import type { Job, JobKind, Part, Runtime } from './runtime.ts';
import type { Rows } from './tables.ts';
import type { Work } from './work.ts';

/** Adds a long job to an action. The worker takes it as soon as the action is saved. */
export async function startJob(w: Work, kind: string, input: object, more: { record?: Ref; total?: number; state?: 'waiting' | 'paused' } = {}): Promise<string> {
  const id = await w.add('job', { kind, input, for_user_id: w.by, action_run_id: w.around.runId || null, ...(more.record ? { record_type: more.record.type, record_id: more.record.id } : {}), ...(more.total === undefined ? {} : { total: more.total }), ...(more.state ? { state: more.state } : {}) }, { quiet: true });
  w.jobId = id;
  return id;
}
/** The same for a listener or another job, which have no journal. at: the moment when it starts. */
export async function queue(tx: Tx, kind: string, input: object, more: { record?: Ref; at?: string | Date; forUser?: string | null; run?: string | null; total?: number } = {}): Promise<string> {
  return (await tx.query<{ id: string }>(`insert into app.job (tenant_id, kind, input, record_type, record_id, for_user_id, action_run_id, next_at, total) values (app.tenant(), $1, $2, $3, $4, $5, $6, coalesce($7::timestamptz, now()), $8) returning id`,
    [kind, JSON.stringify(input), more.record?.type ?? null, more.record?.id ?? null, more.forUser ?? null, more.run ?? null, more.at instanceof Date ? more.at.toISOString() : more.at ?? null, more.total ?? null])).rows[0]!.id;
}
/** A job at work. Its own number stands in the audit log, so everything it did can be found and taken back. */
export const forJob = (jobId: string): Actor => ({ ...system(), id: jobId });
/** Takes a job away that hasn't begun, such as a deletion that somebody called off. */
export const drop = (tx: Tx, kind: string, record?: Ref): Promise<unknown> => tx.query(`delete from app.job where kind = $1 and state = 'waiting' and ($2::uuid is null or record_id = $2)`, [kind, record?.id ?? null]);
const MOST_TRIES = 6;
const jobOf = (r: Rows['job']): Job => ({ id: r.id, kind: r.kind, input: r.input, cursor: r.cursor, done: Number(r.done), total: r.total === null ? null : Number(r.total), forUser: r.for_user_id, actionRun: r.action_run_id, record: r.record_type && r.record_id ? { type: r.record_type, id: r.record_id } : null, problems: r.problems, tries: r.tries });
const READY = `state in ('waiting', 'running') and next_at <= now() and (locked_until is null or locked_until < now())`;

/** Does one part of one job. Gives back the seconds to wait before the next one, or null when the job is over or not ready. */
export async function workOn(rt: Runtime, tenantId: string, jobId: string): Promise<number | null> {
  const first = await rt.for(tenantId, async (tx) => (await tx.query<{ kind: string }>('select kind from app.job where id = $1', [jobId])).rows[0]);
  const kind = first && rt.jobs.get(first.kind);
  if (!first) return null;
  if (!kind) return failed(rt, tenantId, jobId, new Error(`nobody knows how to do ${first.kind}`), true);
  try {
    if (kind.part) return await rt.for(tenantId, async (tx) => {
      const row = (await tx.query<Rows['job']>(`select * from app.job where id = $1 and ${READY} for update skip locked`, [jobId])).rows[0];
      if (!row) return null;
      return save(tx, row, await kind.part!(tx, jobOf(row), rt, tenantId));
    });
    const row = await rt.for(tenantId, async (tx) => (await tx.query<Rows['job']>(`update app.job set state = 'running', started_at = coalesce(started_at, now()), locked_until = now() + interval '5 minutes' where id = $1 and ${READY} returning *`, [jobId])).rows[0]);
    if (!row) return null;
    const part = await kind.outside!(jobOf(row), rt, tenantId);
    return await rt.for(tenantId, async (tx) => { const now = (await tx.query<Rows['job']>('select * from app.job where id = $1 for update', [jobId])).rows[0]!; return save(tx, now, part); });
  } catch (e) { return failed(rt, tenantId, jobId, e, e instanceof Refused); }
}
async function save(tx: Parameters<typeof tell>[0], row: Rows['job'], p: Part): Promise<number | null> {
  const over = typeof p.finished === 'function' ? await p.finished(tx) : p.finished === true, paused = row.state === 'paused', wait = Math.max(0, typeof p.wait === 'function' ? await p.wait(tx) : p.wait ?? 0);
  await tx.query(`update app.job set state = $2, cursor = $3::jsonb, done = done + $4, total = coalesce($5, total), problems = case when jsonb_array_length(problems) < 1000 then problems || $6::jsonb else problems end, result = coalesce($7::jsonb, result), file_id = coalesce($8, file_id), tries = 0, error = null,
      started_at = coalesce(started_at, now()), locked_until = null, next_at = now() + make_interval(secs => $9), ended_at = case when $2 = 'done' then now() end where id = $1`,
    [row.id, over ? 'done' : paused ? 'paused' : 'running', JSON.stringify(p.cursor ?? row.cursor), p.did ?? 0, p.total ?? null, JSON.stringify(p.problems ?? []), p.result === undefined ? null : JSON.stringify(p.result), p.fileId ?? null, wait]);
  if (over) await tell(tx, system(), 'job.changed', { type: 'job', id: row.id }, row.action_run_id ?? row.id);
  return over || paused ? null : wait;
}
async function failed(rt: Runtime, tenantId: string, jobId: string, caught: unknown, forGood: boolean): Promise<number | null> {
  const e = known(caught), text = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
  return rt.for(tenantId, async (tx) => {
    const j = (await tx.query<{ tries: number; action_run_id: string | null }>('select tries, action_run_id from app.job where id = $1 for update', [jobId])).rows[0];
    if (!j) return null;
    const stop = forGood || j.tries + 1 >= MOST_TRIES, wait = waitAfter(j.tries + 1);
    await tx.query(`update app.job set tries = tries + 1, error = $2, locked_until = null, state = case when $3 then 'failed' else state end, ended_at = case when $3 then now() end, next_at = now() + make_interval(secs => $4) where id = $1`, [jobId, text, stop, wait]);
    if (stop) await tell(tx, system(), 'job.changed', { type: 'job', id: jobId }, j.action_run_id ?? jobId);
    return stop ? null : wait;
  });
}
/** Takes back everything that one job did, from its last run to its first. What somebody changed since stays, and the list says so. */
export const undoRuns: JobKind = { kind: 'runs.undo', module: 'core', async part(tx, job, rt, tenantId) {
  const { job: first } = job.input as { job: string }, skip = (job.cursor as { skip?: string[] }).skip ?? [], j = (await tx.query<{ state: string }>('select state from app.job where id = $1 for update', [first])).rows[0];
  if (j && j.state !== 'done' && j.state !== 'failed') await tx.query(`update app.job set state = 'failed', error = 'taken back', ended_at = now() where id = $1`, [first]);
  const runs = (await tx.query<{ id: string; action: string; result: { record?: Ref } | null }>(`select id, action, result from app.action_run where actor_id = $1 and status = 'done' and action <> 'run.undo' and not id = any ($2::uuid[]) order by id desc limit 20`, [first, skip])).rows, problems: unknown[] = [];
  let did = 0;
  for (const r of runs) try { await rt.act('run.undo', { tenantId, actor: { ...system(), id: job.id }, input: { runId: r.id }, retryKey: `back-${r.id}` }, tx); did += 1; } catch (e) { if (!(e instanceof Refused)) throw e; skip.push(r.id); problems.push({ ...(r.result?.record ? { record: r.result.record.id } : {}), why: e.message }); }
  return { did, cursor: { skip }, problems, ...(runs.length < 20 ? { finished: true } : {}) };
} };
export const readyJobs = (rt: Runtime, tenantId: string, most = 20): Promise<string[]> => rt.for(tenantId, async (tx) => (await tx.query<{ id: string }>(`select id from app.job where ${READY} order by next_at limit $1`, [most])).rows.map((r) => r.id));

/** Does every duty whose time has come. */
export async function duties(rt: Runtime, tenantId: string, names?: ReadonlySet<string>): Promise<number> {
  const due = await rt.for(tenantId, async (tx) => new Map((await tx.query<{ name: string; later: boolean }>('select name, next_at > now() as later from app.duty')).rows.map((r) => [r.name, r.later])));
  let n = 0;
  for (const d of rt.duties) {
    if (names ? !names.has(d.name) : due.get(d.name)) continue;
    const done = await holding(rt, tenantId, d.name, async () => {
      let error: string | null = null;
      try { if (d.run) await rt.for(tenantId, (tx) => d.run!(tx, rt, tenantId)); if (d.outside) await d.outside(rt, tenantId); } catch (e) { error = (e instanceof Error ? e.message : String(e)).slice(0, 500); }
      await rt.for(tenantId, (tx) => tx.query('update app.duty set next_at = now() + make_interval(secs => $2), error = $3, tries = case when $3::text is null then 0 else tries + 1 end where name = $1', [d.name, error ? Math.min(d.every, 60) : d.every, error]));
      return true;
    }, 300);
    if (done) n += 1;
  }
  return n;
}

/** Everything that waits for one customer: events, then jobs, until nothing is left. Tests and a small installation use this. */
export async function settle(rt: Runtime, tenantId: string, most = 200): Promise<void> {
  for (let i = 0; i < most; i += 1) {
    const events = await dispatch(rt, tenantId), jobs = await readyJobs(rt, tenantId);
    for (const id of jobs) await workOn(rt, tenantId, id);
    if (!events && !jobs.length) return;
  }
}
