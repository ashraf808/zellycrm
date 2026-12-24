// The actions and questions of the action layer itself: undo, long jobs and the audit log.
import { isUs, Refused, takeBack, wrong, type Change, type Ref } from './action.ts';
import { action, pageAfter, pageFrom, pageSize, question } from './define.ts';
import { named, whoIs } from './kinds.ts';
import { brokenLink } from './seal.ts';
import { NOW } from './tables.ts';

export const undoRun = action('run.undo', {
  description: 'Puts back everything that one earlier change did, as long as nobody changed the same values since. Use it when somebody says that a change was wrong. It needs the number of the run, which every change gives back.',
  touches: () => [],
  async run(w, { runId }) {
    const run = await w.row<{ action: string; changes: Change[]; by: string; actor: string }>('select action, changes, coalesce(for_user_id, actor_id) as by, actor_id as actor from app.action_run where id = $1', [runId]);
    const actions = w.around.actions ?? new Map(), original = run && actions.get(run.action);
    if (!run || !original) throw new Refused('there is no such run', 'not_found');
    // An undo is the same act the other way round, so it asks for the same kind of hand.
    if (original.connectionOnly && !isUs(w.actor)) throw new Refused('only the side that runs the product can take this back', 'not_allowed', { rule: 'connections only' });
    if (original.peopleOnly && w.actor.kind !== 'person') throw new Refused('only a person can take this back, never an agent', 'not_allowed', { rule: 'people only' });
    const mine = run.by === w.by, others = 'only the person who did this, or an admin, can take it back';
    if (w.actor.kind === 'agent' && run.actor !== w.actor.id && !mine) throw new Refused(others, 'not_allowed', { rule: 'somebody else did this' });
    // Whoever takes a change back needs the same rights as for the change itself.
    const records = [...new Map(run.changes.filter((c) => !c.quiet && c.record.id.length === 36).map((c) => [`${c.record.type} ${c.record.id}`, c.record])).values()], with_ = (field: string) => new Set(run.changes.filter((c) => c.field === field).map((c) => `${c.record.type} ${c.record.id}`)), gone = with_('removed'), made = with_('created');
    const ask = (list: Ref[]) => w.around.permissions.mayDo(w.tx, w.actor.userId, run.action, list.map((r) => ({ ...r, need: 'write' as const })), w.actor), stop = (no: Refused | string | null) => { if (no) throw no instanceof Refused ? no : new Refused(no); };
    // Nobody can be asked about a row that isn't there any more. Only the person who took it away puts it back, or an admin.
    if (gone.size && w.by && !mine && await w.around.permissions.mayDo(w.tx, w.by, 'audit.search', [], w.actor)) throw new Refused(others, 'not_allowed', { rule: 'somebody else did this' });
    const no = await ask(records.filter((r) => !gone.has(`${r.type} ${r.id}`)));
    // Somebody who gave a record away can't reach it any more, and still takes that back. Then the record has to be in reach again afterwards.
    const later = mine && no instanceof Refused && (no.code === 'not_found' || no.details.rule === 'read only');
    if (!later) stop(no);
    await takeBack(w.tx, actions, w.actor, runId);
    if (later) stop(await ask(records.filter((r) => !gone.has(`${r.type} ${r.id}`) && !made.has(`${r.type} ${r.id}`))));
    for (const c of [...run.changes].reverse()) w.changes.push({ ...c, from: c.to, to: c.from });
    await w.ask('run.undo', ...records);                         // the history of the records gets its lines too
    for (const r of records) w.tell(r, original.event);          // the records changed, so everything that depends on them has to hear it
    w.tell(records[0] ?? { type: 'action_run', id: runId });
    return { type: 'action_run', id: runId };
  },
  read: async (tx, ref) => (await tx.query('select id, action, status, undone_at from app.action_run where id = $1', [ref.id])).rows[0]!,
  differences: (_i, saved) => (saved.status === 'undone' ? [] : ['undone']),
});

export const pauseJob = action('job.pause', {
  description: 'Pauses a long job, such as an import, or lets a paused one go on. Nothing that is already done gets lost. Use it when somebody wants to look at the first results before the rest runs.',
  touches: () => [],
  async run(w, { jobId, isPaused }) {
    const j = await w.take('job', jobId);
    const mine = !w.by || j.for_user_id === w.by || !(await w.around.permissions.mayDo(w.tx, w.by, 'audit.search', [], w.actor));
    if (!mine) throw new Refused('there is no such job', 'not_found');
    if (j.state === 'done' || j.state === 'failed') throw new Refused(`this job is over: ${j.state}`, 'rule_broken', { rule: 'a job that is over stays as it is' });
    await w.set('job', jobId, isPaused ? { state: 'paused' } : { state: 'waiting', next_at: NOW });
    return { type: 'job', id: jobId };
  },
  differences: (i, saved) => ((saved.state === 'paused') === i.isPaused ? [] : ['state']),
});

type State = 'waiting' | 'running' | 'paused' | 'done' | 'failed';
export const getJob = question('job.get', {
  description: 'Tells how far a long job is: how many records are done, how many had a problem, and the file with the result when there is one. When the whole job can still be taken back, it names the run to undo.',
  touches: () => [],
  async answer(tx, { jobId }, actor, around) {
    const j = (await tx.query<{ state: State; done: number; total: number | null; problems: number; file_id: string | null; for_user_id: string | null; error: string | null; run: string | null; action: string | null }>(`select j.state, j.done, j.total, jsonb_array_length(j.problems) as problems, j.file_id, j.for_user_id, j.error, r.id as run, r.action from app.job j left join app.action_run r on r.id = j.action_run_id and r.status = 'done' and r.undone_at is null where j.id = $1`, [jobId])).rows[0];
    const mine = j && (j.for_user_id === actor.userId || actor.kind === 'system' || !(await around.permissions.mayDo(tx, actor.userId, 'audit.search', [], actor)));
    if (!j || !mine) throw new Refused('there is no such job', 'not_found');
    return { state: j.state, done: Number(j.done), ...(j.total === null ? {} : { all: Number(j.total) }), problems: j.problems, ...(j.file_id ? { fileId: j.file_id } : {}), ...(j.state === 'failed' && j.error ? { why: j.error } : {}), ...(j.run && ['done', 'failed'].includes(j.state) && around.actions?.get(j.action!)?.undo ? { undoRunId: j.run } : {}) };
  },
});

interface Entry { id: string; at: string; stamp: string; actor_kind: string; actor_id: string | null; action: string; outcome: string; record_type: string | null; record_id: string | null; for_user: string | null }
export const searchAudit = question('audit.search', {
  description: 'Searches the audit log: who did what to which record, and when. It also shows refused attempts. Give a span of time, and if you like a person, a record or the name of an action.',
  touches: () => [],
  milliseconds: 15_000,
  async answer(tx, i) {
    if (new Date(i.from) > new Date(i.to)) throw wrong('to', 'the end lies before the start');
    const n = pageSize(i.limit), after = pageFrom<[string, string]>(i.after), p: unknown[] = [i.from, i.to], where = ['at >= $1::timestamptz', 'at < $2::timestamptz'];
    const v = (x: unknown) => `$${p.push(x)}`;
    if (i.actorId) { const a = v(i.actorId); where.push(`(actor_id = ${a}::uuid or details ->> 'for' = ${a}::text)`); }
    if (i.record) where.push(`record_type = ${v(i.record.type)} and record_id = ${v(i.record.id)}::uuid`);
    if (i.action) where.push(`action = ${v(i.action)}`);
    if (after) where.push(`(at, id) < (${v(after[0])}::timestamptz, ${v(after[1])}::uuid)`);
    const rows = (await tx.query<Entry>(`select id, at, at::text as stamp, actor_kind, actor_id, action, outcome, record_type, record_id, details ->> 'for' as for_user from app.audit_entry where ${where.join(' and ')} order by at desc, id desc limit ${n + 1}`, p)).rows;
    const page = rows.slice(0, n), who = await whoIs(tx, page.flatMap((r) => [{ kind: r.actor_kind, id: r.actor_id }, { kind: 'person', id: r.for_user }]));
    const refs = page.flatMap((r) => (r.record_type && r.record_id ? [{ type: r.record_type, id: r.record_id }] : [])), names = new Map((await named(tx, refs)).map((r) => [`${r.type} ${r.id}`, r]));
    return {
      entries: page.map((r) => ({
        at: new Date(r.at).toISOString(), by: r.actor_id ? who.get(r.actor_id)! : { type: 'system', id: r.id, name: 'The product' } as Ref,
        ...(r.for_user && r.for_user !== r.actor_id && who.get(r.for_user) ? { forUser: who.get(r.for_user)! } : {}),
        action: r.action, outcome: r.outcome, ...(r.record_type && r.record_id ? { record: names.get(`${r.record_type} ${r.record_id}`)! } : {}),
      })),
      ...(rows.length > n ? { next: pageAfter([page.at(-1)!.stamp, page.at(-1)!.id]) } : {}),
    };
  },
});

export const checkChain = question('audit.check_chain', {
  description: 'Checks that no entry was taken out of the audit log or changed. Every entry is linked to the one before it, so a missing one shows. It names the time around each gap.',
  touches: () => [],
  milliseconds: 60_000,
  async answer(tx) {
    const broken = await brokenLink(tx), checked = (await tx.query<{ n: number }>('select count(*)::int as n from app.audit_seal')).rows[0]!.n;
    if (broken === null) return { isFine: true, checked, gaps: [] };
    const around = (await tx.query<{ at: string }>('select e.at from app.audit_seal s join app.audit_entry e on e.id = s.entry_id where s.seq between $1 - 1 and $1 + 1 order by s.seq', [broken])).rows.map((r) => new Date(r.at).toISOString());
    const now = new Date().toISOString();
    return { isFine: false, checked, gaps: [{ from: around[0] ?? now, to: around.at(-1) ?? now }] };
  },
});
