// A message of a customer finds its case, or opens one. The same problem on two channels stays one case. SPEC.md 6.7, task 12.1.
import { broken, notFound, type Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { peopleAt, type Person } from '../messages/consent.ts';
import { putOn } from '../messages/mail.ts';
import { changeCase, comesBack, isDone, openCase, takeCase, whereNow, type Case, type Channel } from './cases.ts';

export interface Message {
  channel: Channel; activityId: string | null; chatId: string | null; threadId: string | null; source: { type: 'mailbox' | 'channel_account'; id: string } | null;
  contactId: string | null; address: string | null; name: string | null; subject: string; words: string; at: string; isAutomatic: boolean;
  /** The customer named the case, such as in the portal. */
  caseId?: string | null;
  /** A call that somebody took. The customer had an answer at this moment. */
  talkedAt?: string | null;
}
export type Place = { is: 'case'; id: string } | { is: 'new'; queueId: string | null; followsId: string | null };

// ---------- what was said ----------
/** The part that the person wrote now, without the older emails below it. */
export function own(text: string): string {
  const lines = text.split(/\r?\n/), at = lines.findIndex((l) => /^\s*>/.test(l) || /^\s*-{2,}\s*(original message|ursprüngliche nachricht|message d'origine|mensaje original)/i.test(l) || /^\s*(on|am|le|el|il|op|den)\b.{5,200}(wrote|schrieb|a écrit|escribió|ha scritto|schreef|skrev)\b.*:\s*$/i.test(l) || /^\s*_{10,}\s*$/.test(l));
  return (at < 0 ? lines : lines.slice(0, at)).join('\n').trim();
}
const THANKS = /^\W*(many thanks|thanks|thank you|thx|cheers|perfect|great|danke|vielen dank|herzlichen dank|merci|gracias|muchas gracias|obrigad[oa]|grazie|bedankt|dank u|tack|tak|kiitos|dziękuję|teşekkür\w*|ありがとう\S*|谢谢\S*|감사\S*)(?=\W|$)/iu;
/** "Thank you!" is nice, and no new work. "Thanks, but it still fails" is. */
export function isThanks(text: string): boolean {
  const t = own(text).split(/\n\s*(--|best|kind|regards|sincerely|viele grüße|mit freundlichen|cordialement|saludos|sent from)/i)[0]!.trim();
  return THANKS.test(t) && !t.includes('?') && !/\b(but|still|not|however|aber|noch|nicht|leider|mais|encore|toujours|pero|todavía|no funciona)\b/i.test(t) && t.split(/\s+/).length <= 12;
}
const COMMON = new Set('about after again also been before best customer dear does from have hello help here into just kind know like more need please problem question regards some support team thank thanks that their them then there these they this very want what when where which will with would your aber auch bitte danke dass eine einen einer frage grüße hallo haben habe hilfe ihre ihren kann mein meine nicht noch oder schon sehr sind und unser unsere viele wenn werden wird avec bonjour cette dans mais merci nous pour vous votre como esta este gracias hola para pero porque tengo'.split(' '));
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
export function telling(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) if (NO_SPACES.test(w)) for (let i = 0; i + 2 <= w.length; i += 1) out.add(w.slice(i, i + 2)); else if (w.length >= 4 && !COMMON.has(w)) out.add(w);
  return out;
}
/** How much of the shorter text stands in the longer one, from 0 to 1. */
export function alike(a: string, b: string): number {
  const x = telling(a), y = telling(b), small = x.size < y.size ? x : y, big = small === x ? y : x;
  return small.size ? [...small].filter((w) => big.has(w)).length / small.size : 0;
}

// ---------- reading a message ----------
const contactOf = (people: readonly Person[] | undefined): Person | undefined => people?.find((p) => p.type === 'contact') ?? people?.[0];
export async function readMail(tx: Tx, activityId: string): Promise<Message | null> {
  const m = (await tx.query<Rows['mail_message'] & { subject: string | null; body: string | null; happened_at: string; mailbox_id: string | null }>('select m.*, a.subject, a.body, a.happened_at, t.mailbox_id from app.mail_message m join app.activity a on a.id = m.activity_id join app.mail_thread t on t.id = m.thread_id where m.activity_id = $1', [activityId])).rows[0];
  if (!m || m.direction !== 'in') return null;
  const p = contactOf((await peopleAt(tx, [m.from_address])).get(m.from_address)), inbox = m.mailbox_id ?? (await tx.query<{ id: string }>('select c.mailbox_id as id from app.mail_copy c join app.queue_source s on s.source_type = \'mailbox\' and s.source_id = c.mailbox_id where c.activity_id = $1 limit 1', [activityId])).rows[0]?.id;
  return { channel: 'email', activityId, chatId: null, threadId: m.thread_id, source: inbox ? { type: 'mailbox', id: inbox } : null, contactId: p?.type === 'contact' ? p.id : null, address: m.from_address, name: m.from_name ?? p?.name ?? null, subject: m.subject ?? '', words: m.body ?? '', at: m.happened_at, isAutomatic: m.is_automatic };
}
export async function readChat(tx: Tx, chatId: string): Promise<Message | null> {
  const c = (await tx.query<Rows['chat'] & { channel: string; body: string | null; at: string }>(`select c.*, l.channel, m.body, m.at from app.chat c join app.channel_account l on l.id = c.channel_account_id join lateral (select body, at from app.chat_message x where x.chat_id = c.id and x.said_by = 'visitor' order by x.n desc limit 1) m on true where c.id = $1`, [chatId])).rows[0];
  if (!c) return null;
  const p = c.contact_id ? undefined : contactOf((await peopleAt(tx, [c.visitor ?? ''])).get((c.visitor ?? '').replace(/[^\d+]/g, ''))), channel = c.channel === 'whatsapp' ? 'whatsapp' : 'chat', said = c.body ?? '', first = said.split(/(?<=[.!?。！？])\s|\n/)[0]!.trim();
  const who = c.contact_id ? (await tx.query<{ name: string }>('select name from app.contact where id = $1', [c.contact_id])).rows[0]?.name ?? null : p?.name ?? null;
  return { channel, activityId: c.activity_id, chatId, threadId: null, source: { type: 'channel_account', id: c.channel_account_id }, contactId: c.contact_id, address: null, name: who, subject: first.split(/\s+/).length >= 3 || NO_SPACES.test(first) ? first.slice(0, 120) : `${c.channel === 'whatsapp' ? 'WhatsApp' : c.channel === 'sms' ? 'Text message' : 'Chat'} with ${who ?? 'a visitor'}`, words: said, at: c.at, isAutomatic: false };
}
/** A call that came in. What was said is known only when somebody writes it down, so a missed one is a request to call back. */
export async function readCall(tx: Tx, activityId: string): Promise<Message | null> {
  const c = (await tx.query<Rows['phone_call'] & { subject: string | null; body: string | null; happened_at: string }>('select c.*, a.subject, a.body, a.happened_at from app.phone_call c join app.activity a on a.id = c.activity_id where c.activity_id = $1', [activityId])).rows[0];
  if (!c || c.direction !== 'in') return null;
  const p = contactOf((await peopleAt(tx, [c.from_number])).get(c.from_number.replace(/[^\d+]/g, ''))), line = (await tx.query<{ id: string }>(`select id from app.channel_account where channel = 'phone' and address = $1 limit 1`, [c.to_number])).rows[0];
  return { channel: 'phone', activityId, chatId: null, threadId: null, source: line ? { type: 'channel_account', id: line.id } : null, contactId: p?.type === 'contact' ? p.id : null, address: null, name: p?.name ?? c.from_number, subject: c.subject ?? 'Call', words: '', at: c.happened_at, isAutomatic: false, talkedAt: c.seconds > 0 ? c.started_at : null };
}
/** A call that is still going on becomes a case when it is over. Until then nobody knows whether it was taken. */
export const isOver = async (tx: Tx, activityId: string): Promise<boolean> => (await tx.query('select 1 from app.activity where id = $1 and done_at is not null', [activityId])).rows.length > 0;

// ---------- which case ----------
type Found = Pick<Case, 'id' | 'number' | 'status' | 'closed_at' | 'queue_id' | 'contact_id' | 'account_id' | 'from_address'>;
const FIELDS = 'c.id, c.number, c.status, c.closed_at, c.queue_id, c.contact_id, c.account_id, c.from_address';
/** Of several cases, the open one counts, and then the newest. */
async function best(tx: Tx, rows: readonly { id: string }[]): Promise<Found | undefined> {
  const ids = new Set<string>(); for (const r of rows) ids.add(await whereNow(tx, r.id));
  return (await tx.query<Found>(`select ${FIELDS} from app.support_case c where c.id = any ($1::uuid[]) and c.deleted_at is null order by c.status = 'closed', c.number desc limit 1`, [[...ids]])).rows[0];
}
/** Somebody who names a number has to belong to that case. A number alone proves nothing. */
export async function belongs(tx: Tx, c: Pick<Case, 'id' | 'contact_id' | 'account_id' | 'from_address'>, m: Pick<Message, 'contactId' | 'address'>): Promise<boolean> {
  if (m.contactId && (m.contactId === c.contact_id || (c.account_id && (await tx.query('select 1 from app.account_contact where account_id = $1 and contact_id = $2', [c.account_id, m.contactId])).rows.length))) return true;
  if (!m.address) return false;
  if (m.address === c.from_address) return true;
  return (await tx.query(`select 1 from app.activity_link l join app.mail_message x on x.activity_id = l.activity_id where l.record_type = 'support_case' and l.record_id = $1 and (x.from_address = $2 or $2 = any (x.to_addresses) or $2 = any (x.cc_addresses)) limit 1`, [c.id, m.address])).rows.length > 0;
}
/** Where this message goes, or nowhere: a private mailbox opens no cases, and neither does a machine. */
export async function whereTo(tx: Tx, m: Message, now: Date): Promise<Place | null> {
  const to = (c: Found): Place => (comesBack(c, now) ? { is: 'case', id: c.id } : { is: 'new', queueId: c.queue_id, followsId: c.id });
  if (m.caseId) { const c = await best(tx, [{ id: m.caseId }]); return c ? to(c) : null; }
  if (m.isAutomatic) return null;
  // 1. The same conversation.
  if (m.threadId || m.chatId || m.activityId) {
    const c = await best(tx, (await tx.query<{ id: string }>(`select l.record_id as id from app.activity_link l where l.record_type = 'support_case' and (l.activity_id = $1::uuid or l.activity_id in (select x.activity_id from app.mail_message x where x.thread_id = $2::uuid))
      union select s.id from app.support_case s where s.chat_id = $3::uuid`, [m.activityId, m.threadId, m.chatId])).rows);
    if (c) return to(c);
  }
  // 2. The number of a case in the subject.
  const n = /\[#(\d{3,12})\]/.exec(m.subject)?.[1];
  if (n) { const c = await best(tx, (await tx.query<{ id: string }>('select id from app.support_case where number = $1 and deleted_at is null', [n])).rows); if (c && await belongs(tx, c, m)) return to(c); }
  // Whatever comes next only counts for a place that opens cases.
  const feeds = m.source ? (await tx.query<{ queue_id: string; is_on: boolean; since: string }>('select s.queue_id, q.is_on, s.since from app.queue_source s join app.queue q on q.id = s.queue_id where s.source_type = $1 and s.source_id = $2', [m.source.type, m.source.id])).rows[0] : undefined;
  if (m.source && !feeds) return null;
  // 3. The same person with the same problem on another way in.
  const same = await sameProblem(tx, m); if (same) return { is: 'case', id: same };
  // A new connection reads old emails as well. They are history and no work.
  if (feeds && new Date(m.at) < new Date(feeds.since)) return null;
  return { is: 'new', queueId: feeds?.is_on ? feeds.queue_id : null, followsId: null };
}
async function sameProblem(tx: Tx, m: Message): Promise<string | null> {
  if (!m.contactId && !m.address) return null;
  const open = (await tx.query<{ id: string; status: string; subject: string; words: string }>(`select c.id, c.status, c.subject, coalesce((select string_agg(left(coalesce(a.subject, '') || ' ' || coalesce(a.body, ''), 2000), ' ') from (select a.subject, a.body from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'support_case' and l.record_id = c.id and a.from_outside order by a.happened_at limit 5) a), '') as words
    from app.support_case c where c.status <> 'closed' and c.deleted_at is null and ((c.contact_id = $1::uuid) or (c.contact_id is null and c.from_address = $2::text)) order by c.number desc limit 20`, [m.contactId, m.address])).rows;
  const said = `${m.channel === 'phone' ? '' : m.subject} ${own(m.words)}`, scored = open.map((c) => ({ ...c, like: alike(said, `${c.subject} ${c.words}`) })).filter((c) => c.like >= 0.5).sort((a, b) => b.like - a.like);
  // "Any news?" says nothing about a problem. It belongs to the only case that is open, when there is just one.
  const live = open.filter((c) => c.status !== 'solved');
  if (telling(said).size < 4) return live.length === 1 ? live[0]!.id : null;
  return scored[0]?.id ?? null;
}

// ---------- doing it ----------
export async function takeIn(w: Work, m: Message, to: Place): Promise<string> {
  let entry = m.activityId;
  // A visitor who isn't in the CRM has no timeline yet, so the case gets the entry.
  if (!entry && m.chatId) { entry = await w.add('activity', { kind: 'message', subject: m.subject, body: m.words.slice(0, 2000), happened_at: m.at, from_outside: true, source: 'chat' }); await w.set('chat', m.chatId, { activity_id: entry }, { quiet: true }); }
  if (to.is === 'new') {
    const old = to.followsId ? await w.look('support_case', to.followsId) : undefined, contactId = m.contactId ?? old?.contact_id ?? null;
    const id = await openCase(w, { subject: m.subject.replace(/\s*\[#\d+\]/g, '').replace(/^\s*((re|aw|fwd?|wg|antw|sv|tr|rif)\s*:\s*)+/i, '') || 'No subject', channel: m.channel, contactId, accountId: contactId === old?.contact_id ? old?.account_id : null, from: { address: m.address, name: m.name }, at: m.at, queueId: to.queueId, chatId: m.chatId, followsId: to.followsId });
    if (entry) {
      // From here on the conversation belongs to the new case.
      if (to.followsId && await w.look('activity_link', { activity_id: entry, record_type: 'support_case', record_id: to.followsId })) await w.remove('activity_link', { activity_id: entry, record_type: 'support_case', record_id: to.followsId }, { quiet: true });
      await putOn(w, entry, [{ type: 'support_case', id }], true);
    }
    if (m.talkedAt) await changeCase(w, id, { first_answer_at: m.talkedAt });
    w.tell({ type: 'support_case', id }, 'case.created');
    return id;
  }
  const c = await takeCase(w, await whereNow(w.tx, to.id));
  if (!comesBack(c, await w.now())) throw broken(`case ${c.number} was closed too long ago`);
  if (entry) await putOn(w, entry, [{ type: 'support_case', id: c.id }], true);
  const change: Partial<Case> = {}, work = !m.isAutomatic && !isThanks(m.words);
  if (work && isDone(c)) Object.assign(change, { status: c.owner_id ? 'open' : 'new', solved_at: null, closed_at: null }); else if (work && c.status === 'waiting') change.status = c.owner_id ? 'open' : 'new';
  if (m.chatId && m.chatId !== c.chat_id) change.chat_id = m.chatId;
  if (!c.contact_id && m.contactId) Object.assign(change, { contact_id: m.contactId });
  if (m.talkedAt && !c.first_answer_at) change.first_answer_at = m.talkedAt;
  // An article that was sent before this message didn't settle it.
  if (work) for (const u of await w.rows<{ article_id: string }>('select article_id from app.article_use where case_id = $1 and helped is null', [c.id])) await w.set('article_use', { article_id: u.article_id, case_id: c.id }, { helped: false }, { quiet: true });
  if (Object.keys(change).length) await changeCase(w, c.id, change);
  if (change.status && isDone(c)) w.tell({ type: 'support_case', id: c.id }, 'case.changed');
  w.tell({ type: 'support_case', id: c.id }, 'case.message_received');
  return c.id;
}
/** What an action was told about a message: an entry of a timeline, a chat, or the words themselves. */
export async function messageOf(w: Work, i: { channel: Channel; activityId?: string | undefined; chatId?: string | undefined }): Promise<Message> {
  const m = i.chatId ? await readChat(w.tx, i.chatId) : i.activityId ? i.channel === 'phone' ? await readCall(w.tx, i.activityId) : await readMail(w.tx, i.activityId) : null;
  if (!m) throw notFound('message');
  return m;
}
