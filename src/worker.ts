// The worker: it hands out events, carries on long jobs and does what comes back by the clock. Any number of workers can run side by side.
// Everything that it does is written down in the database with its place, so a worker can be killed at any moment and the next one goes on.
import { dispatch } from './core/events.ts';
import { duties, readyJobs, workOn } from './core/jobs.ts';
import type { Runtime } from './core/runtime.ts';
import { trouble, type Log } from './log.ts';

export interface Worker {
  /** Something was saved for this customer. */
  heard(tenantId: string): void;
  /** Ends after the parts that are running. */
  stop(): Promise<void>;
}
/** A long job gives way to the others after so many parts. */
const PARTS = 25;
export function worker(o: { rt: Runtime; plain: <R>(sql: string) => Promise<R[]>; log: Log; /** How many customers at the same time. */ together?: number; sweepSeconds?: number; /** Somebody else carries on the long jobs, such as Temporal. */ jobs?: (tenantId: string, jobId: string) => Promise<void> }): Worker {
  const { rt, log } = o, together = o.together ?? 4, sweep = (o.sweepSeconds ?? 5) * 1000, wait: string[] = [], waiting = new Set<string>(), busy = new Map<string, boolean>(), timers = new Set<NodeJS.Timeout>();
  let stopped = false, running = 0; const ends: (() => void)[] = [];
  const oneCustomer = async (tenantId: string): Promise<void> => {
    for (let round = 0; round < 50 && !stopped; round += 1) {
      const events = await dispatch(rt, tenantId), jobs = await readyJobs(rt, tenantId);
      for (const id of jobs) {
        if (o.jobs) { await o.jobs(tenantId, id); continue; }
        for (let part = 0; part < PARTS && !stopped; part += 1) { const s = await workOn(rt, tenantId, id); if (s === null) break; if (s > 0) { later(tenantId, s); break; } if (part % 5 === 4) await dispatch(rt, tenantId); }
      }
      if (!events && !jobs.length) return;
      if (o.jobs && !events) return;
    }
    if (!stopped) heard(tenantId);
  };
  const next = (): void => {
    while (!stopped && running < together && wait.length) {
      const id = wait.shift()!; waiting.delete(id);
      if (busy.has(id)) { busy.set(id, true); continue; }
      busy.set(id, false); running += 1;
      void oneCustomer(id).catch((e: unknown) => log('error', 'worker', { tenant: id, ...trouble(e) })).finally(() => { running -= 1; const again = busy.get(id); busy.delete(id); if (again) heard(id); else next(); if (stopped && !running) for (const end of ends) end(); });
    }
  };
  const heard = (id: string): void => { if (stopped) return; if (!waiting.has(id)) { waiting.add(id); wait.push(id); } next(); };
  const later = (id: string, seconds: number): void => { if (seconds > 60) return; const t = setTimeout(() => { timers.delete(t); heard(id); }, seconds * 1000 + 50); timers.add(t); };
  /** Looks at every customer now and then, for work whose time has come and for words that got lost. */
  const look = async (): Promise<void> => {
    if (stopped) return;
    try {
      for (const { tenant_id: id } of await o.plain<{ tenant_id: string }>('select tenant_id from ops.tenant_here where gone_at is null')) {
        if (stopped) return;
        const due = await rt.for(id, async (tx) => (await tx.query<{ work: boolean; duty: boolean }>(`select exists (select 1 from app.outbox where published_at is null) or exists (select 1 from app.job where state in ('waiting', 'running') and next_at <= now() and (locked_until is null or locked_until < now())) or exists (select 1 from app.listener_try where gave_up_at is null and next_at <= now()) as work, (select count(*) from app.duty where next_at > now()) < $1 as duty`, [rt.duties.length])).rows[0]!);
        if (due.work) heard(id);
        if (due.duty) await duties(rt, id).then((n) => { if (n) heard(id); });
      }
    } catch (e) { log('error', 'worker sweep', trouble(e)); }
    if (!stopped) { const t = setTimeout(() => { timers.delete(t); void look(); }, sweep); timers.add(t); }
  };
  void look();
  return { heard, async stop() { stopped = true; for (const t of timers) clearTimeout(t); if (running) await new Promise<void>((ok) => { ends.push(ok); }); } };
}
