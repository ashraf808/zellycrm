import { system } from '../../src/core/action.ts';
import { everyAction, type Case, type Scene } from './every.ts';
import { signService } from './stand-ins.ts';
import { store } from './world.ts';

const sign = signService(), files = store(), day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let book = '', seat = '';
const deal = async (s: Scene, accountId?: string) => s.c.make('deal.create', { name: `Deal ${s.n}`, accountId: accountId ?? await s.account(), stageId: await s.one(`select id from app.stage where name = 'New' limit 1`) }, 'rina');
const quote = async (s: Scene, more: object = {}) => s.c.make('quote.create', { dealId: await deal(s), priceBookId: book, lines: [{ productId: seat, quantity: 10 }], months: 12, startsOn: day(0), ...more }, 'rina');
const sent = async (s: Scene, more: object = {}) => { const id = await quote(s, more); await s.c.act('quote.send', { quoteId: id, signerName: 'Eva', signerEmail: 'eva@there.example' }, 'rina'); await s.c.settle(); return id; };
const signature = (s: Scene, id: string) => s.one('select id from app.signature where quote_id = $1', [id]);
const signed = async (s: Scene, more: object = {}) => { const id = await sent(s, more); await s.c.act('quote.take_signature', { signatureId: await signature(s, id), status: 'signed' }, system()); return id; };
const last = async (s: Scene, from: string, months = 12) => (await s.c.sql<{ d: string }>(`select ($1::date + make_interval(months => $2) - interval '1 day')::date::text as d`, [from, months]))[0]!.d;
const contract = async (s: Scene, from = day(0), quoteId?: string) => s.c.make('contract.create', { quoteId: quoteId ?? await signed(s, { startsOn: from }), fromDay: from, toDay: await last(s, from), renews: 'by order' }, 'vera');
const CASES: Record<string, Case> = {
  'discount_rule.save': (s) => ({ input: { name: `Rule ${s.n}`, when: { field: 'net_total', is: '>', value: 1_000_000 }, highestDiscount: 0.2, lowestMargin: 0.3, policyId: undefined } }),
  'quote.create': async (s) => ({ input: { dealId: await deal(s), priceBookId: book, lines: [{ productId: seat, quantity: 3, discount: 0.05 }], months: 12, startsOn: day(5) }, who: 'rina', stays: ['number_counter'] }), // a number is never given out twice
  'quote.update': async (s) => ({ input: { quoteId: await quote(s), version: 1, lines: [{ productId: seat, quantity: 11 }], change: { months: 24 } }, who: 'rina' }),
  'quote.submit_for_approval': async (s) => ({ input: { quoteId: await quote(s), note: 'Please' }, who: 'rina' }),
  'quote.send': async (s) => ({ input: { quoteId: await quote(s), signerName: 'Eva Berg', signerEmail: 'eva@there.example' }, who: 'rina' }), 'quote.withdraw': async (s) => ({ input: { quoteId: await sent(s), why: 'A wrong price' }, who: 'rina' }),
  'quote.take_signature': async (s) => ({ input: { signatureId: await signature(s, await sent(s)), status: 'signed' }, who: system() }),
  'contract.create': async (s) => { const quoteId = await signed(s); return { input: { quoteId, fromDay: day(0), toDay: await last(s, day(0)), renews: 'by itself' }, who: 'vera', stays: ['number_counter'] }; },
  'contract.amend': async (s) => {
    const contractId = await contract(s), accountId = await s.one('select account_id as id from app.contract where id = $1', [contractId]), at = day(31);
    const quoteId = await signed(s, { dealId: await deal(s, accountId), contractId, months: undefined, startsOn: at, lines: [{ productId: seat, quantity: 2 }] }); return { input: { contractId, quoteId, fromDay: at }, who: 'vera' };
  },
  'contract.end': async (s) => ({ input: { contractId: await contract(s), lastDay: day(90), why: 'They gave notice' }, who: 'vera' }), 'renewal.prepare': async (s) => ({ input: { contractId: await contract(s) }, who: 'vera' }),
  'renewal.open_deal': async (s) => ({ input: { contractId: await contract(s) }, who: 'vera' }),
};
everyAction(['quotes'], CASES, { ports: { signatures: sign.signatures, files: files.files, scanner: files.scanner }, prepare: async (s) => {
  book = await s.c.make('price_book.save', { name: 'List', currency: 'USD', fromDay: '2026-01-01' }); seat = await s.c.make('product.save', { code: 'SEAT', name: 'Seat', kind: 'recurring', unit: 'seat' }); await s.c.act('price.set', { priceBookId: book, productId: seat, per: 'month', amount: 50, cost: 20 });
} });
