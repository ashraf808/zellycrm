import { system } from '../../src/core/action.ts';
import { signedIn } from '../../src/messages/module.ts';
import { everyAction, type Case, type Scene } from './every.ts';
import { postOffice, telephone } from './stand-ins.ts';

const post = postOffice(), tel = telephone(), YEAR = { from: '2026-01-01', to: '2027-12-31' }, usd = (amount: string) => ({ amount, currency: 'USD' });
const stage = (s: Scene, name = 'New') => s.one('select id from app.stage where name = $1 and retired_at is null order by id limit 1', [name]);
const deal = async (s: Scene, more: object = {}) => s.c.make('deal.create', { name: `Deal ${s.n}`, accountId: await s.account(), stageId: await stage(s), amount: usd('1000'), ...more }, 'rina');
const product = (s: Scene) => s.c.make('product.save', { code: `SEAT-${s.n}`, name: `Seat ${s.n}`, kind: 'recurring', unit: 'seat' });
const rule = (s: Scene, more: object = {}) => s.c.make('routing_rule.save', { type: 'lead', place: s.n, when: {}, giveTo: { type: 'app_user', id: s.id('rina') }, ...more });
const letter = (s: Scene) => s.c.make('template.save', { channel: 'email', name: `Letter ${s.n}`, language: 'en', subject: 'Hello {{contact.first_name}}', body: 'Do you have ten minutes, {{contact.first_name}}?' }, 'vera');
const sequence = async (s: Scene, more: object = {}) => s.c.make('sequence.save', { name: `Row ${s.n}`, steps: [{ kind: 'email', waitDays: 0, templateId: await letter(s) }, { kind: 'call', waitDays: 3, words: 'Ask about the demo' }], sendHours: {}, isOn: true, ...more }, 'vera');
const forecast = (s: Scene, who = 'rina') => s.c.make('forecast.submit', { period: YEAR, kind: 'commit', said: usd('5000') }, who);
const plan = async (s: Scene) => s.c.make('territory.draft', { name: `Plan ${s.n}`, startsOn: '2026-01-01', territories: [{ name: 'North', when: { field: 'country', is: '=', value: 'DE' }, people: [s.id('sam')] }] }, 'vera');
const CASES: Record<string, Case> = {
  'deal.create': async (s) => ({ input: { name: 'Berg renewal', accountId: await s.account(), stageId: await stage(s), amount: usd('1000'), closeDate: '2027-01-31' }, who: 'rina' }),
  'deal.update': async (s) => ({ input: { dealId: await deal(s), version: 1, change: { name: 'A better name', forecast: 'commit' } }, who: 'rina' }),
  'deal.change_stage': async (s) => ({ input: { dealId: await deal(s), stageId: await stage(s, 'Won'), version: 1 }, who: 'rina' }), 'deal.set_next_step': async (s) => ({ input: { dealId: await deal(s), nextStep: 'Call Eva', version: 1 }, who: 'rina' }),
  'pipeline.update': (s) => ({ input: { name: `Partners ${s.n}`, stages: [{ name: 'Open' }, { name: 'Yes', kind: 'won', needsFields: ['amount'] }, { name: 'No', kind: 'lost' }] } }),
  'deal.set_team': async (s) => ({ input: { dealId: await deal(s), members: [{ userId: s.id('sam'), job: 'engineer', access: 'write' }] }, who: 'rina' }),
  'deal.set_splits': async (s) => ({ input: { dealId: await deal(s), splits: [{ userId: s.id('rina'), share: 0.6 }, { userId: s.id('sam'), share: 0.4 }] }, who: 'rina' }),
  'deal.set_products': async (s) => ({ input: { dealId: await deal(s, { amount: undefined }), products: [{ productId: await product(s), quantity: 3, amount: 40, per: 'month' }] }, who: 'rina' }),
  'playbook.save': (s) => ({ input: { name: `Large deals ${s.n}`, when: { field: 'amount', is: '>', value: 50_000 }, steps: [{ title: 'Meet them', doneWhen: { field: 'next_step', is: 'filled' } }, { title: 'Show the product' }] }, who: 'vera' }),
  'playbook.set_step': async (s) => { await s.c.act('playbook.save', { name: `Mine ${s.n}`, when: { field: 'name', is: 'has', value: 'Special' }, steps: [{ title: 'One' }, { title: 'Two' }] }, 'vera'); const dealId = await deal(s, { name: 'Special case' }); await s.c.settle(); return { input: { dealId, step: 2 }, who: 'rina' }; },
  'lead.score': async (s) => ({ input: { leadId: await s.lead({ company: 'Berg' }) }, who: 'rina' }), 'lead.route': async (s) => { const leadId = await s.lead({ ownerId: s.id('vera') }, 'vera'); await rule(s); return { input: { leadId }, who: 'vera' }; },
  'assignment.accept': async (s) => { const leadId = await s.lead({ ownerId: s.id('vera') }, 'vera'); await rule(s); await s.c.act('lead.route', { leadId }, 'vera'); return { input: { assignmentId: await s.one('select id from app.assignment where record_id = $1', [leadId]) }, who: await s.one('select user_id as id from app.assignment where record_id = $1', [leadId]) }; },
  'score_model.publish': () => ({ input: { type: 'lead', factors: [{ why: 'names a company', points: 40, when: { field: 'company', is: 'filled' } }, { why: 'wrote to us', points: 30, happened: { kind: 'email', days: 14 } }] } }),
  'routing_rule.save': (s) => ({ input: { type: 'lead', place: 900 + s.n, when: { field: 'country', is: '=', value: 'DE' }, giveTo: { type: 'app_user', id: s.id('sam') }, answerMinutes: 30 } }),
  'forecast.submit': () => ({ input: { period: YEAR, kind: 'commit', said: usd('5000'), note: 'Two are sure' }, who: 'rina' }), 'forecast.adjust': async (s) => ({ input: { forecastId: await forecast(s), said: usd('4000'), reason: 'One is late' }, who: 'vera' }),
  'quota.set': (s) => ({ input: { userId: s.id('rina'), metric: 'revenue', period: YEAR, amount: 100_000, currency: 'USD' } }), 'fx_rate.load': (s) => ({ input: { day: `2026-01-${String(10 + (s.n % 18))}`, rates: [{ from: 'EUR', to: 'USD', rate: 1.08 }, { from: 'EUR', to: 'GBP', rate: 0.85 }] } }),
  'territory.draft': (s) => ({ input: { name: `Next year ${s.n}`, startsOn: '2027-01-01', territories: [{ name: 'Europe', when: { field: 'country', is: 'in', value: ['DE', 'FR'] }, people: [s.id('rina')] }, { name: 'Germany', parent: 'Europe', when: { field: 'country', is: '=', value: 'DE' }, people: [{ userId: s.id('sam'), job: 'owner' }] }] }, who: 'vera' }),
  'territory.apply': async (s) => { await s.account({ country: 'DE' }); const planId = await plan(s); await s.c.settle(); return { input: { planId }, who: 'vera' }; },
  'sequence.save': async (s) => ({ input: { name: `First contact ${s.n}`, steps: [{ kind: 'email', waitDays: 0, templateId: await letter(s) }, { kind: 'task', waitDays: 2, words: 'Look them up' }], sendHours: { mon: [['09:00', '17:00']] }, mostADay: 20 }, who: 'vera' }),
  'sequence.start_people': async (s) => ({ input: { sequenceId: await sequence(s), people: [{ type: 'lead', id: await s.lead({ email: `l${s.n}@there.example`, country: 'US' }) }] }, who: 'rina' }),
  'sequence.stop_person': async (s) => {
    const id = await s.lead({ email: `l${s.n}@there.example`, country: 'US' }); await s.c.act('sequence.start_people', { sequenceId: await sequence(s), people: [{ type: 'lead', id }] }, 'rina'); await s.c.settle();
    return { input: { personRunId: await s.one('select id from app.sequence_person where person_id = $1', [id]), why: 'They called me' }, who: 'rina' };
  },
};
everyAction(['sales'], CASES, { ports: { mailboxes: post.mailboxes, texts: tel.texts, phone: tel.phone }, prepare: async (s) => { await signedIn(s.w.rt, s.c.id, await s.c.make('mailbox.connect', { kind: 'gmail', address: 'rina@ours.example' }, 'rina')); void system; } });
