// Meetings, chats, text messages and calls.
import { broken, notFound, Refused, wrong, type Ref, type Touched, type Tx } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import { firstName } from '../core/names.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { addressesOf, companyName, fill, placesIn, purposeFor, writeNo } from './actions.ts';
import { countryRule, mayContact, peopleAt, personBy, purposeOf, type Person } from './consent.ts';
import { bare, placesFor, putExactly, putOn } from './mail.ts';
import { boxOf, colleagues, mailboxOf, plan, startDelivery } from './outbound.ts';
import type { Box, OpenHours, Span } from './ports.ts';
import { freeTimes, guestSide, holdTime, Hours, meetingsOf, soundHours, spanOf, WORKDAYS, type Side } from './times.ts';

interface Asked { host: Side; guests: Side[]; boxes: Box[]; now: string }
export const findTimes = question('meeting.find_times', {
  description: 'Finds free times for a meeting between two days, for the person who asks and all guests. guests takes email addresses or the numbers of people. fitsAll is true when the time also lies in the working hours of everybody, seen from their own country. Offer three of them, each with both time zones.',
  touches: () => [],
  milliseconds: 10_000,
  async fetch(i, actor, around, tenantId) {
    const from = new Date(`${i.from}T00:00:00Z`), to = new Date(new Date(`${i.to}T00:00:00Z`).getTime() + 86_400_000);
    if (to <= from) throw wrong('to', 'lies before the first day');
    if (to.getTime() - from.getTime() > 62 * 86_400_000) throw wrong('to', 'at most two months at once');
    const plan = await around.look!(async (tx): Promise<Asked> => {
      const sideOf = async (userId: string): Promise<{ side: Side; box: Box | undefined }> => { const m = await mailboxOf(tx, userId); return { side: { hours: (m?.open_hours as OpenHours | undefined) ?? WORKDAYS, zones: [m?.time_zone ?? 'UTC'], busy: await meetingsOf(tx, userId, from, to) }, box: m && m.kind !== 'forwarding' && m.user_id === userId ? boxOf(tenantId, m) : undefined }; };
      const me = await sideOf(actor.userId), guests: Side[] = [], boxes: Box[] = me.box ? [me.box] : [];
      for (const g of i.guests) {
        const u = (await tx.query<{ id: string }>(`select id from app.app_user where status = 'active' and (id::text = $1 or email = $1)`, [bare(g)])).rows[0];
        if (u) { if (u.id === actor.userId) continue; const s = await sideOf(u.id); guests.push(s.side); if (s.box) boxes.push(s.box); continue; }
        if (/^[0-9a-f-]{36}$/.test(g)) { const no = await around.permissions.mayDo(tx, actor.userId, 'meeting.find_times', [{ type: 'person', id: g, need: 'read' }], actor); if (no) throw no instanceof Refused ? no : new Refused(no); }
        const p = /^[0-9a-f-]{36}$/.test(g) ? await personBy(tx, g) : (await peopleAt(tx, [bare(g)])).get(bare(g))?.[0], side = guestSide(p?.country ?? null); if (side) guests.push(side);
      }
      return { host: me.side, guests, boxes, now: (await tx.query<{ n: string }>('select now() as n')).rows[0]!.n };
    });
    // What only the calendars know: holidays, doctors and everything that isn't in the CRM.
    const busy: Span[] = []; for (const b of plan.boxes) if (around.ports?.mailboxes) busy.push(...await around.ports.mailboxes.busy(b, { from: from.toISOString(), to: to.toISOString() }));
    return { times: freeTimes({ ...plan.host, busy: [...plan.host.busy, ...busy] }, plan.guests, { minutes: i.minutes, from, to, now: new Date(plan.now), most: 10 }) };
  },
  async answer(_tx, i, _actor, _around, fetched) { if (i.minutes < 5 || i.minutes > 480) throw wrong('minutes', 'between 5 and 480'); return fetched as { times: { startsAt: string; minutes: number; fitsAll: boolean }[] }; },
});

const zoneOf = async (tx: Tx, userId: string | null): Promise<string> => (await mailboxOf(tx, userId))?.time_zone ?? 'UTC';
/** Tells every guest from outside, when a calendar is there to do it. */
async function tellGuests(w: Work, activityId: string, change: 'booked' | 'moved' | 'cancelled', note: string | null = null): Promise<void> {
  const guests = await w.rows<{ address: string; user_id: string | null }>('select address, user_id from app.meeting_guest where activity_id = $1 order by address', [activityId]), a = await w.look('activity', activityId);
  if (!guests.length) return;
  if (!(await mailboxOf(w.tx, a?.owner_id ?? w.by))) throw broken('an invitation goes out from your calendar. Connect your mailbox first with mailbox.connect');
  const inside = await colleagues(w.tx, guests.map((g) => g.address)), people = [...(await peopleAt(w.tx, guests.map((g) => g.address).filter((x) => !inside.has(x)))).values()].flat();
  // A person invites somebody after they have talked. An agent has to show that they did. Whoever was invited before may hear that it moves.
  const agreed = change !== 'booked' || w.actor.via === 'public' || w.actor.kind === 'person', purpose = agreed ? 'service' as const : await purposeFor(w, people);
  const ids = await plan(w, { channel: 'email', purpose, to: guests.map((g) => g.address), activityId, answers: () => w.actor.via === 'public' });
  await startDelivery(w, { what: 'invitation', ids, activityId, change, note });
}
export const bookMeeting = action('meeting.book', {
  description: 'Books a meeting and invites the guests by email from the calendar of the person. Find a free time first with meeting.find_times. guests takes email addresses or the numbers of people. A time that is taken by another meeting of the person is refused.',
  touches: (i): Touched[] => (i.records ?? []).map((r) => ({ ...r, need: 'read' as const })),
  async run(w, i) {
    if (i.minutes < 5 || i.minutes > 1440) throw wrong('minutes', 'between 5 minutes and a day');
    const from = new Date(i.startsAt), to = new Date(from.getTime() + i.minutes * 60_000), guests = i.guests.length ? await addressesOf(w, 'guests', i.guests) : [];
    if (from < await w.now()) throw wrong('startsAt', 'lies in the past. Write a meeting that took place down with activity.log');
    if (!w.by) throw broken('a meeting needs a person who invites');
    await holdTime(w.tx, w.by, from, to);
    const id = await w.add('activity', { kind: 'meeting', subject: i.subject.trim(), happened_at: from.toISOString(), due_at: from.toISOString(), owner_id: w.by });
    await w.add('meeting', { activity_id: id, starts_at: from.toISOString(), ends_at: to.toISOString(), time_zone: await zoneOf(w.tx, w.by), place: i.place?.trim() ?? null });
    const known = await peopleAt(w.tx, guests), mates = new Map((await w.rows<{ id: string; email: string }>('select id, email from app.app_user where email = any ($1::text[])', [guests])).map((u) => [u.email, u.id]));
    for (const g of guests) if (mates.get(g) !== w.by) await w.add('meeting_guest', { activity_id: id, address: g, user_id: mates.get(g) ?? null, contact_id: mates.has(g) ? null : known.get(g)?.find((p) => p.type === 'contact')?.id ?? null });
    await putOn(w, id, [...(i.records ?? []), ...await placesFor(w.tx, guests.filter((g) => !mates.has(g)))]);
    await tellGuests(w, id, 'booked');
    return { type: 'activity', id };
  },
  differences: (i, s) => (s.subject === i.subject.trim() && new Date(String(s.happened_at)).getTime() === new Date(i.startsAt).getTime() ? [] : ['subject or time']),
});
async function meetingAt(w: Work, activityId: string): Promise<Rows['meeting']> {
  const m = await w.look('meeting', activityId);
  if (!m) throw notFound('meeting');
  if (m.status === 'cancelled') throw broken('this meeting was cancelled');
  if (new Date(m.ends_at) < await w.now()) throw broken('this meeting is over');
  return m;
}
export const moveMeeting = action('meeting.move', {
  description: 'Moves a meeting to another time. It keeps its length, and all guests get the new time from the calendar.',
  async run(w, i) {
    const m = await meetingAt(w, i.activityId), a = await w.take('activity', i.activityId), from = new Date(i.startsAt), to = new Date(from.getTime() + spanOf(m) * 60_000);
    if (from < await w.now()) throw wrong('startsAt', 'lies in the past');
    if (from.getTime() === new Date(m.starts_at).getTime()) throw broken('the meeting is at this time already');
    if (a.owner_id) await holdTime(w.tx, a.owner_id, from, to, i.activityId);
    await w.set('meeting', i.activityId, { starts_at: from.toISOString(), ends_at: to.toISOString(), status: 'moved' });
    await w.set('activity', i.activityId, { happened_at: from.toISOString(), due_at: from.toISOString() });
    await tellGuests(w, i.activityId, 'moved');
    return { type: 'activity', id: i.activityId };
  },
  differences: (i, s) => (new Date(String(s.happened_at)).getTime() === new Date(i.startsAt).getTime() ? [] : ['time']),
});
export const cancelMeeting = action('meeting.cancel', {
  description: 'Cancels a meeting and tells all guests, with a note if there is one. The meeting stays on the timeline as cancelled.',
  async run(w, i) {
    await meetingAt(w, i.activityId); await w.take('activity', i.activityId);
    await w.set('meeting', i.activityId, { status: 'cancelled' });
    await w.set('activity', i.activityId, { done_at: await w.now(), ...(i.note ? { body: i.note } : {}) });
    await tellGuests(w, i.activityId, 'cancelled', i.note ?? null);
    return { type: 'activity', id: i.activityId };
  },
  differences: (_i, s) => (s.done_at ? [] : ['status']),
});
export const savePage = action('meeting_page.save', {
  shapes: { openHours: Hours },
  description: 'Sets up the page where others book a time with the person who saves it. openHours looks like {"mon": [["09:00", "12:00"]]}, in the time zone of the person. slug is the end of its address. Two bookings for one time are impossible.',
  async run(w, i) {
    if (!w.by) throw broken('a page belongs to a person');
    const slug = i.slug.trim().toLowerCase(), values = { minutes: i.minutes, open_hours: soundHours(i.openHours) as never, days_ahead: i.daysAhead ?? 30, is_on: true };
    if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(slug)) throw wrong('slug', 'takes small letters, digits and hyphens, such as eva-berg');
    if (i.minutes < 5 || i.minutes > 480) throw wrong('minutes', 'between 5 and 480');
    if (values.days_ahead < 1 || values.days_ahead > 365) throw wrong('daysAhead', 'between 1 and 365');
    const old = await w.row<{ id: string; user_id: string }>('select id, user_id from app.meeting_page where slug = $1 for update', [slug]);
    if (old && old.user_id !== w.by) throw broken('somebody else uses this address already');
    if (old) { await w.set('meeting_page', old.id, values); return { type: 'meeting_page', id: old.id }; }
    return { type: 'meeting_page', id: await w.add('meeting_page', { user_id: w.by, slug, ...values }) };
  },
  differences: (i, s) => (s.minutes === i.minutes ? [] : ['minutes']),
});
export const takeMeeting = action('meeting.take', {
  description: 'Saves a change that somebody made in the calendar itself: a new time, a cancellation, or a new meeting with people from the CRM. When the calendar and the CRM differ, the calendar decides. Only the connection to the calendar calls this.',
  touches: () => [],
  async run(w, i) {
    const box = await w.take('mailbox', i.mailboxId), m = await w.row<Rows['meeting']>('select * from app.meeting where outside_id = $1 for update', [i.outsideId]), off = /cancel/i.test(i.status);
    if (m) {
      const from = i.startsAt ? new Date(i.startsAt) : new Date(m.starts_at), length = i.minutes ?? spanOf(m), to = new Date(from.getTime() + length * 60_000), moved = from.getTime() !== new Date(m.starts_at).getTime() || to.getTime() !== new Date(m.ends_at).getTime();
      if (off) { await w.set('meeting', m.activity_id, { status: 'cancelled' }); await w.set('activity', m.activity_id, { done_at: await w.now() }); }
      else if (moved) { await w.set('meeting', m.activity_id, { starts_at: from.toISOString(), ends_at: to.toISOString(), status: 'moved' }); await w.set('activity', m.activity_id, { happened_at: from.toISOString(), due_at: from.toISOString() }); }
      if (i.place !== undefined) await w.set('meeting', m.activity_id, { place: i.place });
      if (i.subject) await w.set('activity', m.activity_id, { subject: i.subject });
      return { type: 'activity', id: m.activity_id };
    }
    if (off || !i.startsAt || !i.minutes) throw notFound('meeting');
    const guests = (i.guests ?? []).map(bare), inside = await colleagues(w.tx, guests), places = await placesFor(w.tx, guests.filter((g) => !inside.has(g)));
    if (!places.length) throw broken('nobody in this meeting is in the CRM, so it stays in the calendar');
    const from = new Date(i.startsAt).toISOString(), id = await w.add('activity', { kind: 'meeting', subject: i.subject?.trim() || 'Meeting', happened_at: from, due_at: from, owner_id: box.user_id });
    await w.add('meeting', { activity_id: id, starts_at: from, ends_at: new Date(new Date(from).getTime() + i.minutes * 60_000).toISOString(), time_zone: box.time_zone, place: i.place ?? null, outside_id: i.outsideId });
    const known = await peopleAt(w.tx, guests);
    for (const g of new Set(guests)) await w.add('meeting_guest', { activity_id: id, address: g, contact_id: known.get(g)?.find((p) => p.type === 'contact')?.id ?? null });
    await putOn(w, id, places);
    w.tell({ type: 'activity', id }, 'meeting.booked');
    return { type: 'activity', id };
  },
  differences: false,
});

const STOP = /^\s*(stop|stopp|unsubscribe|arrêt|arret|baja|cancelar|parar|退订|配信停止)\s*[.!]?\s*$/i;
/** The next number in a chat. The chat itself is locked, so two messages never get the same one. */
const nextIn = async (w: Work, chatId: string): Promise<number> => (await w.row<{ n: number }>('select coalesce(max(n), 0)::int + 1 as n from app.chat_message where chat_id = $1', [chatId]))!.n;
export const takeChat = action('chat.take', {
  description: 'Saves a message that somebody wrote by WhatsApp, text message or web chat. It joins the open chat with this person or opens a new one. Only the connection to the channel calls this.',
  touches: () => [],
  async run(w, i) {
    const line = await w.look('channel_account', i.channelId);
    if (!line) throw notFound('channel');
    if (!line.is_on) throw broken('this channel is switched off');
    const there = await w.row<{ chat_id: string }>('select chat_id from app.chat_message where provider_id = $1', [i.outsideId]);
    if (there) { w.tell({ type: 'chat', id: there.chat_id }, 'chat.copied'); return { type: 'chat', id: there.chat_id }; }
    const phone = line.channel !== 'web chat', people = phone ? (await peopleAt(w.tx, [i.from])).get(i.from.replace(/[^\d+]/g, '')) ?? [] : [], person = people[0], contactId = people.find((p) => p.type === 'contact')?.id ?? null, visitor = i.from.trim().slice(0, 200);
    const open = await w.row<{ id: string; activity_id: string | null }>(`select id, activity_id from app.chat where channel_account_id = $1 and status <> 'ended' and (visitor = $2 or contact_id = $3) order by opened_at desc limit 1 for update`, [i.channelId, visitor, contactId]);
    const until = line.channel === 'whatsapp' ? new Date(new Date(i.at).getTime() + 86_400_000).toISOString() : null;
    let id = open?.id, entry = open?.activity_id ?? null;
    if (!entry && person) { entry = await w.add('activity', { kind: 'message', subject: `${line.channel === 'web chat' ? 'Web chat' : line.channel === 'whatsapp' ? 'WhatsApp' : 'Text message'} with ${person.name}`, body: i.text.slice(0, 2000), happened_at: i.at, from_outside: true, source: 'chat', owner_id: person.ownerId }); await putOn(w, entry, await personPlaces(w, person)); }
    if (!id) id = await w.add('chat', { channel_account_id: i.channelId, contact_id: contactId, visitor, status: 'open', reply_until: until, activity_id: entry }); else await w.set('chat', id, { ...(until ? { reply_until: until } : {}), ...(entry && !open?.activity_id ? { activity_id: entry } : {}), ...(contactId ? { contact_id: contactId } : {}) });
    if (entry && open?.activity_id) await w.set('activity', entry, { happened_at: i.at, body: i.text.slice(0, 2000) }, { quiet: true });
    await w.add('chat_message', { chat_id: id, n: await nextIn(w, id), said_by: 'visitor', body: i.text || '(no text)', provider_id: i.outsideId, at: i.at });
    // A message that says nothing but "stop" is a no, in every language that we know.
    if (phone && STOP.test(i.text)) { await writeNo(w, 'sms', i.from, 'unsubscribed'); for (const p of people) for (const channel of ['sms', 'whatsapp'] as const) await w.add('consent', { person_id: p.id, channel, purpose: 'sales', given: false, wording: i.text.trim(), place: `${line.channel} message`, country: p.country, at: i.at }); w.tell({ type: 'chat', id }, 'mail.reported'); }
    w.tell({ type: 'chat', id }, 'chat.received');
    return { type: 'chat', id };
  },
  differences: false,
});
const personPlaces = async (w: Work, p: Person): Promise<Ref[]> => { const all = p.type === 'contact' ? await w.rows<{ id: string }>('select x.account_id as id from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = $1 and a.deleted_at is null', [p.id]) : []; return [{ type: p.type, id: p.id }, ...all.map((a) => ({ type: 'account', id: a.id }))]; };
export const replyChat = action('chat.reply', {
  description: 'Answers in a chat with a text of your own, or with a template. On WhatsApp a free text is possible for 24 hours after the last message of the other side. After that only an approved template goes: the answer then names the templates that fit. An AI says at the start that it is one.',
  async run(w, i) {
    const c = await w.take('chat', i.chatId), line = await w.look('channel_account', c.channel_account_id), last = await w.row<{ at: string }>(`select at from app.chat_message where chat_id = $1 and said_by = 'visitor' order by n desc limit 1`, [i.chatId]);
    if (c.status === 'ended') throw broken('this chat is over');
    if (!line?.is_on) throw broken('this channel is switched off');
    if (Boolean(i.body?.trim()) === Boolean(i.templateId)) throw wrong('body', 'give either a text or a template');
    const whatsapp = line.channel === 'whatsapp', late = whatsapp && (!c.reply_until || new Date(c.reply_until) < await w.now());
    if (late && !i.templateId) {
      const fits = await w.rows<{ id: string; name: string }>(`select id, name from app.template where channel = 'whatsapp' and status = 'live' and outside_id is not null and deleted_at is null order by name limit 10`);
      throw broken(`the 24 hours for a free reply are over, so WhatsApp takes only an approved template. ${fits.length ? `These are ready: ${fits.map((t) => t.name).join(', ')}` : 'There is none yet: write one with template.save'}`, fits.map((t) => ({ field: 'templateId', why: `${t.name}: ${t.id}` })));
    }
    const t = i.templateId ? await w.take('template', i.templateId) : undefined, person = c.contact_id ? await personBy(w.tx, c.contact_id) : undefined;
    if (t && (t.status !== 'live' || t.channel !== (whatsapp ? 'whatsapp' : line.channel === 'sms' ? 'sms' : 'chat') || (whatsapp && !t.outside_id))) throw wrong('templateId', whatsapp ? 'WhatsApp has not approved this template' : 'this template isn\'t meant for this channel');
    const first = w.actor.kind === 'agent' && !(await w.row(`select 1 from app.chat_message where chat_id = $1 and said_by = 'agent' limit 1`, [i.chatId])), company = await companyName(w.tx), me = await w.row<{ name: string }>('select name from app.app_user where id = $1', [w.by]);
    const words = t ? (placesIn(t.body).length ? fill(t.body, { 'contact.name': person?.name, 'contact.first_name': person ? firstName(person.name) : undefined, 'user.name': me?.name, 'company.name': company }) : t.body) : i.body!.trim(), body = first ? `This is the AI assistant of ${company}. ${words}` : words, n = await nextIn(w, i.chatId);
    await w.add('chat_message', { chat_id: i.chatId, n, said_by: w.actor.kind === 'agent' ? 'agent' : 'person', body, ...(t ? { template_id: t.id } : {}), at: await w.now() });
    if (w.actor.kind === 'person' && !c.owner_id) await w.set('chat', i.chatId, { owner_id: w.by, status: 'with a person' });
    // A web chat shows it by itself. Everything else goes through a provider.
    if (line.channel !== 'web chat') {
      const address = c.visitor ?? person?.phone; if (!address) throw broken('there is no number to answer to');
      const entry = c.activity_id ?? await w.add('activity', { kind: 'message', subject: 'Message', happened_at: await w.now(), owner_id: w.by });
      if (!c.activity_id) await w.set('chat', i.chatId, { activity_id: entry }, { quiet: true });
      const ids = await plan(w, { channel: whatsapp ? 'whatsapp' : 'sms', purpose: 'service', to: [address], activityId: entry, templateId: t?.id ?? null, person, answers: () => Boolean(last) });
      await startDelivery(w, { what: 'text', ids, activityId: entry, chat: { id: i.chatId, n } });
    }
    return { type: 'chat', id: i.chatId };
  },
  async safeReply(tx, i) { return i.templateId === undefined && (await tx.query<{ on: boolean }>(`select coalesce((settings ->> 'safe_replies')::boolean, false) as "on" from app.tenant`)).rows[0]?.on === true && (await tx.query(`select 1 from app.chat_message where chat_id = $1 and said_by = 'visitor'`, [i.chatId])).rows.length > 0; },
  differences: false,
});
export const handOver = action('chat.hand_over', {
  description: 'Hands a chat to a person, with a short summary of what was asked and what was tried. Do this at once when somebody asks for a person. Without userId the chat waits for the next person who is free.',
  async run(w, i) {
    const c = await w.take('chat', i.chatId);
    if (c.status === 'ended') throw broken('this chat is over');
    if (i.userId && !(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [i.userId]))) throw wrong('userId', 'there is no such colleague, or this person was switched off');
    await w.set('chat', i.chatId, { status: 'with a person', owner_id: i.userId ?? null, summary: i.summary.trim() });
    return { type: 'chat', id: i.chatId };
  },
  differences: (i, s) => (s.status === 'with a person' && s.summary === i.summary.trim() ? [] : ['status or summary']),
});
export const sendText = action('sms.send', {
  description: 'Sends a text message to the phone of a person. It needs a yes for text messages on file, and goes only at a good hour in the country of the person. purpose is service, contract or sales.',
  async run(w, i) {
    const p = await personBy(w.tx, i.personId), purpose = purposeOf(i.purpose);
    if (!p) throw notFound('person');
    if (!p.phone) throw broken('there is no phone number on file');
    if (purpose === 'news') throw broken('news goes to a list of people: use mailing.prepare');
    if (!(await w.row(`select 1 from app.channel_account where channel = 'sms' and is_on`))) throw broken('no number for text messages is connected');
    const body = w.actor.kind === 'agent' ? `${i.body.trim()} (AI assistant of ${await companyName(w.tx)})` : i.body.trim();
    if (body.length > 1000) throw wrong('body', 'more than 1,000 letters are an email');
    const id = await w.add('activity', { kind: 'message', subject: `Text message to ${p.name}`, body, happened_at: await w.now(), owner_id: w.by });
    await putOn(w, id, await personPlaces(w, p));
    await startDelivery(w, { what: 'text', activityId: id, ids: await plan(w, { channel: 'sms', purpose, to: [p.phone], activityId: id, person: p }) });
    w.tell({ type: 'activity', id }, 'sms.planned');
    return { type: 'activity', id };
  },
  differences: false,
});
export const placeCall = action('call.place', {
  description: 'Lets an AI voice call one person, with one goal. It needs the yes of this person to calls, by its number in consentId, and a country where a lawyer has cleared AI voices. The voice says first that it is a computer. Nothing is recorded without a yes at the start.',
  async run(w, i) {
    const p = await personBy(w.tx, i.personId);
    if (!p) throw notFound('person');
    if (!p.phone) throw broken('there is no phone number on file');
    const rule = await countryRule(w.tx, p.country, 'ai voice');
    if (rule.needs === 'forbidden') throw broken(`calls by an AI voice are off for ${p.country ?? 'an unknown country'}. ${rule.note}`);
    const same = (await peopleAt(w.tx, [p.phone])).get(p.phone) ?? [], c = await w.look('consent', i.consentId);
    if (!c || !c.given || c.channel !== 'call' || ![p, ...same].some((x) => x.id === c.person_id)) throw wrong('consentId', 'this is no yes of this person to a call');
    const line = await w.row<{ address: string | null }>(`select address from app.channel_account where channel = 'phone' and is_on order by id limit 1`);
    if (!line) throw broken('no phone line is connected');
    const now = await mayContact(w.tx, { channel: 'call', purpose: purposeOf(c.purpose), address: p.phone, people: [p, ...same.filter((x) => x.id !== p.id)] });
    if (now.consentId !== c.id) throw wrong('consentId', 'this person has changed their mind since');
    const id = await w.add('activity', { kind: 'call', subject: `Call to ${p.name}`, body: i.goal.trim(), happened_at: await w.now(), owner_id: w.by });
    await w.add('phone_call', { activity_id: id, direction: 'out', from_number: line.address ?? '', to_number: p.phone, started_at: await w.now(), ai_voice: true, consent_id: c.id });
    await putOn(w, id, await personPlaces(w, p));
    await startDelivery(w, { what: 'call', activityId: id, goal: i.goal.trim(), ids: await plan(w, { channel: 'call', purpose: purposeOf(c.purpose), to: [p.phone], activityId: id, person: p }) });
    w.tell({ type: 'activity', id }, 'call.planned');
    return { type: 'activity', id };
  },
  differences: false,
});
export const takeCall = action('call.take', {
  description: 'Saves that a call began, ended or was missed, and puts it on the timeline of the person with this number. Only the phone provider\'s connection calls this.',
  touches: () => [],
  async run(w, i) {
    const old = await w.row<{ activity_id: string }>('select activity_id from app.phone_call where provider_id = $1 for update', [i.outsideId]), seconds = Math.round((i.minutes ?? 0) * 60), over = i.status !== 'began';
    if (old) {
      if (over) { await w.set('phone_call', old.activity_id, { seconds }); await w.set('activity', old.activity_id, { done_at: i.at, ...(i.status === 'missed' ? { subject: 'Missed call' } : {}) }); }
      return { type: 'activity', id: old.activity_id };
    }
    const lines = await w.rows<{ address: string }>(`select address from app.channel_account where channel = 'phone' and address is not null`), incoming = lines.some((l) => l.address === i.to), other = incoming ? i.from : i.to, person = (await peopleAt(w.tx, [other])).get(other.replace(/[^\d+]/g, ''))?.[0];
    const id = await w.add('activity', { kind: 'call', subject: `${i.status === 'missed' ? 'Missed call' : 'Call'} ${incoming ? 'from' : 'to'} ${person?.name ?? other}`, happened_at: i.at, ...(over ? { done_at: i.at } : {}), from_outside: incoming, source: 'call', source_id: i.outsideId.slice(0, 500), owner_id: person?.ownerId ?? null });
    await w.add('phone_call', { activity_id: id, direction: incoming ? 'in' : 'out', from_number: i.from, to_number: i.to, started_at: i.at, seconds, provider_id: i.outsideId });
    if (person) await putOn(w, id, await personPlaces(w, person));
    return { type: 'activity', id };
  },
  differences: false,
});
export const saveNotes = action('call.save_notes', {
  description: 'Saves the summary of a call or a meeting, adds a task for each next step, and puts it on the right records. Write down only what was said. A next step without a date gets none.',
  touches: (i): Touched[] => [{ type: 'activity', id: i.activityId, need: 'write' }, ...i.records.map((r) => ({ ...r, need: 'read' as const }))],
  async run(w, i) {
    const a = await w.take('activity', i.activityId);
    if (a.kind !== 'call' && a.kind !== 'meeting') throw broken('this is neither a call nor a meeting');
    await w.set('activity', i.activityId, { body: i.summary.trim() });
    if (i.records.length) await putExactly(w, i.activityId, i.records);
    const places = i.records.length ? i.records : (await w.rows<{ type: string; id: string }>('select record_type as type, record_id as id from app.activity_link where activity_id = $1', [i.activityId]));
    for (const step of i.nextSteps.map((s) => s.trim()).filter(Boolean)) { const id = await w.add('activity', { kind: 'task', subject: step.slice(0, 1000), happened_at: await w.now(), owner_id: a.owner_id ?? w.by }); await putOn(w, id, places); w.tell({ type: 'activity', id }, 'task.created'); }
    w.tell({ type: 'activity', id: i.activityId });
    return { type: 'activity', id: i.activityId };
  },
  differences: (i, s) => (s.body === i.summary.trim() ? [] : ['summary']),
});
