// What a customer sees in the portal: their own cases, the answers that they got, and the contracts of their company. SPEC.md 6.7, task 12.5.
// Nothing here goes through the rights of colleagues. Every question starts with the person, and a note for colleagues never leaves this file.
import type { Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import type { Runtime } from '../core/runtime.ts';
import { whereNow } from './cases.ts';

export interface PortalPerson { portalUserId: string; contactId: string; name: string; email: string }
/** The person behind an address that the identity server has checked. Somebody who was switched off, or whose record is gone, is nobody. */
export async function portalPerson(tx: Tx, email: string): Promise<PortalPerson | undefined> {
  return (await tx.query<PortalPerson>(`select u.id as "portalUserId", u.contact_id as "contactId", c.name, u.email from app.portal_user u join app.contact c on c.id = u.contact_id and c.deleted_at is null where u.email = $1 and u.status <> 'off'`, [email.trim().toLowerCase()])).rows[0];
}
/** The first sign-in makes an invitation real. After that the time is noted at most once a minute. */
export async function cameIn(tx: Tx, rt: Runtime, p: PortalPerson): Promise<void> {
  const first = (await tx.query(`update app.portal_user set last_seen_at = now() where id = $1 and status = 'active' and (last_seen_at is null or last_seen_at < now() - interval '1 minute')`, [p.portalUserId])) && (await tx.query(`select 1 from app.portal_user where id = $1 and status = 'invited' for update`, [p.portalUserId])).rows.length > 0;
  if (first) await byItself(tx, rt, p.portalUserId, async (w) => { await w.set('portal_user', p.portalUserId, { status: 'active', last_seen_at: await w.now() }); w.tell({ type: 'portal_user', id: p.portalUserId }, 'portal_user.changed'); });
}

/** Plain words for a customer. What waits for us and what waits for them is all that counts to them. */
export type PortalState = 'we are on it' | 'waiting for you' | 'solved';
const stateOf = (status: string): PortalState => (status === 'waiting' ? 'waiting for you' : status === 'solved' || status === 'closed' ? 'solved' : 'we are on it');
export interface PortalCase { id: string; number: number; subject: string; state: PortalState; openedAt: string; lastAt: string }
/** The cases of one person, and of nobody else at their company. */
export async function casesFor(tx: Tx, contactId: string, limit = 100): Promise<PortalCase[]> {
  const rows = (await tx.query<{ id: string; number: string; subject: string; status: string; opened_at: string; last_at: string }>(`with recursive mine as (
      select c.id, c.number, c.subject, c.opened_at, c.id as at, 0 as deep from app.support_case c where c.contact_id = $1 and c.deleted_at is null
      union all select m.id, m.number, m.subject, m.opened_at, c.merged_into_id, m.deep + 1 from mine m join app.support_case c on c.id = m.at where c.merged_into_id is not null and m.deep < 20)
    select m.id, m.number::text, m.subject, m.opened_at, c.status, greatest(m.opened_at, coalesce((select max(a.happened_at) from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'support_case' and l.record_id = c.id and a.kind in ('email', 'message', 'call') and a.happened_at <= now()), m.opened_at)) as last_at
      from mine m join app.support_case c on c.id = m.at and c.merged_into_id is null order by last_at desc, m.number desc limit $2`, [contactId, limit])).rows;
  return rows.map((r) => ({ id: r.id, number: Number(r.number), subject: r.subject, state: stateOf(r.status), openedAt: r.opened_at, lastAt: r.last_at }));
}
export interface PortalWord { at: string; from: 'you' | 'us'; name: string | null; words: string }
export interface PortalPage extends PortalCase { said: PortalWord[]; mayWrite: boolean; survey: { score: number | null } | null }
/** One case with everything that was said between this person and us. Messages of anybody else, drafts and notes are left out. */
export async function caseFor(tx: Tx, contactId: string, caseId: string): Promise<PortalPage | undefined> {
  if (!/^[0-9a-f-]{36}$/.test(caseId)) return undefined;
  const me = (await tx.query<{ email: string | null; name: string }>('select lower(email) as email, name from app.contact where id = $1 and deleted_at is null', [contactId])).rows[0];
  const mine = me && (await casesFor(tx, contactId, 1000)).find((c) => c.id === caseId); if (!me || !mine) return undefined;
  const at = await whereNow(tx, caseId), said: PortalWord[] = [];
  const mails = (await tx.query<{ at: string; direction: 'in' | 'out'; body: string | null; by: string | null }>(`select a.happened_at as at, m.direction, a.body, u.name as by from app.activity_link l join app.activity a on a.id = l.activity_id join app.mail_message m on m.activity_id = a.id left join app.app_user u on u.id = a.owner_id
    where l.record_type = 'support_case' and l.record_id = $1 and not a.is_private and (m.direction = 'in' or a.done_at is not null) and ((m.direction = 'in' and m.from_address = $2) or (m.direction = 'out' and ($2 = any (m.to_addresses) or $2 = any (m.cc_addresses)))) and a.source is distinct from 'survey' order by a.happened_at desc limit 200`, [at, me.email ?? ''])).rows;
  for (const m of mails) said.push({ at: m.at, from: m.direction === 'in' ? 'you' : 'us', name: m.direction === 'in' ? me.name : m.by, words: m.body ?? '' });
  const pages = (await tx.query<{ at: string; body: string | null }>(`select a.happened_at as at, a.body from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'support_case' and l.record_id = $1 and a.kind = 'message' and a.from_outside and a.source is distinct from 'chat'
    and (exists (select 1 from app.activity_link x where x.activity_id = a.id and x.record_type = 'contact' and x.record_id = $2) or not exists (select 1 from app.activity_link x where x.activity_id = a.id and x.record_type = 'contact')) order by a.happened_at desc limit 200`, [at, contactId])).rows;
  for (const p of pages) said.push({ at: p.at, from: 'you', name: me.name, words: p.body ?? '' });
  const chats = (await tx.query<{ at: string; said_by: string; body: string | null; by: string | null }>(`select m.at, m.said_by, m.body, u.name as by from app.chat c join app.chat_message m on m.chat_id = c.id left join app.app_user u on u.id = c.owner_id
    where c.contact_id = $2 and (c.id = (select s.chat_id from app.support_case s where s.id = $1) or c.activity_id in (select l.activity_id from app.activity_link l where l.record_type = 'support_case' and l.record_id = $1)) order by m.at desc limit 200`, [at, contactId])).rows;
  for (const c of chats) said.push({ at: c.at, from: c.said_by === 'visitor' ? 'you' : 'us', name: c.said_by === 'visitor' ? me.name : c.said_by === 'agent' ? 'AI assistant' : c.by, words: c.body ?? '' });
  const survey = (await tx.query<{ score: number }>('select score from app.survey_answer where case_id = $1', [at])).rows[0], own = at === caseId;
  return { ...mine, said: said.sort((a, b) => +new Date(a.at) - +new Date(b.at)), mayWrite: true, survey: mine.state === 'solved' && own ? { score: survey?.score ?? null } : null };
}

export interface PortalContract { id: string; number: string; company: string; fromDay: string; toDay: string; isRunning: boolean; renews: string; noticeUntil: string | null; serviceLevel: string | null; products: { name: string; quantity: number; unit: string }[]; fileId: string | null }
/** The contracts of the companies where this person works. A draft is nobody's business outside. */
export async function contractsFor(tx: Tx, contactId: string): Promise<PortalContract[]> {
  const rows = (await tx.query<{ id: string; number: string; company: string; from_day: string; to_day: string; status: string; renews: string; notice: string | null; service_level: string | null; file_id: string | null }>(`select c.id, c.number, a.name as company, c.from_day::text, c.to_day::text, c.status, c.renews, case when c.renews = 'by itself' and c.status = 'active' then (c.to_day - c.notice_days)::text end as notice, c.service_level, c.file_id
    from app.contract c join app.account a on a.id = c.account_id and a.deleted_at is null join app.account_contact x on x.account_id = a.id and x.contact_id = $1 where c.deleted_at is null and c.status <> 'draft' order by c.status = 'active' desc, c.to_day desc, c.id limit 100`, [contactId])).rows;
  const lines = rows.length ? (await tx.query<{ contract_id: string; name: string; unit: string; quantity: string }>(`select s.contract_id, p.name, p.unit, sum(s.quantity)::text as quantity from app.subscription s join app.product p on p.id = s.product_id join app.contract c on c.id = s.contract_id where s.contract_id = any ($1::uuid[]) and least(greatest(current_date, c.from_day), c.to_day) between s.from_day and s.to_day group by s.contract_id, p.name, p.unit having sum(s.quantity) <> 0 order by p.name`, [rows.map((r) => r.id)])).rows : [];
  return rows.map((r) => ({ id: r.id, number: r.number, company: r.company, fromDay: r.from_day, toDay: r.to_day, isRunning: r.status === 'active', renews: r.renews, noticeUntil: r.notice, serviceLevel: r.service_level, fileId: r.file_id, products: lines.filter((l) => l.contract_id === r.id).map((l) => ({ name: l.name, quantity: Number(l.quantity), unit: l.unit })) }));
}
