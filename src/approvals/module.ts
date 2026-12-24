import { changesOf } from '../core/events.ts';
import { isCustom } from '../core/names.ts';
import { system, type Ref, type Tx } from '../core/action.ts';
import type { Event, Module, Runtime } from '../core/runtime.ts';
import { tables } from '../core/tables.ts';
import { Work } from '../core/work.ts';
import { decide, delegate, listApprovals, requestApproval, savePolicy, withdrawApproval } from './actions.ts';
import { batchJob, prepareBatch, runBatch } from './batch.ts';
import { chase, edited, passOn, runOut } from './flow.ts';

/** The product at work by itself. What it changes stands in the tables, and its events go out at the end. */
export async function byItself(tx: Tx, rt: Runtime, run: string, work: (w: Work) => Promise<unknown>): Promise<void> {
  const w = new Work(tx, system(), { ...rt.around, permissions: rt.permissions, runId: '' });
  await work(w); await w.send(run);
}
const RECORDS = ['quote.changed', 'deal.changed', 'deal.stage_changed', 'contract.changed', 'account.*', 'contact.*', 'lead.*', 'case.*', 'record.*'];
async function records(tx: Tx, e: Event): Promise<Ref[]> {
  const all = [...(e.record ? [e.record] : []), ...(await changesOf(tx, e.run)).filter((c) => !c.quiet).map((c) => c.record)].filter((r) => r.id.length === 36 && (isCustom(r.type) || tables[r.type as 'deal'].version));
  return [...new Map(all.map((r) => [`${r.type} ${r.id}`, { type: r.type, id: r.id }])).values()];
}

export const approvals: Module = {
  id: 'approvals',
  actions: [savePolicy, requestApproval, withdrawApproval, decide, delegate, prepareBatch, runBatch],
  questions: [listApprovals],
  listeners: [
    { name: 'approvals: start again what an edit affects', module: 'approvals', on: RECORDS, within: 5, async run(tx, e, rt) {
      const list = await records(tx, e);
      if (!list.length) return;
      const open = new Set((await tx.query<{ k: string }>(`select record_type || ' ' || record_id as k from app.approval_request where record_id = any ($1::uuid[]) and status in ('running', 'approved')`, [list.map((r) => r.id)])).rows.map((r) => r.k));
      const cards = (await tx.query(`select 1 from app.approval where status in ('waiting', 'approved') and record_versions ?| $1::text[] limit 1`, [list.map((r) => `${r.type} ${r.id}`)])).rows.length > 0;
      if (open.size || cards) await byItself(tx, rt, e.run, async (w) => { for (const r of list) { if (open.has(`${r.type} ${r.id}`)) await edited(w, r); if (cards) await runOut(w, r); } });
    } },
    { name: 'approvals: pass on what waits for somebody who is away', module: 'approvals', on: ['stand_in.changed', 'user.deactivated'], within: 60, async run(tx, e, rt) { if (e.record) await byItself(tx, rt, e.run, (w) => passOn(w, e.record!.id)); } },
    { name: 'approvals: start a batch after the yes', module: 'approvals', on: ['approval.decided'], within: 5, async run(tx, e, rt) {
      const a = e.record?.type === 'approval' && (await tx.query<{ id: string; status: string; action: string; input: { batchId: string }; decided_by: string }>('select id, status, action, input, decided_by from app.approval where id = $1', [e.record.id])).rows[0];
      if (!a || a.action !== 'batch.run' || a.status !== 'approved') return;
      await rt.act('batch.run', { tenantId: e.tenant, actor: system(a.id), input: { batchId: a.input.batchId, approvalId: a.id }, retryKey: `batch-after-yes-${a.id}` }, tx);
    } },
  ],
  jobs: [batchJob],
  duties: [
    { name: 'approvals: remind, ask the next level and let old cards run out', module: 'approvals', every: 300, run: (tx, rt) => byItself(tx, rt, 'duty', async (w) => { await chase(w); await runOut(w); }) },
    { name: 'approvals: hand over to stand-ins who start today', module: 'approvals', every: 3600, run: (tx, rt) => byItself(tx, rt, 'duty', async (w) => {
      for (const r of await w.rows<{ id: string }>(`select distinct x.id from (select approver_id as id from app.approval_step where status = 'waiting' union select approver_id from app.approval where status = 'waiting' and approver_id is not null) x join app.stand_in s on s.user_id = x.id and current_date between s.from_day and s.to_day`)) await passOn(w, r.id);
    }) },
  ],
};
