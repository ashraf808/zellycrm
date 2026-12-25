// Starts automations: when something happens, by the clock, and when another program calls. It also wakes runs that wait for an event.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Refused, type Around, type Ref, type Tx } from '../core/action.ts';
import { changesOf } from '../core/events.ts';
import { isEmpty, type MaybeFilter } from '../core/filter.ts';
import { queue } from '../core/jobs.ts';
import { tableOf } from '../core/names.ts';
import type { Event, Job, JobKind, Part, Runtime, Hook } from '../core/runtime.ts';
import { tables } from '../core/tables.ts';
import { alive, meets } from '../core/where.ts';
import { addDays, clockAt, moment, weekdayOf } from '../core/zones.ts';
import { find } from '../objects/find.ts';
import { typeOf } from './check.ts';
import { begin, callFor, poke, sceneOf, type Running } from './run.ts';
import { DAYS, MOST, type Starts } from './steps.ts';
import { beside, isTrue, officeOf } from './values.ts';

export interface Live { id: string; name: string; owner_id: string; version: number; starts_on: Starts }
const LIVE = `select a.id, a.name, a.owner_id, v.version_no as version, v.starts_on from app.automation a join app.automation_version v on v.automation_id = a.id and v.version_no = a.live_version where a.is_on`;
const holderOf = (tenantId: string, a: Live, record: Ref | null, round: number): Pick<Running, 'tenantId' | 'automation' | 'record' | 'round'> => ({ tenantId, automation: { id: a.id, name: a.name, ownerId: a.owner_id, isOn: true }, record, round });

export const aroundOf = (rt: Runtime): Around => ({ ...rt.around, permissions: rt.permissions, runId: '' });
/** Everything that this event is about: the record itself, and the ones it belongs to. */
const concerns = async (tx: Tx, e: Event): Promise<Ref[]> => (e.record ? [e.record, ...(await beside(tx, e.record))] : []);
/** How often automations have set each other off until here. The run of an action knows it, also when a listener in between forgot to say it. */
async function roundOf(tx: Tx, e: Event): Promise<number> {
  const r = e.run.length === 36 ? (await tx.query<{ round: number }>('select r.round from app.automation_step s join app.automation_run r on r.id = s.run_id where s.action_run_id::text = $1 limit 1', [e.run])).rows[0]?.round ?? 0 : 0;
  return Math.max(e.round ?? 0, r);
}
/** Runs on this record in the last hour that the product set off itself. A circle that loses its count on the way still ends here. */
const lately = async (tx: Tx, id: string, record: Ref | null): Promise<number> => (record ? (await tx.query<{ n: number }>(`select count(*)::int as n from app.automation_run r join app.automation_step s on s.run_id = r.id and s.n = 0 where r.automation_id = $1 and r.record_id = $2 and r.started_at > now() - interval '1 hour' and s.output ->> 'by' = 'system'`, [id, record.id])).rows[0]!.n : 0);
const BULK: ReadonlySet<string> = new Set(['import.start', 'migration.run', 'sandbox.create', 'tenant.restore']);

/** One event: the runs that waited for it go on, and every live automation that waits for it begins. */
export async function hear(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  if ((e.round ?? 0) > MOST.rounds) return;                                    // our own word about a circle that was stopped
  const waiting = (await tx.query<{ run_id: string; n: number; type: string | null; id: string | null }>(`select s.run_id, s.n, r.record_type as type, r.record_id as id from app.automation_step s join app.automation_run r on r.id = s.run_id where s.status = 'running' and s.output ->> 'topic' = $1`, [e.topic])).rows;
  const live = (await tx.query<Live>(`${LIVE} and v.starts_on -> 'topics' ?| $1::text[]`, [[e.topic, `${e.topic.split('.')[0]}.*`]])).rows;
  if (e.topic.startsWith('approval.') && e.record?.type === 'approval') {
    const at = (await tx.query<{ run_id: string }>(`select run_id from app.automation_step where status = 'running' and output ->> 'approvalId' = $1`, [e.record.id])).rows; if (at.length) await poke(tx, at.map((r) => r.run_id));
  }
  if (!waiting.length && !live.length) return;
  const about = await concerns(tx, e), is = (type: string | null, id: string | null) => !type || about.some((r) => r.type === type && r.id === id);
  // What a run did itself isn't what it waits for.
  const its = new Set(waiting.length && e.run.length === 36 ? (await tx.query<{ run_id: string }>('select run_id from app.automation_step where action_run_id::text = $1', [e.run])).rows.map((r) => r.run_id) : []), came = waiting.filter((w) => is(w.type, w.id) && !its.has(w.run_id));
  for (const w of came) await tx.query(`update app.automation_step set status = 'done', output = $3::jsonb, at = now() where run_id = $1 and n = $2 and status = 'running'`, [w.run_id, w.n, JSON.stringify({ came: true, at: e.at, by: e.by, ...(e.record ? { record: e.record } : {}) })]);
  if (came.length) await poke(tx, came.map((w) => w.run_id));
  for (const a of live) await consider(tx, rt, e, a, about);
}
async function consider(tx: Tx, rt: Runtime, e: Event, a: Live, about: readonly Ref[]): Promise<void> {
  const s = a.starts_on, type = typeOf(s), record = type && s.on !== 'form' ? about.find((r) => r.type === type) : e.record ?? undefined;
  if (type && !record) return;
  if (e.run.length === 36 && !('imports' in s && s.imports)) { const by = (await tx.query<{ action: string }>('select action from app.action_run where id::text = $1', [e.run])).rows[0]?.action; if (by && BULK.has(by)) return; }
  const on = record ?? null, input = s.on === 'form' && e.record ? (await tx.query<{ answers: unknown; form_id: string }>('select answers, form_id from app.form_entry where id = $1', [e.record.id])).rows[0] : undefined;
  if (s.on === 'form' && s.formId && input?.form_id !== s.formId) return;
  const start = { topic: e.topic, at: e.at, by: e.by, ...(e.record ? { record: e.record } : {}) };
  if (!(await fits(tx, aroundOf(rt), e, a, on, start, input?.answers))) return;
  const round = 1 + Math.max(await roundOf(tx, e), e.by === 'system' && !e.round ? await lately(tx, a.id, on) : 0);
  if (round > MOST.rounds) return tooOften(tx, rt, e, a, on);
  await begin(tx, a, { record: on, round, causedBy: e.run.length === 36 ? e.run : null, start, ...(input ? { input: input.answers } : {}) });
}
export async function fits(tx: Tx, around: Around, e: Event, a: Live, record: Ref | null, start: Record<string, unknown>, input: unknown): Promise<boolean> {
  const s = a.starts_on;
  if (record && !(s.on === 'event' && s.topic.endsWith('.deleted'))) {
    if (record.id.length !== 36 || !tables[tableOf(record.type)].key.includes('id')) return !('when' in s && s.when);
    if (!(await tx.query(`select 1 from app."${tableOf(record.type)}" r where r.id = $1 and ${alive(record.type)}`, [record.id])).rows.length) return false;
    // It never works on a record that its person can't see.
    if (!['app_user', 'approval', 'approval_request', 'form_entry'].includes(record.type) && await around.permissions.mayDo(tx, a.owner_id, 'record.get', [{ type: record.type, id: record.id, need: 'read' }])) return false;
  }
  if (s.on === 'event' && s.fields) { const c = await changesOf(tx, e.run); if (!c.some((x) => x.record.type === record?.type && x.record.id === record.id && s.fields!.some((f) => x.field === f || x.field === `custom.${f}`))) return false; }
  if (!('when' in s) || isEmpty(s.when as MaybeFilter)) return true;
  if (s.on === 'event') return record !== null && meets(tx, record.type, record.id, s.when);
  const r = { ...holderOf(e.tenant, a, record, 1), start, input } as unknown as Running, now = new Date(e.at);
  try { return await isTrue(await sceneOf(tx, around, r, { names: {}, record }, now), s.when!); } catch (x) { if (x instanceof Refused) return false; throw x; }
}
/** The eleventh round isn't begun. The person who looks after the automation hears about it once for each record and hour. */
async function tooOften(tx: Tx, rt: Runtime, e: Event, a: Live, record: Ref | null): Promise<void> {
  const last = (await tx.query<{ run: string; id: string; name: string }>('select r.id as run, a.id, a.name from app.automation_step s join app.automation_run r on r.id = s.run_id join app.automation a on a.id = r.automation_id where s.action_run_id::text = $1 limit 1', [e.run])).rows[0], other = last && last.id !== a.id ? last.name : undefined;
  // A run that isn't at its end yet still does the rest of its steps. It ends as stopped, because nothing follows from it.
  if (last) await tx.query(`update app.automation_run set status = case when ended_at is null then status else 'stopped' end, error = $2 where id = $1`, [last.run, `the loop was stopped here, after ${MOST.rounds} rounds`]);
  await tx.query('insert into app.outbox (tenant_id, topic, payload) values (app.tenant(), $1, $2)', ['automation.stopped', JSON.stringify({ record: { type: 'automation', id: a.id }, run: e.run, by: 'system', round: MOST.rounds + 1 })]);
  await callFor(tx, rt, holderOf(e.tenant, a, record, MOST.rounds), other ? `The automations "${other}" and "${a.name}" kept setting each other off. They were stopped after ${MOST.rounds} rounds.` : `The automation "${a.name}" kept setting itself off. It was stopped after ${MOST.rounds} rounds.`);
}

// ---------- by the clock ----------
/** The next time after a moment. */
export function nextTime(s: Extract<Starts, { on: 'clock' }>, after: Date, home: string): Date {
  const zone = s.zone ?? home, minute = Number(s.at.split(':')[1]);
  if (s.every === 'hour') { const at = new Date(after.getTime()); at.setUTCSeconds(0, 0); at.setUTCMinutes(minute); while (at <= after) at.setTime(at.getTime() + 3_600_000); return at; }
  let day = clockAt(zone, after).date;
  for (let i = 0; i < 800; i += 1, day = addDays(day, 1)) {
    const d = Number(day.slice(8)), last = Number(addDays(`${day.slice(0, 7)}-28`, 4).slice(0, 7) === day.slice(0, 7) ? 31 : new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate());
    const fit = s.every === 'month' ? d === Math.min(s.day ?? 1, last) : s.every === 'week' ? (s.days ?? ['monday']).includes(DAYS[weekdayOf(day)]!) : !s.days || s.days.includes(DAYS[weekdayOf(day)]!);
    if (fit) { const at = new Date(moment(zone, day, s.at)); if (at > after) return at; }
  }
  throw new Error('this clock never strikes');
}
/** Looks for automations whose time has come. A worker that was away for hours starts each of them once, and not once for every time it missed. */
export async function tick(tx: Tx, rt: Runtime): Promise<void> {
  const { rows: [head] } = await tx.query<{ now: string; status: string }>('select now() as now, status from app.tenant'); if (head!.status !== 'active') return;
  const now = new Date(head!.now), office = await officeOf(tx, aroundOf(rt));
  for (const a of (await tx.query<Live & { due: string }>(`${LIVE.replace('select ', 'select a.next_at as due, ')} and a.next_at <= now() order by a.next_at limit 100 for update of a skip locked`)).rows) {
    if (a.starts_on.on !== 'clock') continue;
    await tx.query('update app.automation set next_at = $2 where id = $1', [a.id, nextTime(a.starts_on, now, office.zone).toISOString()]);
    const start = { topic: 'clock', at: new Date(a.due).toISOString(), by: 'system' };
    if (a.starts_on.type) await queue(tx, 'automation.tick', { automationId: a.id, version: a.version, start }, { record: { type: 'automation', id: a.id } });
    else await begin(tx, a, { record: null, round: 1, start });
  }
}
/** Begins one run for each record that fits, 200 at a time. */
export const tickJob: JobKind = { kind: 'automation.tick', module: 'automation', async part(tx: Tx, job: Job): Promise<Part> {
  const { automationId, version, start } = job.input as { automationId: string; version: number; start: Record<string, unknown> }, after = (job.cursor as { after?: string }).after;
  const a = (await tx.query<Live>(`${LIVE} and a.id = $1`, [automationId])).rows[0]; if (!a || a.starts_on.on !== 'clock' || a.version !== version || !a.starts_on.type) return { finished: true };
  const type = a.starts_on.type, f = await find(tx, a.owner_id, { type, ...(a.starts_on.when ? { filter: a.starts_on.when } : {}), sort: { field: 'id' }, limit: 200, ...(after ? { after } : {}) });
  for (const r of f.rows) await begin(tx, a, { record: { type, id: String((r as { id: unknown }).id) }, round: 1, start });
  return { did: f.rows.length, ...(f.next ? { cursor: { after: f.next } } : { finished: true }) };
} };

// ---------- when another program calls ----------
export const secretName = (automationId: string): string => `automation/${automationId}`;
export interface Secret { secret: string; /** The old one still counts until then. */ until?: string }
export const secretsIn = (kept: string | undefined): Secret[] => (kept ? JSON.parse(kept) as Secret[] : []);
/** The address of an automation that starts when another program calls it: /hooks/automation/<customer>/<automation>. */
export const address: Hook = { name: 'automation', module: 'automation', async take(rt, tenantId, c) {
  const id = c.path[0] ?? ''; if (c.method !== 'POST' || c.path.length !== 1 || !/^[0-9a-f-]{36}$/.test(id)) throw new Refused('there is nothing at this address', 'not_found');
  const state = await called(rt, tenantId, id, { id: c.header('webhook-id'), at: c.header('webhook-timestamp'), signature: c.header('webhook-signature'), bearer: /^bearer\s+(\S+)$/i.exec(c.header('authorization') ?? '')?.[1], body: c.body });
  return { status: state === 'started' ? 202 : 200, body: JSON.stringify({ state }) };
} };
export interface Called { id: string | undefined; at: string | undefined; signature: string | undefined; bearer: string | undefined; body: string }
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
/** Another program calls the address of an automation. The signature is checked first, the message is saved, and a worker does the rest. Everything that is wrong gets the same answer. */
export async function called(rt: Runtime, tenantId: string, automationId: string, m: Called): Promise<'started' | 'there already'> {
  const no = () => new Refused('there is no such address, or its secret is wrong', 'not_signed_in');
  if (m.body.length > 200_000) throw new Refused('200 KB are the most for one call', 'too_large');
  const secrets = secretsIn(await rt.ports.vault?.get(tenantId, secretName(automationId))).filter((s) => !s.until || new Date(s.until) > new Date()).map((s) => s.secret); if (!secrets.length) throw no();
  if (m.signature) {
    if (!m.id || !m.at || !(Math.abs(Date.now() / 1000 - Number(m.at)) <= 300)) throw no();
    const want = secrets.map((s) => `v1,${createHmac('sha256', Buffer.from(s.replace(/^whsec_/, ''), 'base64')).update(`${m.id}.${m.at}.${m.body}`).digest('base64')}`);
    if (!m.signature.split(' ').some((x) => want.some((y) => same(x, y)))) throw no();
  } else if (!m.bearer || !secrets.some((s) => same(m.bearer!, s))) throw no();
  let input: unknown; try { input = m.body.trim() ? JSON.parse(m.body) : {}; } catch { throw new Refused('the body has to be JSON', 'input_wrong', { fields: [{ field: 'body', why: 'isn\'t JSON' }] }); }
  return rt.for(tenantId, async (tx) => {
    const a = (await tx.query<Live>(`${LIVE} and a.id = $1 for update of a`, [automationId])).rows[0]; if (!a || a.starts_on.on !== 'webhook') throw no();
    // The other side may send the same message twice. The lock on the automation makes sure that only one of them starts it.
    if (m.id && (await tx.query(`select 1 from app.automation_run r join app.automation_step s on s.run_id = r.id and s.n = 0 where r.automation_id = $1 and r.started_at > now() - interval '7 days' and s.output ->> 'message' = $2`, [automationId, m.id.slice(0, 200)])).rows.length) return 'there already';
    await begin(tx, a, { record: null, round: 1, input, start: { topic: 'webhook', at: new Date().toISOString(), by: 'system', ...(m.id ? { message: m.id.slice(0, 200) } : {}) } });
    await tx.query(`select pg_notify('crm_work', $1)`, [tenantId]); return 'started';
  });
}
