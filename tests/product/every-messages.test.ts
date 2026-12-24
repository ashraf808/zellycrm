import { system } from '../../src/core/action.ts';
import { signedIn } from '../../src/messages/module.ts';
import { everyAction, type Case, type Scene } from './every.ts';
import { postOffice, telephone } from './stand-ins.ts';

const post = postOffice(), tel = telephone(), soon = (s: Scene, hours = 0) => { const d = new Date(Date.now() + (20 + s.n) * 86_400_000); d.setUTCHours(10 + hours, 0, 0, 0); return d.toISOString(); };
const joe = async (s: Scene, more: object = {}) => { const n = s.n, email = `joe${n}@acme.example`, phone = `+1212555${1000 + n}`; return { id: await s.contact({ email, phone, country: 'US', ...more }), email, phone }; };
const draft = async (s: Scene) => s.c.make('mail.draft', { to: [(await joe(s)).email], subject: 'Hello', body: 'Some words' }, 'rina');
const box = (s: Scene) => s.one(`select id from app.mailbox where user_id = $1 and status = 'on' order by id limit 1`, [s.id('rina')]);
const line = (s: Scene, channel: string) => s.one('select id from app.channel_account where channel = $1', [channel]);
const meet = async (s: Scene) => s.c.make('meeting.book', { guests: [(await joe(s)).email], startsAt: soon(s), minutes: 30, subject: 'Demo' }, 'rina');
const mail = async (s: Scene) => ({ mailboxId: await box(s), outsideId: `m${s.n}`, from: (await joe(s)).email, to: ['rina@ours.example'], subject: 'A question', words: 'How much is it?', sentAt: '2026-12-01T10:00:00Z' });
const chat = async (s: Scene) => s.c.make('chat.take', { channelId: await line(s, 'whatsapp'), outsideId: `w${s.n}`, from: (await joe(s)).phone, text: 'Hello?', at: new Date().toISOString() }, system());
const yes = async (s: Scene, personId: string, channel: string) => s.c.make('consent.record', { personId, channel, purpose: 'service', given: true, wording: 'Yes please', place: 'fair' }, 'rina');
const CASES: Record<string, Case> = {
  'mail.draft': async (s) => ({ input: { to: [(await joe(s)).email], subject: 'Hello', body: 'Some words', records: [{ type: 'account', id: await s.account() }] }, who: 'rina' }), 'mail.send': async (s) => ({ input: { draftId: await draft(s) }, who: 'rina' }),
  'mail.file': async (s) => ({ input: { activityId: await draft(s), records: [{ type: 'account', id: await s.account() }] }, who: 'rina' }),
  'thread.assign': async (s) => { await s.c.act('mail.take', await mail(s), system()); return { input: { threadId: await s.one('select id from app.mail_thread order by id desc limit 1'), userId: s.id('sam') } }; },
  'consent.record': async (s) => ({ input: { personId: (await joe(s)).id, channel: 'email', purpose: 'sales', given: true, wording: 'Yes, write to me', place: 'fair in Munich' }, who: 'rina' }),
  'mailbox.connect': (s) => ({ input: { kind: 'gmail', address: `box${s.n}@ours.example` } }), 'mailbox.disconnect': async (s) => ({ input: { mailboxId: await s.c.make('mailbox.connect', { kind: 'gmail', address: `box${s.n}@ours.example` }) } }),
  'template.save': (s) => ({ input: { channel: 'email', name: `Welcome ${s.n}`, language: 'en', subject: 'Welcome', body: 'Hello {{contact.first_name}}' }, who: 'vera' }),
  'mail.take': async (s) => ({ input: await mail(s) }),
  'mail.take_report': async (s) => { await s.c.act('mail.send', { draftId: await draft(s) }, 'rina'); await s.c.settle(); return { input: { outsideId: (await s.c.sql(`select provider_id as id from app.outbound where status = 'sent' and activity_id is not null order by id desc limit 1`))[0].id, kind: 'bounced', why: 'no such mailbox', at: new Date().toISOString() } }; },
  'meeting.book': async (s) => ({ input: { guests: [(await joe(s)).email, 'sam@example.test'], startsAt: soon(s), minutes: 30, subject: 'Demo', place: 'Video' }, who: 'rina' }), 'meeting.move': async (s) => ({ input: { activityId: await meet(s), startsAt: soon(s, 3) }, who: 'rina' }), 'meeting.cancel': async (s) => ({ input: { activityId: await meet(s), note: 'Another day' }, who: 'rina' }),
  'meeting_page.save': (s) => ({ input: { slug: `rina-${s.n}`, minutes: 30, openHours: { mon: [['09:00', '12:00']] }, daysAhead: 14 }, who: 'rina' }),
  'meeting.take': async (s) => ({ input: { mailboxId: await box(s), outsideId: `cal${s.n}`, startsAt: soon(s), minutes: 45, status: 'planned', subject: 'From the calendar', guests: [(await joe(s)).email] } }),
  'chat.take': async (s) => ({ input: { channelId: await line(s, 'whatsapp'), outsideId: `w${s.n}`, from: (await joe(s)).phone, text: 'Is anybody there?', at: new Date().toISOString() } }), 'chat.reply': async (s) => ({ input: { chatId: await chat(s), body: 'Yes, how can I help?' }, who: 'rina' }), 'chat.hand_over': async (s) => ({ input: { chatId: await chat(s), userId: s.id('sam'), summary: 'Asks for a price' }, who: 'rina' }),
  'sms.send': async (s) => { const p = await joe(s); await yes(s, p.id, 'sms'); return { input: { personId: p.id, body: 'Your visit is at nine', purpose: 'service' }, who: 'rina' }; },
  'call.place': async (s) => { const p = await joe(s); await yes(s, p.id, 'call'); return { input: { personId: p.id, goal: 'Confirm the visit', consentId: await s.one('select id from app.consent where person_id = $1', [p.id]) }, who: 'rina' }; },
  'call.take': async (s) => ({ input: { outsideId: `c${s.n}`, from: (await joe(s)).phone, to: '+4930333', status: 'ended', minutes: 4, at: '2026-12-01T10:00:00Z' } }),
  'call.save_notes': async (s) => ({ input: { activityId: await s.c.make('call.take', { outsideId: `c${s.n}`, from: (await joe(s)).phone, to: '+4930333', status: 'ended', minutes: 4, at: '2026-12-01T10:00:00Z' }, system()), summary: 'They want 40 seats', nextSteps: ['Send a quote'], records: [{ type: 'account', id: await s.account() }] }, who: 'admin' }),
};
everyAction(['messages'], CASES, { ports: { mailboxes: post.mailboxes, texts: tel.texts, phone: tel.phone }, prepare: async (s) => {
  for (const who of ['rina', 'sam']) await signedIn(s.w.rt, s.c.id, await s.c.make('mailbox.connect', { kind: 'gmail', address: `${who}@ours.example` }, who));
  for (const [channel, address] of [['whatsapp', '+4930111'], ['sms', '+4930222'], ['phone', '+4930333']]) await s.c.sql(`insert into app.channel_account (tenant_id, channel, name, address, provider, is_on) values (app.tenant(), $1, $1, $2, 'stand-in', true)`, [channel, address]);
  await s.w.pg.exec(`reset role; update ref.country_rule set cleared_on = current_date where country = 'US' and topic = 'ai voice'; set role crm_app`);
} });
