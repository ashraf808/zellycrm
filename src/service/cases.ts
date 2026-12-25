// A case on its way: who gets it, what its status means, how it comes back, who hears about it when it is stuck, and how two cases become one. SPEC.md 6.7.
import { broken, wrong, type Tx } from '../core/action.ts';
import type { MaybeFilter } from '../core/filter.ts';
import type { Rows } from '../core/tables.ts';
import { meets } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { admins, present } from '../approvals/flow.ts';
import { putOn } from '../messages/mail.ts';
import type { OpenHours } from '../messages/ports.ts';
import { isOpen } from '../messages/times.ts';
import { moveLinks } from '../objects/merge.ts';
import { changeRecord, createRecord } from '../objects/save.ts';
import { usedAt } from './clock.ts';
import { KINDS, promises, setClocks } from './clocks.ts';

export type Case = Rows['support_case'];
export type Queue = Rows['queue'];
/** A solved case closes by itself after three days. For 14 more days an answer of the customer opens it again, and later it begins a new one. */
export const SOLVED_DAYS = 3, REOPEN_DAYS = 14;
export const CHANNELS = ['email', 'web', 'chat', 'whatsapp', 'phone', 'api', 'portal'] as const;
export type Channel = (typeof CHANNELS)[number];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];
const DAY = 86_400_000;

/** The number that stands in every answer. The count never goes back, so no number comes twice. */
const nextNumber = async (w: Work): Promise<number> => Number((await w.row<{ n: string }>(`insert into app.number_counter as c (tenant_id, object_type, period, last) values (app.tenant(), 'support_case', '', 1001) on conflict (tenant_id, object_type, period) do update set last = c.last + 1 returning last::text as n`))!.n);

/** Loads a case for a change. A case that became part of another one takes no more. */
export async function takeCase(w: Work, id: string, version?: number): Promise<Case> {
  const c = await w.take('support_case', id, { version });
  if (c.merged_into_id) throw broken(`this case is part of case ${(await w.look('support_case', c.merged_into_id))?.number ?? ''} now`.replace('  ', ' '));
  return c;
}
export const openOnly = (c: Case): void => { if (c.status === 'closed') throw broken(`case ${c.number} is closed. Reopen it first with case.reopen, or open a new one that follows it`); };
export const isDone = (c: Pick<Case, 'status'>): boolean => c.status === 'solved' || c.status === 'closed';
/** Changes a case with its history, and sets its clocks. What the product does by itself is never stopped by a rule of the admin: a customer waits. */
export async function changeCase(w: Work, id: string, columns: Partial<Case>, values: Record<string, unknown> = {}, version?: number): Promise<void> {
  await changeRecord(w, 'support_case', id, values, { columns, version, always: w.actor.kind === 'system' });
  await setClocks(w, [id]);
}
/** A line for colleagues. The customer never sees it. */
export async function noteOn(w: Work, caseId: string, subject: string, body: string | null, source: 'note' | 'solution' = 'note'): Promise<string> {
  const id = await w.add('activity', { kind: 'note', subject, body, happened_at: await w.now(), owner_id: w.by, source });
  await putOn(w, id, [{ type: 'support_case', id: caseId }]);
  return id;
}

// ---------- opening ----------
export interface Opening {
  subject: string; channel: Channel; priority?: Priority | undefined; contactId?: string | null | undefined; accountId?: string | null | undefined; from?: { address: string | null; name: string | null } | undefined;
  /** When the customer wrote. The answer time counts from here. */
  at?: string | Date | undefined; queueId?: string | null | undefined; chatId?: string | null | undefined; followsId?: string | null | undefined;
}
/** The company of a person, or the only one with the web address of somebody who isn't in the CRM yet. */
async function companyOf(tx: Tx, contactId: string | null, address: string | null): Promise<string | null> {
  if (contactId) return (await tx.query<{ id: string }>('select x.account_id as id from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = $1 and a.deleted_at is null order by x.account_id limit 1', [contactId])).rows[0]?.id ?? null;
  const domain = address?.split('@')[1];
  if (!domain) return null;
  const rows = (await tx.query<{ id: string }>('select id from app.account where lower(domain) = $1 and deleted_at is null limit 2', [domain])).rows;
  return rows.length === 1 ? rows[0]!.id : null;
}
/** The running contract that promises something, else the newest one. */
export const contractOf = async (tx: Tx, accountId: string | null): Promise<string | null> => (accountId ? (await tx.query<{ id: string }>(`select id from app.contract where account_id = $1 and status = 'active' and deleted_at is null order by service_level is null, from_day desc, id desc limit 1`, [accountId])).rows[0]?.id ?? null : null);

export async function openCase(w: Work, o: Opening): Promise<string> {
  const contactId = o.contactId ?? null, accountId = o.accountId ?? await companyOf(w.tx, contactId, o.from?.address ?? null), now = await w.now(), at = o.at && new Date(o.at) < now ? new Date(o.at) : now;
  if (o.accountId && contactId && !(await w.row('select 1 from app.account_contact where account_id = $1 and contact_id = $2', [o.accountId, contactId])) && await w.row('select 1 from app.account_contact where contact_id = $1', [contactId])) throw wrong('accountId', 'this person belongs to another company');
  const number = await nextNumber(w), subject = o.subject.replace(/\s+/g, ' ').trim().slice(0, 500) || 'No subject';
  const id = await createRecord(w, 'support_case', { subject, ...(o.priority ? { priority: o.priority } : {}), ...(o.contactId ? { contact_id: o.contactId } : {}), ...(o.accountId ? { account_id: o.accountId } : {}) }, {
    always: w.actor.kind === 'system',
    columns: { number, channel: o.channel, status: 'new', owner_id: null, account_id: accountId, contract_id: await contractOf(w.tx, accountId), opened_at: at.toISOString(), chat_id: o.chatId ?? null, follows_id: o.followsId ?? null, ...(contactId ? {} : { from_address: o.from?.address?.toLowerCase() ?? null, from_name: o.from?.name ?? null }) },
  });
  await place(w, id, null, 'opened', o.queueId ?? null);
  await setClocks(w, [id]);
  return id;
}

// ---------- who gets it ----------
/** The queue for a case: the first one whose condition fits, then the one that its mailbox or line feeds, then one without a condition. */
async function queueFor(w: Work, caseId: string, feeds: string | null): Promise<Queue | undefined> {
  const all = await w.rows<Queue>(`select * from app.queue where is_on order by when_true = '{}'::jsonb, id = $1::uuid desc nulls last, id`, [feeds]);
  for (const q of all) if ((feeds && q.id === feeds) || await meets(w.tx, 'support_case', caseId, q.when_true as MaybeFilter, await w.now())) return q;
  return undefined;
}
interface Hand { id: string; atOnce: number | null; away: boolean }
/** The people of a queue. A queue where nobody is named belongs to everybody who may answer cases, and to an admin only when there is nobody else. */
export async function handsOf(tx: Tx, queueId: string): Promise<Hand[]> {
  const away = 'exists (select 1 from app.stand_in s where s.user_id = u.id and current_date between s.from_day and s.to_day)';
  const named = (await tx.query<Hand>(`select u.id, m.at_once as "atOnce", ${away} as away from app.queue_member m join app.app_user u on u.id = m.user_id where m.queue_id = $1 and u.status = 'active' order by u.id`, [queueId])).rows;
  if (named.length || (await tx.query('select 1 from app.queue_member where queue_id = $1 limit 1', [queueId])).rows.length) return named;
  const all = (await tx.query<Hand & { mine: boolean }>(`select u.id, null::int as "atOnce", ${away} as away, bool_or(r.actions && array['case.*', 'case.reply']) as mine from app.app_user u join app.user_role ur on ur.user_id = u.id join app.role r on r.id = ur.role_id where u.status = 'active' and r.actions && array['*', 'case.*', 'case.reply'] group by u.id order by u.id`)).rows;
  const service = all.filter((h) => h.mine);
  return (service.length ? service : all).map((h) => ({ id: h.id, atOnce: null, away: h.away }));
}
/** Is the queue open now? One without hours always is. */
async function isOpenNow(w: Work, q: Queue): Promise<boolean> {
  if (!q.work_hours_id) return true;
  const h = (await promises(w.tx)).hours.get(q.work_hours_id), now = await w.now();
  if (!h) return true;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: h.timeZone }).format(now);
  return !h.holidays?.includes(day) && isOpen(h.week as OpenHours, h.timeZone, now, new Date(now.getTime() + 60_000));
}
/** The person for the next case of a queue: has every skill it needs, works now, has the least to do, knows it best, and has waited longest. Whoever is away is replaced by their stand-in. */
async function nextHand(w: Work, q: Queue, not: string | null = null): Promise<string | null> {
  const hands = new Map<string, number | null>(), needs = q.needs_skills;
  const people = await handsOf(w.tx, q.id), able = new Set(needs.length ? (await w.rows<{ id: string }>('select user_id as id from app.user_skill where user_id = any ($1::uuid[]) and skill_id = any ($2::uuid[]) group by user_id having count(*) = $3', [people.map((h) => h.id), needs, needs.length])).map((r) => r.id) : people.map((h) => h.id));
  for (const h of people) { if (!able.has(h.id)) continue; const id = h.away ? await present(w.tx, h.id) : h.id; if (id && id !== not && !hands.has(id)) hands.set(id, h.atOnce); }
  if (!hands.size) return null;
  const rows = await w.rows<{ id: string; load: number; level: number; last: string | null; hours: OpenHours | null; zone: string | null }>(`select u.id, (select count(*)::int from app.support_case c where c.owner_id = u.id and c.status in ('new', 'open') and c.deleted_at is null) as load,
      (select coalesce(sum(k.level), 0)::int from app.user_skill k where k.user_id = u.id and k.skill_id = any ($2::uuid[])) as level, (select max(c.opened_at) from app.support_case c where c.owner_id = u.id) as last, m.open_hours as hours, m.time_zone as zone
    from app.app_user u left join lateral (select open_hours, time_zone from app.mailbox b where b.user_id = u.id and b.status <> 'off' order by b.id limit 1) m on true where u.id = any ($1::uuid[]) and u.status = 'active'`, [[...hands.keys()], needs]);
  const now = await w.now(), soon = new Date(now.getTime() + 60_000), full = (r: { id: string; load: number }) => { const most = hands.get(r.id); return typeof most === 'number' ? r.load / most : 0; };
  const free = rows.filter((r) => full(r) < 1).map((r) => ({ ...r, works: r.hours === null || isOpen(r.hours, r.zone ?? 'UTC', now, soon) ? 0 : 1 }));
  return free.sort((a, b) => a.works - b.works || full(a) - full(b) || a.load - b.load || b.level - a.level || String(a.last ?? '').localeCompare(String(b.last ?? '')) || (a.id < b.id ? -1 : 1))[0]?.id ?? null;
}
/** Puts a case into its queue and gives it to somebody. When nobody has a hand free, it waits in the queue, and the product tries again every minute. */
export async function place(w: Work, caseId: string, queueId: string | null, how: 'opened' | 'given' | 'moved' = 'given', /** The queue of the mailbox or line where it came in. */ feeds: string | null = null): Promise<void> {
  const c = await w.take('support_case', caseId), q = queueId ? await w.look('queue', queueId) : await queueFor(w, caseId, feeds);
  if (queueId && !q) throw wrong('queueId', 'there is no such queue');
  // Whoever opens a case by hand and works in its queue keeps it. A case that only moves to another queue stays with its owner when they work there as well.
  const stays = how === 'opened' ? (w.actor.kind === 'person' ? w.by : null) : how === 'moved' ? c.owner_id : null, own = stays && (q ? (await handsOf(w.tx, q.id)).some((h) => h.id === stays) : true) ? stays : null;
  // Whoever has it now gives it away, so it goes to somebody else.
  const to = own ?? (q && await isOpenNow(w, q) ? await nextHand(w, q, how === 'given' ? c.owner_id : null) : null), change: Partial<Case> = {};
  if ((q?.id ?? null) !== c.queue_id) change.queue_id = q?.id ?? null;
  if (to !== c.owner_id) change.owner_id = to;
  const status = to && c.status === 'new' ? 'open' : !to && c.status === 'open' ? 'new' : c.status;
  if (status !== c.status) change.status = status;
  if (Object.keys(change).length) await changeRecord(w, 'support_case', caseId, {}, { columns: change, always: w.actor.kind === 'system' });
  if (to && to !== c.owner_id) w.tell({ type: 'support_case', id: caseId }, 'case.assigned');
}
/** Gives a case to one person. */
export async function giveTo(w: Work, c: Case, userId: string): Promise<void> {
  if (!(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [userId]))) throw wrong('giveTo', 'there is no such colleague, or this person was switched off');
  if (c.owner_id === userId) throw broken('this case belongs to this person already');
  await changeCase(w, c.id, { owner_id: userId, ...(c.status === 'new' ? { status: 'open' as const } : {}) });
}
/** Cases that wait in a queue go out as soon as somebody has a hand free: the urgent ones first, then the oldest. */
export async function giveOutWaiting(w: Work): Promise<number> {
  const rows = await w.rows<{ id: string; queue_id: string }>(`select c.id, c.queue_id from app.support_case c join app.queue q on q.id = c.queue_id and q.is_on where c.owner_id is null and c.status in ('new', 'open') and c.deleted_at is null order by array_position(array['urgent', 'high', 'normal', 'low'], c.priority), c.opened_at limit 100 for update of c skip locked`), busy = new Set<string>(); let n = 0;
  for (const r of rows) {
    if (busy.has(r.queue_id)) continue;
    await place(w, r.id, r.queue_id);
    if ((await w.look('support_case', r.id))?.owner_id) n += 1; else busy.add(r.queue_id);
  }
  return n;
}

// ---------- the end, and coming back ----------
export async function solve(w: Work, c: Case, how: string): Promise<void> {
  if (isDone(c)) throw broken(`case ${c.number} is ${c.status} already`);
  if (!how.trim()) throw wrong('how', 'say how it was solved. The next person with this problem will be glad about it');
  await noteOn(w, c.id, 'Solved', how.trim(), 'solution');
  // Nobody came back after these articles, so they did their work.
  for (const u of await w.rows<{ article_id: string }>('select article_id from app.article_use where case_id = $1 and helped is null', [c.id])) await w.set('article_use', { article_id: u.article_id, case_id: c.id }, { helped: true }, { quiet: true });
  await changeCase(w, c.id, { status: 'solved', solved_at: (await w.now()).toISOString(), answer_draft: null });
}
/** May an answer of the customer still open this case again? */
export const comesBack = (c: Pick<Case, 'status' | 'closed_at'>, now: Date): boolean => c.status !== 'closed' || now.getTime() - new Date(c.closed_at!).getTime() <= REOPEN_DAYS * DAY;
export async function reopen(w: Work, c: Case): Promise<void> {
  if (!isDone(c)) throw broken(`case ${c.number} is open already`);
  await changeCase(w, c.id, { status: c.owner_id ? 'open' : 'new', solved_at: null, closed_at: null });
}
/** Solved cases close by themselves. */
export async function closeSolved(w: Work): Promise<number> {
  const rows = await w.rows<{ id: string }>(`select id from app.support_case where status = 'solved' and solved_at < now() - make_interval(days => $1) and deleted_at is null order by solved_at limit 200 for update skip locked`, [SOLVED_DAYS]);
  for (const r of rows) { await changeCase(w, r.id, { status: 'closed', closed_at: (await w.now()).toISOString() }); w.tell({ type: 'support_case', id: r.id }, 'case.closed'); }
  return rows.length;
}

// ---------- moving up ----------
/** The person above the owner of a case, or above whoever asks. */
export async function whoAbove(w: Work, c: Case): Promise<string | null> {
  const from = c.owner_id ?? w.by, boss = from ? (await w.look('app_user', from))?.manager_id ?? null : null, id = await present(w.tx, boss);
  return id && id !== c.owner_id ? id : null;
}
export async function moveUp(w: Work, c: Case, to: string | null, why: string): Promise<string> {
  const id = to ? await present(w.tx, to) : await whoAbove(w, c) ?? (c.owner_id ? null : await admins(w.tx, [w.by ?? '00000000-0000-0000-0000-000000000000']));
  if (!id) throw broken('nobody stands above the owner of this case. Name a colleague in toUserId');
  if (id === c.owner_id) throw broken('this case belongs to this person already');
  // Whoever worked on it so far can still help.
  if (c.owner_id) { const key = { record_type: 'support_case', record_id: c.id, user_id: c.owner_id }, have = await w.look('record_share', key); if (!have) await w.add('record_share', { ...key, access: 'write' }); else if (have.access !== 'write') await w.set('record_share', key, { access: 'write' }); }
  await noteOn(w, c.id, `Moved up to ${(await w.look('app_user', id))!.name}`, why.trim());
  await changeCase(w, c.id, { owner_id: id, escalated_at: (await w.now()).toISOString(), ...(c.status === 'new' ? { status: 'open' as const } : {}) });
  return id;
}

// ---------- two become one ----------
/** The case that this one is part of now, or itself. */
export async function whereNow(tx: Tx, id: string): Promise<string> {
  for (let i = 0; i < 20; i += 1) { const next = (await tx.query<{ to: string | null }>('select merged_into_id as "to" from app.support_case where id = $1', [id])).rows[0]?.to; if (!next) return id; id = next; }
  return id;
}
export async function mergeCases(w: Work, keepId: string, otherId: string): Promise<void> {
  if (keepId === otherId) throw wrong('otherId', 'a case can\'t be merged with itself');
  const [first, second] = [keepId, otherId].sort() as [string, string], pair = [await takeCase(w, first), await takeCase(w, second)], keep = pair.find((c) => c.id === keepId)!, other = pair.find((c) => c.id === otherId)!;
  // A customer sees everything on their case. So two cases of two customers never become one.
  const same = keep.account_id && other.account_id ? keep.account_id === other.account_id : keep.contact_id && other.contact_id ? keep.contact_id === other.contact_id : true;
  if (!same) throw broken('these cases belong to two customers, and each of them would read what the other one wrote');
  if (keep.status === 'closed') throw broken(`case ${keep.number} is closed. Merge into the one that is still open`);
  const now = await w.now(), p = await promises(w.tx), clocks = await w.rows<Rows['case_clock']>('select * from app.case_clock where case_id = any ($1::uuid[]) for update', [[keepId, otherId]]);
  await moveLinks(w, 'support_case', otherId, keepId, new Set(['case_clock']));
  // The customer has waited since the first message, and an answer to either case was an answer.
  for (const kind of KINDS) {
    const mine = clocks.find((k) => k.case_id === keepId && k.kind === kind), theirs = clocks.find((k) => k.case_id === otherId && k.kind === kind);
    if (!mine || !theirs || mine.met_at) continue;
    const used = (k: Rows['case_clock']) => { const h = p.targets.get(k.target_id)?.hours; return h ? usedAt(h, { minutes: k.minutes, used: Number(k.used_minutes), runningSince: k.running_since ? new Date(k.running_since) : null }, now) : Number(k.used_minutes); };
    if (used(theirs) > used(mine)) await w.set('case_clock', { case_id: keepId, kind }, { used_minutes: used(theirs).toFixed(2), running_since: mine.running_since ? now.toISOString() : null }, { quiet: true });
  }
  const early = (a: string | null, b: string | null) => (a && b ? (new Date(a) < new Date(b) ? a : b) : a ?? b);
  await changeRecord(w, 'support_case', otherId, {}, { always: true, columns: { status: 'closed', closed_at: other.closed_at ?? now.toISOString(), merged_into_id: keepId, chat_id: null } });
  await changeRecord(w, 'support_case', keepId, {}, { always: true, columns: { opened_at: early(keep.opened_at, other.opened_at), first_answer_at: early(keep.first_answer_at, other.first_answer_at), chat_id: keep.chat_id ?? other.chat_id, account_id: keep.account_id ?? other.account_id, contact_id: keep.contact_id ?? other.contact_id, contract_id: keep.contract_id ?? other.contract_id,
    ...(keep.contact_id ?? other.contact_id ? {} : { from_address: keep.from_address ?? other.from_address, from_name: keep.from_name ?? other.from_name }), ...(keep.follows_id === otherId ? { follows_id: other.follows_id } : {}) } });
  await setClocks(w, [keepId, otherId], p);
  if (other.owner_id && other.owner_id !== keep.owner_id) { const key = { record_type: 'support_case', record_id: keepId, user_id: other.owner_id }; if (!(await w.look('record_share', key))) await w.add('record_share', { ...key, access: 'write' }); }
}
