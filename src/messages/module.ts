// Mail, calendar, chat and phone, and the rules about who may be contacted. SPEC.md 6.4.
import type { Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import { drop, queue } from '../core/jobs.ts';
import type { Module, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { assignThread, checkConsent, connectMailbox, disconnectMailbox, draftMail, fileMail, getCountryRule, recordConsent, saveTemplate, sendMail, takeMail, takeReport, writeNo } from './actions.ts';
import { bookMeeting, cancelMeeting, findTimes, handOver, moveMeeting, placeCall, replyChat, saveNotes, savePage, sendText, takeCall, takeChat, takeMeeting } from './actions-talk.ts';
import { peopleAt, personBy } from './consent.ts';
import { readMailbox } from './mail.ts';
import { boxOf, deliver, lineOf, takeOut } from './outbound.ts';

/** The browser comes back from the provider with a key, and an adapter has put it into the vault. From now on the mailbox is read. */
export const signedIn = (rt: Runtime, tenantId: string, mailboxId: string): Promise<void> => rt.for(tenantId, (tx) => byItself(tx, rt, mailboxId, async (w) => { await w.set('mailbox', mailboxId, { status: 'on', error: null, watch_ends_at: null }); w.tell({ type: 'mailbox', id: mailboxId }, 'mailbox.changed'); }));
const readSoon = async (tx: Tx, id: string): Promise<void> => { if (!(await tx.query(`select 1 from app.job where kind = 'mailbox.read' and record_id = $1 and state in ('waiting', 'running')`, [id])).rows.length) await queue(tx, 'mailbox.read', { mailboxId: id }, { record: { type: 'mailbox', id } }); };
/** A provider told us that something is new in this mailbox. */
export const poke = (rt: Runtime, tenantId: string, mailboxId: string): Promise<void> => rt.for(tenantId, (tx) => readSoon(tx, mailboxId));
async function endMailboxes(tx: Tx, where: string, params: unknown[], run: string, rt: Runtime): Promise<void> {
  const ids = (await tx.query<{ id: string }>(`select id from app.mailbox where status <> 'off' and ${where} for update`, params)).rows.map((r) => r.id);
  if (ids.length) await byItself(tx, rt, run, async (w) => { for (const id of ids) { await w.set('mailbox', id, { status: 'off', watch_ends_at: null }); w.tell({ type: 'mailbox', id }, 'mailbox.changed'); } });
}
const run36 = (run: string) => (/^[0-9a-f-]{36}$/.test(run) ? run : null);

export const messages: Module = {
  id: 'messages', topics: ['chat.copied', 'chat.ended', 'sms.planned', 'call.planned', 'mail.planned', 'mail.copied', 'mail.blocked', 'mail.unsure'],
  actions: [draftMail, sendMail, fileMail, assignThread, recordConsent, connectMailbox, disconnectMailbox, saveTemplate, takeMail, takeReport, bookMeeting, moveMeeting, cancelMeeting, savePage, takeMeeting, takeChat, replyChat, handOver, sendText, placeCall, takeCall, saveNotes],
  questions: [checkConsent, getCountryRule, findTimes],
  listeners: [
    { name: 'messages: a no takes the person out of everything planned', module: 'messages', on: ['consent.changed', 'mail.reported'], within: 5, async run(tx, e, rt) {
      const id = e.record?.id;
      if (!id) return;
      const c = e.record!.type === 'consent' ? (await tx.query<{ person_id: string; given: boolean }>('select person_id, given from app.consent where id = $1', [id])).rows[0] : undefined, o = e.record!.type === 'outbound' ? (await tx.query<{ address: string; person_id: string | null }>('select address, person_id from app.outbound where id = $1', [id])).rows[0] : undefined;
      if ((c?.given) || (!c && !o)) return;
      const p = await personBy(tx, c?.person_id ?? o!.person_id ?? '00000000-0000-0000-0000-000000000000'), addresses = [...new Set([o?.address, p?.email, p?.phone].filter((x): x is string => Boolean(x)))], same = [...(await peopleAt(tx, addresses)).values()].flat().map((x) => x.id);
      // Only what the last look would stop too. A no to news leaves the answer to a question alone.
      await byItself(tx, rt, e.run, async (w) => { for (const purpose of ['sales', 'news'] as const) for (const r of await w.rows<{ id: string; activity_id: string | null }>(`select id, activity_id from app.outbound o where status = 'waiting' and purpose = $3 and (person_id = any ($1::uuid[]) or address = any ($2::text[]))
          and ($4::text is null or exists (select 1 from app.consent c where c.person_id = any ($1::uuid[]) and c.channel = o.channel and c.purpose = o.purpose and not c.given)) for update`, [same, addresses, purpose, c ? 'consent' : null])) { await w.set('outbound', r.id, { status: 'blocked', blocked_why: 'this person said no after it was planned' }); if (r.activity_id) w.tell({ type: 'activity', id: r.activity_id }, 'mail.blocked'); } });
    } },
    { name: 'messages: begin or end reading a mailbox', module: 'messages', on: ['mailbox.changed'], within: 60, async run(tx, e) {
      const m = e.record && (await tx.query<Rows['mailbox']>('select * from app.mailbox where id = $1', [e.record.id])).rows[0];
      if (!m) return;
      if (m.status === 'on' && m.kind !== 'forwarding') await readSoon(tx, m.id);
      if (m.status === 'off') { await drop(tx, 'mailbox.read', { type: 'mailbox', id: m.id }); if (m.secret_name) await queue(tx, 'mailbox.close', { mailboxId: m.id }, { record: { type: 'mailbox', id: m.id }, run: run36(e.run) }); }
    } },
    { name: 'messages: somebody left', module: 'messages', on: ['user.deactivated'], within: 60, async run(tx, e, rt) {
      if (!e.record) return;
      const to = (await tx.query<{ id: string }>(`select m.id from app.app_user u join app.app_user m on m.id = u.manager_id and m.status = 'active' where u.id = $1`, [e.record.id])).rows[0]?.id ?? null;
      await endMailboxes(tx, 'user_id = $1', [e.record.id], e.run, rt);
      await byItself(tx, rt, e.run, async (w) => {
        for (const t of await w.rows<{ id: string }>('select id from app.mail_thread where owner_id = $1 for update', [e.record!.id])) { await w.set('mail_thread', t.id, { owner_id: to }); w.tell({ type: 'mail_thread', id: t.id }, 'thread.assigned'); }
        for (const c of await w.rows<{ id: string }>(`select id from app.chat where owner_id = $1 and status <> 'ended' for update`, [e.record!.id])) { await w.set('chat', c.id, { owner_id: to, status: to ? 'with a person' : 'open' }); w.tell({ type: 'chat', id: c.id }, 'chat.handed_over'); }
        for (const p of await w.rows<{ id: string }>('select id from app.meeting_page where user_id = $1 and is_on for update', [e.record!.id])) await w.set('meeting_page', p.id, { is_on: false });
      });
    } },
    { name: 'messages: forget a person', module: 'messages', on: ['person.forgotten'], within: 60, async run(tx, e, rt) {
      if (!e.record) return;
      const id = e.record.id, addresses = (await tx.query<{ a: string; channel: 'email' | 'sms' }>(`select distinct address as a, case when channel = 'email' then 'email' else 'sms' end as channel from app.outbound where person_id = $1`, [id])).rows;
      await byItself(tx, rt, e.run, async (w) => { await takeOut(w, { personIds: [id] }, 'this person was deleted'); for (const x of addresses) await writeNo(w, x.channel, x.a, 'asked'); });
      // The texts go, and the bare fact that there was an email stays for the other people on it.
      await tx.query(`update app.activity a set subject = null, body = null where a.kind in ('email', 'message', 'call') and exists (select 1 from app.activity_link l where l.activity_id = a.id and l.record_id = $1)`, [id]);
      await tx.query(`update app.mail_message m set from_address = case when m.from_address = any ($2::text[]) then 'deleted' else m.from_address end, to_addresses = array(select case when x = any ($2::text[]) then 'deleted' else x end from unnest(m.to_addresses) x), cc_addresses = array(select case when x = any ($2::text[]) then 'deleted' else x end from unnest(m.cc_addresses) x)
        where exists (select 1 from app.activity_link l where l.activity_id = m.activity_id and l.record_id = $1)`, [id, addresses.map((x) => x.a)]);
      await tx.query(`update app.chat_message m set body = '(deleted)', file_id = null from app.chat c where c.id = m.chat_id and c.contact_id = $1`, [id]);
      await tx.query(`update app.chat set visitor = case when contact_id is null then 'deleted' end, summary = null where contact_id = $1`, [id]);
      await tx.query(`update app.outbound set address = 'deleted' where person_id = $1`, [id]);
      await tx.query(`update app.meeting_guest set address = 'deleted ' || left(md5(address), 8), contact_id = null where contact_id = $1`, [id]);
      await tx.query(`update app.phone_call p set from_number = case when direction = 'in' then 'deleted' else from_number end, to_number = case when direction = 'out' then 'deleted' else to_number end where exists (select 1 from app.activity_link l where l.activity_id = p.activity_id and l.record_id = $1)`, [id]);
    } },
    { name: 'messages: the end of a customer', module: 'messages', on: ['tenant.closing'], within: 60, run: (tx, e, rt) => endMailboxes(tx, 'true', [], e.run, rt) },
    { name: 'messages: show a new template to WhatsApp', module: 'messages', on: ['template.changed'], within: 60, async run(tx, e) {
      if (e.record && (await tx.query(`select 1 from app.template where id = $1 and channel = 'whatsapp' and status = 'draft' and deleted_at is null`, [e.record.id])).rows.length) await queue(tx, 'template.submit', { templateId: e.record.id }, { record: { type: 'template', id: e.record.id } });
    } },
  ],
  jobs: [
    { kind: 'message.deliver', module: 'messages', outside: deliver },
    { kind: 'mailbox.read', module: 'messages', outside: readMailbox },
    { kind: 'mailbox.close', module: 'messages', async outside(job, rt, tenantId) {
      const m = await rt.for(tenantId, async (tx) => (await tx.query<Rows['mailbox']>('select * from app.mailbox where id = $1', [(job.input as { mailboxId: string }).mailboxId])).rows[0]);
      if (m && m.status === 'off' && rt.ports.mailboxes) await rt.ports.mailboxes.close(boxOf(tenantId, m));
      return { finished: true };
    } },
    { kind: 'template.submit', module: 'messages', async outside(job, rt, tenantId) {
      const id = (job.input as { templateId: string }).templateId, found = await rt.for(tenantId, async (tx) => ({ t: (await tx.query<Rows['template']>('select * from app.template where id = $1', [id])).rows[0], line: (await tx.query<Rows['channel_account']>(`select * from app.channel_account where channel = 'whatsapp' and is_on order by id limit 1`)).rows[0] }));
      if (!found.t || found.t.status !== 'draft' || !found.line || !rt.ports.texts?.submit) return { finished: true, result: { why: 'no WhatsApp number is connected' } };
      const r = await rt.ports.texts.submit(lineOf(tenantId, found.line), { name: found.t.name, language: found.t.language, body: found.t.body });
      await rt.for(tenantId, (tx) => tx.query(`update app.template set outside_id = $2, status = case when $3 then 'live' else status end where id = $1 and status = 'draft'`, [id, r.outsideId, r.approved]));
      // WhatsApp takes from minutes to a day to look at it.
      return r.approved ? { finished: true } : { wait: 3600 };
    } },
  ],
  duties: [
    // Providers tell us about changes, and this catches what got lost on the way.
    { name: 'messages: look into every mailbox', module: 'messages', every: 300, async run(tx) { for (const m of (await tx.query<{ id: string }>(`select id from app.mailbox where status = 'on' and kind <> 'forwarding' and (looked_at is null or looked_at < now() - interval '5 minutes')`)).rows) await readSoon(tx, m.id); } },
    { name: 'messages: end quiet chats', module: 'messages', every: 3600, run: (tx, rt) => byItself(tx, rt, 'duty', async (w) => {
      for (const c of await w.rows<{ id: string }>(`select c.id from app.chat c where c.status <> 'ended' and coalesce((select max(m.at) from app.chat_message m where m.chat_id = c.id), c.opened_at) < now() - interval '3 days' limit 500 for update skip locked`)) { await w.set('chat', c.id, { status: 'ended', ended_at: await w.now() }); w.tell({ type: 'chat', id: c.id }, 'chat.ended'); }
    }) },
    { name: 'messages: mark meetings that took place', module: 'messages', every: 900, run: (tx) => tx.query(`with x as (update app.meeting set status = 'held' where status in ('planned', 'moved') and ends_at < now() returning activity_id) update app.activity a set done_at = now() from x where a.id = x.activity_id and a.done_at is null`) },
  ],
};
