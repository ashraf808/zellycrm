// The actions on automations: build one, try it, put it live, pause it, and look after its runs. SPEC.md 6.3.
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { reachOf, viewerFor } from '../access/reach.ts';
import { broken, notFound, parse, Refused, wrong, type Actor, type Around, type Ref, type Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import { action, pageAfter, pageFrom, pageSize, question } from '../core/define.ts';
import { queue } from '../core/jobs.ts';
import { titles } from '../core/kinds.ts';
import type { Work } from '../core/work.ts';
import { useFields } from '../objects/uses.ts';
import { look, saved, typeOf, type Findings } from './check.ts';
import { nameFrom, read as readWords } from './read.ts';
import { poke, type Running } from './run.ts';
import { nextTime, secretName, secretsIn, type Live, type Secret } from './start.ts';
import { MOST, SHAPES, Starts, Step, type Plan } from './steps.ts';
import { howOften, isThere, pick, tryOut, type Line, type Picked, type Tried } from './try.ts';
import { officeOf } from './values.ts';

const Definition = z.strictObject({ starts: Starts, steps: z.array(Step).min(1).max(MOST.definition) });
const STATES = ['running', 'waiting', 'done', 'failed', 'stopped'] as const;
/** The words of one definition, or the parts of it that were given. */
type VersionRow = Rows['automation_version'];
const versionsOf = async (tx: Tx, id: string, no?: number): Promise<VersionRow | undefined> => (await tx.query<VersionRow>('select * from app.automation_version where automation_id = $1 and ($2::int is null or version_no = $2) order by version_no desc limit 1', [id, no ?? null])).rows[0];
export const startsOf = (v: { starts_on: unknown }): Starts => { const { topics: _, ...s } = v.starts_on as Starts & { topics?: string[] }; return s as Starts; };
/** An automation works with the rights of the person who looks after it. So only this person, or somebody who may put automations live, touches it. */
async function mine(tx: Tx, around: Around, actor: Actor, ownerId: string): Promise<void> { if (ownerId !== actor.userId && await around.permissions.mayDo(tx, actor.userId, 'automation.publish', [])) throw notFound('automation'); }
const refuse = (f: Findings, code: 'input_wrong' | 'rule_broken' = 'input_wrong'): void => { if (f.problems.length) throw new Refused(f.problems.slice(0, 5).map((p) => `${p.field}: ${p.why}`).join('; '), code, { fields: f.problems, ...(code === 'rule_broken' ? { rule: 'an automation that would fail' } : {}) }); };

export const propose = action('automation.propose', {
  description: `Builds an automation, or a new version of one, and saves it without putting it live. words: what it should do, in the words of the person who asked for it.
Usual sentences are read directly, such as "When a lead from Germany arrives, assign it, wait one working day, and escalate if nobody has replied". For anything else give starts and steps yourself.
A step does one thing: act (any registered action), ask (any question), if, each (a loop), wait, approve (a yes from a person), flow (another automation), think (one small job for an AI model) or stop.
Values stand in double braces: {{record.name}}, {{record.owner.manager_id}}, {{today + 3 days}}, {{now - 2 hours}}, or {{x.id}} of an earlier step with the name x. Leave out version, because each step takes the newest one.
Afterwards try it with automation.test, show the result, and put it live with automation.publish.`,
  shapes: SHAPES as never, touches: () => [],
  async run(w, i) {
    const a = i.automationId ? await w.take('automation', i.automationId) : undefined; if (a) await mine(w.tx, w.around, w.actor, a.owner_id);
    const last = a ? await versionsOf(w.tx, a.id) : undefined, words = i.words.trim(); if (!words) throw wrong('words', 'say what it should do');
    let plan: Plan;
    if (i.starts || i.steps) {
      const starts = i.starts ?? (last ? startsOf(last) : undefined), steps = i.steps ?? (last?.steps as unknown); if (!starts) throw wrong('starts', 'say when it starts'); if (!steps) throw wrong('steps', 'name at least one step');
      plan = parse(Definition, { starts, steps });
    } else plan = parse(Definition, await readWords(w.tx, w.around, words));
    const owner = a?.owner_id ?? w.by; if (!owner) throw broken('an automation needs a person who looks after it');
    refuse(await look(w.tx, w.around, plan, { ownerId: owner, ...(a ? { id: a.id } : {}) }));
    const name = (i.name?.trim() || a?.name || nameFrom(words)).slice(0, 200), id = a?.id ?? await w.add('automation', { name, words, owner_id: owner }), n = (last?.version_no ?? 0) + 1;
    if (a) await w.set('automation', id, { name, words });
    await w.add('automation_version', { automation_id: id, version_no: n, starts_on: saved(plan.starts) as never, steps: plan.steps as never, words, made_by: w.by, made_by_agent: w.actor.kind === 'agent' });
    return { type: 'automation', id };
  },
  differences: (i, s) => (s.words === i.words.trim() ? [] : ['words']),
});

const live = async (w: Work, id: string): Promise<void> => { await poke(w.tx, (await w.rows<{ id: string }>(`select id from app.automation_run where automation_id = $1 and status in ('running', 'waiting')`, [id])).map((r) => r.id)); };
/** The runs that stood still go on, also after an undo. */
const wake = async (w: Work, changes: readonly { record: Ref; field: string }[]): Promise<void> => { const id = changes.find((c) => c.record.type === 'automation')?.record.id; if (id && (await w.look('automation', id))?.is_on) await live(w, id); };
const clock = async (w: Work, s: Starts): Promise<string | null> => (s.on === 'clock' ? nextTime(s, await w.now(), (await officeOf(w.tx, w.around)).zone).toISOString() : null);

async function newSecret(w: Work, id: string): Promise<void> {
  const vault = w.around.ports?.vault; if (!vault) throw broken('there is no vault here for the secret of its address');
  const tenant = (await w.row<{ id: string }>('select app.tenant() as id'))!.id, old = secretsIn(await vault.get(tenant, secretName(id), w.tx)), secret = `whsec_${randomBytes(24).toString('base64')}`;
  if (w.trying) return;
  await vault.put(tenant, secretName(id), JSON.stringify([{ secret }, ...old.filter((s) => !s.until).map((s): Secret => ({ secret: s.secret, until: new Date(Date.now() + 86_400_000).toISOString() }))]), w.tx);
  w.once = { secret };
}
export const publish = action('automation.publish', {
  description: 'Puts a version live that was tried with automation.test. From then on it starts by itself. Runs that still wait finish on the version they started with. An older version can go live again in the same way. An automation that another program starts gets a secret for its address, which is shown once.',
  touches: () => [],
  async run(w, i) {
    const a = await w.take('automation', i.automationId), v = await versionsOf(w.tx, a.id, i.version), newest = (await versionsOf(w.tx, a.id))!.version_no;
    if (!v) throw new Refused(`there is no version ${i.version} of this automation: the newest one is ${newest}`, 'changed_meanwhile', { version: newest });
    if (!v.tested_at) throw broken('try this version first, so that you see what it would do', [{ field: 'version', why: 'wasn\'t tried yet' }]);
    if (a.is_on && a.live_version === i.version) throw broken('this version is live already');
    const plan: Plan = { starts: startsOf(v), steps: v.steps as Step[] }, f = await look(w.tx, w.around, plan, { ownerId: a.owner_id, id: a.id, rights: true }); refuse(f, 'rule_broken');
    if (plan.starts.on !== 'flow') await notCalled(w, a.id);
    await w.set('automation', a.id, { live_version: i.version, is_on: true, next_at: await clock(w, plan.starts) });
    await uses(w, a, f); if (!a.is_on) await live(w, a.id);
    if (plan.starts.on === 'webhook') { const vault = w.around.ports?.vault, tenant = (await w.row<{ id: string }>('select app.tenant() as id'))!.id; if (!secretsIn(await vault?.get(tenant, secretName(a.id), w.tx)).length) await newSecret(w, a.id); }
    return { type: 'automation', id: a.id };
  },
  differences: (i, s) => (s.is_on === true && s.live_version === i.version ? [] : ['live version']), afterUndo: wake,
});
/** Others call it, so it can't become one that starts by itself. */
async function notCalled(w: Work, id: string): Promise<void> {
  const by = await w.row<{ name: string }>(`select a.name from app.automation a join app.automation_version v on v.automation_id = a.id and v.version_no = a.live_version where a.is_on and a.id <> $1 and jsonb_path_exists(v.steps, '$.** ? (@.do == "flow" && @.automationId == $id)', jsonb_build_object('id', $1::text))`, [id]);
  if (by) throw broken(`the automation ${by.name} calls this one, so it has to wait for others`);
}
/** Writes down which of the customer's own fields it needs, so nobody deletes one of them. */
export async function uses(w: Work, a: { id: string; name: string }, f: Findings): Promise<void> {
  const by = { kind: 'automation', id: a.id, name: a.name }, had = await w.rows<{ t: string }>(`select distinct split_part(used_id, '.', 1) as t from app.used_by where used_kind = 'field' and by_kind = 'automation' and by_id = $1`, [a.id]);
  for (const t of new Set([...had.map((h) => h.t), ...f.uses.keys()])) await useFields(w, by, t, f.uses.get(t) ?? []);
}

export const pause = action('automation.pause', {
  description: 'Stops an automation from starting, or lets it go on. Runs that already began stand still while it is paused, and go on from the same step afterwards. What happened in between isn\'t caught up.',
  touches: () => [],
  async run(w, i) {
    const a = await w.take('automation', i.automationId); await mine(w.tx, w.around, w.actor, a.owner_id);
    if (a.is_on !== i.isPaused) throw broken(i.isPaused ? 'this automation is paused already' : 'this automation runs already');
    if (i.isPaused) { await w.set('automation', a.id, { is_on: false }); return { type: 'automation', id: a.id }; }
    const v = a.live_version ? await versionsOf(w.tx, a.id, a.live_version) : undefined; if (!v) throw broken('no version of it is live yet. Put one live with automation.publish');
    // It may have been paused because something it needs is gone.
    refuse(await look(w.tx, w.around, { starts: startsOf(v), steps: v.steps as Step[] }, { ownerId: a.owner_id, id: a.id, rights: true }), 'rule_broken');
    await w.set('automation', a.id, { is_on: true, next_at: await clock(w, startsOf(v)) }); await live(w, a.id);
    return { type: 'automation', id: a.id };
  },
  differences: (i, s) => (s.is_on === !i.isPaused ? [] : ['is on']), afterUndo: wake,
});
export const renewSecret = action('automation.new_secret', {
  description: 'Gives the address of an automation that another program calls a new secret, and shows it once. The old secret still counts for 24 hours, so the other program can be changed in between.',
  touches: () => [],
  async run(w, i) {
    const a = await w.take('automation', i.automationId), v = a.live_version ? await versionsOf(w.tx, a.id, a.live_version) : undefined; if (!v || startsOf(v).on !== 'webhook') throw broken('no other program calls this automation, so it has no secret');
    await newSecret(w, a.id); w.note({ type: 'automation', id: a.id }, 'secret', 'the old one', 'a new one'); return { type: 'automation', id: a.id };
  },
  differences: false,
});

async function run(w: Work, id: string): Promise<Rows['automation_run'] & { automation: Rows['automation'] }> {
  const r = await w.take('automation_run', id); if (r.is_test) throw notFound('run'); const automation = (await w.look('automation', r.automation_id))!; await mine(w.tx, w.around, w.actor, automation.owner_id); return { ...r, automation };
}
export const retry = action('automation.retry', {
  description: 'Lets a run that failed or was ended go on, from the step where it stopped. The steps before it aren\'t done again, so no email goes out twice. Repair the reason first, such as a missing field.',
  touches: () => [],
  async run(w, i) {
    const r = await run(w, i.runId); if (!['failed', 'stopped'].includes(r.status)) throw broken(r.status === 'done' ? 'this run is done' : 'this run is still going on');
    if (!r.automation.is_on) throw broken('the automation is paused. Let it go on first'); if (r.record_id && r.record_type && !(await isThere(w.tx, { type: r.record_type, id: r.record_id }))) throw broken('the record of this run isn\'t there any more');
    await w.set('automation_run', r.id, { status: 'running', error: null, ended_at: null });
    await w.tx.query(`delete from app.job where kind = 'automation.run' and record_id = $1 and state in ('waiting', 'running')`, [r.id]);
    await queue(w.tx, 'automation.run', { runId: r.id }, { record: { type: 'automation_run', id: r.id }, run: w.around.runId || null });
    return { type: 'automation_run', id: r.id };
  },
  differences: (_i, s) => (['running', 'waiting'].includes(String(s.status)) ? [] : ['status']),
});
export const stopRun = action('automation.stop_run', {
  description: 'Ends a run that still waits or works, so that none of its later steps happen. What it did already stays. automation.retry lets it go on later.',
  touches: () => [],
  async run(w, i) {
    const r = await run(w, i.runId); if (!['running', 'waiting'].includes(r.status)) throw broken(`this run is over: ${r.status}`);
    await w.set('automation_run', r.id, { status: 'stopped', error: 'somebody ended it', ended_at: await w.now() });
    // Nobody has to answer a question for a run that is over.
    for (const s of await w.rows<{ id: string }>(`select a.id from app.automation_step s join app.approval a on a.id::text = s.output ->> 'approvalId' and a.status = 'waiting' where s.run_id = $1 and s.status = 'running'`, [r.id])) await w.set('approval', s.id, { status: 'expired', note: 'the run was ended' }, { quiet: true });
    await poke(w.tx, [r.id]); return { type: 'automation_run', id: r.id };
  },
  differences: (_i, s) => (s.status === 'stopped' ? [] : ['status']),
});

// ---------- reading ----------
interface Fetched { version: number; tried?: Tried & { r: Running }; none?: string; problems: Line[] }
export const test = question('automation.test', {
  description: 'Tries the newest version of an automation on a real record, and shows what each step would do. Everything is taken back at the end: nothing is saved, and no message leaves the house. Without a record it takes the newest one that fits. days: how many days to look back for wouldRun, which says how often it would have started. A version can go live only after a test without problems.',
  touches: (i) => (i.record ? [{ ...i.record, need: 'read' }] : []), milliseconds: 20_000,
  async fetch(i, actor, around, tenantId): Promise<Fetched> {
    const { a, v, chosen, f } = await around.look!(async (tx) => {
      const a = (await tx.query<Rows['automation']>('select * from app.automation where id = $1', [i.automationId])).rows[0]; if (!a) throw notFound('automation'); await mine(tx, around, actor, a.owner_id);
      const v = (await versionsOf(tx, a.id))!, starts = startsOf(v), f = await look(tx, around, { starts, steps: v.steps as Step[] }, { ownerId: a.owner_id, id: a.id, rights: true }), row: Live = { id: a.id, name: a.name, owner_id: a.owner_id, version: v.version_no, starts_on: starts };
      let chosen: Picked;
      if (i.record) { const want = typeOf(starts); if (want && want !== i.record.type) throw wrong('record', `this automation is about a ${want.replaceAll('_', ' ')}`); if (!(await isThere(tx, i.record))) throw notFound('record'); chosen = { record: { type: i.record.type, id: i.record.id }, start: { topic: ((v.starts_on as { topics?: string[] }).topics ?? [])[0] ?? starts.on, at: new Date().toISOString(), by: 'person', record: { type: i.record.type, id: i.record.id } } }; }
      else chosen = await pick(tx, around, row, actor.userId, tenantId);
      return { a, v, chosen, f };
    });
    const problems = f.problems.map((p): Line => ({ step: p.field, wouldDo: 'Can\'t run like this', problem: p.why }));
    if (problems.length || chosen.none) return { version: v.version_no, problems, ...(chosen.none ? { none: chosen.none } : {}) };
    const tried = await tryOut(around, actor.userId, async () => ({ tenantId, runId: '00000000-0000-7000-8000-000000000000', automation: { id: a.id, name: a.name, ownerId: a.owner_id, isOn: a.is_on }, version: v.version_no, starts: startsOf(v), steps: v.steps as Step[], record: chosen.record, round: 1, status: 'running', customer: 'active', start: chosen.start, input: chosen.input ?? null, rows: new Map(), flows: new Map() }), tenantId);
    return { version: v.version_no, tried, problems: [] };
  },
  async answer(tx, i, _actor, around, got: Fetched) {
    const a = (await tx.query<Rows['automation']>('select * from app.automation where id = $1', [i.automationId])).rows[0]!, v = (await versionsOf(tx, a.id, got.version))!, tenantId = (await tx.query<{ id: string }>('select app.tenant() as id')).rows[0]!.id;
    const steps: Line[] = [...got.problems, ...(got.none ? [{ step: 'Start', wouldDo: 'Nothing to try it on', problem: got.none }] : []), ...(got.tried?.lines ?? [])];
    return { wouldRun: await howOften(tx, around, { id: a.id, name: a.name, owner_id: a.owner_id, version: v.version_no, starts_on: startsOf(v) }, Math.min(Math.max(i.days ?? 7, 1), 30), tenantId), version: got.version, isFine: steps.length > 0 && !steps.some((s) => s.problem), steps };
  },
  // The test stays in the history of the automation, and a version without problems is marked as tried. Nothing else is saved.
  async keep(tx, i, answer, _actor, got: Fetched) {
    if (!got.tried) return answer;
    const { r, rows, fine } = got.tried, id = (await tx.query<{ id: string }>(`insert into app.automation_run (tenant_id, automation_id, version_no, record_type, record_id, status, is_test, error, ended_at) values (app.tenant(), $1, $2, $3, $4, $5, true, $6, now()) returning id`, [i.automationId, got.version, r.record?.type ?? null, r.record?.id ?? null, fine ? 'done' : 'failed', fine ? null : answer.steps.find((s) => s.problem)?.problem?.slice(0, 1000) ?? null])).rows[0]!.id;
    await tx.query(`insert into app.automation_step (tenant_id, run_id, n, step, status, input, output) select app.tenant(), $1, x.n, x.step, x.status, x.input, x.output from jsonb_to_recordset($2::jsonb) as x (n int, step text, status text, input jsonb, output jsonb)`, [id, JSON.stringify([{ n: 0, step: 'Start', status: 'done', input: r.input ?? null, output: r.start }, ...rows])]);
    if (fine) await tx.query('update app.automation_version set tested_at = now() where automation_id = $1 and version_no = $2', [i.automationId, got.version]);
    return { ...answer, runId: id };
  },
});

export const listRuns = question('automation.list_runs', {
  description: 'Shows the runs of one automation or of all, newest first: when each began, for which record, whether it is done, waits or failed, at which step and why. state: running, waiting, done, failed or stopped. The steps of one run come with record.get on the kind automation_run.',
  touches: () => [],
  async answer(tx, i, actor) {
    if (i.state && !(STATES as readonly string[]).includes(i.state)) throw wrong('state', `choose one of ${STATES.join(', ')}`);
    if (i.automationId && !(await tx.query('select 1 from app.automation where id = $1', [i.automationId])).rows.length) throw notFound('automation');
    const most = pageSize(i.limit), after = pageFrom<{ id: string }>(i.after)?.id ?? null;
    const rows = (await tx.query<{ id: string; automation_id: string; name: string; version_no: number; record_type: string | null; record_id: string | null; status: string; error: string | null; started_at: string; ended_at: string | null; step: string | null; until: string | null }>(
      `select r.id, r.automation_id, a.name, r.version_no, r.record_type, r.record_id, r.status, r.error, r.started_at, r.ended_at, s.step, coalesce(s.output ->> 'until', to_char((select p.expires_at from app.approval p where p.id::text = s.output ->> 'approvalId') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) as until
        from app.automation_run r join app.automation a on a.id = r.automation_id left join lateral (select step, output from app.automation_step s where s.run_id = r.id and s.status in ('failed', 'running') order by n desc limit 1) s on true
        where not r.is_test and ($1::uuid is null or r.automation_id = $1) and ($2::text is null or r.status = $2) and ($3::uuid is null or r.id < $3) order by r.id desc limit ${most + 1}`, [i.automationId ?? null, i.state ?? null, after])).rows, page = rows.slice(0, most);
    const about = page.flatMap((r): Ref[] => (r.record_type && r.record_id ? [{ type: r.record_type, id: r.record_id }] : [])), reach = await reachOf(tx, await viewerFor(tx, actor.userId, 'record.get'), about), names = await titles(tx, about.filter((r) => reach.has(`${r.type} ${r.id}`)));
    return { runs: page.map((r) => { const sees = !r.record_id || reach.has(`${r.record_type} ${r.record_id}`); return {
      runId: r.id, automation: { type: 'automation', id: r.automation_id, name: r.name }, version: r.version_no, startedAt: new Date(r.started_at).toISOString(), ...(r.ended_at ? { endedAt: new Date(r.ended_at).toISOString() } : {}), state: r.status,
      ...(r.record_id && r.record_type ? { record: { type: r.record_type, id: r.record_id, name: names.get(`${r.record_type} ${r.record_id}`) ?? `a ${r.record_type.replaceAll('_', ' ')} you can't see` } } : {}),
      ...(r.status === 'failed' && r.step ? { failedAt: r.step } : {}), ...(r.error && sees ? { why: r.error } : {}), ...(r.status === 'waiting' && r.until ? { waitsUntil: new Date(r.until).toISOString() } : {}) }; }), ...(rows.length > most ? { next: pageAfter({ id: page.at(-1)!.id }) } : {}) };
  },
});
