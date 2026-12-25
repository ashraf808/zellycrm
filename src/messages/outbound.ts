// Every message that leaves. It is a row with a state that only moves forward: waiting, handed over, sent. docs/technical-plan/05-connections.md, "Messages that go out".
// The last look at the consent happens in the same transaction that marks it as handed over, seconds before it goes. When the line breaks after that, nobody guesses:
// the draft or the provider says whether it went out, and a person decides when neither knows.
import { known, notFound, Refused, type Ref, type Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import { startJob } from '../core/jobs.ts';
import type { Job, Part, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { goodHour, mayContact, peopleAt, personBy, type Channel, type Person, type Purpose } from './consent.ts';
import { Declined, type Box, type Invitation, type Letter, type Line } from './ports.ts';

/** What is on its way. ids are the rows of app.outbound, one for each person. */
export interface Planned { what: 'mail' | 'invitation' | 'text' | 'call'; ids: string[]; activityId: string; /** The message in a chat. */ chat?: { id: string; n: number }; change?: 'booked' | 'moved' | 'cancelled'; note?: string | null; goal?: string }
export const AGENT_EMAILS_A_DAY = 50, MOST_LOOKS = 6;

export async function homeCountry(tx: Tx): Promise<string | null> { return (await tx.query<{ c: string | null }>(`select settings ->> 'country' as c from app.tenant`)).rows[0]?.c ?? null; }
/** Are all of these our own people? Mail between colleagues needs no consent. */
export async function colleagues(tx: Tx, addresses: readonly string[]): Promise<Set<string>> {
  const all = addresses.map((a) => a.toLowerCase());
  return new Set((await tx.query<{ a: string }>('select email as a from app.app_user where email = any ($1::text[]) union select address from app.mailbox where address = any ($1::text[])', [all])).rows.map((r) => r.a));
}
/** Adds one row for each person outside, after a first look at the consent, so that a no comes back at once and not after an hour. */
export async function plan(w: Work, m: { channel: Channel; purpose: Purpose; to: readonly string[]; activityId: string; templateId?: string | null; person?: Person | undefined; answers?: (address: string) => boolean }): Promise<string[]> {
  const inside = m.channel === 'email' ? await colleagues(w.tx, m.to) : new Set<string>(), known = await peopleAt(w.tx, m.to), ids: string[] = [], home = await homeCountry(w.tx), now = await w.now();
  for (const raw of new Set(m.to.map((a) => a.trim()))) {
    const address = m.channel === 'email' ? raw.toLowerCase() : raw, people = [...(m.person ? [m.person] : []), ...(known.get(address) ?? []).filter((p) => p.id !== m.person?.id)], own = inside.has(address);
    if (!own) {
      const a = await mayContact(w.tx, { channel: m.channel, purpose: m.purpose, address, people, answers: m.answers?.(address) ?? false });
      if (!a.may) throw new Refused(`${people[0]?.name ?? address} can't be contacted: ${a.why}`, 'no_consent', { why: a.why });
    }
    const at = own ? null : goodHour(m.channel, m.answers?.(address) ? 'service' : m.purpose, people.find((p) => p.country)?.country ?? null, home, now);
    // A person who sends an email by hand decides about the hour. An agent, a list, a call and a text message wait for a good one.
    const wait = at && (m.channel !== 'email' || w.actor.kind !== 'person') ? at : null, p = people[0];
    ids.push(await w.add('outbound', { channel: m.channel, purpose: m.purpose, ...(p ? { person_type: p.type, person_id: p.id } : {}), address, template_id: m.templateId ?? null, activity_id: m.activityId, by_user_id: w.by, by_agent: w.actor.kind === 'agent', send_after: wait, action_run_id: w.around.runId || null }));
  }
  return ids;
}
export const startDelivery = (w: Work, p: Planned): Promise<string> => startJob(w, 'message.deliver', p, { record: { type: 'activity', id: p.activityId } });

type Out = Rows['outbound'];
type Verdict = { is: 'go' } | { is: 'wait'; seconds: number } | { is: 'no'; why: string };
/** The last look, seconds before a message leaves: consent, the hour at the other side, limits, and whether the customer may send at all. */
export async function lastLook(w: Work, rows: readonly Out[], answers: boolean): Promise<Verdict> {
  const t = (await w.row<{ status: string }>('select status from app.tenant'))!, now = await w.now();
  if (t.status !== 'active') return { is: 'no', why: 'this customer is blocked, so nothing goes out' };
  const inside = await colleagues(w.tx, rows.map((r) => r.address)), home = await homeCountry(w.tx);
  let later = 0;
  for (const r of rows) {
    if (inside.has(r.address)) continue;
    const mine = r.person_id ? await personBy(w.tx, r.person_id) : undefined, same = (await peopleAt(w.tx, [r.address])).get(r.address) ?? [], people = [...(mine ? [mine] : []), ...same.filter((p) => p.id !== mine?.id)];
    if (r.person_id && !people.length) return { is: 'no', why: 'this person is not in the CRM any more' };
    const a = await mayContact(w.tx, { channel: r.channel as Channel, purpose: r.purpose as Purpose, address: r.address, people, answers });
    if (!a.may) return { is: 'no', why: `${r.address}: ${a.why}` };
    if (r.send_after && !answers) { const at = goodHour(r.channel as Channel, r.purpose as Purpose, a.country, home, now); later = Math.max(later, at ? at.getTime() - now.getTime() : 0, new Date(r.send_after).getTime() - now.getTime()); }
  }
  if (later > 0) return { is: 'wait', seconds: Math.ceil(later / 1000) };
  const first = rows[0]!;
  if (first.by_agent && first.channel === 'email' && first.by_user_id) {
    const n = (await w.row<{ n: number }>(`select count(*)::int as n from app.outbound where by_agent and channel = 'email' and by_user_id = $1 and sent_at > now() - interval '1 day' and not id = any ($2::uuid[])`, [first.by_user_id, rows.map((r) => r.id)]))!.n;
    if (n + rows.length > AGENT_EMAILS_A_DAY) return { is: 'wait', seconds: 3600 };
  }
  if (first.channel === 'email') try { await w.ask('email.leaves', ...rows.map((r): Ref => ({ type: 'outbound', id: r.id }))); } catch (e) { if (e instanceof Refused) return { is: 'no', why: e.message }; throw e; }
  return { is: 'go' };
}

interface Sending { rows: Out[]; answers: boolean; box?: Box; line?: Line; letter?: Letter; invitation?: Invitation; text?: string; template?: { outsideId: string; language: string }; goal?: string; opening?: string }
export const boxOf = (tenantId: string, m: Rows['mailbox']): Box => ({ tenantId, id: m.id, kind: m.kind as Box['kind'], address: m.address, secret: m.secret_name });
export const lineOf = (tenantId: string, a: Rows['channel_account']): Line => ({ tenantId, id: a.id, channel: a.channel as Line['channel'], provider: a.provider, address: a.address, secret: a.secret_name });
/** The mailbox that this person sends from: their own, or the shared one of their team. With threadId, also the shared one that this conversation came to: whoever may answer a case may answer from its address. */
export async function mailboxOf(tx: Tx, userId: string | null, address?: string, threadId?: string): Promise<Rows['mailbox'] | undefined> {
  return (await tx.query<Rows['mailbox']>(`select m.* from app.mailbox m where m.status = 'on' and ($2::text is null or m.address = $2) and (m.user_id = $1 or m.team_id = (select u.team_id from app.app_user u where u.id = $1) or $1::uuid is null or (m.team_id is not null and m.id = (select t.mailbox_id from app.mail_thread t where t.id = $3::uuid))) order by m.user_id nulls last, m.id limit 1`, [userId, address ?? null, threadId ?? null])).rows[0];
}
/** Who wrote first in this conversation? Their message makes ours an answer. */
export const theyWrote = async (tx: Tx, threadId: string, addresses: readonly string[]): Promise<Set<string>> => new Set((await tx.query<{ a: string }>(`select distinct m.from_address as a from app.mail_message m where m.thread_id = $1 and m.direction = 'in' and m.from_address = any ($2::text[])`, [threadId, addresses.map((a) => a.toLowerCase())])).rows.map((r) => r.a));

async function load(tx: Tx, tenantId: string, p: Planned): Promise<Sending> {
  const rows = (await tx.query<Out>('select * from app.outbound where id = any ($1::uuid[]) order by id for update', [p.ids])).rows, by = rows[0]?.by_user_id ?? null;
  if (p.what === 'mail') {
    const m = (await tx.query<Rows['mail_message'] & { subject: string | null; body: string | null; name: string | null }>('select m.*, a.subject, a.body, u.name from app.mail_message m join app.activity a on a.id = m.activity_id left join app.app_user u on u.id = a.owner_id where m.activity_id = $1', [p.activityId])).rows[0];
    if (!m) throw notFound('email');
    const box = await mailboxOf(tx, by, m.from_address, m.thread_id), wrote = await theyWrote(tx, m.thread_id, rows.map((r) => r.address)), sells = rows.some((r) => r.purpose === 'sales' || r.purpose === 'news');
    return { rows, answers: rows.length > 0 && rows.every((r) => wrote.has(r.address)), ...(box ? { box: boxOf(tenantId, box) } : {}), letter: { key: m.header_id, from: { address: m.from_address, name: m.name ?? m.from_address }, to: m.to_addresses, cc: m.cc_addresses, subject: m.subject ?? '', text: m.body ?? '', inReplyTo: m.reply_to_header, ...(sells ? { unsubscribe: `mailto:${m.from_address}?subject=${encodeURIComponent(`unsubscribe ${rows[0]!.id}`)}` } : {}) } };
  }
  if (p.what === 'invitation') {
    const m = (await tx.query<Rows['meeting'] & { subject: string | null; owner_id: string | null }>('select m.*, a.subject, a.owner_id from app.meeting m join app.activity a on a.id = m.activity_id where m.activity_id = $1', [p.activityId])).rows[0];
    if (!m) throw notFound('meeting');
    const box = await mailboxOf(tx, m.owner_id), guests = (await tx.query<{ address: string }>('select address from app.meeting_guest where activity_id = $1 order by address', [p.activityId])).rows.map((r) => r.address);
    return { rows, answers: true, ...(box ? { box: boxOf(tenantId, box) } : {}), invitation: { key: `${p.activityId}@meeting`, outsideId: m.outside_id, subject: m.subject ?? 'Meeting', startsAt: m.starts_at, endsAt: m.ends_at, timeZone: m.time_zone, place: m.place, guests } };
  }
  const channel = p.what === 'call' ? 'phone' : rows[0]?.channel === 'whatsapp' ? 'whatsapp' : 'sms';
  const line = (await tx.query<Rows['channel_account']>(`select a.* from app.channel_account a where a.is_on and a.channel = $1 and ($2::uuid is null or a.id = (select c.channel_account_id from app.chat c where c.id = $2)) order by a.id limit 1`, [channel, p.chat?.id ?? null])).rows[0];
  const company = (await tx.query<{ n: string | null }>(`select settings ->> 'name' as n from app.tenant`)).rows[0]?.n ?? 'our company';
  const a = (await tx.query<{ body: string | null }>('select body from app.activity where id = $1', [p.activityId])).rows[0], c = p.chat && (await tx.query<{ body: string | null; outside: string | null; language: string | null; words: string | null }>('select m.body, t.outside_id as outside, t.language, t.body as words from app.chat_message m left join app.template t on t.id = m.template_id where m.chat_id = $1 and m.n = $2', [p.chat.id, p.chat.n])).rows[0];
  return { rows, answers: Boolean(p.chat), ...(line ? { line: lineOf(tenantId, line) } : {}), text: c ? c.body ?? c.words ?? '' : a?.body ?? '', ...(c?.outside ? { template: { outsideId: c.outside, language: c.language ?? 'en' } } : {}), ...(p.goal ? { goal: p.goal, opening: `Hello, this is the AI assistant of ${company}. I am a computer voice, not a person.` } : {}) };
}
const EVENT = { mail: 'mail.sent', invitation: 'meeting.booked', text: 'sms.sent', call: 'call.placed' } as const;

/** One part of a delivery. It may run twice after a crash, so it first asks what became of the last try. */
export async function deliver(job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const p = job.input as Planned, ref: Ref = { type: 'activity', id: p.activityId }, run = job.actionRun ?? job.id;
  const inside = <T>(work: (w: Work, s: Sending) => Promise<T>): Promise<T> => rt.for(tenantId, (tx) => byItself(tx, rt, run, async (w) => work(w, await load(tx, tenantId, p))));
  const stop = (why: string, words = 'blocked') => inside(async (w, s) => {
    for (const r of s.rows) if (r.status !== 'sent' && r.status !== 'delivered') await w.set('outbound', r.id, { status: 'blocked', blocked_why: why.slice(0, 1000) });
    w.tell(ref, 'mail.blocked'); return { finished: true, result: { [words]: why } } as Part;
  });
  const s = await inside(async (_w, x) => x), open = s.rows.filter((r) => ['waiting', 'handed over', 'not sure'].includes(r.status));
  if (!open.length) return { finished: true };
  const key = s.letter?.key ?? s.invitation?.key ?? s.rows[0]!.id, by = s.box ?? s.line;
  if (!by) return stop(p.what === 'mail' || p.what === 'invitation' ? 'the mailbox isn\'t connected any more' : 'this channel isn\'t connected');
  const done = (provider: string | null) => inside(async (w, now) => {
    for (const r of now.rows) if (r.status === 'handed over' || r.status === 'not sure' || r.status === 'waiting') await w.set('outbound', r.id, { status: 'sent', ...(provider ? { provider_id: provider } : {}) });
    if (p.what === 'mail') { await w.set('activity', p.activityId, { happened_at: await w.now(), done_at: await w.now(), is_private: false }, { quiet: true }); w.tell(ref, EVENT.mail); }
    else if (p.what === 'invitation') { if (provider && p.change !== 'cancelled') await w.set('meeting', p.activityId, { outside_id: provider }, { quiet: true }); }
    else if (p.what === 'call') { await w.set('phone_call', p.activityId, { ...(provider ? { provider_id: provider } : {}) }, { quiet: true }); w.tell(ref, EVENT.call); }
    else if (!p.chat) w.tell(ref, EVENT.text);
    else if (provider) await w.set('chat_message', { chat_id: p.chat.id, n: p.chat.n }, { provider_id: provider }, { quiet: true });
    return { finished: true, did: now.rows.length } as Part;
  });
  const mail = rt.ports.mailboxes, texts = rt.ports.texts, phone = rt.ports.phone;
  const port = <T>(x: T | undefined): T => { if (!x) throw new Error('this outside system isn\'t set up here'); return x; };
  const state = () => (p.what === 'mail' ? port(mail).state(s.box!, s.rows[0]!.draft_id, key) : p.what === 'invitation' ? Promise.resolve('waiting' as const) : p.what === 'text' ? port(texts).state(s.line!, key) : port(phone).state(s.line!, key));

  // 1. A try before this one was cut off. Find out first what became of it.
  if (open.some((r) => r.status !== 'waiting')) {
    const is = await state();
    if (is === 'sent') return done(null);
    if (is === 'unknown') return inside(async (w, now) => {
      const tries = Math.max(...now.rows.map((r) => r.tries)) + 1;
      for (const r of now.rows) if (r.status === 'handed over' || r.status === 'not sure') await w.set('outbound', r.id, { status: 'not sure', tries });
      if (tries < MOST_LOOKS) return { wait: [5, 30, 120, 600, 3600][tries - 1] ?? 3600 };
      w.tell(ref, 'mail.unsure');                                             // a person looks into the mailbox and says what happened
      return { finished: true, result: { unsure: true } };
    });
    await inside(async (w, now) => { for (const r of now.rows) if (r.status === 'handed over' || r.status === 'not sure') await w.set('outbound', r.id, { status: 'waiting', checked_at: null, sent_at: null }); });
  }
  // 2. An email lies in the mailbox as a draft before it goes. So a broken line later never means two emails.
  let draft = s.rows[0]!.draft_id;
  if (p.what === 'mail' && !draft) {
    draft = await port(mail).draft(s.box!, s.letter!);
    await inside(async (w, now) => { for (const r of now.rows) await w.set('outbound', r.id, { draft_id: draft }); });
  }
  // 3. The last look, in the same transaction that marks it as handed over.
  const verdict = await inside(async (w, now): Promise<Verdict | { is: 'gone' }> => {
    const wait = now.rows.filter((r) => r.status === 'waiting');
    if (!wait.length) return { is: 'gone' };
    if (p.what === 'mail' && now.letter!.text !== s.letter!.text) return { is: 'no', why: 'the text changed after it was handed over for sending' };
    const v = p.what === 'invitation' && p.change === 'cancelled' ? { is: 'go' as const } : await lastLook(w, now.rows, now.answers);
    if (v.is === 'go') { const at = await w.now(); for (const r of wait) await w.set('outbound', r.id, { status: 'handed over', checked_at: at, sent_at: at }); }
    return v;
  });
  if (verdict.is === 'gone') return { finished: true };
  if (verdict.is === 'no') return stop(verdict.why);
  if (verdict.is === 'wait') return { wait: Math.min(verdict.seconds, 6 * 3600) };
  // 4. Now it goes, outside of any transaction.
  try {
    if (p.what === 'mail') return await done(await port(mail).send(s.box!, draft!, s.letter!));
    if (p.what === 'invitation') { if (p.change === 'cancelled') { await port(mail).callOff(s.box!, s.invitation!, p.note ?? null); return await done(null); } return await done(await port(mail).invite(s.box!, s.invitation!)); }
    if (p.what === 'text') return await done(await port(texts).send(s.line!, { key, to: s.rows[0]!.address, text: s.text ?? '', ...(s.template ? { template: s.template } : {}) }));
    return await done(await port(phone).call(s.line!, { key, to: s.rows[0]!.address, goal: s.goal ?? '', opening: s.opening ?? '' }));
  } catch (caught) {
    const e = known(caught);
    if (e instanceof Declined) return stop(`the other side refused it: ${e.message}`, 'refused');
    if (e instanceof Refused) throw e;
    await inside(async (w, now) => { for (const r of now.rows) if (r.status === 'handed over') await w.set('outbound', r.id, { status: 'not sure' }); });
    return { wait: 5 };
  }
}
/** Takes every message back that is planned for these addresses, or is one of these, and hasn't left yet. */
export async function takeOut(w: Work, only: { personIds?: readonly string[]; addresses?: readonly string[]; activityIds?: readonly string[] }, why: string): Promise<number> {
  const rows = await w.rows<{ id: string; activity_id: string | null }>(`select id, activity_id from app.outbound where status = 'waiting' and (person_id = any ($1::uuid[]) or address = any ($2::text[]) or activity_id = any ($3::uuid[])) for update`, [only.personIds ?? [], only.addresses ?? [], only.activityIds ?? []]);
  for (const r of rows) { await w.set('outbound', r.id, { status: 'blocked', blocked_why: why }); if (r.activity_id) w.tell({ type: 'activity', id: r.activity_id }, 'mail.blocked'); }
  return rows.length;
}
