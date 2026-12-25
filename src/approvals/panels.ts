// What waits for a yes, next to the record that it is about.
import { hiderFor } from '../access/reach.ts';
import type { Change } from '../core/action.ts';
import { whoIs } from '../core/kinds.ts';
import type { Panel } from '../core/runtime.ts';

export const panels: Panel[] = [
  // The way of the record through a policy: who has agreed, and whose turn it is.
  { name: 'approval', module: 'approvals', on: ['*'], async read(tx, ref) {
    const r = (await tx.query<{ id: string; status: string; name: string; asked_by: string; asked_at: string }>(`select r.id, r.status, p.name, r.asked_by, r.asked_at from app.approval_request r join app.approval_policy p on p.id = r.policy_id where r.record_type = $1 and r.record_id = $2 order by r.asked_at desc, r.id desc limit 1`, [ref.type, ref.id])).rows[0];
    if (!r) return undefined;
    const steps = (await tx.query<{ n: number; approver_id: string; status: string; note: string | null; decided_at: string | null }>('select distinct on (n, branch) n, approver_id, status, note, decided_at from app.approval_step where request_id = $1 order by n, branch, round desc', [r.id])).rows;
    const who = await whoIs(tx, [r.asked_by, ...steps.map((s) => s.approver_id)].map((id) => ({ kind: 'person', id })));
    return { requestId: r.id, status: r.status, policy: r.name, askedBy: who.get(r.asked_by), askedAt: r.asked_at, steps: steps.map((s) => ({ n: s.n, who: who.get(s.approver_id), status: s.status, ...(s.note ? { note: s.note } : {}), ...(s.decided_at ? { at: s.decided_at } : {}) })) };
  } },
  // Cards of an agent or a colleague that would change this record. Fields that this person may not see are left out.
  { name: 'waiting', module: 'approvals', on: ['*'], async read(tx, ref, userId) {
    const rows = (await tx.query<{ id: string; action: string; preview: Change[]; asked_by: string; approver_id: string | null; created_at: string }>(`select id, action, preview, asked_by, approver_id, created_at from app.approval where status = 'waiting' and (preview @> $1::jsonb or (action = 'automation.step' and input -> 'record' ->> 'id' = $2)) order by created_at desc limit 20`, [JSON.stringify([{ record: { id: ref.id } }]), ref.id])).rows;
    if (!rows.length) return undefined;
    const hide = await hiderFor(tx, userId, [ref]), who = await whoIs(tx, rows.flatMap((r) => [{ kind: 'person', id: r.asked_by }, { kind: 'agent', id: r.asked_by }]));
    return rows.map((r) => ({ approvalId: r.id, action: r.action, ...(who.get(r.asked_by) ? { askedBy: who.get(r.asked_by) } : {}), at: r.created_at, isMine: r.approver_id === userId || r.asked_by === userId, fields: [...new Set(r.preview.filter((c) => c.record.id === ref.id && !c.quiet && !hide(ref, c.field)).map((c) => c.field))].slice(0, 12) }));
  } },
];
