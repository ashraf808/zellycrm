// Deals, forecasts, lead routing, territories and sequences. SPEC.md 6.5.
import { Refused, system, type Ref, type Tx } from '../core/action.ts';
import { changesOf } from '../core/events.ts';
import { byItself } from '../core/itself.ts';
import { queue } from '../core/jobs.ts';
import type { Event, Module, Panel, Runtime, Start } from '../core/runtime.ts';
import { titles } from '../core/kinds.ts';
import type { Work } from '../core/work.ts';
import { acceptAssignment, publishModel, routeLead, saveRule, scoreLead } from './actions-leads.ts';
import { adjustForecast, applyTerritories, draftTerritories, explainForecast, loadRates, previewTerritories, setQuota, submitForecast } from './actions-plan.ts';
import { saveSequence, startPeopleIn, stopPerson } from './actions-sequences.ts';
import { changeStage, createDeal, listStalled, savePlaybook, setNextStep, setProducts, setSplits, setStep, setTeam, updateDeal, updatePipeline } from './actions.ts';
import { dealPanels, followPlaybook } from './deals.ts';
import { takePicture } from './forecast.ts';
import { FIRST_FACTORS, give, passOnLate, writeScores } from './leads.ts';
import { mainCurrency } from './money.ts';
import { doSteps, end, endFor, hearAnswer, startPeople, type Run } from './sequences.ts';
import { apply, placeAgain, prepare } from './territories.ts';

/** The rates of the last working day, from a public bank. An adapter fetches them. */
export interface Rates { latest(): Promise<{ day: string; rates: { from: string; to: string; rate: number }[] }> }
declare module '../core/action.ts' { interface Ports { rates?: Rates } }

const FIRST_STAGES = [
  { name: 'New', kind: 'open', needs_fields: [], forecast: 'pipeline' }, { name: 'Qualified', kind: 'open', needs_fields: [], forecast: 'pipeline' }, { name: 'Proposal', kind: 'open', needs_fields: ['amount', 'close_date'], forecast: 'best case' },
  { name: 'Negotiation', kind: 'open', needs_fields: ['amount', 'close_date'], forecast: 'commit' }, { name: 'Won', kind: 'won', needs_fields: ['amount'], forecast: 'commit' }, { name: 'Lost', kind: 'lost', needs_fields: [], forecast: 'left out' },
] as const;
async function setUp(w: Work, _start: Start): Promise<void> {
  const pipeline = await w.add('pipeline', { name: 'Sales' }, { quiet: true });
  for (const [n, s] of FIRST_STAGES.entries()) await w.add('stage', { pipeline_id: pipeline, position: n + 1, ...s }, { quiet: true });
  await w.add('score_model', { object_type: 'lead', version_no: 1, factors: FIRST_FACTORS as never, tested: { words: 'Not tested yet: there are no old leads' }, is_live: true }, { quiet: true });
}

/** The records of one kind that an event is about: its own, and those of the same run. */
async function about(tx: Tx, e: Event, type: string, field?: string): Promise<string[]> {
  const out = new Set<string>(); if (e.record?.type === type && !field) out.add(e.record.id);
  for (const c of await changesOf(tx, e.run)) if (c.record.type === type && (!field || c.field === field)) out.add(c.record.id);
  return [...out];
}
const linkedTo = async (tx: Tx, activityId: string, type: string) => (await tx.query<{ id: string }>('select record_id as id from app.activity_link where activity_id = $1 and record_type = $2', [activityId, type])).rows.map((r) => r.id);
async function newLeads(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const ids = [...new Set([...(e.topic === 'lead.created' && e.record?.type === 'lead' ? [e.record.id] : []), ...await about(tx, e, 'lead', 'created')])];
  if (!ids.length) return;
  await byItself(tx, rt, e.run, async (w) => {
    await writeScores(w, 'lead', ids);
    const rules = (await w.rows(`select 1 from app.routing_rule where object_type = 'lead' and is_on limit 1`)).length > 0;
    if (rules) for (const l of await w.rows<{ id: string }>(`select id from app.lead where id = any ($1::uuid[]) and owner_id is null and deleted_at is null and status not in ('converted', 'not a fit') order by id`, [ids])) await routeOne(w, l.id);
  });
}
/** Whoever adds a lead has it until a rule gives it to somebody. Nobody was named, so the rules may do that. */
async function nobodyNamed(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const id = e.record?.id; if (!id) return;
  await byItself(tx, rt, e.run, async (w) => {
    const l = await w.row<{ is_free: boolean }>(`select l.owner_id is not distinct from l.created_by and l.deleted_at is null and l.status not in ('converted', 'not a fit') and not exists (select 1 from app.assignment a where a.record_type = 'lead' and a.record_id = l.id) as is_free from app.lead l where l.id = $1`, [id]);
    if (l?.is_free && (await w.rows(`select 1 from app.routing_rule where object_type = 'lead' and is_on limit 1`)).length) await routeOne(w, id);
  });
}
async function routeOne(w: Work, id: string): Promise<boolean> {
  const ref: Ref = { type: 'lead', id }, before = (await w.look('lead', id))?.owner_id ?? null, to = await give(w, id);
  if (!to) { if (!before) w.tell(ref, 'lead.unrouted'); return false; }
  w.tell(ref, 'lead.routed'); if (to.userId !== before) w.tell(ref, 'record.owner_changed'); return true;
}
async function scoreAgain(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const ids = e.record?.type === 'activity' ? await linkedTo(tx, e.record.id, 'lead') : await about(tx, e, 'lead');
  if (ids.length) await byItself(tx, rt, e.run, (w) => writeScores(w, 'lead', ids));
}
/** Whoever writes to the lead, calls it or changes it has taken it over. */
async function hearOwner(tx: Tx, e: Event): Promise<void> {
  if (!e.record) return;
  const a = e.record.type === 'activity' ? (await tx.query<{ owner_id: string | null; kind: string; from_outside: boolean }>('select owner_id, kind, from_outside from app.activity where id = $1', [e.record.id])).rows[0] : undefined;
  const ids = a ? await linkedTo(tx, e.record.id, 'lead') : e.record.type === 'lead' ? [e.record.id] : [], who = a ? (a.kind === 'task' || a.from_outside ? null : a.owner_id) : e.by === 'person' && /^[0-9a-f-]{36}$/.test(e.run) ? (await tx.query<{ u: string | null }>(`select for_user_id as u from app.action_run where id = $1 and actor_kind = 'person'`, [e.run])).rows[0]?.u ?? null : null;
  if (ids.length && who) await tx.query(`update app.assignment set answered_at = now() where record_type = 'lead' and record_id = any ($1::uuid[]) and user_id = $2 and answered_at is null and moved_on_at is null and given_at < now()`, [ids, who]);
}
/** A deal can come from a lead or from a file. Its history begins there as well. */
async function dealsChanged(tx: Tx, e: Event): Promise<void> {
  const ids = e.record?.type === 'activity' ? await linkedTo(tx, e.record.id, 'deal') : await about(tx, e, 'deal');
  if (!ids.length) return;
  await tx.query('insert into app.deal_stage_history (tenant_id, deal_id, to_stage_id, by_user, at) select app.tenant(), d.id, d.stage_id, d.created_by, d.created_at from app.deal d where d.id = any ($1::uuid[]) and not exists (select 1 from app.deal_stage_history h where h.deal_id = d.id)', [ids]);
  for (const id of ids.slice(0, 1000)) await followPlaybook(tx, id);
}
async function signed(tx: Tx, e: Event, rt: Runtime, tenantId: string): Promise<void> {
  if (!e.record) return;
  const d = (await tx.query<{ id: string; owner_id: string | null; name: string; won: string | null; kind: string; version: number; empty: boolean; net: string | null; currency: string | null }>(`select d.id, d.owner_id, d.name, s.kind, d.version, d.amount is null as empty, q.net_total::text as net, q.currency::text as currency, (select x.id from app.stage x where x.pipeline_id = s.pipeline_id and x.kind = 'won' and x.retired_at is null order by x.position limit 1) as won
    from app.quote q join app.deal d on d.id = q.deal_id join app.stage s on s.id = d.stage_id join app.pipeline p on p.id = s.pipeline_id where q.id = $1 and p.won_on_signature and d.deleted_at is null`, [e.record.id])).rows[0];
  if (!d?.won || d.kind === 'won') return;
  const actor = system(e.id, 'job', d.owner_id ?? undefined);
  // A deal without an amount takes the one that was signed. An amount that somebody typed in stays.
  if (d.empty && d.net && Number(d.net) > 0) await rt.act('deal.update', { tenantId, actor, input: { dealId: d.id, version: d.version, change: { amount: { amount: d.net.replace(/\.?0+$/, ''), currency: d.currency!.trim() } } }, retryKey: `signed-amount-${e.record.id}` }, tx);
  try { await rt.act('deal.change_stage', { tenantId, actor, input: { dealId: d.id, stageId: d.won }, retryKey: `signed-${e.record.id}` }, tx); }
  catch (x) {
    if (!(x instanceof Refused)) throw x;
    await rt.act('task.create', { tenantId, actor, input: { subject: `The offer for ${d.name} is signed, but the deal can't move to won: ${x.message}`.slice(0, 1000), ...(d.owner_id ? { ownerId: d.owner_id } : {}), records: [{ type: 'deal', id: d.id }] }, retryKey: `signed-task-${e.record.id}` }, tx);
  }
}
const waits = async (tx: Tx, kind: string) => (await tx.query(`select 1 from app.job where kind = $1 and state = 'waiting'`, [kind])).rows.length > 0;

const leadPanels: Panel[] = [
  { name: 'score', module: 'sales', on: ['lead'], async read(tx, ref) { const s = (await tx.query<{ score: string; reasons: unknown; made_at: string }>('select score::text, reasons, made_at from app.record_score where record_type = $1 and record_id = $2', [ref.type, ref.id])).rows[0]; return s && { score: Number(s.score), reasons: s.reasons, madeAt: s.made_at }; } },
  { name: 'assignment', module: 'sales', on: ['lead'], async read(tx, ref, userId) {
    const rows = (await tx.query<{ id: string; user_id: string; given_at: string; answer_by: string | null; answered_at: string | null; moved_on_at: string | null }>(`select id, user_id, given_at, answer_by, answered_at, moved_on_at from app.assignment where record_type = 'lead' and record_id = $1 order by given_at desc, id desc limit 20`, [ref.id])).rows;
    if (!rows.length) return undefined;
    const names = await titles(tx, rows.map((r) => ({ type: 'app_user', id: r.user_id })));
    return rows.map((r) => ({ id: r.id, person: { type: 'app_user', id: r.user_id, name: names.get(`app_user ${r.user_id}`) ?? '' }, givenAt: r.given_at, answerBy: r.answer_by, answeredAt: r.answered_at, movedOnAt: r.moved_on_at, isYours: r.user_id === userId && !r.answered_at && !r.moved_on_at }));
  } },
  { name: 'sequences', module: 'sales', on: ['lead', 'contact'], async read(tx, ref) {
    const rows = (await tx.query(`select p.id as "personRunId", s.name, p.status, p.why, p.next_step as "nextStep", (select count(*)::int from app.sequence_step x where x.sequence_id = p.sequence_id and x.version_no = p.version_no) as steps, p.next_at as "nextAt", p.ended_at as "endedAt" from app.sequence_person p join app.sequence s on s.id = p.sequence_id where p.person_id = $1 order by p.started_at desc, p.id desc limit 20`, [ref.id])).rows;
    return rows.length ? rows : undefined;
  } },
];

export const sales: Module = {
  id: 'sales', topics: ['lead.unanswered', 'lead.unrouted', 'sequence.finished'],
  setUp,
  panels: [...dealPanels, ...leadPanels],
  guards: [
    { name: 'sales: a closed deal keeps its owner', module: 'sales', on: ['record.change_owner'], async check(w, refs) {
      const ids = refs.filter((r) => r.type === 'deal').map((r) => r.id), closed = ids.length ? await w.rows<{ name: string }>('select name from app.deal where id = any ($1::uuid[]) and closed_on is not null order by id limit 3', [ids]) : [];
      if (closed.length) throw new Refused(`a closed deal keeps its owner: ${closed.map((d) => d.name).join(', ')}`, 'rule_broken', { rule: 'closed deal', fields: [{ field: 'records', why: 'holds a closed deal' }] });
    } },
  ],
  actions: [createDeal, updateDeal, changeStage, setNextStep, updatePipeline, setTeam, setSplits, setProducts, savePlaybook, setStep, scoreLead, routeLead, acceptAssignment, publishModel, saveRule, submitForecast, adjustForecast, setQuota, loadRates, draftTerritories, applyTerritories, saveSequence, startPeopleIn, stopPerson],
  questions: [listStalled, explainForecast, previewTerritories],
  listeners: [
    { name: 'sales: score a new lead and give it to somebody', module: 'sales', on: ['lead.created', 'form.entry_taken'], within: 60, run: newLeads },
    { name: 'sales: give out a lead for which nobody was named', module: 'sales', on: ['lead.needs_owner'], within: 60, run: nobodyNamed },
    { name: 'sales: score a lead again', module: 'sales', on: ['lead.changed', 'activity.logged', 'mail.received', 'chat.received', 'call.received', 'meeting.booked'], within: 60, run: scoreAgain },
    { name: 'sales: the owner took a lead over', module: 'sales', on: ['lead.changed', 'activity.logged', 'mail.sent', 'sms.sent', 'call.placed', 'meeting.booked'], within: 60, run: hearOwner },
    { name: 'sales: score and route all open leads', module: 'sales', on: ['score_model.changed', 'routing_rule.changed', 'import.finished'], within: 3600, async run(tx, e) { if (!(await waits(tx, 'leads.score'))) await queue(tx, 'leads.score', { route: e.topic === 'routing_rule.changed' }); } },
    { name: 'sales: stop a sequence at the first answer', module: 'sales', on: ['mail.received', 'chat.received', 'call.received', 'meeting.booked', 'deal.created', 'case.created', 'consent.changed', 'mail.reported'], within: 5, run: hearAnswer },
    { name: 'sales: somebody left', module: 'sales', on: ['user.deactivated'], within: 60, async run(tx, e, rt) {
      if (!e.record) return;
      const runs = (await tx.query<Run>(`select * from app.sequence_person where status = 'running' and sender_id = $1 for update`, [e.record.id])).rows;
      await byItself(tx, rt, e.run, async (w) => { for (const r of runs) { await end(w, r, 'stopped', 'the sender left the company'); w.tell({ type: 'sequence_person', id: r.id }, 'sequence.stopped'); } });
      await tx.query('update app.assignment set answer_by = now() where user_id = $1 and answered_at is null and moved_on_at is null', [e.record.id]);
    } },
    { name: 'sales: a lead became a contact', module: 'sales', on: ['lead.converted'], within: 60, async run(tx, e) {
      const l = e.record?.type === 'lead' ? (await tx.query<{ to: { contactId?: string } | null }>('select converted_to as to from app.lead where id = $1', [e.record.id])).rows[0] : undefined;
      if (l?.to?.contactId) await tx.query(`update app.sequence_person p set person_type = 'contact', person_id = $2 where person_id = $1 and status = 'running' and not exists (select 1 from app.sequence_person x where x.person_id = $2 and x.sequence_id = p.sequence_id and x.status = 'running')`, [e.record!.id, l.to.contactId]);
    } },
    { name: 'sales: follow the playbook', module: 'sales', on: ['deal.*', 'lead.converted', 'import.finished', 'activity.*', 'mail.sent', 'mail.received', 'meeting.booked', 'playbook.changed'], within: 60, run: dealsChanged },
    { name: 'sales: a signed offer wins the deal', module: 'sales', on: ['quote.signed'], within: 60, async run(tx, e, rt) { await signed(tx, e, rt, (await tx.query<{ id: string }>('select app.tenant() as id')).rows[0]!.id); } },
    { name: 'sales: a new company finds its territory', module: 'sales', on: ['account.created', 'account.changed', 'import.finished', 'record.merged'], within: 60, async run(tx, e) {
      const live = (await tx.query(`select 1 from app.territory_plan where status = 'live'`)).rows.length > 0;
      if (live) { if (e.topic === 'import.finished') await queue(tx, 'territory.place', {}); else await placeAgain(tx, await about(tx, e, 'account')); }
    } },
    { name: 'sales: forget a person', module: 'sales', on: ['person.forgotten'], within: 60, async run(tx, e, rt) {
      if (!e.record) return;
      await endFor(tx, rt, e.run, [e.record.id], 'stopped', 'this person was deleted'); await tx.query('delete from app.record_score where record_id = $1', [e.record.id]);
    } },
  ],
  jobs: [
    { kind: 'leads.score', module: 'sales', async part(tx, job, rt) {
      const { route } = job.input as { route?: boolean }, after = (job.cursor as { after?: string }).after ?? '00000000-0000-0000-0000-000000000000', most = route ? 50 : 500;
      const ids = (await tx.query<{ id: string }>(`select id from app.lead where id > $1 and deleted_at is null and status not in ('converted', 'not a fit') ${route ? `and owner_id is null and created_at > now() - interval '14 days'` : ''} order by id limit $2`, [after, most])).rows.map((r) => r.id);
      if (ids.length) await byItself(tx, rt, job.id, async (w) => { if (route) for (const id of ids) await routeOne(w, id); else await writeScores(w, 'lead', ids); });
      return ids.length < most ? { did: ids.length, finished: true } : { did: ids.length, cursor: { after: ids.at(-1) } };
    } },
    { kind: 'territory.prepare', module: 'sales', part: prepare },
    { kind: 'territory.apply', module: 'sales', part: apply },
    { kind: 'territory.place', module: 'sales', async part(tx, job) {
      const after = (job.cursor as { after?: string }).after ?? '00000000-0000-0000-0000-000000000000', ids = (await tx.query<{ id: string }>('select id from app.account where id > $1 and deleted_at is null order by id limit 1000', [after])).rows.map((r) => r.id);
      await placeAgain(tx, ids); return ids.length < 1000 ? { did: ids.length, finished: true } : { did: ids.length, cursor: { after: ids.at(-1) } };
    } },
    { kind: 'sequence.start', module: 'sales', part: startPeople },
  ],
  duties: [
    { name: 'sales: pass on leads that nobody answered', module: 'sales', every: 60, run: passOnLate },
    { name: 'sales: next steps of sequences', module: 'sales', every: 60, run: doSteps },
    // The last picture of a day is the one that stays. One at the start makes sure that there is one at all.
    { name: 'sales: the picture of the day', module: 'sales', every: 1800, async run(tx) {
      const t = (await tx.query<{ there: boolean; late: boolean }>(`select exists (select 1 from app.pipeline_snapshot where taken_on = current_date) as there, extract(hour from now() at time zone 'UTC') = 23 as late`)).rows[0]!;
      if (!t.there || t.late) await takePicture(tx, await mainCurrency(tx));
    } },
    { name: 'sales: exchange rates', module: 'sales', every: 6 * 3600, async outside(rt, tenantId) {
      if (!rt.ports.rates) return;
      const got = await rt.ports.rates.latest(), known = await rt.for(tenantId, async (tx) => (await tx.query('select 1 from app.fx_rate where day = $1 limit 1', [got.day])).rows.length > 0);
      if (!known && got.rates.length) await rt.act('fx_rate.load', { tenantId, actor: system(), input: got, retryKey: `rates-of-${got.day}` });
    } },
  ],
};
