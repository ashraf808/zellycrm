// Emails: threads, where an email belongs, and reading a mailbox. SPEC.md 6.4.
import { randomUUID } from 'node:crypto';
import { Refused, system, type Ref, type Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import type { Job, Part, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { peopleAt } from './consent.ts';
import { boxOf, colleagues } from './outbound.ts';
import { SignInNeeded, type Came } from './ports.ts';

export const newKey = (address: string): string => `<${randomUUID()}@${address.split('@')[1] ?? 'mail.invalid'}>`;
const plainSubject = (s: string) => s.replace(/^\s*((re|aw|fwd?|wg|antw|sv|tr|rif)\s*:\s*)+/i, '').trim();
export async function threadFor(w: Work, m: { subject: string; inReplyTo: string | null; at: string | Date; mailboxId?: string | null }): Promise<string> {
  const old = m.inReplyTo ? await w.row<{ id: string; last_at: string }>('select t.id, t.last_at from app.mail_message x join app.mail_thread t on t.id = x.thread_id where x.header_id = $1', [m.inReplyTo]) : undefined;
  if (old) { if (new Date(old.last_at) < new Date(m.at)) await w.set('mail_thread', old.id, { last_at: m.at as string }, { quiet: true }); return old.id; }
  return w.add('mail_thread', { subject: plainSubject(m.subject).slice(0, 1000) || null, last_at: m.at as string, ...(m.mailboxId ? { mailbox_id: m.mailboxId } : {}) }, { quiet: true });
}
/** The records where an email shows: the people on it, their companies, a deal that is the only open one, and everything that the thread was put on before. */
export async function placesFor(tx: Tx, addresses: readonly string[], threadId?: string): Promise<Ref[]> {
  const people = [...(await peopleAt(tx, addresses)).values()].flat(), out = new Map<string, Ref>(), add = (type: string, id: string) => out.set(`${type} ${id}`, { type, id });
  for (const p of people) add(p.type, p.id);
  const contacts = people.filter((p) => p.type === 'contact').map((p) => p.id);
  if (contacts.length) {
    const accounts = (await tx.query<{ id: string }>('select distinct x.account_id as id from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = any ($1::uuid[]) and a.deleted_at is null', [contacts])).rows.map((r) => r.id);
    for (const id of accounts) add('account', id);
    if (accounts.length) for (const d of (await tx.query<{ id: string }>(`select (array_agg(d.id))[1] as id from app.deal d join app.stage s on s.id = d.stage_id where d.account_id = any ($1::uuid[]) and d.deleted_at is null and s.kind = 'open' group by d.account_id having count(*) = 1`, [accounts])).rows) add('deal', d.id);
  }
  if (threadId) for (const r of (await tx.query<{ record_type: string; record_id: string }>(`select distinct l.record_type, l.record_id from app.mail_message m join app.activity_link l on l.activity_id = m.activity_id where m.thread_id = $1 and l.record_type not in ('contact', 'lead', 'account')`, [threadId])).rows) add(r.record_type, r.record_id);
  return [...out.values()];
}
export async function putOn(w: Work, activityId: string, places: readonly Ref[], quiet = false): Promise<void> {
  for (const [, r] of new Map(places.map((x) => [`${x.type} ${x.id}`, x]))) if (!(await w.row('select 1 from app.activity_link where activity_id = $1 and record_type = $2 and record_id = $3', [activityId, r.type, r.id]))) await w.add('activity_link', { activity_id: activityId, record_type: r.type, record_id: r.id }, quiet ? { quiet: true } : {});
}
/** The full list of places. What isn't on it comes off. */
export async function putExactly(w: Work, activityId: string, places: readonly Ref[]): Promise<void> {
  const want = new Set(places.map((r) => `${r.type} ${r.id}`));
  for (const h of await w.rows<{ record_type: string; record_id: string }>('select record_type, record_id from app.activity_link where activity_id = $1', [activityId])) if (!want.has(`${h.record_type} ${h.record_id}`)) await w.remove('activity_link', { activity_id: activityId, record_type: h.record_type, record_id: h.record_id });
  await putOn(w, activityId, places);
}
/** "Eva Berg <eva@acme.example>" becomes the address alone. */
export const bare = (s: string): string => (/<([^<>\s]+@[^<>\s]+)>/.exec(s)?.[1] ?? s).trim().toLowerCase();
/** "Eva Berg <eva@acme.example>" is from Eva Berg. */
export const nameIn = (s: string): string | undefined => /^\s*"?([^"<>]*[^"<>\s])"?\s*<[^<>\s]+@[^<>\s]+>/.exec(s)?.[1]?.trim() || undefined;
/** A reader of mail that answers the line "unsubscribe" of our own message: the number of that message. */
export const saysNo = (subject: string): string | undefined => /^\s*unsubscribe\s+([0-9a-f-]{36})\s*$/i.exec(subject)?.[1];

const FIRST_DAYS = 90, PAGE_WAIT = 0;
/** Reads one page of a mailbox. The place where it goes on is saved together with the emails, so a break of three days leaves no gap and no copy. */
export async function readMailbox(job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const { mailboxId } = job.input as { mailboxId: string }, port = rt.ports.mailboxes;
  if (!port) throw new Error('there is no connection to mailboxes here');
  const row = await rt.for(tenantId, async (tx) => (await tx.query<Rows['mailbox']>('select * from app.mailbox where id = $1', [mailboxId])).rows[0]);
  if (!row || row.status !== 'on') return { finished: true, result: { why: 'not on' } };
  const box = boxOf(tenantId, row), since = new Date((row.synced_to ? new Date(row.synced_to).getTime() - 86_400_000 : Date.now() - FIRST_DAYS * 86_400_000)).toISOString(), began = new Date().toISOString();
  try {
    if (!row.watch_ends_at || new Date(row.watch_ends_at).getTime() < Date.now() + 86_400_000) {
      const until = await port.watch(box), set = await port.settings(box);
      await rt.for(tenantId, (tx) => tx.query('update app.mailbox set watch_ends_at = $2, time_zone = coalesce($3, time_zone), open_hours = coalesce($4::jsonb, open_hours) where id = $1', [mailboxId, until, set?.timeZone ?? null, set?.openHours ? JSON.stringify(set.openHours) : null]));
    }
    const page = await port.read(box, { cursor: row.cursor, since }), dates = page.more ? { changes: [], cursor: row.meetings_cursor } : await port.meetings(box, { cursor: row.meetings_cursor, since });
    return await rt.for(tenantId, async (tx) => {
      const now = (await tx.query<{ cursor: string | null; status: string }>('select cursor, status from app.mailbox where id = $1 for update', [mailboxId])).rows[0];
      if (!now || now.status !== 'on' || now.cursor !== row.cursor) return { wait: 5 };      // somebody else was here in the meantime
      const kept = await relevant(tx, row, page.letters);
      // One strange email doesn't stop the others. It stands in the list of problems with its reason.
      const problems: unknown[] = [], take = async (name: string, key: string, input: object) => { try { await rt.act(name, { tenantId, actor: system(mailboxId, 'connection'), retryKey: key.slice(0, 200), input }, tx); } catch (e) { if (!(e instanceof Refused)) throw e; if (e.code !== 'rule_broken') problems.push({ key: key.slice(0, 200), why: e.message.slice(0, 300) }); } };
      for (const m of kept) await take('mail.take', `mail-${m.outsideId}`, { mailboxId, outsideId: m.outsideId, headerId: m.headerId, from: bare(m.from), to: m.to.map(bare), cc: m.cc.map(bare), subject: m.subject, words: m.words.slice(0, 100_000), sentAt: m.sentAt, ...(m.inReplyTo ? { inReplyTo: m.inReplyTo } : {}), ...(m.isPrivate ? { isPrivate: true } : {}), ...(m.isAutomatic ? { isAutomatic: true } : {}), ...(nameIn(m.from) ? { fromName: nameIn(m.from)!.slice(0, 200) } : {}) });
      for (const c of dates.changes) if (c.startsAt || (await tx.query('select 1 from app.meeting where outside_id = $1', [c.outsideId])).rows.length) await take('meeting.take', `meeting-${c.outsideId}-${c.status}-${c.startsAt ?? ''}-${c.minutes ?? ''}`, { mailboxId, outsideId: c.outsideId, status: c.status, ...(c.startsAt ? { startsAt: c.startsAt } : {}), ...(c.minutes ? { minutes: c.minutes } : {}), ...(c.subject ? { subject: c.subject } : {}), ...(c.guests ? { guests: c.guests } : {}), ...(c.place ? { place: c.place } : {}) });
      await tx.query('update app.mailbox set cursor = $2, meetings_cursor = $3, looked_at = now(), error = null, synced_to = case when $4 then $5::timestamptz else synced_to end where id = $1', [mailboxId, page.cursor, dates.cursor, !page.more, began]);
      return { did: kept.length, problems, cursor: { page: page.cursor }, ...(page.more ? { wait: PAGE_WAIT } : { finished: true }) };
    });
  } catch (e) {
    if (!(e instanceof SignInNeeded)) throw e;
    await rt.for(tenantId, (tx) => byItself(tx, rt, job.id, async (w) => { await w.set('mailbox', mailboxId, { status: 'needs sign-in', error: 'the key is no longer valid' }); w.tell({ type: 'mailbox', id: mailboxId }, 'mailbox.changed'); }));
    return { finished: true, result: { why: 'needs sign-in' } };
  }
}
/** Only mail with people in the CRM is kept, and nobody else's. A shared inbox is there for strangers too, so it keeps everything. */
export async function relevant(tx: Tx, box: Pick<Rows['mailbox'], 'team_id' | 'address'>, letters: readonly Came[]): Promise<Came[]> {
  if (box.team_id) return [...letters];
  const all = [...new Set(letters.flatMap((m) => [m.from, ...m.to, ...m.cc].map(bare)))], known = await peopleAt(tx, all), own = await colleagues(tx, all), ours = await answersTo(tx, letters);
  return letters.filter((m) => ours.has(m.headerId) || saysNo(m.subject) !== undefined || [m.from, ...m.to, ...m.cc].map(bare).some((a) => known.has(a) && !own.has(a)));
}
/** Emails that we sent ourselves, or that answer one of ours. */
async function answersTo(tx: Tx, letters: readonly Came[]): Promise<Set<string>> {
  const keys = [...new Set(letters.flatMap((m) => [m.headerId, ...(m.inReplyTo ? [m.inReplyTo] : [])]))], have = new Set((await tx.query<{ k: string }>('select header_id as k from app.mail_message where header_id = any ($1::text[])', [keys])).rows.map((r) => r.k));
  return new Set(letters.filter((m) => have.has(m.headerId) || (m.inReplyTo !== null && have.has(m.inReplyTo))).map((m) => m.headerId));
}
