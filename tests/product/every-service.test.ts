import { signedIn } from '../../src/messages/module.ts';
import { everyAction, type Case, type Scene } from './every.ts';
import { identityServer, postOffice, telephone } from './stand-ins.ts';
import { awake } from './world.ts';

const post = postOffice(), tel = telephone(), home = identityServer(), HOURS = { mon: [['09:00', '18:00']], tue: [['09:00', '18:00']] };
/** A customer's person whom we may write to. */
const joe = (s: Scene) => { const n = s.n; return s.contact({ name: `Joe ${n}`, email: `joe${n}@acme.example`, country: awake() }, 'ben'); };
const open = async (s: Scene, more: object = {}, who = 'ben') => s.c.make('case.create', { subject: `Printer ${s.n} is broken`, channel: 'web', contactId: await joe(s), body: 'It makes a noise.', ...more }, who);
const solved = async (s: Scene) => { const id = await open(s); await s.c.act('case.solve', { caseId: id, how: 'A new cable' }, 'ben'); return id; };
const version = async (s: Scene, id: string) => (await s.c.sql<{ v: number }>('select version as v from app.support_case where id = $1', [id]))[0]!.v;
const hours = (s: Scene) => s.one('select id from app.work_hours order by id limit 1');
const site = (s: Scene) => s.one('select id from app.help_site order by id limit 1');
const article = async (s: Scene) => { const n = s.n; return s.c.make('article.draft', { siteId: await site(s), slug: `reset-${n}`, language: 'en', title: `Reset number ${n}`, body: 'Press the button for ten seconds.' }, 'noor'); };
const CASES: Record<string, Case> = {
  'case.create': async (s) => ({ input: { subject: 'The app is slow', channel: 'web', contactId: await joe(s), priority: 'high', body: 'It takes a minute.' }, who: 'ben', stays: ['number_counter'] }),
  'case.update': async (s) => { const id = await open(s); return { input: { caseId: id, version: await version(s, id), change: { priority: 'urgent' } }, who: 'ben' }; },
  'case.assign': async (s) => ({ input: { caseId: await open(s), giveTo: { type: 'app_user', id: s.id('noor') } }, who: 'ben' }),
  'case.reply': async (s) => ({ input: { caseId: await open(s), body: 'Please turn it off and on again.' }, who: 'ben' }),
  'case.solve': async (s) => ({ input: { caseId: await open(s), how: 'It needed a new cable' }, who: 'ben' }),
  'case.reopen': async (s) => ({ input: { caseId: await solved(s), why: 'It broke again' }, who: 'ben' }),
  'case.merge': async (s) => { const person = await joe(s); return { input: { keepId: await open(s, { contactId: person }), otherId: await open(s, { contactId: person }) } }; },
  'case.escalate': async (s) => ({ input: { caseId: await open(s), why: 'The customer waits for a week' }, who: 'ben' }),
  'case.propose_goodwill': async (s) => ({ input: { caseId: await open(s), amount: { amount: '50.00', currency: 'EUR' }, why: 'The printer was broken for a week' }, who: 'ben' }),
  'case.take_message': async (s) => ({ input: { channel: 'portal', contactId: await joe(s), subject: 'Where is my bill?', body: 'I can not find it.' } }),
  'survey.send': async (s) => { const id = await solved(s); await s.c.act('consent.record', { personId: await s.one('select contact_id as id from app.support_case where id = $1', [id]), channel: 'email', purpose: 'sales', given: true, wording: 'Yes, ask me how it went', place: 'phone call' }, 'ben'); return { input: { caseId: id }, who: 'ben' }; },
  'survey.take_answer': async (s) => ({ input: { caseId: await solved(s), score: 5, words: 'Very fast' } }),
  'queue.save': (s) => ({ input: { name: `Repairs ${s.n}`, memberIds: [s.id('ben')], atOnce: 3, when: { field: 'priority', is: '=', value: 'urgent' } } }),
  'service_target.save': async (s) => ({ input: { name: `Gold ${s.n}`, priority: 'high', kind: 'first answer', minutes: 60, workHoursId: await hours(s), warnAt: 0.5, escalateTo: s.id('noor') } }),
  'work_hours.save': (s) => ({ input: { name: `Tokyo ${s.n}`, timeZone: 'Asia/Tokyo', week: HOURS, holidays: [{ day: '2027-01-01', name: 'New Year' }] } }),
  'macro.save': (s) => ({ input: { name: `Broken cable ${s.n}`, steps: [{ do: 'set', field: 'priority', value: 'low' }, { do: 'answer', body: 'Hello {{contact.first_name}}, a new cable is on its way.' }] } }),
  'macro.run': async (s) => ({ input: { macroId: await s.c.make('macro.save', { name: `Easy ${s.n}`, steps: [{ do: 'set', field: 'priority', value: 'low' }, { do: 'note', body: 'Looked at it' }, { do: 'task', subject: 'Call them', inDays: 2 }] }), caseId: await open(s) }, who: 'ben' }),
  'help_site.save': (s) => ({ input: { name: `Second help ${s.n}`, host: `second-${s.n}`, languages: ['en', 'de'], isOn: true } }),
  'article.draft': async (s) => ({ input: { siteId: await site(s), slug: `new-${s.n}`, language: 'en', title: 'Something new', body: 'How it works.' }, who: 'ben' }),
  'article.publish': async (s) => ({ input: { articleId: await article(s), version: 1, forWhom: 'everyone' }, who: 'noor' }),
  'portal_user.invite': async (s) => ({ input: { contactId: await joe(s) }, who: 'ben' }),
  'portal_user.switch_off': async (s) => ({ input: { portalUserId: await s.c.make('portal_user.invite', { contactId: await joe(s) }, 'ben') } }),
};
everyAction(['service'], CASES, { ports: { mailboxes: post.mailboxes, texts: tel.texts, phone: tel.phone, identity: home.identity }, prepare: async (s) => {
  const roles = { noor: 'Service manager', ben: 'Service' } as const;
  for (const [who, name] of Object.entries(roles)) s.c.people[who] = await s.c.make('user.invite', { email: `${who}@example.test`, name: who === 'noor' ? 'Noor' : 'Ben', roleIds: [await s.role(name)], ...(who === 'ben' ? { managerId: s.id('noor') } : {}) });
  const team = await s.one(`insert into app.team (tenant_id, name) values (app.tenant(), 'Service') returning id`), box = await s.c.make('mailbox.connect', { kind: 'gmail', address: 'help@ours.example', teamId: team });
  await signedIn(s.w.rt, s.c.id, box);
  await s.c.act('queue.save', { queueId: await s.one('select id from app.queue'), name: 'Support', memberIds: [], fromMailboxes: [box] });
} });
