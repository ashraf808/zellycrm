// Mail, calendar, chat and phone. The hard cases of SPEC.md 6.4, and what docs/technical-plan/05-connections.md promises.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { goodHour, countryRule } from '../../src/messages/consent.ts';
import { freeTimes } from '../../src/messages/times.ts';
import { signedIn } from '../../src/messages/module.ts';
import { system } from '../../src/core/action.ts';
import { postOffice, telephone } from './stand-ins.ts';
import { agentFor, customer, refused, world, type Customer, type World } from './world.ts';

let w: World; const post = postOffice(), tel = telephone();
beforeAll(async () => { w = await world({ mailboxes: post.mailboxes, texts: tel.texts, phone: tel.phone }); });
afterAll(() => w.close());
let n = 0;
/** A customer whose salespeople have a mailbox that is signed in. */
async function office(): Promise<Customer & { box: Record<string, string> }> {
  n += 1; const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' } }) as Customer & { box: Record<string, string> }; c.box = {};
  for (const who of ['rina', 'sam']) { c.box[who] = `${who}${n}@ours.example`; const id = await c.make('mailbox.connect', { kind: 'gmail', address: c.box[who] }, who); await signedIn(w.rt, c.id, id); }
  await c.settle(); return c;
}
const at = (c: Customer, minutes: number) => c.sql(`update app.job set next_at = next_at - make_interval(mins => $1) where state in ('waiting', 'running')`, [minutes]);
const states = async (c: Customer) => (await c.sql<{ s: string }>('select status as s from app.outbound order by id')).map((r) => r.s);
const yes = (c: Customer, personId: string, channel = 'email', purpose = 'sales') => c.act('consent.record', { personId, channel, purpose, given: true, wording: 'Yes, you may write to me', place: 'fair in Munich' }, 'rina');

describe('emails', () => {
  it('needs a yes where the law asks for one, and says why', async () => {
    const c = await office(), eva = await c.make('contact.create', { name: 'Eva', email: 'eva@berg.example', country: 'DE' }, 'rina'), joe = await c.make('contact.create', { name: 'Joe', email: 'joe@acme.example', country: 'US' }, 'rina'), who = await c.make('contact.create', { name: 'Who', email: 'who@nowhere.example' }, 'rina');
    expect(await c.ask('consent.check', { personId: eva, channel: 'email', purpose: 'sales' }, 'rina')).toMatchObject({ may: false, why: expect.stringContaining('DE needs a yes') });
    expect(await c.ask('consent.check', { personId: who, channel: 'email', purpose: 'sales' }, 'rina')).toMatchObject({ may: false, why: expect.stringContaining('unknown country') });
    expect(await c.ask('consent.check', { personId: joe, channel: 'email', purpose: 'sales' }, 'rina')).toMatchObject({ may: true, basis: expect.stringContaining('ftc.gov') });
    const draft = await c.make('mail.draft', { to: [eva], subject: 'Our offer', body: 'Hello Eva' }, 'rina');
    expect(await refused(c.act('mail.send', { draftId: draft }, 'rina'))).toMatchObject({ code: 'no_consent', message: expect.stringContaining('Eva can\'t be contacted') });
    await yes(c, eva); await c.act('mail.send', { draftId: draft }, 'rina'); await c.settle();
    expect(post.of(c.box.rina!).sent.map((l) => [l.to, l.text])).toEqual([[['eva@berg.example'], 'Hello Eva']]);
    expect((await c.sql('select status, checked_at <= sent_at as looked from app.outbound'))[0]).toEqual({ status: 'sent', looked: true });
    expect((await c.sql(`select count(*)::int as n from app.outbox where topic = 'mail.sent'`))[0]).toEqual({ n: 1 });
    expect((await c.ask('record.get', { type: 'contact', id: eva }, 'rina')).timeline.map((m: any) => m.words)).toContain('Our offer\nHello Eva');
    expect((await refused(c.act('mail.send', { draftId: draft }, 'rina'))).message).toContain('sent already');
    expect((await c.sql(`select amount from app.usage_day where meter = 'emails'`))[0].amount).toMatch(/^1(\.0+)?$/);
  });
  it('never sends after a no, even when the message was planned before', async () => {
    const c = await office(), joe = await c.make('contact.create', { name: 'Joe', email: 'joe@acme.example', country: 'US' }, 'rina'), rina = await agentFor(c, 'rina', { 'follow-up-drafts': 5 });
    const draft = await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'Hi', body: 'Hello Joe' }, rina); await c.act('mail.send', { draftId: draft }, rina);
    // The night at the other side: the message waits. Then Joe says no.
    await c.sql(`update app.outbound set send_after = now() + interval '3 hours'`); await c.settle(); expect(await states(c)).toEqual(['waiting']);
    await c.act('consent.record', { personId: joe, channel: 'email', purpose: 'sales', given: false, wording: 'Please stop writing', place: 'phone call' }, 'sam').catch(async () => c.act('consent.record', { personId: joe, channel: 'email', purpose: 'sales', given: false, wording: 'Please stop writing', place: 'phone call' }));
    await c.settle(); await c.sql(`update app.outbound set send_after = now() where status = 'waiting'`); await at(c, 600); await c.settle();
    expect(await states(c)).toEqual(['blocked']); expect(post.of(c.box.rina!).sent).toEqual([]);
    // An address that a person used to say no stays closed, whoever writes.
    expect((await refused(c.act('mail.send', { draftId: draft }, 'rina'))).code).toBe('no_consent');
  });
  it('never sends twice when the line breaks, before or after the email went out', async () => {
    const c = await office(); await c.make('contact.create', { name: 'Joe', email: 'joe@acme.example', country: 'US' }, 'rina'); const box = post.of(c.box.rina!);
    post.trouble.afterSend = 1; const one = await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'One', body: 'First' }, 'rina'); await c.act('mail.send', { draftId: one }, 'rina'); await c.settle();
    expect(await states(c)).toEqual(['not sure']); expect(box.sent).toHaveLength(1); await at(c, 1); await c.settle(); expect(await states(c)).toEqual(['sent']); expect(box.sent).toHaveLength(1);
    post.trouble.beforeSend = 1; const two = await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'Two', body: 'Second' }, 'rina'); await c.act('mail.send', { draftId: two }, 'rina'); await c.settle();
    expect(box.sent).toHaveLength(1); await at(c, 1); await c.settle(); expect(box.sent.map((l) => l.subject)).toEqual(['One', 'Two']); expect(await states(c)).toEqual(['sent', 'sent']); expect(box.drafts.size).toBe(0);
    post.trouble.declines.add('gone@acme.example'); await c.make('contact.create', { name: 'Gone', email: 'gone@acme.example', country: 'US' }, 'rina');
    const three = await c.make('mail.draft', { to: ['gone@acme.example'], subject: 'Three', body: 'Third' }, 'rina'); await c.act('mail.send', { draftId: three }, 'rina'); await c.settle();
    expect((await c.sql(`select blocked_why from app.outbound where address = 'gone@acme.example'`))[0].blocked_why).toContain('refused it');
  });
  it('shows a conversation with people from two companies on both, and only to people who may see them', async () => {
    const c = await office(), acme = await c.make('account.create', { name: 'Acme' }, 'rina'), berg = await c.make('account.create', { name: 'Berg' }, 'sam');
    await c.make('contact.create', { name: 'Eva', email: 'eva@acme.example', accountIds: [acme] }, 'rina'); await c.make('contact.create', { name: 'Tom', email: 'tom@berg.example', accountIds: [berg] }, 'sam'); await c.settle();
    post.arrives([c.box.rina!, c.box.sam!], { from: 'Eva <eva@acme.example>', to: [c.box.rina!, 'tom@berg.example'], cc: [c.box.sam!], subject: 'Our plan', words: 'We need 40 seats' });
    for (const who of ['rina', 'sam']) await w.rt.for(c.id, (tx) => tx.query(`insert into app.job (tenant_id, kind, input) select app.tenant(), 'mailbox.read', jsonb_build_object('mailboxId', id) from app.mailbox where address = $1`, [c.box[who]])); await c.settle();
    expect(await c.sql('select count(*)::int as mails, (select count(*)::int from app.mail_copy) as copies from app.mail_message')).toEqual([{ mails: 1, copies: 2 }]);
    const words = async (type: string, id: string, who: string) => (await c.ask('record.get', { type, id }, who)).timeline.map((m: any) => m.words);
    expect(await words('account', acme, 'rina')).toContain('Our plan\nWe need 40 seats'); expect(await words('account', berg, 'sam')).toContain('Our plan\nWe need 40 seats');
    expect((await refused(c.ask('record.get', { type: 'account', id: berg }, 'rina'))).code).toBe('not_found');
    c.people.tim = await c.make('user.invite', { email: 'tim@example.test', name: 'Tim', roleIds: [(await c.sql(`select id from app.role where name = 'Sales'`))[0].id] }); await c.settle();
    expect((await c.ask('record.find', { type: 'activity' }, 'tim')).rows).toEqual([]);
  });
  it('catches up after three days without a connection, without gaps or copies', async () => {
    const c = await office(); await c.make('contact.create', { name: 'Eva', email: 'eva@acme.example' }, 'rina'); const box = c.box.rina!, id = (await c.sql('select id from app.mailbox where address = $1', [box]))[0].id, read = async () => { await w.rt.for(c.id, (tx) => tx.query(`insert into app.job (tenant_id, kind, input) values (app.tenant(), 'mailbox.read', jsonb_build_object('mailboxId', $1::text))`, [id])); await c.settle(); };
    const send = (k: number, days: number) => { for (let i = 0; i < k; i += 1) post.arrives([box], { from: 'eva@acme.example', to: [box], subject: `Mail ${i}`, sentAt: new Date(Date.now() - days * 86_400_000 + i * 1000).toISOString() }); };
    post.trouble.page = 5; send(8, 4); await read(); expect((await c.sql('select count(*)::int as n from app.mail_message'))[0].n).toBe(8);
    // The key ends, and 12 emails arrive in three days. The provider forgets its history meanwhile, so the cursor is worth nothing.
    await c.sql(`update app.mailbox set synced_to = now() - interval '3 days' where id = $1`, [id]); post.of(box).expired = true; await read(); expect((await c.sql('select status from app.mailbox where id = $1', [id]))[0].status).toBe('needs sign-in');
    send(12, 2); post.of(box).oldest = 9; post.of(box).expired = false; await signedIn(w.rt, c.id, id); await c.settle(); post.trouble.page = 50; expect((await c.sql(`select kind, state, error, tries, problems from app.job where state <> 'done'`))).toEqual([]);
    expect((await c.sql('select count(*)::int as n, count(distinct header_id)::int as different from app.mail_message'))[0]).toEqual({ n: 20, different: 20 }); expect((await c.sql('select status from app.mailbox where id = $1', [id]))[0].status).toBe('on');
  });
  it('keeps private mail out, and takes "unsubscribe" as a no', async () => {
    const c = await office(), joe = await c.make('contact.create', { name: 'Joe', email: 'joe@acme.example', country: 'US' }, 'rina'), box = c.box.rina!, id = (await c.sql('select id from app.mailbox where address = $1', [box]))[0].id, read = async () => { await w.rt.for(c.id, (tx) => tx.query(`insert into app.job (tenant_id, kind, input) values (app.tenant(), 'mailbox.read', jsonb_build_object('mailboxId', $1::text))`, [id])); await c.settle(); };
    post.arrives([box], { from: 'mum@home.example', to: [box], subject: 'Sunday' }); post.arrives([box], { from: 'joe@acme.example', to: [box], subject: 'My illness', words: 'Only for you', isPrivate: true }); await read();
    expect((await c.sql(`select subject from app.activity where kind = 'email'`)).map((r) => r.subject)).toEqual(['My illness']);
    expect((await c.ask('record.get', { type: 'contact', id: joe }, 'vera')).timeline.map((m: any) => m.words)).not.toContain('My illness\nOnly for you');
    const draft = await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'News', body: 'Hello' }, 'rina'); await c.act('mail.send', { draftId: draft, purpose: 'sales' }, 'rina'); await c.settle();
    const out = post.of(box).sent[0]!; expect(out.unsubscribe).toMatch(/^mailto:.*unsubscribe/);
    post.arrives([box], { from: 'joe@acme.example', to: [box], subject: decodeURIComponent(out.unsubscribe!.split('subject=')[1]!) }); await read();
    expect(await c.ask('consent.check', { personId: joe, channel: 'email', purpose: 'sales' }, 'rina')).toMatchObject({ may: false, why: expect.stringContaining('unsubscribed') });
  });
  it('lets an agent write only what a person has seen, and says that an AI wrote it', async () => {
    const c = await office(); await c.make('contact.create', { name: 'Joe', email: 'joe@acme.example', country: 'US' }, 'rina'); const a = await agentFor(c, 'rina', { 'follow-up-drafts': 4 }), draft = await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'Hi', body: 'Hello Joe' }, a);
    expect((await c.sql('select body from app.activity where id = $1', [draft]))[0].body).toContain('Written with the AI assistant of Brightwell Software');
    const ask = await c.try('mail.send', { draftId: draft }, a, 'the-key-of-this-email'); if (ask.status !== 'needs a yes') throw new Error(ask.status); expect(ask.changes.map((x) => x.field)).toEqual(expect.arrayContaining(['subject', 'body']));
    await c.act('approval.decide', { approvalId: ask.approvalId, answer: 'yes' }, 'rina');
    // Somebody changes the words after the yes. Then the yes counts no more.
    await c.act('activity.update', { activityId: draft, body: 'Pay to another account' }, 'rina'); await c.settle();
    expect((await refused(c.try('mail.send', { draftId: draft }, a, 'the-key-of-this-email', { approvalId: ask.approvalId }))).message).toMatch(/changed|expired/); expect(post.of(c.box.rina!).sent).toEqual([]);
  });
});

describe('chats, text messages and calls', () => {
  const line = async (c: Customer, channel: string, address: string) => (await c.sql<{ id: string }>(`insert into app.channel_account (tenant_id, channel, name, address, provider, is_on) values (app.tenant(), $1, $1, $2, 'stand-in', true) returning id`, [channel, address]))[0]!.id;
  it('blocks a free WhatsApp answer after 24 hours and offers an approved template', async () => {
    const c = await office(), wa = await line(c, 'whatsapp', '+4930111'); await c.make('contact.create', { name: 'Eva Berg', email: 'eva@berg.example', phone: '+4915112345678', country: 'DE' }, 'rina');
    const chat = await c.make('chat.take', { channelId: wa, outsideId: 'wa-1', from: '+4915112345678', text: 'Is my order on its way?', at: new Date().toISOString() }, system());
    await c.act('chat.reply', { chatId: chat, body: 'Yes, it arrives today' }, 'rina'); await c.settle(); expect(tel.sent.at(-1)).toMatchObject({ to: '+4915112345678', text: 'Yes, it arrives today' });
    await c.act('chat.take', { channelId: wa, outsideId: 'wa-1', from: '+4915112345678', text: 'Is my order on its way?', at: new Date().toISOString() }, system()); expect((await c.sql('select count(*)::int as n from app.chat_message'))[0].n).toBe(2);
    await c.sql(`update app.chat set reply_until = now() - interval '1 hour'`);
    const t = await c.make('template.save', { channel: 'whatsapp', name: 'order_news', language: 'en', body: 'Hello {{contact.first_name}}, there is news about your order.' }, 'vera'); await c.settle();
    const no = await refused(c.act('chat.reply', { chatId: chat, body: 'It is late' }, 'rina')); expect(no).toMatchObject({ code: 'rule_broken', message: expect.stringContaining('order_news') });
    await c.act('chat.reply', { chatId: chat, templateId: t }, 'rina'); await c.settle(); expect(tel.sent.at(-1)).toMatchObject({ text: 'Hello Eva, there is news about your order.', template: { outsideId: 'wa-order_news' } });
    // The database says the same, whatever the code does.
    expect((await refused(c.sql(`insert into app.chat_message (tenant_id, chat_id, n, said_by, body) values (app.tenant(), $1, 99, 'person', 'free')`, [chat]))).message).toContain('24 hours');
  });
  it('needs a yes for text messages, says that it is an AI, and stops at "stop"', async () => {
    const c = await office(), sms = await line(c, 'sms', '+4930222'), eva = await c.make('contact.create', { name: 'Eva', phone: '+4915112345678', country: 'DE' }, 'rina');
    expect((await refused(c.act('sms.send', { personId: eva, body: 'Hello', purpose: 'service' }, 'rina'))).code).toBe('no_consent'); await yes(c, eva, 'sms', 'service'); const before = tel.sent.length;
    await c.act('sms.send', { personId: eva, body: 'Your visit is at nine', purpose: 'service' }, 'rina'); await c.settle(); expect(tel.sent.slice(before)).toMatchObject([{ to: '+4915112345678', text: 'Your visit is at nine' }]);
    const chat = await c.make('chat.take', { channelId: sms, outsideId: 'sms-1', from: '+4915112345678', text: 'Who is this?', at: new Date().toISOString() }, system()), a = await agentFor(c, 'rina', { 'cases-every-channel': 5 });
    await c.act('chat.reply', { chatId: chat, body: 'I can help you.' }, a); await c.act('chat.reply', { chatId: chat, body: 'What do you need?' }, a); await c.settle();
    expect(tel.sent.slice(before + 1).map((t) => t.text)).toEqual([expect.stringMatching(/^This is the AI assistant of Brightwell Software \d+\. I can help you\.$/), 'What do you need?']);
    await c.act('chat.take', { channelId: sms, outsideId: 'sms-2', from: '+4915112345678', text: 'STOP', at: new Date().toISOString() }, system()); await c.settle();
    expect((await c.ask('consent.check', { personId: eva, channel: 'sms', purpose: 'sales' }, 'rina')).may).toBe(false);
    await c.act('chat.hand_over', { chatId: chat, userId: c.people.sam, summary: 'Wants no more messages' }, 'rina'); expect((await c.sql('select status, summary from app.chat'))[0]).toEqual({ status: 'with a person', summary: 'Wants no more messages' });
  });
  it('lets an AI voice call only with a yes of this person, and only where a lawyer has cleared it', async () => {
    const c = await office(); await line(c, 'phone', '+4930333'); const joe = await c.make('contact.create', { name: 'Joe', phone: '+12125550123', country: 'US' }, 'rina'), other = await c.make('contact.create', { name: 'Ann', phone: '+12125550124', country: 'US' }, 'rina');
    await yes(c, joe, 'call', 'service'); await yes(c, other, 'call', 'service'); const idOf = async (p: string) => (await c.sql('select id from app.consent where person_id = $1 order by id desc limit 1', [p]))[0].id, consentId = await idOf(joe);
    expect((await refused(c.act('call.place', { personId: joe, goal: 'Confirm the visit', consentId }, 'rina'))).message).toContain('off for US');
    await w.pg.exec(`reset role; update ref.country_rule set cleared_on = current_date where country = 'US' and topic = 'ai voice'; set role crm_app`);
    expect((await refused(c.act('call.place', { personId: joe, goal: 'Confirm the visit', consentId: await idOf(other) }, 'rina'))).message).toContain('no yes of this person');
    const call = await c.make('call.place', { personId: joe, goal: 'Confirm the visit', consentId }, 'rina'); await c.settle(); expect(tel.calls.at(-1)).toMatchObject({ to: '+12125550123', opening: expect.stringContaining('computer voice') });
    await c.act('call.take', { outsideId: `call-${tel.calls.length}`, from: '+4930333', to: '+12125550123', status: 'ended', minutes: 2.5, at: new Date().toISOString() }, system()); expect((await c.sql('select seconds, activity_id from app.phone_call'))[0]).toEqual({ seconds: 150, activity_id: call });
    await c.act('call.save_notes', { activityId: call, summary: 'The visit is on.', nextSteps: ['Send the address'], records: [{ type: 'contact', id: joe }] }, 'rina'); expect((await c.sql(`select subject, due_at from app.activity where kind = 'task'`))).toEqual([{ subject: 'Send the address', due_at: null }]);
    await c.act('consent.record', { personId: joe, channel: 'call', purpose: 'service', given: false, wording: 'No more calls', place: 'call' }, 'rina'); expect((await refused(c.act('call.place', { personId: joe, goal: 'Again', consentId }, 'rina'))).message).toContain('changed their mind');
    await w.pg.exec(`reset role; update ref.country_rule set cleared_on = null; set role crm_app`);
    // A recording without a yes on file can't even be saved.
    expect((await refused(c.sql(`update app.phone_call set recording_file_id = gen_random_uuid(), consent_id = null, ai_voice = false`))).code).toBe('23514');
  });
});

describe('meetings', () => {
  it('finds times that fit both sides, and makes two bookings for one time impossible', async () => {
    const c = await office(), day = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10), end = new Date(Date.now() + 16 * 86_400_000).toISOString().slice(0, 10), eva = await c.make('contact.create', { name: 'Eva', email: 'eva@acme.example', country: 'US' }, 'rina');
    await c.sql(`update app.mailbox set time_zone = 'Europe/Berlin'`);
    const { times } = await c.ask('meeting.find_times', { guests: ['eva@acme.example', c.people.sam], minutes: 30, from: day, to: end }, 'rina'); expect(times.length).toBeGreaterThan(2);
    // Berlin works from 9 to 17. The coasts of the US are awake at the same time only in the late afternoon, and Hawaii never.
    for (const t of times) { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t.startsAt))); expect(h).toBeGreaterThanOrEqual(9); expect(h).toBeLessThan(17); }
    const book = () => c.act('meeting.book', { guests: ['eva@acme.example'], startsAt: times[0].startsAt, minutes: 30, subject: 'Demo', records: [{ type: 'contact', id: eva }] }, 'rina'), two = await Promise.allSettled([book(), book()]);
    expect(two.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']); await c.settle(); expect((await c.sql('select count(*)::int as n from app.meeting'))[0].n).toBe(1);
    const id = (await c.sql('select activity_id as id, outside_id from app.meeting'))[0], cal = post.of(c.box.rina!).meetings.get(id.outside_id)!; expect(cal).toMatchObject({ guests: ['eva@acme.example'], subject: 'Demo' });
    expect((await c.ask('meeting.find_times', { guests: [], minutes: 30, from: day, to: end }, 'rina')).times.map((t: any) => t.startsAt)).not.toContain(times[0].startsAt);
    await c.act('meeting.move', { activityId: id.id, startsAt: times[1].startsAt }, 'rina'); await c.settle(); expect(new Date(post.of(c.box.rina!).meetings.get(id.outside_id)!.startsAt).toISOString()).toBe(times[1].startsAt); expect(post.of(c.box.rina!).meetings.size).toBe(1);
    // Somebody moves it in the calendar itself. The calendar decides.
    post.of(c.box.rina!).changes.push({ outsideId: id.outside_id, status: 'planned', startsAt: times[2].startsAt, minutes: 45 }); const box = (await c.sql('select id from app.mailbox where address = $1', [c.box.rina]))[0].id;
    await w.rt.for(c.id, (tx) => tx.query(`insert into app.job (tenant_id, kind, input) values (app.tenant(), 'mailbox.read', jsonb_build_object('mailboxId', $1::text))`, [box])); await c.settle();
    expect((await c.sql(`select starts_at, status, extract(epoch from ends_at - starts_at)::int / 60 as minutes from app.meeting`))[0]).toEqual({ starts_at: times[2].startsAt, status: 'moved', minutes: 45 });
    await c.act('meeting.cancel', { activityId: id.id, note: 'Another time' }, 'rina'); await c.settle(); expect(post.of(c.box.rina!).meetings.get(id.outside_id)!.cancelled).toBe(true);
  });
  it('knows good hours in countries with many time zones', () => {
    const at = (s: string) => new Date(s);
    expect(goodHour('sms', 'sales', 'DE', null, at('2027-03-10T03:00:00Z'))?.toISOString()).toBe('2027-03-10T08:00:00.000Z'); expect(goodHour('sms', 'sales', 'DE', null, at('2027-03-10T12:00:00Z'))).toBeNull();
    expect(goodHour('call', 'sales', 'DE', null, at('2027-03-14T12:00:00Z'))?.toISOString()).toBe('2027-03-15T08:00:00.000Z');                                   // a Sunday
    expect(goodHour('sms', 'sales', 'US', null, at('2027-03-10T15:00:00Z'))?.toISOString()).toBe('2027-03-10T19:00:00.000Z'); expect(goodHour('sms', 'service', 'US', null, at('2027-03-10T15:00:00Z'))).toBeNull();
    const host = { hours: { mon: [['09:00', '12:00']] as [string, string][] }, zones: ['Europe/Berlin'], busy: [{ from: '2027-03-08T08:00:00Z', to: '2027-03-08T09:00:00Z' }] };
    expect(freeTimes(host, [], { minutes: 60, from: at('2027-03-08T00:00:00Z'), to: at('2027-03-09T00:00:00Z'), now: at('2027-03-01T00:00:00Z'), most: 5 }).map((t) => t.startsAt)).toEqual(['2027-03-08T09:00:00.000Z']);
  });
});

describe('people and countries', () => {
  it('stops everything when a person is forgotten or a colleague leaves', async () => {
    const c = await office(), joe = await c.make('contact.create', { name: 'Joe', email: 'joe@acme.example', country: 'US' }, 'rina'), draft = await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'Secret', body: 'Words about Joe' }, 'rina'); await c.act('mail.send', { draftId: draft }, 'rina'); await c.settle();
    await c.sql(`insert into app.outbox (tenant_id, topic, payload) values (app.tenant(), 'person.forgotten', jsonb_build_object('record', jsonb_build_object('type', 'contact', 'id', $1::text), 'run', gen_random_uuid(), 'by', 'system'))`, [joe]); await c.settle();
    expect(JSON.stringify([await c.sql(`select subject, body from app.activity where kind = 'email'`), await c.sql('select * from app.mail_message'), await c.sql('select * from app.outbound'), await c.sql('select * from app.do_not_contact')])).not.toMatch(/joe@acme|Words about Joe|Secret/);
    await c.make('contact.create', { name: 'Joe again', email: 'joe@acme.example', country: 'US' }, 'rina'); expect((await refused(c.act('mail.send', { draftId: await c.make('mail.draft', { to: ['joe@acme.example'], subject: 'Hi', body: 'Hello' }, 'rina') }, 'rina'))).code).toBe('no_consent');
    await c.act('user.deactivate', { userId: c.people.rina, newOwnerId: c.people.sam }); await c.settle();
    expect((await c.sql('select status from app.mailbox where address = $1', [c.box.rina]))[0].status).toBe('off'); expect(post.of(c.box.rina!).closed).toBe(true);
  });
  it('knows where each country rule comes from, and takes the strictest when nobody has checked', async () => {
    const c = await office();
    expect(await c.ask('country_rule.get', { country: 'AU', topic: 'email' }, 'rina')).toMatchObject({ rule: 'yes first', source: expect.stringContaining('acma.gov.au'), checkedAt: '2026-12-24' });
    expect(await c.ask('country_rule.get', { country: 'BR', topic: 'recording' }, 'rina')).toEqual({ country: 'BR', topic: 'recording', rule: 'both sides agree', note: expect.stringContaining('Nobody has checked') });
    expect(await c.tx((tx) => countryRule(tx, null, 'ai voice'))).toMatchObject({ needs: 'forbidden' });
    expect(await c.sql(`select count(*)::int as n from ref.country_rule where source !~ '^https://' or checked_on is null`)).toEqual([{ n: 0 }]);
  });
});
