// Bulk work: many calls of one action, fixed first. A person looks at a random sample, and one yes covers all of them. SPEC.md section 7.
import { randomInt, randomUUID } from 'node:crypto';
import { broken, hashOf, notFound, parse, Refused, system, tell, wrong, type Action, type Change } from '../core/action.ts';
import { action } from '../core/define.ts';
import { queue } from '../core/jobs.ts';
import type { JobKind } from '../core/runtime.ts';
import type { Work } from '../core/work.ts';

export const SAMPLE = 300;
interface Input { action: string; inputs: unknown[]; userId: string; approvalId: string }
/** So many different places out of n, each one as likely as any other. */
export function draw(n: number, most: number): number[] {
  if (n <= most) return Array.from({ length: n }, (_, i) => i);
  const out = new Set<number>(); while (out.size < most) out.add(randomInt(n));
  return [...out].sort((a, b) => a - b);
}
const isAdmin = async (w: Work): Promise<boolean> => !w.by || !(await w.around.permissions.mayDo(w.tx, w.by, 'agent.set_level', [], w.actor));

export const prepareBatch = action('batch.prepare', {
  description: 'Fixes many calls of one action as a batch and draws a random sample of up to 300 of them. A person looks at the sample, and a yes to it starts the whole batch, with undo. Use it for more than 50 records at once, such as cleaning up data. Only actions that can be undone fit into a batch.',
  touches: () => [],
  async run(w, i) {
    const a = w.around.actions?.get(i.action) as Action<unknown, unknown> | undefined;
    if (!a) throw wrong('action', `there is no action called ${i.action.slice(0, 60)}`);
    if (!a.undo || a.peopleOnly || a.connectionOnly || a.risk === 'external' || ['batch.prepare', 'batch.run', 'run.undo', 'approval.request'].includes(a.name)) throw wrong('action', `${a.title} can't run as a batch, because ${a.undo ? 'a person decides it each time' : 'it has no undo'}`);
    if (!i.inputs.length) throw wrong('inputs', 'a batch needs at least one call');
    const bad: { field: string; why: string }[] = [], inputs = i.inputs.map((x, n) => { try { return parse(a.input, x, `inputs.${n}`); } catch (e) { if (!(e instanceof Refused)) throw e; bad.push(...(e.details.fields ?? [])); return undefined; } });
    if (bad.length) throw new Refused(`${bad.length} fields in this batch are wrong`, 'input_wrong', { fields: bad.slice(0, 100) });
    const no = await w.around.permissions.mayDo(w.tx, w.actor.userId, a.name, inputs.flatMap((x) => a.touches(x)), w.actor);
    if (no) throw no instanceof Refused ? no : new Refused(no);
    const places = draw(inputs.length, SAMPLE), preview: (Change & { call?: number })[] = [], problems: { field: string; why: string }[] = [];
    for (const n of places) try { for (const c of (await a.preview(w.tx, inputs[n], w.actor, { ...w.around, name: a.name })).filter((x) => !x.quiet)) preview.push({ ...c, call: n + 1 }); }
      catch (e) { const r = e as Refused; if (!(e instanceof Refused)) throw e; problems.push({ field: `inputs.${n}`, why: r.message }); }
    if (problems.length > places.length / 2) throw new Refused(`${problems.length} of ${places.length} calls in the sample don't work`, 'rule_broken', { rule: 'most calls of a batch have to work', fields: problems.slice(0, 100) });
    const approvalId = randomUUID(), batchId = await w.add('job', { kind: 'batch.run', state: 'paused', for_user_id: w.by, total: inputs.length, input: { action: a.name, inputs, userId: w.actor.userId, approvalId } satisfies Input }, { quiet: true }), admin = a.risk === 'restricted' && !(await isAdmin(w));
    await w.add('approval', { id: approvalId, action: 'batch.run', input: { batchId, action: a.name, title: a.title, calls: inputs.length, sample: places.map((n) => n + 1), problems }, input_hash: hashOf('batch.run', { batchId, approvalId }), preview, why: `${inputs.length} × ${a.title}. ${places.length === inputs.length ? 'All of them are shown.' : `A random sample of ${places.length} is shown.`}`, kind: 'batch', needs_admin: admin, asked_by: w.actor.id, approver_id: admin || !w.by ? null : w.by });
    w.tell({ type: 'approval', id: approvalId }); w.tell({ type: 'approval', id: approvalId }, 'approval.asked');
    return { type: 'approval', id: approvalId };
  },
  differences: (i, saved) => ((saved.input as { calls?: number } | undefined)?.calls === i.inputs.length ? [] : ['inputs']),
});

export const runBatch = action('batch.run', {
  description: 'Runs a batch after a person said yes to its sample. It needs the number of the batch and of the approval. A yes starts the batch by itself, so call this only for a batch that hasn\'t started.',
  touches: () => [], undoDays: 30,
  async run(w, i) {
    const job = await w.take('job', i.batchId), a = await w.take('approval', i.approvalId);
    if (job.kind !== 'batch.run' || a.action !== 'batch.run' || (a.input as { batchId?: string }).batchId !== i.batchId) throw notFound('batch');
    if (a.status === 'waiting') throw broken('nobody has said yes to this batch yet');
    if (a.status !== 'approved' && a.status !== 'used') throw broken(`this batch can't run: ${a.status}`);
    w.jobId = i.batchId;
    if (job.state !== 'paused' || a.status === 'used') { w.tell({ type: 'job', id: i.batchId }, 'job.changed'); return { type: 'job', id: i.batchId }; }
    await w.set('approval', i.approvalId, { status: 'used' }, { quiet: true });
    if (!w.trying) await w.tx.query(`update app.job set state = 'waiting', next_at = now(), action_run_id = $2 where id = $1`, [i.batchId, w.around.runId || null]);
    w.note({ type: 'job', id: i.batchId }, 'started', null, (job.input as Input).inputs.length);
    w.tell({ type: 'job', id: i.batchId }, 'batch.started');
    return { type: 'job', id: i.batchId };
  },
  differences: false,
  async afterUndo(w, list) {
    const id = list.find((c) => c.field === 'started')?.record.id;
    if (id) await queue(w.tx, 'runs.undo', { job: id }, { record: { type: 'job', id }, forUser: w.by });
  },
});

/** Twenty calls in one transaction, each with its own way back. A call that is refused goes into the list of problems, and the rest goes on. */
export const batchJob: JobKind = { kind: 'batch.run', module: 'approvals', async part(tx, job, rt, tenantId) {
  const { action: name, inputs, userId } = job.input as Input, at = (job.cursor as { at?: number }).at ?? 0, some = inputs.slice(at, at + 20), problems: { row: number; why: string }[] = [];
  for (const [n, input] of some.entries()) try { await rt.act(name, { tenantId, actor: { ...system(job.id), userId }, input, retryKey: `batch-${job.id}-${at + n}` }, tx); }
    catch (e) { const x = e as Refused; if (!(e instanceof Refused) && (e as Error).name !== 'NotSaved') throw e; problems.push({ row: at + n + 1, why: x.message }); }
  const finished = at + some.length >= inputs.length, failed = ((job.cursor as { failed?: number }).failed ?? 0) + problems.length;
  if (finished) await tell(tx, system(), 'batch.finished', { type: 'job', id: job.id }, job.actionRun ?? job.id);
  return { did: some.length, cursor: { at: at + some.length, failed }, problems, ...(finished ? { finished: true, result: { done: inputs.length - failed, failed } } : {}) };
} };
