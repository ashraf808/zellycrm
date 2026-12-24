// Brings each event to every listener that wants it: exactly once, in order for each record, and again after a failure.
// docs/technical-plan/03-interfaces.md: again after 5 seconds, 1 minute, 10 minutes, 1 hour, and then every 6 hours for three days.
import type { Change, Ref, Tx } from './action.ts';
import type { Event, Listener, Runtime } from './runtime.ts';
import { tables, type TableName } from './tables.ts';
import { idOf } from './work.ts';

export const WAITS = [5, 60, 600, 3600, 21_600] as const, GIVE_UP_AFTER_DAYS = 3;
export const waitAfter = (tries: number): number => WAITS[Math.min(tries, WAITS.length) - 1] ?? 5;
export const wants = (on: readonly string[], topic: string): boolean => on.some((p) => p === topic || p === '*' || (p.endsWith('.*') && topic.startsWith(p.slice(0, -1))));

interface Row { id: string; topic: string; payload: { record?: Ref; run: string; by: Event['by']; round?: number }; at: string }
const eventOf = (tenant: string, r: Row): Event => ({ id: r.id, topic: r.topic, at: r.at, tenant, run: r.payload.run, by: r.payload.by ?? 'system', ...(r.payload.record ? { record: r.payload.record } : {}), ...(r.payload.round ? { round: r.payload.round } : {}) });
const AT = `to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at`;
const words = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** Holds one kind of work for one customer, so that two workers never do it at the same time. A worker that dies loses it after a minute. */
export async function holding<T>(rt: Runtime, tenantId: string, name: string, work: () => Promise<T>, seconds = 60): Promise<T | undefined> {
  const mine = await rt.for(tenantId, async (tx) => (await tx.query(
    `insert into app.duty (tenant_id, name, locked_until) values (app.tenant(), $1, now() + make_interval(secs => $2)) on conflict (tenant_id, name) do update set locked_until = excluded.locked_until where app.duty.locked_until is null or app.duty.locked_until < now() returning 1`, [name, seconds])).rows.length);
  if (!mine) return undefined;
  try { return await work(); } finally { await rt.for(tenantId, (tx) => tx.query('update app.duty set locked_until = null, done_at = now() where name = $1', [name])); }
}

/** Handles the events that wait. Gives back how many it handled. */
export async function dispatch(rt: Runtime, tenantId: string, most = 200): Promise<number> {
  return (await holding(rt, tenantId, 'events', async () => {
    let n = await tryAgain(rt, tenantId);
    const { events, stuck } = await rt.for(tenantId, async (tx) => ({
      events: (await tx.query<Row>(`select id, topic, payload, ${AT} from app.outbox where published_at is null order by id limit $1`, [most])).rows.map((r) => eventOf(tenantId, r)),
      stuck: new Set((await tx.query<{ k: string }>(`select consumer || ' ' || coalesce(record_id::text, '') as k from app.listener_try where gave_up_at is null`)).rows.map((r) => r.k)),
    }));
    const behind = (e: Event) => e.record !== undefined && rt.listeners.some((l) => stuck.has(`${l.name} ${e.record!.id}`) && wants(l.on, e.topic));
    for (let i = 0; i < events.length; i += TOGETHER) {
      const some = events.slice(i, i + TOGETHER);
      if (some.some(behind) || !(await together(rt, tenantId, some))) for (const e of some) await oneByOne(rt, tenantId, e, stuck);
      n += some.length;
    }
    return n;
  })) ?? 0;
}
const TOGETHER = 25;
/** The usual case: a few events in one transaction. When anything fails, all of it is taken back, and each event goes alone. */
async function together(rt: Runtime, tenantId: string, events: readonly Event[]): Promise<boolean> {
  const work = events.map((event) => ({ event, mine: rt.listeners.filter((l) => wants(l.on, event.topic)) }));
  try {
    await rt.for(tenantId, async (tx) => {
      const pairs = work.flatMap((x) => x.mine.map((l) => ({ c: l.name, e: x.event.id })));
      const fresh = new Set(pairs.length ? (await tx.query<{ k: string }>(`insert into app.event_seen (tenant_id, consumer, event_id) select app.tenant(), x.c, x.e from jsonb_to_recordset($1::jsonb) as x (c text, e uuid) on conflict do nothing returning consumer || ' ' || event_id as k`, [JSON.stringify(pairs)])).rows.map((r) => r.k) : []);
      for (const { event, mine } of work) for (const l of mine) if (fresh.has(`${l.name} ${event.id}`)) await l.run(tx, event, rt);
      await tx.query('set constraints all immediate');
      await tx.query('update app.outbox set published_at = now() where id = any ($1::uuid[])', [events.map((e) => e.id)]);
    });
    return true;
  } catch { return false; }
}
/** After a failure, every listener gets its own part of the transaction, so that one that fails doesn't stop the others. */
const oneByOne = (rt: Runtime, tenantId: string, event: Event, stuck: Set<string>): Promise<void> => rt.for(tenantId, async (tx) => {
  for (const l of rt.listeners.filter((x) => wants(x.on, event.topic))) {
    // An earlier event of the same record is still waiting for this listener, so this one waits behind it.
    if (event.record && stuck.has(`${l.name} ${event.record.id}`)) { await later(tx, l, event, 'an earlier event of this record is still waiting', 0); continue; }
    const error = await handle(tx, l, event, rt);
    if (error) { await later(tx, l, event, error, 1); stuck.add(`${l.name} ${event.record?.id ?? ''}`); }
  }
  await tx.query('update app.outbox set published_at = now() where id = $1', [event.id]);
});
/** One listener with one event, in its own part of the transaction. It gives back what went wrong. */
async function handle(tx: Tx, l: Listener, event: Event, rt: Runtime): Promise<string | undefined> {
  await tx.query('savepoint listener');
  try {
    const first = await tx.query('insert into app.event_seen (tenant_id, consumer, event_id) values (app.tenant(), $1, $2) on conflict do nothing returning 1', [l.name, event.id]);
    if (first.rows.length) await l.run(tx, event, rt);
    await tx.query('set constraints all immediate');
    await tx.query('release savepoint listener');
    return undefined;
  } catch (e) { await tx.query('rollback to savepoint listener'); return words(e); }
}
const later = (tx: Tx, l: Listener, event: Event, error: string, tries: number) =>
  tx.query(`insert into app.listener_try (tenant_id, consumer, event_id, topic, record_id, tries, next_at, error) values (app.tenant(), $1, $2, $3, $4, $5, now() + make_interval(secs => $6), $7) on conflict (tenant_id, consumer, event_id) do nothing`,
    [l.name, event.id, event.topic, event.record?.id.length === 36 ? event.record.id : null, Math.max(1, tries), waitAfter(Math.max(1, tries)), error]);

async function tryAgain(rt: Runtime, tenantId: string): Promise<number> {
  const due = await rt.for(tenantId, async (tx) => (await tx.query<Row & { consumer: string; tries: number; record_id: string | null; old: boolean }>(
    `select t.consumer, t.tries, t.record_id, t.first_at < now() - make_interval(days => $1) as old, o.id, o.topic, o.payload, ${AT.replace('created_at', 'o.created_at')} from app.listener_try t join app.outbox o on o.id = t.event_id where t.gave_up_at is null and t.next_at <= now() order by t.event_id limit 200`, [GIVE_UP_AFTER_DAYS])).rows);
  const failed = new Set<string>();
  for (const d of due) {
    const l = rt.listeners.find((x) => x.name === d.consumer), k = `${d.consumer} ${d.record_id}`;
    if (d.record_id && failed.has(k)) continue;
    await rt.for(tenantId, async (tx) => {
      // The oldest event of a record goes first. A listener that no longer exists has nothing left to do.
      if (d.record_id && (await tx.query('select 1 from app.listener_try where consumer = $1 and record_id = $2 and event_id < $3 and gave_up_at is null', [d.consumer, d.record_id, d.id])).rows.length) return;
      const error = l ? await handle(tx, l, eventOf(tenantId, d), rt) : undefined;
      if (!error) { await tx.query('delete from app.listener_try where consumer = $1 and event_id = $2', [d.consumer, d.id]); return; }
      failed.add(k);
      await tx.query(`update app.listener_try set tries = tries + 1, error = $3, next_at = now() + make_interval(secs => $4), gave_up_at = case when $5 then now() end where consumer = $1 and event_id = $2`, [d.consumer, d.id, error, waitAfter(d.tries + 1), d.old]);
    });
  }
  return due.length;
}

/** Events that nobody needs any more. They stay for 30 days, so that missed messages can be sent again. */
export const clearOldEvents = async (tx: Tx): Promise<void> => {
  await tx.query(`delete from app.event_seen s using app.outbox o where o.id = s.event_id and o.published_at < now() - interval '30 days' and not exists (select 1 from app.listener_try t where t.event_id = o.id)`);
  await tx.query(`delete from app.outbox o where o.published_at < now() - interval '30 days' and not exists (select 1 from app.listener_try t where t.event_id = o.id) and not exists (select 1 from app.webhook_delivery d where d.event_id = o.id and d.status = 'waiting')`);
};
/** What a run changed, one line for each row and field. A listener looks here, because the event itself holds no values.
    Rows that moved to another record in one step are taken apart again. */
export async function changesOf(tx: Tx, runId: string): Promise<Change[]> {
  const list = (await tx.query<{ changes: Change[] }>('select changes from app.action_run where id::text = $1', [runId])).rows[0]?.changes ?? [];
  return list.flatMap((c) => {
    if (c.field !== 'moved') return [c];
    // An undo carries the same line the other way round.
    const back = typeof c.from !== 'object', m = (back ? c.to : c.from) as { column: string; value: string; rows: unknown[][] }, there = (back ? c.from : c.to) as string, t = tables[c.record.type as TableName], keys = t.key.filter((k) => k !== m.column), now = back ? m.value : there;
    return m.rows.map((r) => ({ record: { type: c.record.type, id: idOf(t, { ...Object.fromEntries(keys.map((k, n) => [k, r[n]])), [m.column]: now }) }, field: m.column, from: back ? there : m.value, to: now }));
  });
}
