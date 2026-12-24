// A made-up company with made-up customers, so that every screen has something to show. Everything goes in through the same actions that people use.
// All addresses end in .test, which never leads anywhere, and the phone numbers belong to ranges that are kept free for stories.
import { randomUUID } from 'node:crypto';
import { system, type Actor, type Ref } from '../../src/core/action.ts';
import { settle } from '../../src/core/jobs.ts';
import type { Runtime } from '../../src/core/runtime.ts';
import type { MadeUp } from './identity.ts';

export const PEOPLE = [
  { key: 'ada', name: 'Ada Moreau', job: 'Admin', role: 'Admin' }, { key: 'vera', name: 'Vera Lind', job: 'Head of sales', role: 'Sales manager' },
  { key: 'rina', name: 'Rina Das', job: 'Sales', role: 'Sales', boss: 'vera' }, { key: 'sam', name: 'Sam Ortiz', job: 'Sales', role: 'Sales', boss: 'vera' },
  { key: 'noor', name: 'Noor Haddad', job: 'Head of service', role: 'Service manager' }, { key: 'ben', name: 'Ben Okafor', job: 'Service', role: 'Service', boss: 'noor' },
  { key: 'mia', name: 'Mia Lindqvist', job: 'Marketing', role: 'Marketing' }, { key: 'leo', name: 'Leo Park', job: 'Only looks', role: 'Reader' },
] as const;
export const madeUp = (): MadeUp[] => [...PEOPLE.map((p) => ({ email: `${p.key}@brightwell.test`, name: p.name, note: p.job })), { email: 'finn@northfield.test', name: 'Finn Aalto', note: 'Admin of another company, Northfield Systems' }];

/** The same numbers at every start, so that two people see the same company. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const COMPANIES: readonly [string, string, string][] = [
  ['Hafen Logistik', 'DE', 'hafen.test'], ['Acme Tools', 'US', 'acme.test'], ['Sato Kogyo', 'JP', 'sato.test'], ['Lumen Dairy', 'GB', 'lumen.test'], ['Peak Rentals', 'US', 'peak.test'], ['Nordlicht Energie', 'DE', 'nordlicht.test'], ['Bluebird Clinics', 'GB', 'bluebird.test'],
  ['Marisol Hotels', 'ES', 'marisol.test'], ['Kestrel Aerospace', 'US', 'kestrel.test'], ['Atelier Dubois', 'FR', 'dubois.test'], ['Tulip Foods', 'NL', 'tulip.test'], ['Harbour Insurance', 'IE', 'harbour.test'], ['Fjord Outdoor', 'NO', 'fjord.test'], ['Verde Pharma', 'IT', 'verde.test'],
  ['Sparrow Books', 'GB', 'sparrow.test'], ['Quarry Stone', 'US', 'quarry.test'], ['Helix Labs', 'CH', 'helix.test'], ['Copperline Rail', 'AU', 'copperline.test'], ['Maple Credit Union', 'CA', 'maple.test'], ['Orchard Schools', 'NZ', 'orchard.test'], ['Baltic Timber', 'EE', 'baltic.test'],
  ['Sunhill Solar', 'US', 'sunhill.test'], ['Granite Bank', 'AT', 'granite.test'], ['Willow Homes', 'GB', 'willow.test'], ['Cobalt Chemicals', 'BE', 'cobalt.test'], ['Redwood Paper', 'SE', 'redwood.test'], ['Lantern Media', 'US', 'lantern.test'], ['Pebble Toys', 'DK', 'pebble.test'],
];
const FIRST = ['Jonas', 'Mei', 'Olga', 'Tom', 'Aisha', 'Carl', 'Lucia', 'Hiro', 'Emma', 'Pavel', 'Noa', 'Diego', 'Ingrid', 'Samir', 'Clara', 'Owen', 'Yuki', 'Marta', 'Felix', 'Zoe', 'Anton', 'Priya', 'Louis', 'Greta', 'Idris', 'Hanna', 'Marco', 'Elin', 'Viktor', 'Rosa'];
const LAST = ['Weber', 'Sato', 'Reyes', 'Price', 'Khan', 'Boone', 'Ferri', 'Tanaka', 'Clark', 'Novak', 'Levi', 'Soto', 'Berg', 'Nasser', 'Vogel', 'Hughes', 'Mori', 'Costa', 'Brandt', 'Adler', 'Petrov', 'Nair', 'Martin', 'Holm', 'Diallo', 'Koch', 'Rossi', 'Strand', 'Orlov', 'Mendes'];
const JOBS = ['80 seats', 'pilot', 'renewal', 'add support', 'second site', 'new workshop', 'yearly plan', 'training package', 'data move', 'group contract'];
const NEXT = ['Call to agree on the start date', 'Send the revised offer', 'Show the new version to the team', 'Wait for the budget review', 'Get the signature of the board', 'Check the security questions', 'Plan the first workshop'];
const NOTES = ['They want to start before the summer.', 'The current tool ends in three months.', 'Price is fine. The legal team reads the contract.', 'They asked for a reference in the same industry.', 'The decision lies with the head of finance.', 'They liked the demo and want to try it with one team first.'];
const phoneIn = (country: string, n: number): string => (country === 'GB' ? `+44 20 7946 0${String(100 + n).slice(-3)}` : country === 'DE' ? `+49 30 23125${String(100 + n).slice(-3)}` : `+1 202 555 01${String(n % 100).padStart(2, '0')}`);

export async function madeUpCompany(rt: Runtime, today = new Date()): Promise<{ tenantId: string; other: string }> {
  const roll = dice(20270308), pick = <T>(l: readonly T[]): T => l[Math.floor(roll() * l.length)]!, day = (n: number) => new Date(today.getTime() + n * 86_400_000).toISOString().slice(0, 10), at = (n: number, h = 10) => `${day(n)}T${String(h).padStart(2, '0')}:00:00.000Z`;
  const tenantId = randomUUID(), other = randomUUID(), ids: Record<string, string> = {};
  const act = async (name: string, input: object, who: string | Actor = 'ada'): Promise<string> => {
    const actor: Actor = typeof who === 'string' ? { kind: 'person', id: ids[who]!, userId: ids[who]!, via: 'web' } : who, r = await rt.act(name, { tenantId, actor, input, retryKey: randomUUID() });
    if (r.status !== 'done') throw new Error(`${name}: ${r.status}`); return r.record.id;
  };
  const rows = <R>(sql: string, params: unknown[] = []): Promise<R[]> => rt.for(tenantId, async (tx) => (await tx.query<R>(sql, params)).rows);
  await rt.act('tenant.create', { tenantId: other, actor: system(), retryKey: randomUUID(), input: { name: 'Northfield Systems', homeRegion: 'eu-central', plan: 'standard', seats: 10, adminEmail: 'finn@northfield.test', adminName: 'Finn Aalto', country: 'FI', currency: 'EUR' } });
  await rt.act('tenant.create', { tenantId, actor: system(), retryKey: randomUUID(), input: { name: 'Brightwell Software', homeRegion: 'eu-central', plan: 'standard', seats: 40, adminEmail: 'ada@brightwell.test', adminName: 'Ada Moreau', country: 'DE', currency: 'EUR' } });
  ids.ada = (await rows<{ id: string }>('select id from app.app_user'))[0]!.id;
  const roles = new Map((await rows<{ id: string; name: string }>('select id, name from app.role')).map((r) => [r.name, r.id]));
  for (const p of PEOPLE.slice(1)) ids[p.key] = await act('user.invite', { email: `${p.key}@brightwell.test`, name: p.name, roleIds: [roles.get(p.role)], ...('boss' in p ? { managerId: ids[p.boss] } : {}) });
  await act('team.save', { name: 'Sales', memberIds: [ids.vera, ids.rina, ids.sam] }); await act('team.save', { name: 'Service', memberIds: [ids.noor, ids.ben] });
  await act('fx_rate.load', { day: day(-1), rates: [['USD', 1.12], ['GBP', 0.86], ['JPY', 167.4], ['CHF', 0.94], ['NOK', 11.6], ['SEK', 11.1], ['DKK', 7.46], ['AUD', 1.72], ['CAD', 1.55], ['NZD', 1.9]].map(([to, rate]) => ({ from: 'EUR', to, rate })) }, system());
  await act('field.create', { type: 'account', name: 'industry', label: 'Industry', kind: 'choice', settings: { choices: ['Logistics', 'Health', 'Retail', 'Energy', 'Finance', 'Education', 'Other'] }, holdsPersonalData: false, canFilter: true });
  await act('field.create', { type: 'contact', name: 'job_title', label: 'Job title', kind: 'text', holdsPersonalData: true });
  await settle(rt, tenantId);

  // What the company sells.
  const product = async (code: string, name: string, kind: string, per: string, amount: number, cost: number, book: string) => { const id = await act('product.save', { code, name, kind, unit: per === 'once' ? 'piece' : 'seat' }); await act('price.set', { priceBookId: book, productId: id, per, amount, cost }); return id; };
  const book = await act('price_book.save', { name: `Prices ${today.getUTCFullYear()}`, currency: 'EUR', fromDay: day(-60) }), seat = await product('SEAT', 'Seat', 'recurring', 'month', 50, 9, book), care = await product('CARE', 'Priority support', 'recurring', 'month', 8, 3, book), start = await product('START', 'Set-up and training', 'once', 'once', 2400, 1100, book);
  const policy = await act('approval_policy.save', { type: 'quote', name: 'High discount', when: { field: 'discount', is: '>', value: 0.1 }, steps: [{ who: 'manager', looksAt: ['net_total', 'discount'] }] });
  await act('discount_rule.save', { name: 'Up to 10% without asking', when: {}, highestDiscount: 0.1, ...(policy ? { policyId: policy } : {}) });
  await act('playbook.save', { name: 'Qualified deal', when: { field: 'amount', is: '>=', value: 20000 }, steps: [{ title: 'Agree on a next step', doneWhen: { field: 'next_step', is: 'filled' } }, { title: 'Name the person who decides' }, { title: 'Plan the first 30 days' }] });

  const stages = new Map((await rows<{ id: string; name: string }>('select id, name from app.stage')).map((s) => [s.name, s.id])), sellers = ['rina', 'sam', 'vera', 'rina', 'sam'] as const, accounts: { id: string; name: string; country: string; domain: string; owner: string; people: string[] }[] = [];
  let n = 0;
  for (const [name, country, domain] of COMPANIES) {
    const owner = sellers[accounts.length % sellers.length]!, id = await act('account.create', { name, country, domain, custom: { industry: pick(['Logistics', 'Health', 'Retail', 'Energy', 'Finance', 'Education', 'Other']) } }, owner), people: string[] = [];
    for (let i = 0; i < 1 + Math.floor(roll() * 3); i += 1) { const first = FIRST[n % FIRST.length]!, last = LAST[(n * 7 + 3) % LAST.length]!; n += 1; people.push(await act('contact.create', { name: `${first} ${last}`, email: `${first}.${last}@${domain}`.toLowerCase(), phone: phoneIn(country, n), country, accountIds: [id], custom: { job_title: pick(['Head of operations', 'Buyer', 'Head of finance', 'Team lead', 'Managing director', 'IT manager']) } }, owner)); }
    accounts.push({ id, name, country, domain, owner, people });
  }
  // Deals in every stage, some of them quiet for too long, some without a next step.
  const deals: { id: string; name: string; owner: string; account: (typeof accounts)[number]; stage: string }[] = [], order = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Proposal', 'Qualified', 'Negotiation', 'Lost', 'New'];
  for (let i = 0; i < 46; i += 1) {
    const account = accounts[(i * 5) % accounts.length]!, stage = order[i % order.length]!, what = JOBS[i % JOBS.length]!, name = `${account.name.split(' ')[0]}: ${what}`, amount = Math.round((3 + roll() * roll() * 140)) * 1000, currency = account.country === 'US' ? 'USD' : account.country === 'GB' ? 'GBP' : 'EUR';
    const id = await act('deal.create', { name, accountId: account.id, stageId: stages.get('New'), amount: { amount: String(amount), currency }, closeDate: day(stage === 'Won' || stage === 'Lost' ? 0 : Math.floor(roll() * 100) - 6) }, account.owner);
    if (stage !== 'New') await act('deal.change_stage', { dealId: id, stageId: stages.get(stage) }, account.owner);
    if (stage !== 'Won' && stage !== 'Lost' && i % 4 !== 1) await act('deal.set_next_step', { dealId: id, nextStep: pick(NEXT) }, account.owner);
    deals.push({ id, name, owner: account.owner, account, stage });
  }
  // What happened so far: calls, emails, meetings and notes of the last weeks.
  for (const [i, d] of deals.entries()) for (let k = 0; k < 1 + (i % 4); k += 1) {
    const kind = pick(['call', 'email', 'meeting', 'note'] as const), records: Ref[] = [{ type: 'deal', id: d.id }, { type: 'account', id: d.account.id }, ...(d.account.people[0] ? [{ type: 'contact', id: d.account.people[k % d.account.people.length]! }] : [])];
    await act('activity.log', { kind, subject: kind === 'note' ? 'Note' : kind === 'call' ? 'Call' : kind === 'email' ? `Re: ${d.name}` : 'Meeting', body: pick(NOTES), happenedAt: at(-1 - Math.floor(roll() * (i % 5 === 0 ? 40 : 12)) - (i % 5 === 0 ? 16 : 0), 8 + Math.floor(roll() * 9)), records }, d.owner);
  }
  for (const [i, d] of deals.filter((x) => x.stage !== 'Won' && x.stage !== 'Lost').entries()) if (i % 3 === 0) await act('task.create', { subject: pick(['Call back', 'Send the price list', 'Prepare the demo', 'Ask for the purchase number', 'Check the contract']), dueAt: at((i % 7) - 2, 15), records: [{ type: 'deal', id: d.id }] }, d.owner);
  for (let i = 0; i < 24; i += 1) { const first = FIRST[(i * 11 + 5) % FIRST.length]!, last = LAST[(i * 13 + 1) % LAST.length]!, company = pick(['Alder Print', 'Bright Bikes', 'Cedar Dental', 'Dune Travel', 'Elm Legal', 'Flint Design', 'Grove Gardens', 'Hazel Foods']); await act('lead.create', { name: `${first} ${last}`, company, email: `${first}.${last}${i}@${company.toLowerCase().replaceAll(' ', '')}.test`.toLowerCase(), source: pick(['Website', 'Fair', 'Recommendation', 'Webinar']), country: pick(['DE', 'US', 'GB', 'FR']) }, i % 3 === 0 ? 'mia' : i % 2 ? 'rina' : 'sam'); }
  // Two quotes: one that is fine, and one whose discount needs a yes.
  for (const [i, d] of deals.filter((x) => x.stage === 'Proposal' && x.account.country !== 'US' && x.account.country !== 'GB').slice(0, 2).entries()) {
    const lines = [{ productId: seat, quantity: 40 + i * 40, ...(i ? { discount: 0.18 } : {}) }, { productId: care, quantity: 40 + i * 40 }, { productId: start, quantity: 1 }], id = await act('quote.create', { dealId: d.id, priceBookId: book, lines, months: 12, startsOn: day(30) }, d.owner);
    if (i) await act('approval.request', { record: { type: 'quote', id }, note: 'They would sign this week' }, d.owner);
  }
  const [y, q] = [today.getUTCFullYear(), Math.floor(today.getUTCMonth() / 3)], first = `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`, next = q === 3 ? `${y + 1}-01-01` : `${y}-${String(q * 3 + 4).padStart(2, '0')}-01`;
  for (const [who, amount] of [['rina', 260000], ['sam', 240000], ['vera', 600000]] as const) await act('quota.set', { userId: ids[who], metric: 'revenue', period: { from: first, to: next }, amount, currency: 'EUR' });
  await settle(rt, tenantId); await settle(rt, other);
  return { tenantId, other };
}
