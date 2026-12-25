// How an answer finds its way back to the customer, and when it may go without a yes. SPEC.md 6.7 and section 7.
import type { Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import { mailboxOf } from '../messages/outbound.ts';
import type { Case } from './cases.ts';
import { own } from './incoming.ts';

export interface Way { by: 'chat' | 'email'; to: string; name: string | null; chatId?: string; replyToId?: string; subject?: string; box?: Rows['mailbox'] }
export interface Said { by: 'chat' | 'email' | 'page'; at: string; address: string | null; name: string | null; words: string }
interface Letter { id: string; subject: string | null; body: string | null; at: string; from_address: string; from_name: string | null; direction: 'in' | 'out'; mailbox_id: string | null; to_addresses: string[] }
const lettersOf = async (tx: Tx, caseId: string): Promise<Letter[]> => (await tx.query<Letter>(`select a.id, a.subject, a.body, a.happened_at as at, m.from_address, m.from_name, m.direction, m.to_addresses, t.mailbox_id from app.activity_link l join app.activity a on a.id = l.activity_id join app.mail_message m on m.activity_id = a.id join app.mail_thread t on t.id = m.thread_id
  where l.record_type = 'support_case' and l.record_id = $1 and not m.is_automatic order by a.happened_at desc, a.id desc limit 50`, [caseId])).rows;
interface Talk { id: string; status: string; visitor: string | null; reply_until: string | null; channel: string; is_on: boolean; name: string | null; body: string | null; at: string | null }
const talkOf = async (tx: Tx, chatId: string | null): Promise<Talk | undefined> => (chatId ? (await tx.query<Talk>(`select c.id, c.status, c.visitor, c.reply_until, l.channel, l.is_on, p.name, m.body, m.at from app.chat c join app.channel_account l on l.id = c.channel_account_id left join app.contact p on p.id = c.contact_id left join lateral (select x.body, x.at from app.chat_message x where x.chat_id = c.id and x.said_by = 'visitor' order by x.n desc limit 1) m on true where c.id = $1`, [chatId])).rows[0] : undefined);

/** The last words of the customer on this case, whichever way they came. */
export async function lastFromThem(tx: Tx, c: Case): Promise<Said | undefined> {
  const m = (await lettersOf(tx, c.id)).find((x) => x.direction === 'in'), t = await talkOf(tx, c.chat_id);
  const page = (await tx.query<{ at: string; body: string | null }>(`select a.happened_at as at, a.body from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'support_case' and l.record_id = $1 and a.from_outside and a.kind = 'message' and a.source is distinct from 'chat' order by a.happened_at desc limit 1`, [c.id])).rows[0];
  const all: Said[] = [...(m ? [{ by: 'email' as const, at: m.at, address: m.from_address, name: m.from_name, words: own(m.body ?? '') }] : []), ...(t?.at ? [{ by: 'chat' as const, at: t.at, address: t.visitor, name: t.name, words: t.body ?? '' }] : []), ...(page ? [{ by: 'page' as const, at: page.at, address: null, name: null, words: page.body ?? '' }] : [])];
  return all.sort((a, b) => +new Date(b.at) - +new Date(a.at))[0];
}
/** The customer gets the answer where they wrote last. A chat that is over goes on by email, when there is an address. */
export async function wayBack(tx: Tx, c: Case, userId: string | null, now: Date): Promise<Way | { why: string }> {
  const letters = await lettersOf(tx, c.id), last = letters.find((m) => m.direction === 'in'), t = await talkOf(tx, c.chat_id), said = await lastFromThem(tx, c);
  const person = c.contact_id ? (await tx.query<{ name: string; email: string | null }>('select name, email from app.contact where id = $1 and deleted_at is null', [c.contact_id])).rows[0] : undefined;
  const late = t?.channel === 'whatsapp' && (!t.reply_until || new Date(t.reply_until) < now), chatIs = t && t.status !== 'ended' && t.is_on;
  if (t && chatIs && !late && said?.by === 'chat') return { by: 'chat', to: t.visitor ?? t.name ?? '', name: t.name ?? person?.name ?? null, chatId: t.id };
  const to = last?.from_address ?? person?.email ?? c.from_address;
  if (!to) {
    if (t && chatIs && !late) return { by: 'chat', to: t.visitor ?? t.name ?? '', name: t.name ?? person?.name ?? null, chatId: t.id };
    return { why: late ? 'the 24 hours for a free reply by WhatsApp are over, and there is no email address. Send an approved template with chat.reply, or add the address of this person' : t ? 'the chat is over, and there is no email address of this person' : 'there is no address to answer to. Add the person with an email address to the case first' };
  }
  // The answer comes from the address that the customer knows: the one they wrote to, else the one of the queue, else the one of whoever answers.
  const thread = letters.find((m) => (m.direction === 'in' ? m.from_address === to : m.to_addresses.includes(to))), shared = async (id: string | null | undefined) => (id ? (await tx.query<Rows['mailbox']>(`select * from app.mailbox where id = $1 and status = 'on' and team_id is not null`, [id])).rows[0] : undefined);
  const box = await shared(thread?.mailbox_id) ?? (await tx.query<Rows['mailbox']>(`select m.* from app.queue_source s join app.mailbox m on m.id = s.source_id where s.source_type = 'mailbox' and s.queue_id = $1 and m.status = 'on' and m.team_id is not null order by s.since, m.id limit 1`, [c.queue_id])).rows[0] ?? (userId ? await mailboxOf(tx, userId) : undefined);
  if (!box) return { why: 'no mailbox is connected that this answer could come from. Connect the shared mailbox of the queue, or your own, with mailbox.connect' };
  return { by: 'email', to, name: last?.from_name ?? person?.name ?? c.from_name, box, ...(thread ? { replyToId: thread.id, subject: thread.subject ?? c.subject } : {}) };
}
/** The number in the subject brings every later answer back to the case. */
export function subjectFor(c: Pick<Case, 'number' | 'subject'>, before?: string): string {
  const mark = `[#${c.number}]`, words = (before ?? c.subject).trim() || c.subject, re = before && !/^\s*(re|aw|antw|sv)\s*:/i.test(words) ? `Re: ${words}` : words;
  return re.includes(mark) ? re : `${re} ${mark}`;
}

// ---------- what only a person decides ----------
/** Money back, a complaint, a lawyer, an exception, data that has to go: these go to a person, in every language that we know. Whatever isn't understood goes to a person as well, because an answer without a yes needs an article that fits. */
const PERSON = new RegExp([
  // English
  'refund', 'money back', 'reimburs', 'compensat', 'credit note', 'chargeback', 'discount', 'free of charge', 'for free', 'complain', 'lawyer', 'attorney', 'legal action', '\\bsue\\b', '\\bcourt\\b', 'exception', 'goodwill', 'unacceptable', 'cancel (my|our|the) (contract|subscription|account)', 'terminat', 'gdpr', 'delete (my|our|all) data', 'data protection', 'speak (to|with) (a|your|the) (person|human|manager|boss|supervisor)', 'talk to (a|your|the) (person|human|manager|supervisor)',
  // German
  'erstatt', 'geld zurück', 'entschädig', 'gutschrift', 'rabatt', 'nachlass', 'beschwer', 'reklamation', 'anwalt', 'anwält', 'kulanz', 'ausnahme', 'kündig', 'schadens?ersatz', 'inakzeptabel', 'dsgvo', 'datenschutz', 'daten löschen', 'mit einem menschen',
  // French
  'rembours', 'dédommag', 'indemnis', 'réclamation', 'plainte', 'avocat', 'geste commercial', 'remise', 'résili', 'inacceptable', 'rgpd', 'parler à (un|une)',
  // Spanish and Portuguese
  'reembols', 'devoluci', 'devolver el dinero', 'compensaci', 'indemniz', 'queja', 'reclama', 'abogad', 'advogad', 'excepci', 'exceç', 'descuento', 'desconto', 'cancelar (el|mi|o|meu) (contrato|suscripci|assinatura)', 'inaceptable', 'inaceitável', 'rgpd', 'lgpd',
  // Italian, Dutch, the Nordic languages, Polish, Turkish
  'rimbors', 'risarciment', 'reclamo', 'avvocat', 'eccezion', 'sconto', 'disdett', 'terugbetal', 'schadevergoed', 'klacht', 'advocaat', 'uitzondering', 'korting', 'opzeg', 'avg-verzoek', 'återbetal', 'klagomål', 'ersättning', 'refusion', 'refunder', 'klage', 'erstatning', 'advokat', 'undantag', 'undtagelse', 'rabat', 'zwrot', 'reklamacj', 'skarg', 'odszkodowan', 'prawnik', 'wyjąt', 'iade', 'şikayet', 'tazminat', 'avukat', 'istisna',
  // Other letters
  'возврат', 'верн(и|у)т?е? деньги', 'жалоб', 'компенсац', 'адвокат', 'юрист', 'исключени', 'скидк', 'повернення', 'скарг', 'знижк', 'επιστροφή χρημάτων', 'παράπον', 'αποζημί', 'δικηγόρ', 'החזר', 'תלונה', 'פיצוי', 'עורך דין', 'استرداد', 'شكوى', 'تعويض', 'محام', 'خصم', 'शिकायत', 'वापसी', 'मुआवज', 'คืนเงิน', 'ร้องเรียน', 'ชดเชย',
  '返金', '払い戻', '苦情', 'クレーム', '補償', '弁護士', '例外', '割引', '解約', '退款', '退钱', '投诉', '投訴', '赔偿', '賠償', '律师', '律師', '例外', '折扣', '환불', '불만', '항의', '보상', '변호사', '할인', '해지',
].join('|'), 'iu');
export const needsPerson = (text: string): boolean => PERSON.test(text.normalize('NFC'));
/** A web address, an email address, a phone number or an amount of money. An answer that goes without a yes takes these from an article and never from the text of a model. */
export const holdsDetails = (text: string): boolean => /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|info|app|dev|example|[a-z]{2})\b(?!\.))/i.test(text) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(text) || /(\+|00)\d[\d\s()/.-]{7,}/.test(text) || /[$€£¥₹]\s?\d|\d\s?([$€£¥₹]|%|\b(usd|eur|gbp|chf|jpy)\b)/i.test(text);
