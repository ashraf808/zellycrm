// What the customer sells, and for how much.
import { z } from 'zod';
import { broken, notFound, parse, wrong } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import type { Work } from '../core/work.ts';
import { changeRecord, createRecord } from '../objects/save.ts';
import { text } from './price.ts';
import { book, digitsOf, seesCost, workOut } from './prices.ts';

export const saveProduct = action('product.save', {
  description: 'Adds a product or changes one: its code, its name, and whether it is paid once, again and again, or by use. A product that is no longer for sale stays on old quotes and can\'t get on new ones.',
  touches: () => [],
  async run(w, i) {
    const values = { code: i.code, name: i.name, kind: i.kind, unit: i.unit, is_active: i.isActive };
    if (!i.productId) return { type: 'product', id: await createRecord(w, 'product', Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined))) };
    await w.take('product', i.productId);
    await changeRecord(w, 'product', i.productId, Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)));
    return { type: 'product', id: i.productId };
  },
});

const Items = z.array(z.strictObject({ productId: z.uuid(), quantity: z.coerce.number().positive().max(1e9).default(1), isOptional: z.boolean().default(false) })).max(100);
export const saveBundle = action('bundle.save', {
  shapes: { items: Items },
  description: 'Sets what a bundle contains. The list replaces the old one. A bundle without a price of its own costs what its fixed parts cost together. A bundle can\'t contain another bundle.',
  touches: () => [],
  async run(w, i) {
    await w.take('product', i.bundleId);
    const items = parse(Items, i.items, 'items');
    if (new Set(items.map((x) => x.productId)).size !== items.length) throw wrong('items', 'a product stands here twice');
    if (items.some((x) => x.productId === i.bundleId)) throw wrong('items', 'a bundle can\'t contain itself');
    if ((await w.rows('select 1 from app.bundle_item where product_id = $1', [i.bundleId])).length) throw broken('this product is a part of another bundle, so it can\'t be a bundle itself');
    if ((await w.rows('select 1 from app.bundle_item where bundle_id = any ($1::uuid[])', [items.map((x) => x.productId)])).length) throw broken('one of these products is a bundle itself');
    const have = await w.rows<{ product_id: string; quantity: string; is_optional: boolean }>('select product_id, quantity::text, is_optional from app.bundle_item where bundle_id = $1', [i.bundleId]);
    for (const h of have) if (!items.some((x) => x.productId === h.product_id)) await w.remove('bundle_item', { bundle_id: i.bundleId, product_id: h.product_id });
    for (const x of items) {
      const h = have.find((y) => y.product_id === x.productId), values = { quantity: String(x.quantity), is_optional: x.isOptional };
      if (!(await w.look('product', x.productId))) throw notFound('product');
      if (h) await w.set('bundle_item', { bundle_id: i.bundleId, product_id: x.productId }, values); else await w.add('bundle_item', { bundle_id: i.bundleId, product_id: x.productId, ...values });
    }
    return { type: 'product', id: i.bundleId };
  },
  differences: false,
});

export const saveBook = action('price_book.save', {
  description: 'Adds a price list or changes one: its name, its currency, and the days from which and until which it counts. Quotes that were sent keep the prices they had.',
  touches: () => [],
  async run(w, i) {
    if (i.toDay && i.toDay < i.fromDay) throw wrong('toDay', 'lies before the first day');
    if (!isCurrency(i.currency)) throw wrong('currency', 'there is no such currency');
    const values = { name: i.name.trim(), currency: i.currency, from_day: i.fromDay, ...(i.toDay === undefined ? {} : { to_day: i.toDay }) };
    if (!i.priceBookId) return { type: 'price_book', id: await w.add('price_book', values) };
    const old = await w.take('price_book', i.priceBookId);
    if (old.currency !== i.currency && (await w.rows('select 1 from app.price where price_book_id = $1 limit 1', [i.priceBookId])).length) throw broken('this list already has prices, and an amount in another currency is another price. Add a new list');
    await w.set('price_book', i.priceBookId, values);
    return { type: 'price_book', id: i.priceBookId };
  },
});
const isCurrency = (c: string): boolean => Intl.supportedValuesOf('currency').includes(c);

const Tiers = z.array(z.strictObject({ from: z.coerce.number().positive().max(1e12), amount: z.coerce.number().min(0).max(1e12) })).max(50);
export const setPrice = action('price.set', {
  shapes: { tiers: Tiers },
  description: 'Sets what a product costs in one price list: an amount once, per month, per year or per unit, and if you like the cost and steps by quantity. With tierMode volume, all pieces get the price of the step that was reached. With graduated, each step has its own price.',
  touches: () => [],
  async run(w, i) {
    const b = await book(w.tx, i.priceBookId); if (!(await w.look('product', i.productId))) throw notFound('product');
    const places = (n: string | number | undefined, at: string) => { if (n !== undefined && !/^\d+(\.\d{1,4})?$/.test(String(n))) throw wrong(at, 'needs a number of zero or more, with at most four places'); };
    places(i.amount, 'amount'); places(i.cost, 'cost');
    const steps = i.tiers ? parse(Tiers, i.tiers, 'tiers').sort((x, y) => x.from - y.from) : undefined;
    if (steps && new Set(steps.map((s) => s.from)).size !== steps.length) throw wrong('tiers', 'two steps begin at the same quantity');
    const old = await w.row<{ id: string }>('select id from app.price where price_book_id = $1 and product_id = $2 and per = $3', [i.priceBookId, i.productId, i.per]);
    const values = { amount: String(i.amount), ...(i.cost === undefined ? {} : { cost: String(i.cost) }), ...(steps ? { tiers: steps.length ? i.tierMode ?? ('volume' as const) : ('none' as const) } : {}) };
    const id = old?.id ?? await w.add('price', { price_book_id: b.id, product_id: i.productId, per: i.per, ...values });
    if (old) await w.set('price', old.id, values);
    if (steps) await setSteps(w, id, steps);
    return { type: 'price', id };
  },
  differences: (i, saved) => (Number(saved.amount) === Number(i.amount) ? [] : ['amount']),
});
async function setSteps(w: Work, priceId: string, steps: readonly { from: number; amount: number }[]): Promise<void> {
  const have = await w.rows<{ f: string; amount: string }>('select from_quantity::text as f, amount::text from app.price_tier where price_id = $1', [priceId]);
  for (const h of have) if (!steps.some((s) => s.from === Number(h.f))) await w.remove('price_tier', { price_id: priceId, from_quantity: h.f });
  for (const s of steps) { const h = have.find((x) => Number(x.f) === s.from); if (!h) await w.add('price_tier', { price_id: priceId, from_quantity: String(s.from), amount: String(s.amount) }); else if (Number(h.amount) !== s.amount) await w.set('price_tier', { price_id: priceId, from_quantity: h.f }, { amount: String(s.amount) }); }
}

export const workOutPrice = question('price.work_out', {
  description: 'Works out what a list of products costs, with steps by quantity, bundles, discounts and parts of a month. It is the same sum as in a quote. discount is a share, so 0.15 means 15 percent. The margin only appears for people who may see costs.',
  touches: () => [],
  async answer(tx, i, actor) {
    if (!i.lines.length) throw wrong('lines', 'name at least one product');
    const s = await workOut(tx, i.priceBookId, i.lines, { startsOn: i.startsOn, months: i.months }), m = (v: bigint) => ({ amount: text(v, digitsOf(s.currency)), currency: s.currency }), costs = await seesCost(tx, actor.userId, s.lines.map((l) => l.productId));
    return { list: m(s.list), discount: m(s.discount), net: m(s.net), ...(costs && s.margin !== null ? { margin: Math.round(s.margin * 100_000) / 100_000 } : {}), lines: s.lines.map((l) => ({ productId: l.productId, name: l.name, list: m(l.list), discount: m(l.discount), net: m(l.net) })), steps: s.lines.map((l) => ({ words: l.words, amount: m(l.net) })) };
  },
});
