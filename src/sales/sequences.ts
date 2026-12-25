// A row of messages and tasks for one person, with days between them. It stops at the first answer. SPEC.md 6.5.
import { Refused, system, type Ref, type Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import { firstName } from '../core/names.ts';
import type { Event, Job, Part, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { fill } from '../messages/actions.ts';
import { clockAt, mayContact, peopleAt, personBy, zonesOf, type Channel, type Person } from '../messages/consent.ts';
import { homeCountry, takeOut } from '../messages/outbound.ts';
import { isOpen } from '../messages/times.ts';
import type { OpenHours } from '../messages/ports.ts';

export type Run = Rows['sequence_person'];
export type End = 'answered' | 'finished' | 'stopped' | 'bounced' | 'unsubscribed';
/** Ends a run. A message that is planned and hasn't left stays here. */
export async function end(w: Work, r: Pick<Run, 'id' | 'activity_id'>, status: End, why: string): Promise<void> {
  await w.set('sequence_person', r.id, { status, ended_at: await w.now(), next_at: null, why });
  if (r.activity_id && status !== 'finished') await takeOut(w, { activityIds: [r.activity_id] }, `the sequence ended: ${why}`);
}
/** Ends every run of these people. */
export async function endFor(tx: Tx, rt: Runtime, event: string, personIds: readonly string[], status: End, why: string): Promise<void> {
  if (!personIds.length) return;
  const runs = (await tx.query<Run>(`select * from app.sequence_person where status = 'running' and person_id = any ($1::uuid[]) for update`, [personIds])).rows;
  if (runs.length) await byItself(tx, rt, event, async (w) => { for (const r of runs) { await end(w, r, status, why); w.tell({ type: 'sequence_person', id: r.id }, 'sequence.stopped'); } });
}
/** The same person can stand in the CRM twice, as a lead and as a contact. An answer counts for both. */
export async function alsoKnownAs(tx: Tx, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const at = (await tx.query<{ a: string }>(`select email as a from app.contact where id = any ($1::uuid[]) and email is not null union select phone from app.contact where id = any ($1::uuid[]) and phone is not null union select email from app.lead where id = any ($1::uuid[]) and email is not null union select phone from app.lead where id = any ($1::uuid[]) and phone is not null`, [ids])).rows.map((r) => r.a);
  return [...new Set([...ids, ...[...(await peopleAt(tx, at)).values()].flat().map((p) => p.id)])];
}
const linked = async (tx: Tx, activityId: string) => (await tx.query<{ id: string }>(`select record_id as id from app.activity_link where activity_id = $1 and record_type in ('lead', 'contact')`, [activityId])).rows.map((r) => r.id);
/** Something happened that means a person should take over. The run ends within seconds, and before the next message. */
export async function hearAnswer(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const id = e.record?.id;
  if (!id) return;
  const one = async (sql: string) => (await tx.query<Record<string, string | null>>(sql, [id])).rows[0], stop = async (ids: readonly (string | null | undefined)[], status: End, why: string) => endFor(tx, rt, e.run, await alsoKnownAs(tx, ids.filter((x): x is string => Boolean(x))), status, why);
  if (e.topic === 'mail.received') return stop(await linked(tx, id), 'answered', 'they wrote an email');
  if (e.topic === 'call.received') return stop(await linked(tx, id), 'answered', 'they called');
  if (e.topic === 'meeting.booked') { const ids = await linked(tx, id), g = (await tx.query<{ id: string }>('select contact_id as id from app.meeting_guest where activity_id = $1 and contact_id is not null', [id])).rows.map((r) => r.id); return stop([...ids, ...g], 'answered', 'a meeting was booked'); }
  if (e.topic === 'chat.received') { const c = await one('select contact_id, visitor from app.chat where id = $1'); return stop([c?.contact_id, ...(c?.visitor ? [...(await peopleAt(tx, [c.visitor])).values()].flat().map((p) => p.id) : [])], 'answered', 'they wrote a message'); }
  if (e.topic === 'case.created') { const c = await one('select contact_id from app.support_case where id = $1'); return stop([c?.contact_id], 'stopped', 'they asked for help'); }
  if (e.topic === 'deal.created') return stop((await tx.query<{ id: string }>('select x.contact_id as id from app.deal d join app.account_contact x on x.account_id = d.account_id where d.id = $1', [id])).rows.map((r) => r.id), 'stopped', 'there is a deal with their company now');
  if (e.topic === 'consent.changed') { const c = (await tx.query<{ person_id: string; given: boolean; purpose: string }>('select person_id, given, purpose from app.consent where id = $1', [id])).rows[0]; if (c && !c.given && c.purpose === 'sales') return stop([c.person_id], 'unsubscribed', 'they said no'); return; }
  if (e.topic === 'mail.reported') { const o = e.record!.type === 'outbound' ? await one('select person_id, address, status from app.outbound where id = $1') : undefined; if (o) return stop([o.person_id, ...[...(await peopleAt(tx, [o.address!])).values()].flat().map((p) => p.id)], o.status === 'bounced' ? 'bounced' : 'unsubscribed', o.status === 'bounced' ? 'the address doesn\'t work' : 'they reported the email or said no'); }
}

/** The next moment in the sending hours of the sequence, seen from where the reader is. Null means now. */
export function readersHour(hours: OpenHours, country: string | null, home: string | null, now: Date): Date | null {
  const all = zonesOf(country).length ? zonesOf(country) : zonesOf(home).length ? zonesOf(home) : ['UTC'];
  const fits = (at: Date, zones: readonly string[]) => zones.every((z) => isOpen(hours, z, at, new Date(at.getTime() + 60_000)));
  // A country so wide that its working hours never meet: then the middle of it decides.
  for (const zones of [all, [all[Math.floor(all.length / 2)]!]]) {
    if (fits(now, zones)) return null;
    for (let at = new Date(Math.ceil(now.getTime() / 900_000) * 900_000), i = 0; i < 4 * 24 * 8; i += 1, at = new Date(at.getTime() + 900_000)) if (fits(at, zones)) return at;
  }
  return new Date(now.getTime() + 86_400_000);
}
const channelOf = (kind: string): Channel | null => (kind === 'email' ? 'email' : kind === 'message' ? 'sms' : null);

/** Puts people into a sequence, a hundred at a time. Whoever can't be written to is named with the reason, and never gets anything. */
export async function startPeople(tx: Tx, job: Job, rt: Runtime): Promise<Part> {
  const { sequenceId, people, senderId } = job.input as { sequenceId: string; people: Ref[]; senderId: string }, at = (job.cursor as { at?: number }).at ?? 0, now = people.slice(at, at + 100), problems: unknown[] = [];
  const s = (await tx.query<Rows['sequence']>('select * from app.sequence where id = $1 for share', [sequenceId])).rows[0];
  if (!s?.is_on) return { finished: true, problems: [{ why: 'the sequence was switched off' }] };
  const steps = (await tx.query<Rows['sequence_step']>('select * from app.sequence_step where sequence_id = $1 and version_no = $2 order by n', [s.id, s.version_no])).rows, home = await homeCountry(tx), channels = [...new Set(steps.map((x) => channelOf(x.kind)).filter((x): x is Channel => x !== null))];
  const { rows: [t] } = await tx.query<{ now: string }>('select now() as now'), clock = new Date(t!.now); let did = 0;
  await byItself(tx, rt, job.actionRun ?? job.id, async (w) => {
    // The rows of the people are held, so two sequences that start at the same time can't both take somebody.
    for (const type of ['lead', 'contact']) await tx.query(`select 1 from app."${type}" where id = any ($1::uuid[]) order by id for update`, [now.filter((p) => p.type === type).map((p) => p.id)]);
    for (const p of now) {
      const no = (why: string) => problems.push({ record: p.id, why }), who = await personBy(tx, p.id);
      if (!who) { no('this person isn\'t there any more'); continue; }
      const same = await alsoKnownAs(tx, [p.id]);
      if ((await tx.query(`select 1 from app.sequence_person where status = 'running' and person_id = any ($1::uuid[])`, [same])).rows.length) { no('is in a sequence already'); continue; }
      const why = await whyNot(tx, who, channels);
      if (why) { no(why); continue; }
      const start = new Date(clock.getTime() + steps[0]!.wait_days * 86_400_000), at = channelOf(steps[0]!.kind) ? readersHour(s.send_hours as OpenHours, who.country, home, start) ?? start : start;
      await w.add('sequence_person', { sequence_id: s.id, version_no: s.version_no, person_type: who.type, person_id: who.id, sender_id: senderId, next_at: at }); did += 1;
    }
  });
  return { did, problems, cursor: { at: at + 100 }, ...(at + 100 >= people.length ? { finished: true } : {}) };
}
async function whyNot(tx: Tx, p: Person, channels: readonly Channel[]): Promise<string | null> {
  for (const channel of channels) {
    const address = channel === 'email' ? p.email : p.phone;
    if (!address) return `has no ${channel === 'email' ? 'email address' : 'phone number'}`;
    const same = ((await peopleAt(tx, [address])).get(address) ?? []).filter((x) => x.id !== p.id), a = await mayContact(tx, { channel, purpose: 'sales', address, people: [p, ...same] });
    if (!a.may) return a.why;
  }
  return null;
}

/** Does every step whose time has come. Each one runs as the sender, with the rights of the sender. */
export async function doSteps(tx: Tx, rt: Runtime): Promise<void> {
  const { rows: [head] } = await tx.query<{ id: string; now: string; status: string }>('select app.tenant() as id, now() as now, status from app.tenant');
  if (head!.status !== 'active') return;
  const now = new Date(head!.now), home = await homeCountry(tx), full = new Set<string>();
  for (const r of (await tx.query<Run & { hours: OpenHours; most: number; on: boolean; zone: string }>(`select p.*, s.send_hours as hours, s.most_a_day as most, s.is_on as "on", coalesce((select m.time_zone from app.mailbox m where m.user_id = p.sender_id order by m.id limit 1), 'UTC') as zone
      from app.sequence_person p join app.sequence s on s.id = p.sequence_id where p.status = 'running' and p.next_at <= now() order by p.next_at, p.id limit 200 for update of p skip locked`)).rows) {
    const step = (await tx.query<Rows['sequence_step']>('select * from app.sequence_step where sequence_id = $1 and version_no = $2 and n = $3', [r.sequence_id, r.version_no, r.next_step])).rows[0], who = await personBy(tx, r.person_id);
    const later = (at: Date) => tx.query('update app.sequence_person set next_at = $2 where id = $1', [r.id, at.toISOString()]);
    const close = (status: End, why: string) => byItself(tx, rt, 'duty', async (w) => { await end(w, r, status, why); w.tell({ type: 'sequence_person', id: r.id }, status === 'finished' ? 'sequence.finished' : 'sequence.stopped'); });
    if (!who) { await close('stopped', 'this person isn\'t in the CRM any more'); continue; }
    // The message before this one decides first: one that never left is no reason for the next one.
    const last = r.activity_id ? (await tx.query<{ status: string; why: string | null }>('select status, blocked_why as why from app.outbound where activity_id = $1 order by id limit 1', [r.activity_id])).rows[0] : undefined;
    if (last?.status === 'bounced') { await close('bounced', 'the address doesn\'t work'); continue; }
    if (last?.status === 'blocked' || last?.status === 'taken back') { await close('stopped', last.why ?? 'the last message was held back'); continue; }
    if (last && ['waiting', 'handed over', 'not sure'].includes(last.status)) { await later(new Date(now.getTime() + 3_600_000)); continue; }
    if (!step) { await close('finished', 'all steps are done'); continue; }
    if (await answered(tx, r)) { await close('answered', 'they answered'); continue; }
    const channel = channelOf(step.kind);
    if (channel) {
      const good = readersHour(r.hours, who.country, home, now);
      if (good) { await later(good); continue; }
      if (full.has(r.sequence_id) || (await tx.query<{ n: number }>(`select count(*)::int as n from app.sequence_person where sequence_id = $1 and (last_sent_at at time zone $2)::date = (now() at time zone $2)::date`, [r.sequence_id, r.zone])).rows[0]!.n >= r.most) {
        full.add(r.sequence_id); const next = new Date(now.getTime() + (1440 - clockAt(r.zone, now).minutes) * 60_000); await later(readersHour(r.hours, who.country, home, next) ?? next); continue;
      }
    }
    try {
      const activity = await oneStep(tx, rt, head!.id, r, step, who), after = (await tx.query<{ wait_days: number; kind: string }>('select wait_days, kind from app.sequence_step where sequence_id = $1 and version_no = $2 and n = $3', [r.sequence_id, r.version_no, r.next_step + 1])).rows[0];
      const day = new Date(now.getTime() + (after?.wait_days ?? 1) * 86_400_000), next = after && channelOf(after.kind) ? readersHour(r.hours, who.country, home, day) ?? day : day;
      await tx.query('update app.sequence_person set next_step = next_step + 1, next_at = $2, activity_id = coalesce($3, activity_id), last_sent_at = case when $4 then now() else last_sent_at end where id = $1', [r.id, next.toISOString(), channel ? activity : null, channel !== null]);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      await close(e.code === 'no_consent' ? 'unsubscribed' : 'stopped', e.message);                // the sender reads the reason on the record
    }
  }
}
/** Did they do anything since it began? The mailbox may have been slower than the clock. */
async function answered(tx: Tx, r: Run): Promise<boolean> {
  return (await tx.query(`select 1 from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type in ('lead', 'contact') and l.record_id = any ($1::uuid[]) and a.from_outside and a.created_at > $2 limit 1`, [await alsoKnownAs(tx, [r.person_id]), r.started_at])).rows.length > 0;
}
async function oneStep(tx: Tx, rt: Runtime, tenantId: string, r: Run, step: Rows['sequence_step'], who: Person): Promise<string> {
  const actor = system(r.id, 'sequence', r.sender_id), key = `sequence-${r.id}-${r.next_step}`, record: Ref = { type: who.type, id: who.id };
  const t = step.template_id ? (await tx.query<Rows['template']>('select * from app.template where id = $1', [step.template_id])).rows[0] : undefined, me = (await tx.query<{ name: string }>('select name from app.app_user where id = $1', [r.sender_id])).rows[0], company = (await tx.query<{ n: string | null }>(`select settings ->> 'name' as n from app.tenant`)).rows[0]?.n;
  const account = who.type === 'lead' ? (await tx.query<{ n: string | null }>('select company as n from app.lead where id = $1', [who.id])).rows[0]?.n : (await tx.query<{ n: string }>('select a.name as n from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = $1 order by x.account_id limit 1', [who.id])).rows[0]?.n;
  const places = { 'contact.name': who.name, 'contact.first_name': firstName(who.name), 'user.name': me?.name, 'company.name': company, 'account.name': account }, words = fill(t?.body ?? step.words ?? '', places), done = async (name: string, input: object, k: string) => rt.act(name, { tenantId, actor, input, retryKey: `${key}-${k}` }, tx);
  if (step.kind === 'email') {
    const d = await done('mail.draft', { to: [who.email!], subject: fill(t!.subject ?? '', places), body: words, records: [record], ...(r.activity_id && (await tx.query('select 1 from app.mail_message where activity_id = $1', [r.activity_id])).rows.length ? { replyToId: r.activity_id } : {}) }, 'draft'), id = refOf(d);
    await done('mail.send', { draftId: id, purpose: 'sales' }, 'send'); return id;
  }
  if (step.kind === 'message') return refOf(await done('sms.send', { personId: who.id, body: words, purpose: 'sales' }, 'send'));
  return refOf(await done('task.create', { subject: step.kind === 'call' ? `Call ${who.name}${words ? `: ${words}` : ''}`.slice(0, 1000) : words.slice(0, 1000), ownerId: r.sender_id, records: [record] }, 'task'));
}
function refOf(o: { status: string; record?: Ref | undefined }): string { if (!o.record) throw new Refused('this step waits for a yes that nobody can give here', 'on_hold'); return o.record.id; }
