// Two real actions that show the pattern: one internal change with undo, and one that always needs an admin.
import { z } from 'zod';
import { Refused, type Action, type Change, type Permissions } from './action.ts';

const Deal = z.object({ id: z.uuid(), name: z.string(), stage: z.string(), nextStep: z.string().nullable(), version: z.number().int() });
type Deal = z.infer<typeof Deal>;
const NextStep = z.object({ dealId: z.uuid(), nextStep: z.string().trim().min(1).max(500), version: z.number().int().optional() });

export const setNextStep: Action<z.infer<typeof NextStep>, Deal> = {
  name: 'deal.set_next_step',
  title: 'Set the next step of a deal',
  description: 'Writes what should happen next on one deal, in one sentence. Use it after a call or an email that names a next step. It replaces the old next step.',
  risk: 'internal',
  work: 'pipelines-stages-deals',
  input: NextStep,
  output: Deal,
  event: 'deal.changed',
  touches: (i) => [{ type: 'deal', id: i.dealId }],
  async preview(tx, i) {
    const d = (await tx.query<{ next_step: string | null; version: number }>('select next_step, version from app.deal where id = $1 and deleted_at is null', [i.dealId])).rows[0];
    if (!d) throw new Refused('there is no such deal');
    if (i.version !== undefined && i.version !== d.version) throw new Refused(`someone changed this deal: you saw version ${i.version}, and it is now ${d.version}`);
    return [{ record: { type: 'deal', id: i.dealId }, field: 'next_step', from: d.next_step, to: i.nextStep }];
  },
  async run(tx, i, actor) {
    await tx.query('update app.deal set next_step = $2, version = version + 1, changed_at = now(), changed_by = $3 where id = $1', [i.dealId, i.nextStep, actor.userId]);
    return { type: 'deal', id: i.dealId };
  },
  async read(tx, ref) {
    return (await tx.query<Deal>('select d.id, d.name, s.name as stage, d.next_step as "nextStep", d.version from app.deal d join app.stage s on s.tenant_id = d.tenant_id and s.id = d.stage_id where d.id = $1', [ref.id])).rows[0]!;
  },
  differences: (i, saved) => (saved.nextStep === i.nextStep ? [] : ['next step']),
  async undo(tx, changes: Change[]) {
    for (const c of changes) {
      const r = await tx.query('update app.deal set next_step = $2, version = version + 1, changed_at = now() where id = $1 and next_step is not distinct from $3 returning id', [c.record.id, c.from, c.to]);
      if (!r.rows.length) throw new Refused('someone changed this deal since, so nothing was undone');
    }
  },
};

const Gone = z.object({ id: z.uuid(), deleted: z.boolean() });
const DealId = z.object({ dealId: z.uuid() });
export const deleteDeal: Action<z.infer<typeof DealId>, z.infer<typeof Gone>> = {
  name: 'deal.delete',
  title: 'Delete a deal',
  description: 'Moves one deal to the recycle bin, where it stays for 30 days. An admin has to agree each time.',
  risk: 'restricted',
  work: 'pipelines-stages-deals',
  input: DealId,
  output: Gone,
  event: 'deal.deleted',
  touches: (i) => [{ type: 'deal', id: i.dealId }],
  async preview(tx, i) {
    if (!(await tx.query('select 1 from app.deal where id = $1 and deleted_at is null', [i.dealId])).rows.length) throw new Refused('there is no such deal');
    return [{ record: { type: 'deal', id: i.dealId }, field: 'deleted_at', from: null, to: 'now' }];
  },
  async run(tx, i) { await tx.query('update app.deal set deleted_at = now(), version = version + 1 where id = $1 and deleted_at is null', [i.dealId]); return { type: 'deal', id: i.dealId }; },
  read: async (tx, ref) => (await tx.query<z.infer<typeof Gone>>('select id, deleted_at is not null as deleted from app.deal where id = $1', [ref.id])).rows[0]!,
  differences: (_i, saved) => (saved.deleted ? [] : ['deleted']),
  async undo(tx, changes) { for (const c of changes) await tx.query('update app.deal set deleted_at = null, version = version + 1 where id = $1', [c.record.id]); },
};

/** A small stand-in for the permission service of task 1.3: the role must allow the action, and the person must reach the record. */
export const simplePermissions: Permissions = {
  async mayDo(tx, userId, action, records) {
    const roles = (await tx.query<{ actions: string[]; reach: string }>(
      `select r.actions, r.reach from app.role r join app.user_role ur on ur.tenant_id = r.tenant_id and ur.role_id = r.id join app.app_user u on u.tenant_id = ur.tenant_id and u.id = ur.user_id where u.id = $1 and u.status = 'active'`, [userId])).rows.filter((r) => r.actions.includes(action));
    if (!roles.length) return `this person's role doesn't allow ${action}`;
    if (roles.some((r) => r.reach === 'all')) return null;
    for (const rec of records) {
      const seen = await tx.query(
        `select 1 from app.deal d where d.id = $1 and (d.owner_id = $2 or exists (select 1 from app.record_share s where s.tenant_id = d.tenant_id and s.record_type = 'deal' and s.record_id = d.id and s.user_id = $2 and s.access = 'write'))`, [rec.id, userId]);
      if (!seen.rows.length) return 'this person can\'t reach this record';
    }
    return null;
  },
};
