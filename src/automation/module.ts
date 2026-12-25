// Work that starts by itself when something happens. SPEC.md 6.3.
import { system, type Tx } from '../core/action.ts';
import { forJob } from '../core/jobs.ts';
import type { Event, Module, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { admins } from '../approvals/flow.ts';
import { listRuns, pause as pauseIt, propose, publish, renewSecret, retry, startsOf, stopRun, test } from './actions.ts';
import { look } from './check.ts';
import { panels } from './panels.ts';
import { callFor, pause, runJob } from './run.ts';
import { aroundOf, address, hear, tick, tickJob } from './start.ts';
import type { Step } from './steps.ts';

type Row = Rows['automation'] & { starts_on: unknown; steps: unknown };
const LIVE = `select a.*, v.starts_on, v.steps from app.automation a join app.automation_version v on v.automation_id = a.id and v.version_no = a.live_version`;
const wouldFail = async (tx: Tx, rt: Runtime, a: Row, ownerId: string, rights: boolean) => (await look(tx, aroundOf(rt), { starts: startsOf(a), steps: a.steps as Step[] }, { ownerId, id: a.id, rights })).problems;
/** A field, a kind of record or a stage changed. An automation that would fail from now on is paused before it does harm, and somebody hears about it. */
async function stillWorks(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  for (const a of (await tx.query<Row>(`${LIVE} where a.is_on order by a.id`)).rows) {
    const p = (await wouldFail(tx, rt, a, a.owner_id, false))[0];
    if (p && await pause(tx, rt, a.id, e.run)) await callFor(tx, rt, { tenantId: e.tenant, record: null, automation: { id: a.id, name: a.name, ownerId: a.owner_id, isOn: false } }, `The automation "${a.name}" was paused, because it can't work any more: ${p.why}`);
  }
}
/** The automations of somebody who leaves go to the person who takes over, or to an admin when that person may not do what they do. An undo of the leaving hands them back. */
async function handOver(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  if (!e.record) return; const from = e.record.id, job = (await tx.query<{ id: string; to: string }>(`select id, input ->> 'to' as to from app.job where kind = 'user.hand_over' and record_id = $1 order by id desc limit 1`, [from])).rows[0], admin = await admins(tx, [from]);
  for (const a of (await tx.query<Row>('select a.*, v.starts_on, v.steps from app.automation a left join app.automation_version v on v.automation_id = a.id and v.version_no = a.live_version where a.owner_id = $1 order by a.id', [from])).rows) {
    const to = job && (!a.steps || !(await wouldFail(tx, rt, a, job.to, true)).length) ? job.to : admin ?? job?.to; if (!to || to === from) continue;
    await rt.act('record.change_owner', { tenantId: e.tenant, actor: job ? forJob(job.id) : system(), input: { records: [{ type: 'automation', id: a.id }], ownerId: to }, retryKey: `hand-over-${job?.id ?? e.id}-${a.id}` }, tx);
  }
}

export const automation: Module = {
  id: 'automation', topics: ['automation.failed'],
  actions: [propose, publish, pauseIt, renewSecret, retry, stopRun], questions: [test, listRuns], panels,
  listeners: [
    { name: 'automation: start what waits for this', module: 'automation', on: ['*'], within: 5, run: hear },
    { name: 'automation: look at automations after a change of fields', module: 'automation', on: ['field.changed', 'object.changed', 'pipeline.changed'], within: 60, run: stillWorks },
    { name: 'automation: hand over what somebody leaves', module: 'automation', on: ['user.deactivated'], within: 60, run: handOver },
  ],
  jobs: [runJob, tickJob], hooks: [address],
  duties: [{ name: 'automation: start by the clock', module: 'automation', every: 60, run: tick }],
};
