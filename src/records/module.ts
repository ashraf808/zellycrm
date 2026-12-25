// Companies, people, leads, the timeline, imports, exports and duplicates.
import { notFound, type Tx } from '../core/action.ts';
import { changesOf } from '../core/events.ts';
import { queue } from '../core/jobs.ts';
import { present } from '../core/kinds.ts';
import { isCustom, tableOf } from '../core/names.ts';
import type { Event, Module, Start } from '../core/runtime.ts';
import { alive } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { fieldsOf } from '../objects/fields.ts';
import { completeTask, convertLead, createAccount, createContact, createLead, createTask, dismissDuplicate, findDuplicates, logActivity, previewImport, saveDuplicateRule, startExport, startImport, updateAccount, updateActivity, updateContact, updateLead } from './actions.ts';
import { FIRST_RULES, lookForTwins, ruleFor, winners } from './duplicates.ts';
import { endExports, endImports, runExport } from './exports.ts';
import { runImport, undoImport } from './imports.ts';
import { panels } from './panels.ts';

const setUp = async (w: Work, _start: Start): Promise<void> => { for (const r of FIRST_RULES) await w.add('duplicate_rule', { record_type: r.type, compare: r.compare as never, sure_from: r.sureFrom, maybe_from: r.maybeFrom, which_wins: r.whichWins }, { quiet: true }); };
const wholeKind = (tx: Tx, type: string, run: string): Promise<unknown> => queue(tx, 'duplicates.check', { type }, { run: run.length === 36 ? run : null });

/** Compares a record with the others whenever a field changed that the rule looks at. */
async function compare(tx: Tx, e: Event): Promise<void> {
  if (!e.record) return;
  const { type, id } = e.record;
  if (e.topic === 'import.finished') { const i = (await tx.query<{ type: string }>('select object_type as type from app.import_job where id = $1', [id])).rows[0]; if (i) await wholeKind(tx, i.type, e.run); return; }
  if (e.topic === 'run.undone' || e.topic === 'record.restored') await tx.query(`update app.duplicate_pair set status = 'open', decided_by = null, decided_at = null where record_type = $1 and status = 'merged' and $2 in (a_id, b_id)`, [type, id]);
  if (e.topic === 'record.merged') {
    const gone = (await tx.query<{ id: string }>('select old_id as id from app.record_redirect where record_type = $1 and new_id = $2', [type, id])).rows.map((r) => r.id);
    await tx.query(`update app.duplicate_pair set status = 'merged', decided_at = now() where record_type = $1 and $2 in (a_id, b_id) and (a_id = any ($3::uuid[]) or b_id = any ($3::uuid[]))`, [type, id, gone]);
    await tx.query(`delete from app.duplicate_pair where record_type = $1 and status = 'open' and (a_id = any ($2::uuid[]) or b_id = any ($2::uuid[]))`, [type, gone]);
  }
  if (e.topic === 'record.deleted') { await tx.query(`delete from app.duplicate_pair where record_type = $1 and status = 'open' and $2 in (a_id, b_id)`, [type, id]); return; }
  if (!/^[0-9a-f-]{36}$/i.test(id) || (!['account', 'contact', 'lead'].includes(type) && !isCustom(type))) return;
  const rule = await ruleFor(tx, type);
  if (!rule) return;
  if (e.topic.endsWith('.changed')) { const seen = new Set((await changesOf(tx, e.run)).filter((c) => c.record.id === id).map((c) => c.field.replace(/^custom\./, ''))); if (seen.size && !rule.compare.some((h) => seen.has(h.field))) return; }
  await lookForTwins(tx, type, [id]);
}

export const records: Module = {
  id: 'records', topics: ['import.finished', 'lead.needs_owner'], setUp,
  actions: [createAccount, updateAccount, createContact, updateContact, createLead, updateLead, convertLead, logActivity, updateActivity, createTask, completeTask, dismissDuplicate, saveDuplicateRule, startImport, startExport],
  questions: [findDuplicates, previewImport], panels,
  guards: [{ name: 'records: which value wins a merge', module: 'records', on: ['record.merge'], async check(w, [keep, other]) {
    if (!keep || !other) return;
    const rule = await ruleFor(w.tx, keep.type);
    if (!rule) return;
    const load = async (id: string) => { const r = await w.row(`select * from app."${tableOf(keep.type)}" where id = $1`, [id]); if (!r) throw notFound('record'); return present(keep.type, r); };
    const fields = [...(await fieldsOf(w.tx, keep.type)).values()].filter((d) => !d.fixed && d.name !== 'owner_id').map((d) => d.name);
    return winners(rule, await load(keep.id), await load(other.id), fields);
  } }],
  listeners: [
    { name: 'records: look for records that stand twice', module: 'records', on: ['account.created', 'account.changed', 'contact.created', 'contact.changed', 'lead.created', 'lead.changed', 'lead.converted', 'record.*', 'import.finished', 'run.undone'], within: 60, run: compare },
    { name: 'records: forget a person in files', module: 'records', on: ['person.forgotten', 'tenant.closing'], within: 60, async run(tx, e) {
      if (e.record && e.topic === 'person.forgotten') await tx.query(`update app.import_row set was = null where record_id = $1`, [e.record.id]);
      await queue(tx, 'imports.delete_files', {}, { run: e.run.length === 36 ? e.run : null });
    } },
  ],
  jobs: [
    { kind: 'import.run', module: 'records', outside: runImport },
    { kind: 'import.undo', module: 'records', part: undoImport },
    { kind: 'export.run', module: 'records', outside: runExport },
    { kind: 'imports.delete_files', module: 'records', async outside(_job, rt, tenantId) { await endImports(rt, tenantId, true); await endExports(rt, tenantId, true); return { finished: true }; } },
    { kind: 'duplicates.check', module: 'records', async part(tx, job) {
      const { type } = job.input as { type: string }, after = (job.cursor as { after?: string }).after ?? '00000000-0000-0000-0000-000000000000';
      const ids = (await tx.query<{ id: string }>(`select r.id from app."${tableOf(type)}" r where r.id > $1 and ${alive(type)} order by r.id limit 200`, [after])).rows.map((r) => r.id);
      if (!ids.length) return { finished: true };
      return { did: ids.length, cursor: { after: ids.at(-1) }, result: { pairs: Number((job as { result?: { pairs?: number } }).result?.pairs ?? 0) + await lookForTwins(tx, type, ids) } };
    } },
  ],
  duties: [{ name: 'records: delete old imports and exports', module: 'records', every: 86_400, async outside(rt, tenantId) { await endExports(rt, tenantId); await endImports(rt, tenantId); } }],
};
