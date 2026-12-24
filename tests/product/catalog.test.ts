// Products, price lists, bundles, and the one function that works out a price.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customer, refused, world, type Customer, type World } from './world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(() => w.close());
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const shop = async (c: Customer) => {
  const book = await c.make('price_book.save', { name: 'Europe', currency: 'EUR', fromDay: '2026-01-01' }), p = (code: string, kind: string) => c.make('product.save', { code, name: code, kind });
  const seat = await p('Seat', 'recurring'), setup = await p('Setup', 'once'), calls = await p('Calls', 'usage'), pack = await p('Starter pack', 'recurring');
  await c.act('price.set', { priceBookId: book, productId: seat, per: 'month', amount: 40, cost: 10 }); await c.act('price.set', { priceBookId: book, productId: setup, per: 'once', amount: 1500, cost: 900 });
  await c.act('price.set', { priceBookId: book, productId: calls, per: 'unit', amount: 0.05, tiers: [{ from: 1001, amount: 0.04 }, { from: 5001, amount: 0.03 }], tierMode: 'graduated' });
  return { book, seat, setup, calls, pack };
};
describe('prices', () => {
  it('works out months, steps, bundles and discounts, and says how', async () => {
    const c = await customer(w, { rina: 'Sales' }), s = await shop(c);
    const got = await c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.seat, quantity: 10, discount: 0.1 }, { productId: s.setup, quantity: 1 }, { productId: s.calls, quantity: 6000 }], startsOn: '2027-01-15', months: 12 });
    // 10 × 40 × 12 = 4,800 less 480; 1,500; 1,000 × 0.05 + 4,000 × 0.04 + 1,000 × 0.03 = 240
    expect(got).toMatchObject({ list: eur('6540.00'), discount: eur('480.00'), net: eur('6060.00'), margin: Math.round((6060 - 1200 - 900) / 6060 * 100000) / 100000 }); expect(got.steps[0].words).toBe('10 × Seat at 40 per month × 12 months, less 10%');
    expect(await c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.setup, quantity: 1 }] }, 'rina')).not.toHaveProperty('margin');
    await c.act('bundle.save', { bundleId: s.pack, items: [{ productId: s.seat, quantity: 5 }, { productId: s.setup }, { productId: s.calls, quantity: 100, isOptional: true }] });
    expect(await c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.pack, quantity: 2 }], startsOn: '2027-01-01', months: 1 })).toMatchObject({ net: eur('3400.00') });
    await c.act('price.set', { priceBookId: s.book, productId: s.pack, per: 'month', amount: 250 }); expect(await c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.pack, quantity: 2 }], startsOn: '2027-01-01', months: 1 })).toMatchObject({ net: eur('500.00') });
  });
  it('refuses what makes no sense, and undoes a price', async () => {
    const c = await customer(w), s = await shop(c), q = (x: object) => c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.seat, quantity: 1, ...x }], startsOn: '2027-01-01', months: 1 });
    for (const x of [{ quantity: 0 }, { quantity: -1 }, { discount: 1.5 }, { discount: -0.1 }, { per: 'year' }]) expect(['input_wrong', 'rule_broken'], JSON.stringify(x)).toContain((await refused(q(x))).code);
    expect(await refused(c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.seat, quantity: 1 }] }))).toMatchObject({ code: 'input_wrong', details: { fields: [{ field: 'startsOn' }] } });
    expect(await refused(c.act('bundle.save', { bundleId: s.pack, items: [{ productId: s.pack }] }))).toMatchObject({ code: 'input_wrong' }); expect(await refused(c.act('price.set', { priceBookId: s.book, productId: s.seat, per: 'month', amount: 1.23456 }))).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('price_book.save', { priceBookId: s.book, name: 'Europe', currency: 'USD', fromDay: '2026-01-01' }))).toMatchObject({ code: 'rule_broken' }); expect(await refused(c.act('product.save', { code: 'Seat', name: 'Other', kind: 'once' }))).toMatchObject({ code: 'rule_broken' });
    const run = await c.act('price.set', { priceBookId: s.book, productId: s.calls, per: 'unit', amount: 0.06, tiers: [{ from: 1001, amount: 0.05 }] }); expect(await c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.calls, quantity: 2000 }] })).toMatchObject({ net: eur('100.00') });
    await c.undo(run.runId); expect(await c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.calls, quantity: 6000 }] })).toMatchObject({ net: eur('240.00') });
    await c.act('product.save', { productId: s.setup, code: 'Setup', name: 'Setup', kind: 'once', isActive: false }); expect(await refused(c.ask('price.work_out', { priceBookId: s.book, lines: [{ productId: s.setup, quantity: 1 }] }))).toMatchObject({ code: 'rule_broken' });
  });
});
