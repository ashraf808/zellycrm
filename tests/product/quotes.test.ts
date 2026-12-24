// Quotes, signatures, contracts and renewals. SPEC.md 6.6.
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { duties, workOn } from '../../src/core/jobs.ts';
import { signatureMoved } from '../../src/quotes/signatures.ts';
import { signService } from './stand-ins.ts';
import { customer, refused, store, world, type Customer, type World } from './world.ts';

const sign = signService(), files = store();
let w: World, c: Customer, book: string, seat: string, setup: string;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10), usd = (amount: string) => ({ amount, currency: 'USD' });
const stage = async (name = 'New') => (await c.sql<{ id: string }>('select id from app.stage where name = $1 and retired_at is null', [name]))[0]!.id;
let n = 0;
const deal = async (more: object = {}) => { n += 1; const accountId = await c.make('account.create', { name: `Berg ${n}`, country: 'DE' }, 'rina'); return { accountId, dealId: await c.make('deal.create', { name: `Berg deal ${n}`, accountId, stageId: await stage(), ...more }, 'rina') }; };
const quote = async (lines: object[], more: object = {}, dealId?: string) => c.make('quote.create', { dealId: dealId ?? (await deal()).dealId, priceBookId: book, lines, months: 12, startsOn: day(0), ...more }, 'rina');
const version = async (id: string) => (await c.sql<{ v: number }>('select edit_version as v from app.quote where id = $1', [id]))[0]!.v;
const get = (type: string, id: string, who = 'rina') => c.ask('record.get', { type, id }, who);
const run = async (name: string) => { await duties(w.rt, c.id, new Set([name])); expect((await c.sql('select error from app.duty where name = $1', [name]))[0]!.error).toBeNull(); await c.settle(); };
const send = async (id: string, who = 'rina') => { await c.act('quote.send', { quoteId: id, signerName: 'Eva Berg', signerEmail: 'Eva@berg.example' }, who); await c.settle(); return sign.last(); };
/** The customer signs at the service, and the service tells us. */
const signs = async (id: string, status: 'signed' | 'seen' | 'refused' = 'signed') => { const d = sign.docs.get(id)!; d.status = status; await signatureMoved(w.rt, c.id, id); await c.settle(); };
const agree = async (who = 'vera') => { for (const x of (await c.ask('approval.list', {}, who)).waiting) await c.act('approval.decide', { approvalId: x.approvalId, answer: 'yes', ...(x.seen ? { seen: x.seen } : {}) }, who); await c.settle(); };
/** From the lines to the running contract, the way it really goes. */
const contract = async (lines: object[], more: object = {}, dealId?: string) => { const id = await quote(lines, more, dealId); await send(id); await signs(sign.last().id); await agree(); return { quoteId: id, contractId: (await c.sql<{ id: string }>('select id from app.contract where quote_id = $1', [id]))[0]?.id as string }; };

beforeAll(async () => {
  w = await world({ signatures: sign.signatures, files: files.files, scanner: files.scanner });
  c = await customer(w, { vera: { role: 'Sales manager' }, rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' } });
  book = await c.make('price_book.save', { name: 'List 2026', currency: 'USD', fromDay: '2026-01-01' });
  seat = await c.make('product.save', { code: 'SEAT', name: 'Seat', kind: 'recurring', unit: 'seat' }); setup = await c.make('product.save', { code: 'SETUP', name: 'Setup', kind: 'once' });
  await c.act('price.set', { priceBookId: book, productId: seat, per: 'month', amount: 50, cost: 20 }); await c.act('price.set', { priceBookId: book, productId: setup, per: 'once', amount: 3000, cost: 1000 });
}, 60_000);
afterAll(() => w.close());

describe('quotes', () => {
  test('prices come from the price list, and numbers count up', async () => {
    const a = await quote([{ productId: seat, quantity: 100 }, { productId: setup, quantity: 1, discount: 0.1 }]), b = await quote([]), x = await get('quote', a);
    expect(x.record.net_total).toEqual(usd('62700')); expect(x.panels.offer.lines.map((l: any) => [l.product.name, l.net.amount])).toEqual([['Seat', '60000'], ['Setup', '2700']]);
    const [one, two] = [x.record.number, (await get('quote', b)).record.number] as [string, string];
    expect(one).toMatch(/^Q-\d{4}-\d{4}$/); expect(Number(two.slice(-4))).toBe(Number(one.slice(-4)) + 1);
    expect(x.panels.offer.lines[0]).toMatchObject({ fromDay: day(0), per: 'month', price: usd('50') });
    expect((await refused(c.act('quote.create', { dealId: (await deal()).dealId, priceBookId: book, lines: [{ productId: seat, quantity: 5 }] }, 'rina'))).code).toBe('input_wrong');
  });
  test('without lines it takes the products of the deal, with the price that was agreed there', async () => {
    const { dealId } = await deal();
    await c.act('deal.set_products', { dealId, products: [{ productId: seat, quantity: 40, amount: 1700, per: 'month' }] }, 'rina');
    const x = await get('quote', await c.make('quote.create', { dealId, priceBookId: book, months: 12, startsOn: day(0) }, 'rina'));
    expect(x.panels.offer.lines[0]).toMatchObject({ quantity: 40, discount: 0.15, net: usd('20400') });
  });
  test('a bundle becomes the lines that it is made of', async () => {
    const b = await c.make('product.save', { code: 'START', name: 'Starter pack', kind: 'once' }); await c.act('bundle.save', { bundleId: b, items: [{ productId: seat, quantity: 5 }, { productId: setup, quantity: 1 }] });
    const x = await get('quote', await quote([{ productId: b, quantity: 2 }]));
    expect(x.panels.offer.lines.map((l: any) => [l.product.name, l.quantity, l.words]).sort()).toEqual([['Seat', 10, 'Part of Starter pack'], ['Setup', 2, 'Part of Starter pack']]); expect(x.record.net_total).toEqual(usd('12000'));
  });
  test('a high discount or a low margin needs a yes, and without a policy it can\'t go out', async () => {
    const policy = await c.make('approval_policy.save', { type: 'quote', name: 'High discount', when: {}, steps: [{ who: 'manager', looksAt: ['discount', 'net_total'] }] });
    const rule = await c.make('discount_rule.save', { name: 'Up to 15%', when: {}, highestDiscount: 0.15, policyId: policy }), hard = await c.make('discount_rule.save', { name: 'Never below cost', when: {}, highestDiscount: 1, lowestMargin: 0 });
    const fine = await quote([{ productId: seat, quantity: 10, discount: 0.1 }]), high = await quote([{ productId: seat, quantity: 10, discount: 0.2 }]), loss = await quote([{ productId: seat, quantity: 10, discount: 0.7 }]);
    expect(await c.ask('quote.check', { quoteId: fine }, 'rina')).toMatchObject({ isFine: true, needs: [] });
    const x = await c.ask('quote.check', { quoteId: high }, 'vera'); expect(x).toMatchObject({ isFine: false, margin: 0.5, needs: [{ policy: 'High discount' }] }); expect(x.problems[0]).toMatchObject({ line: 1, rule: 'Up to 15%' });
    expect((await c.ask('quote.check', { quoteId: high }, 'rina')).margin).toBeUndefined();                    // Sales doesn't see the margin
    expect((await get('quote', high)).record.margin).toBeUndefined(); expect((await get('quote', high)).panels.offer.cost).toBeUndefined(); expect((await get('quote', high, 'vera')).panels.offer.cost).toEqual(usd('2400'));
    expect((await refused(c.act('quote.send', { quoteId: high, signerName: 'Eva', signerEmail: 'eva@berg.example' }, 'rina'))).message).toMatch(/still needs a yes: High discount/);
    expect((await refused(c.act('quote.submit_for_approval', { quoteId: loss }, 'rina'))).message).toMatch(/margin is below/);
    await c.act('quote.submit_for_approval', { quoteId: fine }, 'rina'); expect((await get('quote', fine)).record.status).toBe('approved');
    await c.act('quote.submit_for_approval', { quoteId: high }, 'rina'); expect((await get('quote', high)).record.status).toBe('in approval');
    const card = (await c.ask('approval.list', {}, 'vera')).waiting[0]; await c.act('approval.decide', { approvalId: card.approvalId, answer: 'no', note: 'At most 15% for ten seats' }, 'vera'); await c.settle();
    expect((await get('quote', high)).record).toMatchObject({ status: 'draft', why: 'At most 15% for ten seats' });
    for (const ruleId of [rule, hard]) await c.sql('delete from app.discount_rule where id = $1', [ruleId]);
    await c.sql('update app.approval_policy set is_on = false where id = $1', [policy]);
  });
  test('an edit after two of three yes starts only those again that it affects', async () => {
    const lee = c.people.sam!, steps = [{ n: 1, who: 'manager', looksAt: ['discount'] }, { n: 1, who: { type: 'app_user', id: c.admin }, looksAt: ['months'] }, { n: 2, who: { type: 'app_user', id: lee }, looksAt: ['net_total'] }];
    const policy = await c.make('approval_policy.save', { type: 'quote', name: 'Three', when: {}, steps }), rule = await c.make('discount_rule.save', { name: 'Everything', when: {}, highestDiscount: 0, policyId: policy });
    const id = await quote([{ productId: seat, quantity: 10, discount: 0.2 }]); await c.act('quote.submit_for_approval', { quoteId: id }, 'rina');
    await agree('vera'); await agree('admin');
    const status = async () => (await c.sql<{ s: string }>(`select string_agg(s.n || ':' || s.looks_at[1] || ':' || s.status, ' ' order by s.n, s.branch, s.round) as s from app.approval_step s join app.approval_request r on r.id = s.request_id where r.record_id = $1`, [id]))[0]!.s;
    expect(await status()).toBe('1:discount:approved 1:months:approved 2:net_total:waiting');
    await c.act('quote.update', { quoteId: id, version: await version(id), change: { validUntil: day(60) } }, 'rina'); await c.settle(); expect(await status()).toBe('1:discount:approved 1:months:approved 2:net_total:waiting');
    await c.act('quote.update', { quoteId: id, version: await version(id), change: { months: 24 } }, 'rina'); await c.settle();
    expect(await status()).toMatch(/^1:discount:approved 1:months:starts again 1:months:waiting 2:net_total/); expect(await status()).not.toMatch(/discount:(starts|waiting)/);
    await agree('admin'); await agree('sam'); expect((await get('quote', id)).record.status).toBe('approved');
    await c.act('quote.update', { quoteId: id, version: await version(id), lines: [{ productId: seat, quantity: 10, discount: 0.25 }] }, 'rina'); await c.settle(); expect((await get('quote', id)).record.status).toBe('in approval');
    await c.sql('delete from app.discount_rule where id = $1', [rule]); await c.sql('update app.approval_policy set is_on = false where id = $1', [policy]);
  });
  test('a price that changes shows on drafts, and an offer that was sent keeps its price', async () => {
    const lamp = await c.make('product.save', { code: 'LAMP', name: 'Lamp', kind: 'once' }); await c.act('price.set', { priceBookId: book, productId: lamp, per: 'once', amount: 80 });
    const draft = await quote([{ productId: lamp, quantity: 2 }]), sent = await quote([{ productId: lamp, quantity: 2 }]); await send(sent);
    await c.act('price.set', { priceBookId: book, productId: lamp, per: 'once', amount: 95 }); await c.settle();
    expect((await get('quote', draft)).record.prices_changed).toBe(true); expect((await c.ask('quote.check', { quoteId: draft }, 'rina')).problems[0].words).toBe('The price of Lamp is 95 by now, and this draft has 80');
    expect((await get('quote', sent)).record).toMatchObject({ prices_changed: false, net_total: usd('160') });
    await c.act('quote.update', { quoteId: draft, version: await version(draft) }, 'rina'); expect((await get('quote', draft)).record).toMatchObject({ prices_changed: false, net_total: usd('190') });
  });
});

describe('signatures', () => {
  test('a version that was sent never changes. An edit makes the next version, and the old one can\'t be signed', async () => {
    const id = await quote([{ productId: seat, quantity: 10 }]), first = await send(id);
    expect(first.signer).toEqual({ name: 'Eva Berg', email: 'eva@berg.example' }); expect(Buffer.from(first.file.subarray(0, 5)).toString()).toBe('%PDF-');
    await expect(c.sql('update app.quote_line set quantity = 11 where quote_id = $1', [id])).rejects.toThrow(/was sent/); await expect(c.sql('update app.quote_version set net_total = 1, list_total = 1 where quote_id = $1', [id])).rejects.toThrow(/was sent/);
    await c.act('quote.update', { quoteId: id, version: await version(id), lines: [{ productId: seat, quantity: 12 }] }, 'rina'); await c.settle();
    const x = await get('quote', id); expect(x.record).toMatchObject({ status: 'draft', version_no: 2, net_total: usd('7200') }); expect(x.panels.offer.versions.map((v: any) => v.net.amount)).toEqual(['7200', '6000']);
    expect(sign.docs.get(first.id)!.status).toBe('stopped');
    await signs(first.id); expect((await get('quote', id)).record.status).toBe('draft');
    const second = await send(id); await signs(second.id); expect((await get('quote', id)).record.status).toBe('signed');
    expect((await refused(c.act('quote.update', { quoteId: id, version: await version(id), change: { months: 6 } }, 'rina'))).message).toMatch(/signed/);
  });
  test('a withdrawn offer can\'t be signed, not even from an old link', async () => {
    const id = await quote([{ productId: seat, quantity: 10 }]), d = await send(id);
    await c.act('quote.withdraw', { quoteId: id, why: 'The price was wrong' }, 'rina');
    d.status = 'signed';                                                        // the service was slower than the customer
    await signatureMoved(w.rt, c.id, d.id); await c.settle();
    expect((await get('quote', id)).record).toMatchObject({ status: 'withdrawn', why: 'The price was wrong' });
    expect(await c.sql(`select status from app.signature where quote_id = $1`, [id])).toEqual([{ status: 'stopped' }]);
    expect((await c.sql(`select subject from app.activity where kind = 'task' and subject like '%signed Q-%' order by id desc limit 1`))[0].subject).toMatch(/doesn't count any more/);
    await expect(c.sql(`update app.signature set status = 'signed' where quote_id = $1`, [id])).rejects.toThrow(/withdrawn/);
    expect((await c.sql('select 1 from app.contract where quote_id = $1', [id])).length).toBe(0);
  });
  test('an offer that ran out can\'t be signed', async () => {
    const id = await quote([{ productId: seat, quantity: 10 }]), d = await send(id);
    await c.sql('update app.quote set valid_until = current_date - 1 where id = $1', [id]);
    await run('quotes: offers that ran out'); expect((await get('quote', id)).record).toMatchObject({ status: 'ended', why: 'It ran out' }); expect(sign.docs.get(d.id)!.status).toBe('stopped');
    await signs(d.id); expect((await get('quote', id)).record.status).toBe('ended');
  });
  test('a line that breaks after the hand-over never brings a second file to the service', async () => {
    const id = await quote([{ productId: seat, quantity: 3 }]), before = sign.docs.size; sign.trouble.afterSend = 1;
    await c.act('quote.send', { quoteId: id, signerName: 'Eva', signerEmail: 'eva@berg.example' }, 'rina'); await c.settle();
    const job = (await c.sql<{ id: string; state: string }>(`select id, state from app.job where kind = 'signature.hand_over' and record_id = $1`, [id]))[0]!; expect(job.state).not.toBe('done');
    await c.sql('update app.job set next_at = now() where id = $1', [job.id]); await workOn(w.rt, c.id, job.id);
    expect(sign.docs.size).toBe(before + 1); expect(await c.sql('select status from app.signature where quote_id = $1', [id])).toEqual([{ status: 'sent' }]);
  });
  test('an address that the service refuses comes back to the owner, and the same version can go to somebody else', async () => {
    const id = await quote([{ productId: seat, quantity: 3 }]); sign.trouble.refuses.add('nobody@berg.example');
    await c.act('quote.send', { quoteId: id, signerName: 'Nobody', signerEmail: 'nobody@berg.example' }, 'rina'); await c.settle();
    expect((await get('quote', id)).record.status).toBe('approved'); expect((await c.sql(`select subject, owner_id from app.activity where kind = 'task' order by id desc limit 1`))[0]).toMatchObject({ subject: expect.stringMatching(/this address does not exist/), owner_id: c.people.rina });
    await send(id); expect((await get('quote', id)).record).toMatchObject({ status: 'sent', version_no: 1 });
  });
  test('a no from the customer ends the offer, and a new version starts it again', async () => {
    const id = await quote([{ productId: seat, quantity: 3 }]), d = await send(id); await signs(d.id, 'seen'); expect((await get('quote', id)).panels.offer.signatures[0].status).toBe('seen');
    await signs(d.id, 'refused'); expect((await get('quote', id)).record).toMatchObject({ status: 'ended', why: 'Eva Berg said no' });
    await c.act('quote.update', { quoteId: id, version: await version(id), lines: [{ productId: seat, quantity: 2 }] }, 'rina'); expect((await get('quote', id)).record).toMatchObject({ status: 'draft', version_no: 2 });
  });
  test('the PDF shows what was saved, also in other scripts', async () => {
    const { dealId } = await deal(); await c.sql(`update app.account set name = 'Ζωή Άλφα & Søren Łódź' where id = (select account_id from app.deal where id = $1)`, [dealId]);
    const id = await quote([{ productId: seat, quantity: 100, discount: 0.1, words: 'For the team in Łódź' }, { productId: setup, quantity: 1 }], {}, dealId), d = await send(id);
    let words = ''; try { words = execFileSync('pdftotext', ['-layout', '-', '-'], { input: d.file }).toString(); } catch { return; } // only where the reader is installed
    for (const s of ['Ζωή Άλφα & Søren Łódź', 'For the team in Łódź', 'USD 57,000.00', 'USD 54,000.00', '10% discount', 'Eva Berg', 'Version 1']) expect(words).toContain(s);
  });
});

describe('contracts', () => {
  test('a signature wins the deal, and the contract follows after a yes that shows what is unusual', async () => {
    const { dealId } = await deal(), id = await quote([{ productId: seat, quantity: 100, discount: 0.1 }], { months: 24 }, dealId), d = await send(id);
    await signs(d.id); expect((await get('deal', dealId)).record.stage_id).toBe(await stage('Won'));
    expect((await c.sql(`select f.name from app.signature s join app.file f on f.id = s.file_id where s.quote_id = $1`, [id]))[0].name).toMatch(/signed\.pdf$/);
    expect(await c.sql('select 1 from app.contract where quote_id = $1', [id])).toEqual([]);
    const card = (await c.ask('approval.list', {}, 'vera')).waiting.find((x: any) => x.record?.id === id); expect(card).toMatchObject({ status: 'waiting', askedBy: { type: 'system' } });
    expect(card.evidence.map((e: any) => e.words)).toEqual([expect.stringMatching(/^Signed offer Q-/), 'It runs for 24 months, and the usual term is 12', 'One line has 10% discount']);
    await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'vera'); await c.settle();
    const k = (await c.sql<{ id: string }>('select id from app.contract where quote_id = $1', [id]))[0]!, x = await get('contract', k.id, 'vera');
    expect(x.record).toMatchObject({ status: 'active', from_day: day(0), renews: 'by order' }); expect(x.panels.contract).toMatchObject({ aMonth: usd('4500'), runs: [{ quantity: 100, price: usd('45') }] });
  });
  test('20 seats that are added at the start of month 5 cost 8,000 for the 8 months that are left, and end with the contract', async () => {
    const { accountId, dealId } = await deal(), from = `${day(0).slice(0, 8)}01`, { contractId } = await contract([{ productId: seat, quantity: 100 }], { startsOn: from }, dealId);
    const c1 = (await get('contract', contractId, 'vera')).record, at = (await c.sql<{ d: string }>(`select ($1::date + interval '4 months')::date::text as d`, [from]))[0]!.d;
    const more = await c.make('deal.create', { name: 'More seats', accountId, stageId: await stage() }, 'rina'), id = await quote([{ productId: seat, quantity: 20 }], { startsOn: at, months: undefined, contractId }, more);
    const x = await get('quote', id); expect(x.record.net_total).toEqual(usd('8000')); expect(x.panels.offer.lines[0]).toMatchObject({ fromDay: at, toDay: c1.to_day });
    await send(id); await signs(sign.last().id); await agree();
    const k = await get('contract', contractId, 'vera'); expect(k.record.to_day).toBe(c1.to_day); expect(k.panels.contract.changes.map((r: any) => [r.change, r.quantity, r.fromDay, r.toDay])).toEqual([['new', 100, from, c1.to_day], ['more', 20, at, c1.to_day]]);
    expect(await c.sql('select kind, a_month::int, day::text from app.revenue_change where contract_id = $1 order by day', [contractId])).toEqual([{ kind: 'new', a_month: 5000, day: from }, { kind: 'more', a_month: 1000, day: at }]);
    // Fewer seats go the same way, at the price of the contract.
    const less = await c.make('deal.create', { name: 'Fewer seats', accountId, stageId: await stage() }, 'rina'), down = await quote([{ productId: seat, quantity: 30, less: true }], { startsOn: at, months: undefined, contractId }, less);
    expect((await get('quote', down)).record.net_total).toEqual(usd('-12000')); await send(down); await signs(sign.last().id); await agree();
    expect((await c.sql('select sum(a_month)::int as n from app.revenue_change where contract_id = $1', [contractId]))[0].n).toBe(4500);
    expect((await refused(c.act('quote.create', { dealId: less, priceBookId: book, lines: [{ productId: seat, quantity: 500, less: true }], startsOn: at, contractId }, 'rina'))).message).toMatch(/closed|holds 90/);
    await expect(c.sql(`insert into app.subscription (tenant_id, contract_id, product_id, quantity, price, per, from_day, to_day, change) select app.tenant(), $1, $2, 5, 50, 'month', $3::date, $3::date + 700, 'more'`, [contractId, seat, at])).rejects.toThrow(/same day/);
  });
  test('the days of a contract have to be as long as what was signed, and it can be made only once', async () => {
    const id = await quote([{ productId: seat, quantity: 5 }]); expect((await refused(c.act('contract.create', { quoteId: id, fromDay: day(0), toDay: day(364), renews: 'no' }, 'vera'))).message).toMatch(/needs a signed offer/);
    await send(id); await signs(sign.last().id);
    expect((await refused(c.act('contract.create', { quoteId: id, fromDay: day(0), toDay: day(100), renews: 'no' }, 'vera'))).message).toMatch(/runs for 12 months/);
    await agree(); const again = await refused(c.act('contract.create', { quoteId: id, fromDay: day(0), toDay: (await c.sql<{ d: string }>('select to_day::text as d from app.contract where quote_id = $1', [id]))[0]!.d, renews: 'no' }, 'vera')); expect(again.message).toMatch(/became contract C-/);
  });
});

describe('renewals and recurring revenue', () => {
  const months = async (d: string, m: number) => (await c.sql<{ d: string }>(`select ($1::date + make_interval(months => $2))::date::text as d`, [d, m]))[0]!.d;
  test('the renewal deal appears 120 days before the end, once, with the same products and prices', async () => {
    const start = await months(day(120), -12), later = await months(day(125), -12);
    const a = await contract([{ productId: seat, quantity: 30, discount: 0.2 }], { startsOn: start }), b = await contract([{ productId: seat, quantity: 30 }], { startsOn: later });
    await run('quotes: renewals ahead of the end'); await run('quotes: renewals ahead of the end');
    const x = (await get('contract', a.contractId, 'vera')).panels.contract.renewal; expect(x).toMatchObject({ status: 'open' }); expect(x.reasons.length).toBeGreaterThan(0); expect(x.plan).toMatch(/^1\. /);
    const d = (await get('deal', x.deal.id)).record; expect(d).toMatchObject({ name: expect.stringMatching(/^Renewal Berg/), owner_id: c.people.rina, amount: usd('14400') });
    expect((await get('contract', b.contractId, 'vera')).panels.contract.renewal.status).toBe('watching');
    expect((await c.sql(`select count(*)::int as n from app.deal where name like 'Renewal %'`))[0].n).toBe(1);
    // The offer for the next year starts from what they have, and the new contract follows the old one: nothing is lost and nothing is new.
    const from = day(120), next = await quote(undefined as never, { startsOn: from, lines: undefined }, x.deal.id); expect((await get('quote', next)).panels.offer.lines[0]).toMatchObject({ quantity: 30, discount: 0.2 });
    await c.act('quote.update', { quoteId: next, version: await version(next), lines: [{ productId: seat, quantity: 40, discount: 0.1 }] }, 'rina'); await send(next); await signs(sign.last().id); await agree();
    const k = (await c.sql<{ id: string; f: string }>('select id, follows_id as f from app.contract where quote_id = $1', [next]))[0]!; expect(k.f).toBe(a.contractId);
    expect(await c.sql('select kind, a_month::int from app.revenue_change where contract_id = $1 order by kind', [k.id])).toEqual([{ kind: 'more', a_month: 450 }, { kind: 'price', a_month: 150 }]);
    expect((await get('contract', a.contractId, 'vera')).panels.contract.renewal.status).toBe('renewed');
  });
  test('a contract that renews by itself goes on for the same term, and one that ends takes its revenue along', async () => {
    const start = await months(day(-1), -12), self = await contract([{ productId: seat, quantity: 10 }], { startsOn: start }), gone = await contract([{ productId: seat, quantity: 7 }], { startsOn: start });
    await c.act('contract.end', { contractId: (await contract([{ productId: seat, quantity: 4 }], { startsOn: start })).contractId, lastDay: day(-20), why: 'They closed their office' }, 'vera');
    await c.sql(`update app.contract set renews = 'by itself' where id = $1`, [self.contractId]); await run('quotes: contracts that end');
    const s = await get('contract', self.contractId, 'vera'); expect(s.record).toMatchObject({ status: 'active', to_day: await months(day(-2), 12) }); expect(s.panels.contract.changes.at(-1)).toMatchObject({ change: 'renewed', quantity: 10 }); expect(s.panels.contract.aMonth).toEqual(usd('500'));
    expect((await get('contract', gone.contractId, 'vera')).record.status).toBe('ended');
    expect(await c.sql(`select c.status, r.kind, r.a_month::int from app.revenue_change r join app.contract c on c.id = r.contract_id where r.kind = 'lost' order by r.a_month`)).toEqual([{ status: 'ended', kind: 'lost', a_month: -350 }, { status: 'stopped', kind: 'lost', a_month: -200 }]);
  });
  test('recurring revenue and its changes match a separate count, also with another currency', async () => {
    await c.act('fx_rate.load', { day: '2026-01-01', rates: [{ from: 'EUR', to: 'USD', rate: 1.1 }] }, { kind: 'system', id: '00000000-0000-0000-0000-000000000000', userId: '00000000-0000-0000-0000-000000000000', via: 'job' });
    const euro = await c.make('price_book.save', { name: 'Euro', currency: 'EUR', fromDay: '2026-01-01' }); await c.act('price.set', { priceBookId: euro, productId: seat, per: 'month', amount: 45 });
    await contract([{ productId: seat, quantity: 10 }], { priceBookId: euro, startsOn: day(-40) });
    const period = { from: day(-60), to: day(0) }, x = await c.ask('revenue.explain', { period }, 'admin');
    // Straight from the lines that run on a day, without the table of changes.
    const on = async (d: string) => Number((await c.sql<{ n: string }>(`select coalesce(sum(s.quantity * s.price * case when c.currency = 'EUR' then 1.1 else 1 end), 0)::text as n from app.subscription s join app.contract c on c.id = s.contract_id where $1::date between s.from_day and least(s.to_day, c.to_day) and s.per = 'month'`, [d]))[0]!.n);
    expect(Number(x.start.amount)).toBeCloseTo(await on(day(-61)), 2); expect(Number(x.end.amount)).toBeCloseTo(await on(day(0)), 2);
    expect(x.changes.reduce((a: number, r: any) => a + Number(r.amount.amount), Number(x.start.amount))).toBeCloseTo(Number(x.end.amount), 2); expect(x.changes.some((r: any) => r.amount.amount === '495.00')).toBe(true);
    expect((await c.ask('revenue.explain', { period }, 'sam')).changes).toEqual([]);                             // Sam sees none of these companies
  });
});
