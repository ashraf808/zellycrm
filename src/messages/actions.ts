// Mail, templates, consent and mailboxes. The actions that talk to people from the outside world end in a delivery: outbound.ts.
import { broken, notFound, Refused, wrong, type Ref, type Touched, type Tx } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { channelOf, countryRule, fingerprint, mayContact, peopleAt, personBy, purposeOf, TOPICS, type Channel, type Person, type Purpose, type Topic } from './consent.ts';
import { bare, newKey, placesFor, putExactly, putOn, saysNo, threadFor } from './mail.ts';
import { colleagues, mailboxOf, plan, startDelivery, theyWrote } from './outbound.ts';

const ADDRESS = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\]{2,}$/;
/** Email addresses, or the numbers of people in the CRM. */
export async function addressesOf(w: Work, field: string, given: readonly string[]): Promise<string[]> {
  const out: string[] = [], colleague = async (id: string) => (await w.row<{ email: string }>(`select email from app.app_user where id = $1 and status = 'active'`, [id]))?.email;
  for (const raw of given) {
    const s = bare(raw);
    if (/^[0-9a-f-]{36}$/.test(s)) {
      const own = await colleague(s);
      if (!own) await w.may({ type: 'person', id: s, need: 'read' });
      const mail = own ?? (await personBy(w.tx, s))?.email; if (!mail) throw wrong(field, 'this person has no email address');
      out.push(mail);
    } else if (ADDRESS.test(s)) out.push(s); else throw wrong(field, `"${raw.slice(0, 80)}" is not an email address`);
  }
  if (!out.length) throw wrong(field, 'needs at least one address');
  if (new Set(out).size > 100) throw wrong(field, 'more than 100 people are a mailing: use mailing.prepare');
  return [...new Set(out)];
}
export const companyName = async (tx: Tx): Promise<string> => (await tx.query<{ n: string | null }>(`select settings ->> 'name' as n from app.tenant`)).rows[0]?.n ?? 'our company';
/** What a message is about, when nobody says it: an answer, a contract, something that was asked for, or an attempt to sell. An agent can't choose this. */
export async function purposeFor(w: Work, people: readonly Person[]): Promise<Purpose> {
  if (!people.length) return 'sales';
  const known = await w.ask('message.purpose', ...people.map((p): Ref => ({ type: p.type, id: p.id })));
  if (typeof known.purpose === 'string') return purposeOf(known.purpose);
  const wrote = await w.row(`select 1 from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_id = any ($1::uuid[]) and a.from_outside and a.happened_at > now() - interval '180 days' limit 1`, [people.map((p) => p.id)]);
  return wrote ? 'service' : 'sales';
}

/** Writes an email and sends nothing. given is the mailbox that another module answers from. Without it, the one of the conversation or of the person counts. */
export async function writeDraft(w: Work, i: { to: readonly string[]; cc?: readonly string[] | undefined; subject: string; body: string; replyToId?: string | undefined; records?: readonly Ref[] | undefined }, given?: Rows['mailbox']): Promise<string> {
  const to = await addressesOf(w, 'to', i.to), cc = i.cc?.length ? (await addressesOf(w, 'cc', i.cc)).filter((a) => !to.includes(a)) : [];
  const answers = i.replyToId ? await w.look('mail_message', i.replyToId) : undefined;
  if (i.replyToId && !answers) throw wrong('replyToId', 'this is not an email');
  const thread = answers && await w.look('mail_thread', answers.thread_id), shared = given ?? (thread?.mailbox_id ? await w.look('mailbox', thread.mailbox_id) : undefined);
  const box = shared?.team_id && shared.status === 'on' ? shared : given ?? await mailboxOf(w.tx, w.by), from = box?.address ?? (await w.row<{ email: string }>('select email from app.app_user where id = $1', [w.by]))?.email;
  if (!from) throw broken('there is no address to send from');
  // The other side always learns that an AI had a hand in it, and the person sees this line before anything goes out.
  const note = w.actor.kind === 'agent' ? `\n\n--\nWritten with the AI assistant of ${await companyName(w.tx)}` : '', body = note && !i.body.includes(note.trim()) ? i.body + note : i.body, subject = i.subject.trim() || 'No subject', at = await w.now();
  // Another mailbox than the one of the conversation, such as the shared one of a queue, begins a conversation of its own. The other side still sees it as the answer to their email.
  const threadId = answers && (!shared?.team_id || thread?.mailbox_id === shared.id) ? answers.thread_id : await threadFor(w, { subject, inReplyTo: null, at, mailboxId: shared?.team_id ? shared.id : null });
  const id = await w.add('activity', { kind: 'email', subject, body, happened_at: at, is_private: true, owner_id: w.by });
  await w.add('mail_message', { activity_id: id, thread_id: threadId, direction: 'out', header_id: newKey(from), from_address: from, to_addresses: to, cc_addresses: cc, ...(answers ? { reply_to_header: answers.header_id } : {}) });
  await putOn(w, id, [...(i.records ?? []), ...await placesFor(w.tx, [...to, ...cc], threadId)]);
  return id;
}
export const draftMail = action('mail.draft', {
  description: 'Writes an email as a draft and sends nothing. to takes email addresses or the numbers of people. Give replyToId to answer an email: the answer then stays in the same conversation. The draft is private until somebody sends it with mail.send.',
  touches: (i): Touched[] => [...(i.replyToId ? [{ type: 'activity', id: i.replyToId, need: 'read' as const }] : []), ...(i.records ?? []).map((r) => ({ ...r, need: 'read' as const }))],
  run: async (w, i) => ({ type: 'activity', id: await writeDraft(w, i) }),
  differences: (i, s) => [...(s.subject === (i.subject.trim() || 'No subject') ? [] : ['subject']), ...(String(s.body ?? '').startsWith(i.body) ? [] : ['body'])],
});
/** Plans the sending of a draft. The mailbox is checked by whoever calls this. */
export async function sendDraft(w: Work, draftId: string, wanted?: Purpose): Promise<void> {
  const m = await w.look('mail_message', draftId), a = await w.take('activity', draftId);
  if (!m || m.direction !== 'out') throw wrong('draftId', 'this is not a draft');
  if (a.done_at || (await w.row(`select 1 from app.outbound where activity_id = $1 and status not in ('blocked', 'taken back')`, [draftId]))) throw broken('this email was sent already');
  const all = [...m.to_addresses, ...m.cc_addresses], wrote = await theyWrote(w.tx, m.thread_id, all), inside = await colleagues(w.tx, all), people = [...(await peopleAt(w.tx, all.filter((x) => !inside.has(x)))).values()].flat();
  const purpose = wanted ?? await purposeFor(w, people);
  if (purpose === 'news') throw broken('news goes to a list of people: use mailing.prepare');
  // The card shows the text itself, because the yes counts for these words.
  w.note({ type: 'activity', id: draftId }, 'subject', null, a.subject); w.note({ type: 'activity', id: draftId }, 'body', null, a.body);
  const ids = await plan(w, { channel: 'email', purpose, to: all, activityId: draftId, answers: (x) => wrote.has(x) });
  await startDelivery(w, { what: 'mail', ids, activityId: draftId });
  w.tell({ type: 'activity', id: draftId }, 'mail.planned');
}
export const sendMail = action('mail.send', {
  description: 'Sends a draft from the mailbox of the person. Everybody on it needs to be allowed to get it: the answer names the person and the reason when somebody isn\'t. purpose is service, contract or sales. A person may name it. Without it, the product works it out. It goes within a minute, or at a good hour for the other side when an agent sends it.',
  touches: (i) => [{ type: 'activity', id: i.draftId, need: 'write' }],
  async run(w, i) {
    const m = await w.look('mail_message', i.draftId);
    if (m?.direction === 'out' && !(await mailboxOf(w.tx, w.by, m.from_address))) throw broken(`the mailbox ${m.from_address} isn't connected. Connect it first with mailbox.connect`);
    await sendDraft(w, i.draftId, i.purpose && w.actor.kind !== 'agent' ? purposeOf(i.purpose) : undefined);
    return { type: 'activity', id: i.draftId };
  },
  differences: false,
});
/** SPEC.md section 7: the one exception for answers without a yes, and only when the customer's admin allows it. A plain email or chat message can't prove where its words come from. So the exception only exists for case.reply, which names its articles. */
export const repliesAllowed = async (tx: Tx): Promise<boolean> => (await tx.query<{ on: boolean }>(`select coalesce((settings ->> 'safe_replies')::boolean, false) as "on" from app.tenant`)).rows[0]?.on === true;

export const fileMail = action('mail.file', {
  description: 'Puts an email, a call or a meeting on the right records. records is the full list: what isn\'t on it comes off. The rest of the conversation follows from the next email on.',
  touches: (i): Touched[] => [{ type: 'activity', id: i.activityId, need: 'write' }, ...i.records.map((r) => ({ ...r, need: 'read' as const }))],
  async run(w, i) {
    if (!i.records.length) throw wrong('records', 'needs at least one record');
    await putExactly(w, i.activityId, i.records);
    return { type: 'activity', id: i.activityId };
  },
});
export const assignThread = action('thread.assign', {
  description: 'Gives a conversation of a shared inbox to one person. This person then sees all its emails, and is told about it.',
  async run(w, i) {
    const t = await w.take('mail_thread', i.threadId);
    if (!(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [i.userId]))) throw wrong('userId', 'there is no such colleague, or this person was switched off');
    if (t.owner_id === i.userId) throw broken('this conversation belongs to this person already');
    await w.set('mail_thread', i.threadId, { owner_id: i.userId });
    for (const a of await w.rows<{ id: string }>('select a.id from app.mail_message m join app.activity a on a.id = m.activity_id where m.thread_id = $1 and (a.owner_id is null or a.owner_id is not distinct from $2::uuid)', [i.threadId, t.owner_id])) await w.set('activity', a.id, { owner_id: i.userId }, { quiet: true });
    return { type: 'mail_thread', id: i.threadId };
  },
  differences: (i, s) => (s.owner_id === i.userId ? [] : ['owner']),
});

export const checkConsent = question('consent.check', {
  description: 'Says whether one person may be contacted by a channel (email, sms, whatsapp, call) for a purpose (service, contract, sales, news), and why. Ask this before you write to somebody. Sending checks it again.',
  async answer(tx, i) {
    const channel = channelOf(i.channel), purpose = purposeOf(i.purpose), p = await personBy(tx, i.personId);
    if (!p) throw notFound('person');
    const address = channel === 'email' ? p.email : p.phone;
    if (!address) return { may: false, why: `there is no ${channel === 'email' ? 'email address' : 'phone number'} on file` };
    const same = ((await peopleAt(tx, [address])).get(address) ?? []).filter((x) => x.id !== p.id), a = await mayContact(tx, { channel, purpose, address, people: [p, ...same] });
    return { may: a.may, why: a.why, ...(a.basis ? { basis: a.basis } : {}) };
  },
});
export const recordConsent = action('consent.record', {
  description: 'Saves that a person said yes or no to messages by one channel for one purpose. wording is what they saw or said, word for word, and place is where: a form, a call, a fair. Never save a yes that nobody gave. A no takes effect at once, also for messages that are planned.',
  async run(w, i) {
    const p = await personBy(w.tx, i.personId);
    if (!p) throw notFound('person');
    if (i.wording.trim().length < 5) throw wrong('wording', 'needs the words that the person saw or said');
    return { type: 'consent', id: await w.add('consent', { person_id: p.id, channel: channelOf(i.channel), purpose: purposeOf(i.purpose), given: i.given, wording: i.wording.trim(), place: i.place.trim(), country: p.country }) };
  },
  differences: (i, s) => [...(s.given === i.given ? [] : ['given']), ...(s.wording === i.wording.trim() ? [] : ['wording']), ...(s.channel === i.channel.trim().toLowerCase() ? [] : ['channel'])],
});
export const getCountryRule = question('country_rule.get', {
  description: 'Shows what the law of a country asks for one topic: email, call, sms, recording, ai notice or ai voice, with the source and the day when it was checked. Without a checked line the strictest rule applies.',
  async answer(tx, i) {
    const topic = i.topic.trim().toLowerCase() as Topic;
    if (!TOPICS.includes(topic)) throw wrong('topic', `is one of ${TOPICS.join(', ')}`);
    const r = await countryRule(tx, i.country, topic);
    return { country: i.country, topic, rule: r.needs, note: r.note, ...(r.source ? { source: r.source } : {}), ...(r.checkedOn ? { checkedAt: r.checkedOn } : {}) };
  },
});

export const connectMailbox = action('mailbox.connect', {
  description: 'Connects the mailbox and calendar of the person, or a shared one for a team with teamId. With gmail and microsoft the person signs in at the provider afterwards, and nobody ever types a password here. forwarding works without reading the mailbox: emails that are forwarded to it are filed.',
  async run(w, i) {
    if (!w.by && !i.teamId) throw wrong('teamId', 'is needed when nobody is signed in');
    if (i.teamId && !(await w.look('team', i.teamId))) throw wrong('teamId', 'there is no such team');
    if (!i.teamId) await onlyOwn(w, i.address); else await w.may({ type: 'team', id: i.teamId, need: 'read' });
    const old = await w.row<{ id: string; status: string; user_id: string | null; team_id: string | null }>('select id, status, user_id, team_id from app.mailbox where address = $1 for update', [i.address.toLowerCase()]), status = i.kind === 'forwarding' ? 'on' as const : 'needs sign-in' as const, whose = i.teamId ? { team_id: i.teamId, user_id: null } : { user_id: w.by, team_id: null };
    if (old && old.status !== 'off') throw broken('this mailbox is connected already');
    if (old) { await w.set('mailbox', old.id, { ...whose, kind: i.kind, status, error: null, cursor: null, meetings_cursor: null, watch_ends_at: null }); return { type: 'mailbox', id: old.id }; }
    const id = await w.add('mailbox', { ...whose, kind: i.kind, address: i.address.toLowerCase(), status });
    if (i.kind !== 'forwarding') await w.set('mailbox', id, { secret_name: `mailbox/${id}` }, { quiet: true });
    return { type: 'mailbox', id };
  },
  differences: (i, s) => [...(s.address === i.address.toLowerCase() ? [] : ['address']), ...(s.kind === i.kind ? [] : ['kind'])],
});
/** Nobody connects the mailbox of somebody else. An admin may connect one for a team. */
async function onlyOwn(w: Work, address: string): Promise<void> {
  const other = await w.row<{ id: string }>('select id from app.app_user where email = $1', [address.toLowerCase()]);
  if (other && other.id !== w.by) throw new Refused('this is the address of somebody else', 'not_allowed', { rule: 'own mailbox' });
}
export const disconnectMailbox = action('mailbox.disconnect', {
  description: 'Ends the connection to a mailbox and its calendar. What was filed already stays. Emails and invitations can\'t be sent from it any more.',
  async run(w, i) {
    const m = await w.take('mailbox', i.mailboxId);
    await w.may({ type: 'mailbox', id: i.mailboxId, need: 'write' });
    if (m.status === 'off') throw broken('this mailbox isn\'t connected');
    await w.set('mailbox', i.mailboxId, { status: 'off', watch_ends_at: null });
    return { type: 'mailbox', id: i.mailboxId };
  },
  differences: (_i, s) => (s.status === 'off' ? [] : ['status']),
});

/** The places that a text may hold. They are filled from the record, and a text with an empty place never goes out. */
export const PLACES = ['contact.name', 'contact.first_name', 'account.name', 'user.name', 'company.name', 'deal.name', 'case.number', 'case.subject', 'quote.number', 'link'] as const;
const MARK = /\{\{\s*([a-z_.]+)\s*\}\}/g;
export function placesIn(text: string): string[] { return [...new Set([...text.matchAll(MARK)].map((m) => m[1]!))]; }
export function fill(text: string, values: Readonly<Record<string, string | null | undefined>>): string {
  const empty = placesIn(text).filter((p) => !values[p]?.trim());
  if (empty.length) throw broken(`nothing is known for ${empty.join(', ')}, so this text would have a gap`, empty.map((field) => ({ field, why: 'is empty' })));
  return text.replace(MARK, (_, p: string) => values[p]!.trim());
}
export const saveTemplate = action('template.save', {
  description: 'Adds or changes a text for email, sms, whatsapp, chat or document. Places such as {{contact.first_name}}, {{account.name}}, {{user.name}} and {{company.name}} are filled when it is used. A WhatsApp template can be used only after WhatsApp has approved it.',
  async run(w, i) {
    const channel = i.channel.trim().toLowerCase() as 'email' | 'sms' | 'whatsapp' | 'chat' | 'document';
    if (!['email', 'sms', 'whatsapp', 'chat', 'document'].includes(channel)) throw wrong('channel', 'is one of email, sms, whatsapp, chat, document');
    if (!/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(i.language)) throw wrong('language', 'needs a language such as en, de or pt-BR');
    const strange = placesIn(`${i.subject ?? ''} ${i.body}`).filter((p) => !(PLACES as readonly string[]).includes(p) && !/^(contact|account|deal|user|case|quote)\.[a-z][a-z0-9_]*$/.test(p));
    if (strange.length) throw wrong('body', `nobody can fill {{${strange[0]}}}`);
    if (channel === 'email' && !i.subject?.trim()) throw wrong('subject', 'an email needs a subject');
    const values = { channel, name: i.name.trim(), language: i.language, subject: i.subject?.trim() ?? null, body: i.body };
    if (i.templateId) { const old = await w.take('template', i.templateId), again = channel === 'whatsapp' && (old.body !== i.body || old.language !== i.language); await w.set('template', i.templateId, { ...values, ...(again ? { status: 'draft' as const, outside_id: null } : {}) }); return { type: 'template', id: i.templateId }; }
    return { type: 'template', id: await w.add('template', { ...values, status: channel === 'whatsapp' ? 'draft' : 'live' }) };
  },
});

/** A no that somebody sent or that a server reported. It counts for the address, whoever stands behind it. */
export async function writeNo(w: Work, channel: Channel, address: string, why: 'unsubscribed' | 'bounced' | 'complained' | 'asked'): Promise<void> {
  const key = { channel: channel === 'whatsapp' || channel === 'call' ? 'sms' : channel, address_hash: await fingerprint(w.tx, channel, address) };
  if (await w.look('do_not_contact', key)) await w.set('do_not_contact', key, { why, at: await w.now() }); else await w.add('do_not_contact', { ...key, why });
}
export const takeMail = action('mail.take', {
  description: 'Saves an email that arrived in a connected mailbox, or that a person sent from there. It is filed on the people in it, their companies and their deal. The same email in several mailboxes is saved once. Only the connection to the mailbox calls this.',
  touches: () => [],
  async run(w, i) {
    const box = await w.take('mailbox', i.mailboxId), from = bare(i.from), to = i.to.map(bare).filter((a) => a.includes('@')), cc = (i.cc ?? []).map(bare).filter((a) => a.includes('@')), header = i.headerId?.trim() || `<${i.outsideId}@${box.id}>`, subject = i.subject?.trim() || 'No subject';
    if (box.status !== 'on') throw broken('this mailbox isn\'t connected');
    const copy = async (activityId: string) => { if (!(await w.look('mail_copy', { mailbox_id: box.id, outside_id: i.outsideId }))) await w.add('mail_copy', { mailbox_id: box.id, outside_id: i.outsideId, activity_id: activityId }); };
    const there = await w.row<{ id: string }>('select activity_id as id from app.mail_message where header_id = $1', [header]);
    if (there) { await copy(there.id); w.tell({ type: 'activity', id: there.id }, 'mail.copied'); return { type: 'activity', id: there.id }; }
    const ours = await colleagues(w.tx, [from, ...to, ...cc]), direction = ours.has(from) ? 'out' as const : 'in' as const, others = [from, ...to, ...cc].filter((a) => !ours.has(a));
    // "unsubscribe" with the number of our message is a no, and nothing for the timeline of a person who has to read it.
    const no = direction === 'in' ? saysNo(subject) : undefined;
    if (no) { await writeNo(w, 'email', from, 'unsubscribed'); w.tell({ type: 'mailbox', id: box.id }, 'mail.reported'); }
    const threadId = await threadFor(w, { subject, inReplyTo: i.inReplyTo ?? null, at: i.sentAt, mailboxId: box.team_id ? box.id : null }), places = await placesFor(w.tx, others, threadId), thread = await w.look('mail_thread', threadId);
    if (!box.team_id && !places.length && !no && !(await w.row('select 1 from app.mail_message where thread_id = $1', [threadId]))) throw broken('nobody on this email is in the CRM, so it stays out');
    const id = await w.add('activity', { kind: 'email', subject: subject.slice(0, 1000), body: i.words ?? '', happened_at: i.sentAt, done_at: i.sentAt, is_private: i.isPrivate ?? false, from_outside: direction === 'in', source: 'mail', source_id: header.slice(0, 500), owner_id: thread?.owner_id ?? box.user_id });
    await w.add('mail_message', { activity_id: id, thread_id: threadId, direction, header_id: header, reply_to_header: i.inReplyTo ?? null, from_address: from, to_addresses: to, cc_addresses: cc, ...(i.fromName?.trim() ? { from_name: i.fromName.trim().slice(0, 200) } : {}), ...(i.isAutomatic ? { is_automatic: true } : {}) });
    await copy(id);
    await putOn(w, id, places);
    // An address that was thought dead writes again, so it works.
    if (direction === 'in') { const key = { channel: 'email', address_hash: await fingerprint(w.tx, 'email', from) }, dead = await w.look('do_not_contact', key); if (dead?.why === 'bounced') await w.remove('do_not_contact', key); }
    w.tell({ type: 'activity', id }, direction === 'in' ? 'mail.received' : 'mail.sent');
    return { type: 'activity', id };
  },
  differences: false,
});
export const takeReport = action('mail.take_report', {
  description: 'Saves what a mail server or a provider reports about a message that we sent: arrived, bounced, refused, complaint or left. A bounced address and a person who complained or left get nothing more. Only the connection calls this.',
  touches: () => [],
  async run(w, i) {
    const o = await w.row<{ id: string; channel: Channel; address: string; status: string; person_id: string | null }>('select id, channel, address, status, person_id from app.outbound where provider_id = $1 or id::text = $1 order by id limit 1 for update', [i.outsideId]);
    if (!o) throw notFound('message');
    if (o.status === 'waiting' || o.status === 'taken back') throw broken('this message never left');
    if (i.kind === 'arrived') { if (o.status !== 'bounced') await w.set('outbound', o.id, { status: 'delivered' }); }
    else if (i.kind === 'bounced' || i.kind === 'refused') { if (o.status !== 'blocked') await w.set('outbound', o.id, { status: 'bounced' }); if (i.kind === 'bounced') await writeNo(w, o.channel, o.address, 'bounced'); }
    else {
      await writeNo(w, o.channel, o.address, i.kind === 'complaint' ? 'complained' : 'unsubscribed');
      const p = o.person_id ? await personBy(w.tx, o.person_id) : undefined;
      if (p) for (const purpose of ['sales', 'news'] as const) await w.add('consent', { person_id: p.id, channel: o.channel, purpose, given: false, wording: i.kind === 'complaint' ? 'Reported our message as unwanted' : 'Used the link to say no', place: `message ${o.id}`, country: p.country, at: i.at });
    }
    if (i.why) w.note({ type: 'outbound', id: o.id }, 'report', null, i.why.slice(0, 500));
    return { type: 'outbound', id: o.id };
  },
  differences: false,
});

