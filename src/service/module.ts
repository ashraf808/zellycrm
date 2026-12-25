// Customer service: questions and problems of customers, on time. SPEC.md 6.7.
import { system, wrong, type Ref, type Tx } from '../core/action.ts';
import { changesOf } from '../core/events.ts';
import { byItself } from '../core/itself.ts';
import { queue } from '../core/jobs.ts';
import { publicName } from '../core/pages.ts';
import type { Event, Module, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { homeZone } from '../core/zones.ts';
import { putOn } from '../messages/mail.ts';
import { assignCase, createCase, escalateCase, GOODWILL, mergeTwo, proposeGoodwill, reopenCase, replyCase, sendSurvey, solveCase, takeAnswer, takeMessage, updateCase } from './actions.ts';
import { draftArticle, findArticle, publishArticle } from './actions-articles.ts';
import { inviteToPortal, runMacro, saveHours, saveMacro, saveQueue, saveSite, saveTarget, switchOff } from './actions-setup.ts';
import { lastFromThem } from './answer.ts';
import { changeCase, closeSolved, contractOf, giveOutWaiting, isDone, moveUp, noteOn, place, takeCase, whereNow, type Case } from './cases.ts';
import { promises, setClocks, watchClocks } from './clocks.ts';
import { isOver, readCall, readChat, readMail, whereTo } from './incoming.ts';
import { panels } from './panels.ts';

const here = async (tx: Tx): Promise<string> => (await tx.query<{ id: string }>('select app.tenant() as id')).rows[0]!.id;
const caseRef = (id: string): Ref => ({ type: 'support_case', id });

/** A message that came in: does it open a case, or belong to one? */
async function takeIn(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  if (!e.record) return;
  const id = e.record.id, m = e.topic === 'mail.received' ? await readMail(tx, id) : e.topic === 'chat.received' ? await readChat(tx, id) : await isOver(tx, id) ? await readCall(tx, id) : null;
  if (!m || !(await whereTo(tx, m, new Date()))) return;
  await rt.act('case.take_message', { tenantId: await here(tx), actor: system(m.source?.id ?? e.id, 'connection'), input: { channel: m.channel, ...(m.chatId ? { chatId: m.chatId } : { activityId: m.activityId! }) }, retryKey: `case-message-${e.id}` }, tx);
}

/** The cases that an entry stands on, with the one that they are part of now. */
const casesOf = async (tx: Tx, activityId: string): Promise<string[]> => {
  const ids = (await tx.query<{ id: string }>(`select record_id as id from app.activity_link where activity_id = $1 and record_type = 'support_case'`, [activityId])).rows.map((r) => r.id);
  return [...new Set(await Promise.all(ids.map((x) => whereNow(tx, x))))];
};
/** Every address that this customer used on the case. */
async function theirs(tx: Tx, c: Case): Promise<Set<string>> {
  return new Set((await tx.query<{ a: string }>(`select lower(email) as a from app.contact where id = $1 and email is not null union select $2::text where $2::text is not null
    union select m.from_address from app.activity_link l join app.mail_message m on m.activity_id = l.activity_id where l.record_type = 'support_case' and l.record_id = $3 and m.direction = 'in'`, [c.contact_id, c.from_address, c.id])).rows.map((r) => r.a));
}
/** Somebody answered without case.reply: from the mailbox itself, in the chat, or on the phone. That stops the clock just the same. What an automation sends is no answer. */
async function countAnswer(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  if (!e.record) return;
  const id = e.record.id; let found: { cases: string[]; at: Date; by: string | null; to?: string[] } | undefined;
  if (e.topic === 'mail.sent') {
    const m = (await tx.query<{ at: string; owner_id: string | null; to: string[]; actor: string | null }>(`select coalesce((select min(uuid_extract_timestamp(o.id)) from app.outbound o where o.activity_id = a.id and o.channel = 'email'), a.happened_at) as at, a.owner_id, m.to_addresses || m.cc_addresses as "to",
        (select r.actor_kind from app.outbound o join app.action_run r on r.id = o.action_run_id where o.activity_id = a.id limit 1) as actor from app.activity a join app.mail_message m on m.activity_id = a.id where a.id = $1 and m.direction = 'out' and not m.is_automatic and a.source is distinct from 'survey'`, [id])).rows[0];
    if (m && m.actor !== 'system') found = { cases: await casesOf(tx, id), at: new Date(m.at), by: m.owner_id, to: m.to };
  } else if (e.by === 'system') return;
  else if (e.topic === 'chat.replied') {
    const c = (await tx.query<{ activity_id: string | null; owner_id: string | null; at: string | null }>(`select c.activity_id, c.owner_id, (select max(m.at) from app.chat_message m where m.chat_id = c.id and m.said_by <> 'visitor') as at from app.chat c where c.id = $1`, [id])).rows[0];
    if (c?.at) found = { cases: [...new Set([...(c.activity_id ? await casesOf(tx, c.activity_id) : []), ...(await tx.query<{ id: string }>('select id from app.support_case where chat_id = $1 and deleted_at is null', [id])).rows.map((r) => r.id)])], at: new Date(c.at), by: c.owner_id };
  } else {
    const a = (await tx.query<{ at: string; owner_id: string | null }>(`select happened_at as at, owner_id from app.activity where id = $1 and kind in ('call', 'email', 'message', 'meeting') and not from_outside and happened_at <= now()`, [id])).rows[0];
    if (a) found = { cases: await casesOf(tx, id), at: new Date(a.at), by: a.owner_id };
  }
  if (!found?.cases.length) return;
  const { cases, at, by, to } = found;
  await byItself(tx, rt, e.run, async (w) => {
    for (const caseId of cases) {
      const c = await w.look('support_case', caseId); if (!c || c.deleted_at || c.merged_into_id) continue;
      if (to) { const them = await theirs(tx, c); if (!to.some((a) => them.has(a.toLowerCase()))) continue; }   // a question to a supplier is no answer to the customer
      // They wrote again before the answer left, so the case goes on.
      const last = await lastFromThem(tx, c), newer = last !== undefined && new Date(last.at) > at, change: Partial<Case> = {};
      if (!c.first_answer_at || new Date(c.first_answer_at) > at) { const opened = new Date(c.opened_at); change.first_answer_at = (at < opened ? opened : at).toISOString(); }
      if (!isDone(c) && c.status !== 'waiting' && !newer) change.status = 'waiting';
      if (!c.owner_id && by && await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [by])) change.owner_id = by;
      if (!Object.keys(change).length) continue;
      await changeCase(w, caseId, change); w.tell(caseRef(caseId), 'case.answered');
    }
  });
}
/** An answer that didn't go out is no answer. The case comes back with the reason, and the words aren't lost. */
async function cameBack(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const a = e.record?.type === 'activity' ? (await tx.query<{ id: string; body: string | null; created_at: string; owner_id: string | null; why: string | null; planned: string }>(`select a.id, a.body, a.created_at, a.owner_id, (select string_agg(distinct o.blocked_why, '; ') from app.outbound o where o.activity_id = a.id and o.status = 'blocked') as why, (select min(uuid_extract_timestamp(o.id)) from app.outbound o where o.activity_id = a.id) as planned
    from app.activity a join app.mail_message m on m.activity_id = a.id where a.id = $1 and m.direction = 'out' and a.done_at is null and a.source is distinct from 'survey' and exists (select 1 from app.outbound o where o.activity_id = a.id and o.status = 'blocked' and o.purpose = 'service')`, [e.record.id])).rows[0] : undefined;
  const ids = a ? await casesOf(tx, a.id) : []; if (!a || !ids.length) return;
  await byItself(tx, rt, e.run, async (w) => {
    for (const id of ids) {
      const c = await w.look('support_case', id); if (!c || c.deleted_at || c.merged_into_id || isDone(c)) continue;
      const was = Boolean(c.first_answer_at) && Math.abs(new Date(c.first_answer_at!).getTime() - new Date(a.planned).getTime()) < 5000, change: Partial<Case> = { ...(c.status === 'waiting' ? { status: c.owner_id ? 'open' as const : 'new' as const } : {}), ...(was ? { first_answer_at: null } : {}), ...(c.answer_draft || !a.body ? {} : { answer_draft: a.body }) };
      await noteOn(w, id, 'The answer did not go out', a.why ?? null);
      if (Object.keys(change).length) await changeCase(w, id, change);
      w.tell(caseRef(id), 'case.changed');
    }
  });
}

/** Queues, targets and hours changed: every open case is looked at again, 200 at a time. */
async function lookAgain(w: Work, after: string | null): Promise<{ last: string | null; n: number }> {
  const rows = await w.rows<{ id: string; queue_id: string | null; owner_id: string | null; is_on: boolean | null }>(`select c.id, c.queue_id, c.owner_id, q.is_on from app.support_case c left join app.queue q on q.id = c.queue_id where c.status in ('new', 'open', 'waiting') and c.deleted_at is null and ($1::uuid is null or c.id > $1) order by c.id limit 200 for update of c`, [after]);
  if (rows.length) await setClocks(w, rows.map((r) => r.id), await promises(w.tx));
  // A queue that was switched off gives its waiting cases to the others.
  for (const r of rows) if (!r.owner_id && r.is_on === false) { await place(w, r.id, null, 'moved'); w.tell(caseRef(r.id), 'case.changed'); }
  return { last: rows.at(-1)?.id ?? null, n: rows.length };
}

/** The manager answered a proposal for a goodwill. After a yes the owner of the case gets the task: the product itself moves no money. */
async function goodwill(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const a = e.record?.type === 'approval' ? (await tx.query<Rows['approval']>('select * from app.approval where id = $1 and action = $2 for update', [e.record.id, GOODWILL])).rows[0] : undefined;
  if (!a || (a.status !== 'approved' && a.status !== 'refused')) return;
  const i = a.input as { record: Ref; amount: { amount: string; currency: string }; why: string; for: string | null }, id = await whereNow(tx, i.record.id), yes = a.status === 'approved', money = `${i.amount.amount} ${i.amount.currency}`, tenantId = await here(tx);
  await byItself(tx, rt, e.run, async (w) => { await noteOn(w, id, yes ? `A goodwill of ${money} was agreed` : `A goodwill of ${money} was refused`, a.note ?? null); if (yes) await w.set('approval', a.id, { status: 'used' }, { quiet: true }); });
  if (!yes) return;
  const c = (await tx.query<{ number: string; owner_id: string | null }>('select number::text, owner_id from app.support_case where id = $1', [id])).rows[0]!;
  const who = (await tx.query<{ id: string }>(`select id from app.app_user where status = 'active' and id in ($1::uuid, $2::uuid, $3::uuid) order by array_position(array[$1::uuid, $2::uuid, $3::uuid], id) limit 1`, [c.owner_id, i.for, a.decided_by])).rows[0]?.id;
  if (who) await rt.act('task.create', { tenantId, actor: system(a.id, 'job', a.decided_by ?? who), input: { subject: `Give the customer of case ${c.number} the agreed goodwill of ${money}, and tell them`, ownerId: who, records: [caseRef(id)] }, retryKey: `goodwill-${a.id}` }, tx);
}

/** The person whom somebody added is the unknown sender of open cases. */
async function knownNow(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const p = e.record?.type === 'contact' ? (await tx.query<{ id: string; email: string }>('select id, lower(email) as email from app.contact where id = $1 and email is not null and deleted_at is null', [e.record.id])).rows[0] : undefined;
  const rows = p ? (await tx.query<{ id: string }>('select id from app.support_case where from_address = $1 and contact_id is null and deleted_at is null order by id limit 200 for update', [p.email])).rows : [];
  if (!p || !rows.length) return;
  await byItself(tx, rt, e.run, async (w) => {
    const company = (await w.row<{ id: string }>('select x.account_id as id from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = $1 and a.deleted_at is null order by x.account_id limit 1', [p.id]))?.id ?? null;
    for (const r of rows) {
      const c = await w.take('support_case', r.id), account = c.account_id ?? company;
      await changeCase(w, r.id, { contact_id: p.id, from_address: null, from_name: null, ...(account === c.account_id ? {} : { account_id: account, contract_id: c.contract_id ?? await contractOf(tx, account) }) });
      for (const x of await w.rows<{ id: string }>(`select l.activity_id as id from app.activity_link l left join app.mail_message m on m.activity_id = l.activity_id join app.activity a on a.id = l.activity_id where l.record_type = 'support_case' and l.record_id = $1 and (m.from_address = $2 or $2 = any (m.to_addresses) or (m.activity_id is null and a.from_outside)) limit 200`, [r.id, p.email])) await putOn(w, x.id, [{ type: 'contact', id: p.id }], true);
      w.tell(caseRef(r.id), 'case.changed');
    }
  });
}

export const service: Module = {
  id: 'service', topics: ['case.due_soon', 'case.missed', 'case.closed'],
  panels,
  guards: [
    // When people work here, for "two working days later". The hours that are used most count, and then the oldest.
    { name: 'service: working days', module: 'service', on: ['office.hours'], async check(w) {
      const h = await w.row<{ zone: string; week: Record<string, unknown[]>; holidays: string[] }>(`select h.time_zone as zone, h.week, array(select d.day::text from app.holiday d where d.work_hours_id = h.id) as holidays from app.work_hours h order by (select count(*) from app.service_target t where t.work_hours_id = h.id and t.is_on) desc, h.id limit 1`);
      return h ? { zone: h.zone, days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].flatMap((d, n) => ((h.week[d] ?? []).length ? [n] : [])), holidays: h.holidays } : undefined;
    } },
    { name: 'service: does this level exist', module: 'service', on: ['service.level'], async check(w, refs) {
      const asked = refs.find((r) => r.type === 'service_level')?.id ?? '', levels = (await w.rows<{ name: string }>('select name from app.service_target where is_on group by name order by min(id::text)')).map((r) => r.name), is = levels.find((l) => l.toLowerCase() === asked.toLowerCase());
      if (!is) throw wrong('serviceLevel', levels.length ? `there is no such set of answer times. Choose one of ${levels.join(', ')}` : 'no answer times are set up yet. An admin adds them with service_target.save');
      return { level: is };
    } },
    // What service knows about a customer whose contract ends soon.
    { name: 'service: how content is this customer', module: 'service', on: ['renewal.reasons'], async check(w, refs) {
      const id = refs.find((r) => r.type === 'contract')?.id; if (!id) return undefined;
      const s = await w.row<{ open: number; late: number; score: string | null; n: number }>(`with mine as (select c.* from app.support_case c join app.contract k on k.id = $1 and k.account_id = c.account_id where c.deleted_at is null and c.merged_into_id is null and c.opened_at > now() - interval '180 days')
        select (select count(*)::int from mine where status in ('new', 'open') and priority in ('high', 'urgent')) as open, (select count(*)::int from mine m where exists (select 1 from app.case_clock k where k.case_id = m.id and k.missed_at is not null)) as late,
          (select avg(a.score)::numeric(4, 2)::text from app.survey_answer a join mine m on m.id = a.case_id) as score, (select count(*)::int from app.survey_answer a join mine m on m.id = a.case_id) as n`, [id]), out: { words: string; points: number }[] = [];
      if (s?.open) out.push({ words: `${s.open} urgent ${s.open === 1 ? 'case is' : 'cases are'} open`, points: Math.min(0.3, 0.15 * s.open) });
      if (s?.late) out.push({ words: `${s.late} ${s.late === 1 ? 'case' : 'cases'} took longer than promised in the last half year`, points: Math.min(0.2, 0.05 * s.late) });
      if (s?.score && Number(s.score) <= 2.5) out.push({ words: `They rated our help ${Number(s.score)} of 5`, points: 0.2 }); else if (s?.score && Number(s.score) >= 4.5 && s.n >= 2) out.push({ words: `They rated our help ${Number(s.score)} of 5`, points: -0.1 });
      return { service: out };
    } },
  ],
  actions: [createCase, updateCase, assignCase, replyCase, solveCase, reopenCase, mergeTwo, escalateCase, proposeGoodwill, takeMessage, sendSurvey, takeAnswer, saveQueue, saveTarget, saveHours, saveMacro, runMacro, saveSite, inviteToPortal, switchOff, draftArticle, publishArticle],
  questions: [findArticle],
  listeners: [
    { name: 'service: a message finds its case', module: 'service', on: ['mail.received', 'chat.received', 'call.received'], within: 5, run: takeIn },
    { name: 'service: an answer that went past the case', module: 'service', on: ['mail.sent', 'chat.replied', 'activity.logged'], within: 5, run: countAnswer },
    { name: 'service: an answer that did not go out', module: 'service', on: ['mail.blocked'], within: 60, run: cameBack },
    // The actions set the clocks themselves. This one is for every other way in which a case can change, such as an undo or a merge of two companies.
    { name: 'service: the clocks of a case', module: 'service', on: ['case.*', 'record.owner_changed', 'run.undone'], within: 5, async run(tx, e, rt) {
      const ids = new Set(e.record?.type === 'support_case' ? [e.record.id] : []);
      if (e.topic === 'run.undone') for (const c of await changesOf(tx, e.record?.type === 'action_run' ? e.record.id : e.run)) if (c.record.type === 'support_case') ids.add(c.record.id); else if (c.record.type === 'case_clock') ids.add(c.record.id.split('/')[0]!);
      if (ids.size) await byItself(tx, rt, e.run, (w) => setClocks(w, [...ids].slice(0, 1000)));
    } },
    { name: 'service: new rules for open cases', module: 'service', on: ['service.changed'], within: 5, async run(tx, e) {
      if (!e.record || !['queue', 'service_target', 'work_hours'].includes(e.record.type)) return;
      if (!(await tx.query(`select 1 from app.job where kind = 'service.look_again' and state = 'waiting' and cursor = '{}'::jsonb limit 1`)).rows.length) await queue(tx, 'service.look_again', {}, { run: /^[0-9a-f-]{36}$/.test(e.run) ? e.run : null });
    } },
    { name: 'service: what a contract promises', module: 'service', on: ['contract.created', 'contract.changed', 'contract.ended'], within: 60, async run(tx, e, rt) {
      const account = e.record?.type === 'contract' ? (await tx.query<{ id: string }>('select account_id as id from app.contract where id = $1', [e.record.id])).rows[0]?.id : undefined; if (!account) return;
      const now = await contractOf(tx, account), rows = (await tx.query<{ id: string; contract_id: string | null; status: string | null }>(`select c.id, c.contract_id, k.status from app.support_case c left join app.contract k on k.id = c.contract_id where c.account_id = $1 and c.status in ('new', 'open', 'waiting') and c.deleted_at is null order by c.id limit 1000 for update of c`, [account])).rows;
      if (rows.length) await byItself(tx, rt, e.run, async (w) => { for (const r of rows) if (r.contract_id !== now && r.status !== 'active') await w.set('support_case', r.id, { contract_id: now }, { quiet: true }); await setClocks(w, rows.map((r) => r.id)); });
    } },
    { name: 'service: a sender whom we know now', module: 'service', on: ['contact.created', 'contact.changed'], within: 60, run: knownNow },
    { name: 'service: the answer to a goodwill', module: 'service', on: ['approval.decided'], within: 60, run: goodwill },
    { name: 'service: forget a person', module: 'service', on: ['person.forgotten'], within: 60, async run(tx, e) {
      if (!e.record) return;
      const gone = (await tx.query<{ email: string }>('delete from app.portal_user where contact_id = $1 returning email', [e.record.id])).rows;
      await tx.query(`update app.support_case set from_address = null, from_name = null where contact_id = $1 or from_address in (select lower(email) from app.contact where id = $1 and email is not null)`, [e.record.id]);
      // The account at the identity server goes when nobody here needs it any more.
      for (const g of gone) if (!(await tx.query<{ is: boolean }>('select ops.is_known($1) as "is"', [g.email])).rows[0]!.is) await queue(tx, 'portal.forget', { email: g.email }, { run: /^[0-9a-f-]{36}$/.test(e.run) ? e.run : null });
    } },
  ],
  jobs: [
    { kind: 'service.look_again', module: 'service', async part(tx, job, rt) {
      const done = await byItself(tx, rt, job.id, (w) => lookAgain(w, (job.cursor as { after?: string }).after ?? null));
      return done.n < 200 ? { did: done.n, finished: true } : { did: done.n, cursor: { after: done.last } };
    } },
    { kind: 'portal.invite', module: 'service', async outside(job, rt, tenantId) {
      const u = await rt.for(tenantId, async (tx) => (await tx.query<{ email: string; name: string }>(`select u.email, c.name from app.portal_user u join app.contact c on c.id = u.contact_id where u.id = $1 and u.status <> 'off'`, [(job.input as { portalUserId: string }).portalUserId])).rows[0]);
      if (u) await rt.ports.identity?.invite({ ...u, ...(rt.ports.pages ? { to: rt.ports.pages.open(await rt.for(tenantId, publicName), 'portal') } : {}) });
      return { finished: true, did: u ? 1 : 0 };
    } },
    { kind: 'portal.forget', module: 'service', async outside(job, rt, tenantId) {
      await rt.ports.identity?.forget({ email: (job.input as { email: string }).email });
      await rt.for(tenantId, (tx) => tx.query(`update app.job set input = '{}' where id = $1`, [job.id]));
      return { finished: true, did: 1 };
    } },
  ],
  duties: [
    { name: 'service: watch the answer times', module: 'service', every: 60, run: (tx, rt) => watchClocks(tx, rt, async (w, id, to, why) => {
      const c = await takeCase(w, id); if (c.owner_id === to || isDone(c)) return;
      await moveUp(w, c, to, why); w.tell(caseRef(id), 'case.escalated');
    }) },
    { name: 'service: give out what waits', module: 'service', every: 60, run: (tx, rt) => byItself(tx, rt, 'duty', giveOutWaiting) },
    { name: 'service: close what is solved', module: 'service', every: 3600, run: (tx, rt) => byItself(tx, rt, 'duty', closeSolved) },
    // An article that nobody has looked at for half a year may be wrong by now.
    { name: 'service: look at old articles again', module: 'service', every: 86_400, async run(tx, rt) {
      const tenantId = await here(tx);
      for (const a of (await tx.query<{ id: string; on: string; title: string; owner: string }>(`select a.id, a.check_again_on::text as "on", (select v.title from app.article_version v where v.article_id = a.id and v.version_no = a.live_version order by v.language limit 1) as title,
          coalesce((select u.id from app.app_user u where u.id = a.owner_id and u.status = 'active'), (select u.id from app.app_user u join app.user_role ur on ur.user_id = u.id join app.role r on r.id = ur.role_id where u.status = 'active' and r.actions && array['*', 'article.publish'] order by not r.actions @> array['article.publish'], u.id limit 1)) as owner
          from app.article a where a.live_version is not null and a.check_again_on <= current_date order by a.check_again_on limit 100`)).rows) {
        await rt.act('task.create', { tenantId, actor: system(a.id, 'job', a.owner), input: { subject: `Is the article "${a.title}" still right? Read it and publish it again, or change it`, ownerId: a.owner }, retryKey: `article-check-${a.id}-${a.on}` }, tx);
        await tx.query(`update app.article set check_again_on = current_date + 30 where id = $1`, [a.id]);
      }
    } },
  ],
  async setUp(w, start) {
    const zone = await homeZone(w.tx), hours = await w.add('work_hours', { name: 'Office hours', time_zone: zone, week: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, [['09:00', '18:00']]])) });
    // First promises that a small team can keep. An admin changes them at any time.
    for (const [priority, first, solved] of [['urgent', 60, 480], ['high', 240, 1080], ['normal', 540, 2700], ['low', 1080, 5400]] as const) for (const [kind, minutes] of [['first answer', first], ['solved', solved]] as const) await w.add('service_target', { name: 'Standard', priority, kind, minutes, work_hours_id: hours });
    await w.add('queue', { name: 'Support' });
    await w.add('help_site', { name: `${start.name} help`, host: '' });
  },
};
