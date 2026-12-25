// A made-up company with made-up customers, so that every screen has something to show. Everything goes in through the same actions that people use.
// All addresses end in .test, which never leads anywhere, and the phone numbers belong to ranges that are kept free for stories.
import { randomUUID } from 'node:crypto';
import { system, type Actor, type Ref } from '../../src/core/action.ts';
import { settle } from '../../src/core/jobs.ts';
import type { Runtime } from '../../src/core/runtime.ts';
import { signedIn } from '../../src/messages/module.ts';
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
  await act('team.save', { name: 'Sales', memberIds: [ids.vera, ids.rina, ids.sam] }); const desk = await act('team.save', { name: 'Service', memberIds: [ids.noor, ids.ben] });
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
  await helpDesk();
  const [y, q] = [today.getUTCFullYear(), Math.floor(today.getUTCMonth() / 3)], first = `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`, next = q === 3 ? `${y + 1}-01-01` : `${y}-${String(q * 3 + 4).padStart(2, '0')}-01`;
  for (const [who, amount] of [['rina', 260000], ['sam', 240000], ['vera', 600000]] as const) await act('quota.set', { userId: ids[who], metric: 'revenue', period: { from: first, to: next }, amount, currency: 'EUR' });
  await settle(rt, tenantId); await settle(rt, other);
  return { tenantId, other };

  /** Customer service: one shared mailbox, two queues, macros, help articles, and cases in every state. */
  async function helpDesk(): Promise<void> {
    const box = await act('mailbox.connect', { kind: 'gmail', address: 'help@brightwell.test', teamId: desk }); await signedIn(rt, tenantId, box);
    await act('user.update', { userId: ids.ben, skills: ['Invoices: 4', 'French: 3'] }); await act('user.update', { userId: ids.noor, skills: ['Invoices: 3', 'German: 5'] });
    const queue = (await rows<{ id: string }>('select id from app.queue'))[0]!.id, skill = (await rows<{ id: string }>(`select id from app.skill where name = 'Invoices'`))[0]!.id;
    await act('queue.save', { queueId: queue, name: 'Support', memberIds: [ids.ben, ids.noor], fromMailboxes: [box] }, 'noor'); await act('queue.save', { name: 'Invoices', when: { field: 'subject', is: 'has', value: 'invoice' }, memberIds: [ids.ben, ids.noor], needsSkills: [skill] }, 'noor');
    await rows(`update app.queue_source set since = now() - interval '30 days'`);   // the emails below were written during the last days
    await act('macro.save', { name: 'Ask for a picture', steps: [{ do: 'answer', body: 'Thank you for telling us. Could you send us a picture of what you see on the screen? Then we can look at the same thing.' }, { do: 'set', field: 'priority', value: 'normal' }] }, 'noor');
    await act('macro.save', { name: 'This is urgent', steps: [{ do: 'set', field: 'priority', value: 'urgent' }, { do: 'note', body: 'The customer can\'t work until this is solved.' }] }, 'noor');
    const site = (await rows<{ id: string }>('select id from app.help_site'))[0]!.id; await act('help_site.save', { siteId: site, name: 'Brightwell help', languages: ['en', 'de'], isOn: true }, 'noor');
    const articles: Record<string, string> = {};
    for (const a of ARTICLES) { const id = await act('article.draft', { siteId: site, slug: a.slug, language: 'en', title: a.title, body: a.body }, 'noor'); articles[a.slug] = id; if (a.de) await act('article.draft', { articleId: id, siteId: site, slug: a.slug, language: 'de', title: a.de.title, body: a.de.body }, 'noor'); if (!a.isDraft) await act('article.publish', { articleId: id, version: a.de ? 2 : 1, forWhom: a.forWhom ?? 'everyone' }, 'noor'); }
    await settle(rt, tenantId);
    const people = await rows<{ name: string; email: string }>(`select c.name, c.email from app.contact c where c.email is not null order by c.id`), ago = (hours: number) => new Date(today.getTime() - hours * 3_600_000).toISOString();
    const caseOf = async (subject: string) => (await rows<{ id: string }>('select id from app.support_case where subject = $1', [subject]))[0]!.id;
    let k = 0; const mail = async (from: { name: string; email: string }, subject: string, words: string, hours: number): Promise<string> => { k += 1; await act('mail.take', { mailboxId: box, outsideId: `made-up-${k}`, headerId: `<made-up-${k}@${from.email.split('@')[1]}>`, from: from.email, fromName: from.name, to: ['help@brightwell.test'], subject, words, sentAt: ago(hours) }, system(box, 'connection')); await settle(rt, tenantId); return caseOf(subject); };
    await mail(people[0]!, 'I can\'t sign in since this morning', 'Good morning,\n\nsince this morning the sign-in page only says that something went wrong. My colleagues have no trouble. I need the plan for a meeting this afternoon.\n\nCan you help?', 0.3);
    await mail(people[4]!, 'Our invoice shows 84 seats instead of 80', 'Hello,\n\nthe last invoice shows 84 seats. We have 80 people in the plan. Please check this, because our finance team can\'t pay it like that.', 1.1);
    const stops = await mail(people[7]!, 'The import stops at row 1,200', 'We try to bring in our list of machines. It always stops at row 1,200, and I don\'t see why. The file has 4,300 rows.', 5);
    await act('case.reply', { caseId: stops, body: 'Hello,\n\nthank you for the details. Row 1,200 is often the first row with an empty date. Please look at the column "Next check" there, fill in a date or take the column out, and start the import again.\n\nDoes it go through then?', articleIds: [articles['move-your-data']] }, 'ben');
    const add = await mail(people[9]!, 'How do I add a colleague?', 'Hi, we have somebody new in the team. Where do I add this person?', 27);
    await act('case.reply', { caseId: add, body: 'Hello,\n\nopen "People" in the menu, choose "Add a person" and type the email address. Your colleague gets a message with a link.', articleIds: [articles['add-people']] }, 'ben'); await act('case.solve', { caseId: add, how: 'Told them where to add a person' }, 'ben');
    const slow = await mail(people[12]!, 'Very slow every morning', 'Every morning between 8 and 9 the boards take more than ten seconds to open. This has been going on for a week, and people start to complain.', 49);
    await act('case.escalate', { caseId: slow, toUserId: ids.noor, why: 'The third customer with this in one week. This looks like more than one browser' }, 'ben');
    await mail({ name: 'Anna Keller', email: 'anna.keller@newplace.test' }, 'Do you train people in French?', 'Bonjour,\n\nwe are thinking about your product for our team in Lyon. Do you offer the training in French as well?', 2);
    await act('case.create', { subject: 'Wants to move the start date by two weeks', channel: 'phone', body: 'Called and asked to start two weeks later, because their new office isn\'t ready. The set-up day has to move as well.', contactId: (await rows<{ id: string }>('select id from app.contact where email = $1', [people[15]!.email]))[0]!.id, priority: 'low' }, 'noor');
    await settle(rt, tenantId);
  }
}
/** Help articles of the made-up company. */
const ARTICLES: readonly { slug: string; title: string; body: string; de?: { title: string; body: string }; forWhom?: string; isDraft?: boolean }[] = [
  { slug: 'reset-your-password', title: 'I can\'t sign in', body: 'Most of the time one of these three helps.\n\n1. Check that you use the email address of your work.\n2. Close the browser and open it again. An old page can hold an old sign-in.\n3. Choose **Sign in another way** and pick the code that we send to your phone.\n\n## It still doesn\'t work\n\nAsk the admin of your company whether your account is on. An admin finds it under **People**.', de: { title: 'Ich kann mich nicht anmelden', body: 'Meistens hilft einer dieser drei Schritte.\n\n1. Prüfen Sie, ob Sie Ihre berufliche E-Mail-Adresse verwenden.\n2. Schließen Sie den Browser und öffnen Sie ihn wieder.\n3. Wählen Sie **Anders anmelden** und nehmen Sie den Code, den wir an Ihr Telefon schicken.\n\n## Es geht immer noch nicht\n\nFragen Sie den Admin Ihrer Firma, ob Ihr Konto eingeschaltet ist. Er findet es unter **Personen**.' } },
  { slug: 'add-people', title: 'Add a person to your plan', body: 'Only an admin can add people.\n\n1. Open **People** in the menu.\n2. Choose **Add a person** and type the email address of your colleague.\n3. Choose a role. You can change it later.\n\nYour colleague gets an email with a link and sets up a passkey there. Each person uses one seat of your plan.', forWhom: 'customers' },
  { slug: 'move-your-data', title: 'Bring your list in from a spreadsheet', body: 'You can bring in a list as CSV or Excel, with up to one million rows.\n\n## Before you start\n\n- The first row holds the names of the columns.\n- Each date is filled in, or the whole column is left out.\n- Each row has a name.\n\n## If the import stops\n\nThe import shows the first row that it couldn\'t read, and why. Change this row in your file and start again. Rows that are in already aren\'t added twice.' },
  { slug: 'read-your-invoice', title: 'What your invoice shows', body: 'The invoice counts the highest number of seats that you used in the month. If you added four people for a week, these four stand on the invoice of this month.\n\nYou find the number of each day under **Your company**, then **Use**.', forWhom: 'customers' },
  { slug: 'goodwill', title: 'When we give money back', body: 'Only the head of service decides about money. Write down what happened, how many people it touched and for how long, and offer goodwill from the case.\n\nNever promise an amount before the yes is there.', forWhom: 'our people' },
  { slug: 'slow-mornings', title: 'The boards open slowly', body: 'Draft: ask the platform team first what they changed last week.', isDraft: true },
];
