// SPEC.md 6.3: "Approvals in sequence or in parallel, by amount, discount, margin or region, with delegates, reminders and escalation."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { duties } from '../../src/core/jobs.ts';
import { customer, refused, world, type Customer, type World } from '../product/world.ts';

let w: World, c: Customer, book: string, seat: string, n = 0;
const day = (k: number) => new Date(Date.now() + k * 86_400_000).toISOString().slice(0, 10);
beforeAll(async () => {
  w = await world(); c = await customer(w, { boss: 'Sales manager', vera: { role: 'Sales manager', manager: 'boss' }, rina: { role: 'Sales', manager: 'vera' }, fin: 'Admin', law: 'Admin', dan: 'Admin' });
  book = await c.make('price_book.save', { name: 'List', currency: 'USD', fromDay: '2026-01-01' }); seat = await c.make('product.save', { code: 'SEAT', name: 'Seat', kind: 'recurring', unit: 'seat' }); await c.act('price.set', { priceBookId: book, productId: seat, per: 'month', amount: 50, cost: 20 });
  const who = (name: string) => ({ type: 'app_user', id: c.people[name] });
  await c.act('approval_policy.save', { type: 'quote', name: 'Who has to agree', when: { any: [{ field: 'net_total', is: '>=', value: 100000 }, { field: 'discount', is: '>', value: 0.1 }, { field: 'margin', is: '<', value: 0.5 }, { field: 'account.country', is: 'in', value: ['CH', 'US'] }] }, steps: [
    { n: 1, who: 'manager', looksAt: ['net_total', 'discount'], remindAfterHours: 24, escalateAfterHours: 48 },
    { n: 2, who: who('fin'), looksAt: ['margin', 'discount'], when: { any: [{ field: 'margin', is: '<', value: 0.5 }, { field: 'net_total', is: '>=', value: 100000 }] } }, { n: 2, who: who('law'), looksAt: ['account_id'], when: { field: 'account.country', is: 'in', value: ['CH', 'US'] } },
    { n: 3, who: { manager: 2 }, looksAt: ['net_total'], when: { field: 'net_total', is: '>=', value: 500000 } }] });
});
afterAll(async () => { await w.close(); });
const quote = async (quantity: number, discount: number, country: string) => { n += 1; const accountId = await c.make('account.create', { name: `Berg ${n}`, country }, 'rina'), dealId = await c.make('deal.create', { name: `Deal ${n}`, accountId, stageId: (await c.sql<{ id: string }>(`select id from app.stage where name = 'New'`))[0]!.id }, 'rina'); return c.make('quote.create', { dealId, priceBookId: book, lines: [{ productId: seat, quantity, discount }], months: 12, startsOn: day(0) }, 'rina'); };
const asks = async (quoteId: string) => (await c.act('approval.request', { record: { type: 'quote', id: quoteId } }, 'rina')).record.id, cards = async (who: string) => (await c.ask('approval.list', {}, who)).waiting as { approvalId: string }[], has = async (who: string, id: string) => (await cards(who)).some((x) => x.approvalId === id);
const yes = async (who: string, id: string) => { await c.act('approval.decide', { approvalId: id, answer: 'yes' }, who); await c.settle(); }, state = async (quoteId: string) => (await c.sql<{ status: string }>('select status from app.approval_request where record_id = $1 order by id desc limit 1', [quoteId]))[0]!.status;
const time = async () => { await duties(w.rt, c.id, new Set(['approvals: remind, ask the next level and let old cards run out'])); await c.settle(); expect((await c.sql(`select error from app.duty where name like 'approvals: remind%'`))[0]!.error).toBeNull(); };

it('asks by amount, discount, margin and region, one after the other and side by side', async () => {
  expect((await refused(asks(await quote(10, 0, 'DE')))).code, 'nothing special').toBe('rule_broken');
  const discount = await quote(10, 0.15, 'DE'), a = await asks(discount); expect(await has('vera', a)).toBe(true); await yes('vera', a); expect(await state(discount)).toBe('approved');                          // 15% off: only the manager
  const margin = await quote(10, 0.3, 'DE'), b = await asks(margin); await yes('vera', b); expect([await has('fin', b), await has('law', b)]).toEqual([true, false]); await yes('fin', b); expect(await state(margin)).toBe('approved'); // too little is left: finance as well
  const region = await quote(10, 0, 'CH'), d = await asks(region); await yes('vera', d); expect([await has('fin', d), await has('law', d)]).toEqual([false, true]); await yes('law', d); expect(await state(region)).toBe('approved');     // Switzerland: the lawyer
  const large = await quote(1000, 0, 'US'), e = await asks(large); expect([await has('vera', e), await has('fin', e), await has('law', e), await has('boss', e)]).toEqual([true, false, false, false]);                                     // 600,000 in the US: everybody
  await yes('vera', e); expect([await has('fin', e), await has('law', e), await has('boss', e)], 'side by side').toEqual([true, true, false]); await yes('law', e); expect(await has('boss', e)).toBe(false); await yes('fin', e); expect(await has('boss', e)).toBe(true); await yes('boss', e); expect(await state(large)).toBe('approved');
});
it('reminds after a day, asks the next level after two, and goes to whoever stands in', async () => {
  const q = await quote(10, 0.2, 'DE'), id = await asks(q), ages = (hours: number) => c.sql(`update app.approval_step set remind_at = remind_at - make_interval(hours => $1), escalate_at = escalate_at - make_interval(hours => $1) where request_id = $2`, [hours, id]), sent = async (topic: string) => (await c.sql<{ n: number }>('select count(*)::int as n from app.outbox where topic = $1', [topic]))[0]!.n;
  await time(); expect(await sent('approval.reminded')).toBe(0); await ages(25); await time(); await time(); expect(await sent('approval.reminded')).toBe(1); expect(await has('boss', id)).toBe(false);
  await ages(24); await time(); expect(await has('boss', id)).toBe(true);                                                       // two days without an answer
  await c.act('approval.delegate', { standInId: c.people.dan, fromDay: day(0), toDay: day(3) }, 'boss'); await c.settle(); expect([await has('boss', id), await has('dan', id)]).toEqual([false, true]); await yes('dan', id); expect(await state(q)).toBe('approved');
});
