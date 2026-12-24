// Finds the prices of a price list and works out the total. Quotes, contracts and the agent all come through here, and price.ts does the sums.
import { hiderFor } from '../access/reach.ts';
import { broken, notFound, wrong, type Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import { lineTotal, months as monthsIn, text, type Line, type Price, type Total } from './price.ts';

export interface Wish { productId: string; quantity: string | number; discount?: string | number | undefined; per?: Price['per'] | undefined; fromDay?: string | undefined; toDay?: string | undefined }
export interface Priced extends Total { productId: string; name: string; per: Price['per']; quantity: string; discountShare: string; fromDay?: string; toDay?: string; one: string; /** What one piece costs after the steps of its price, before the discount. */ each: string; words: string; children?: Priced[] }
export interface Sum extends Total { currency: string; digits: number; lines: Priced[]; margin: number | null }

export const digitsOf = (currency: string): number => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
/** 0.15 and "0.15" are both 15 percent. A number never brings more places than the price function takes. */
const plain = (v: string | number, places: number): string => (typeof v === 'number' ? String(Number(v.toFixed(places))) : v.trim());
/** The last day of a term is the day before the same day some months later, so toDay here is the first day after it. */
export function after(fromDay: string, months: number): string {
  const [y, m, d] = fromDay.split('-').map(Number) as [number, number, number], last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

export async function book(tx: Tx, id: string): Promise<Rows['price_book']> {
  const b = (await tx.query<Rows['price_book']>('select id, name, currency, from_day::text, to_day::text, is_active from app.price_book where id = $1', [id])).rows[0];
  if (!b) throw notFound('price list');
  return b;
}
/** The price list for a currency on a day. */
export const bookFor = async (tx: Tx, currency: string, day: string): Promise<string | null> => (await tx.query<{ id: string }>('select id from app.price_book where currency = $1 and is_active and from_day <= $2::date and (to_day is null or to_day >= $2::date) order by from_day desc, id limit 1', [currency, day])).rows[0]?.id ?? null;

/** Works out every line. A bundle without a price of its own costs what its fixed parts cost. */
export async function workOut(tx: Tx, bookId: string, wishes: readonly Wish[], term: { startsOn?: string | undefined; months?: number | undefined } = {}): Promise<Sum> {
  const b = await book(tx, bookId), digits = digitsOf(b.currency), ids = [...new Set(wishes.map((w) => w.productId))];
  const items = (await tx.query<{ bundle_id: string; product_id: string; quantity: string }>('select bundle_id, product_id, quantity::text from app.bundle_item where bundle_id = any ($1::uuid[]) and not is_optional order by product_id', [ids])).rows, all = [...new Set([...ids, ...items.map((i) => i.product_id)])];
  const products = new Map((await tx.query<{ id: string; name: string; kind: string; unit: string; is_active: boolean }>('select id, name, kind, unit, is_active from app.product where id = any ($1::uuid[]) and deleted_at is null', [all])).rows.map((p) => [p.id, p]));
  const prices = (await tx.query<{ id: string; product_id: string; per: Price['per']; amount: string; cost: string | null; tiers: 'none' | 'volume' | 'graduated'; steps: { from: string; amount: string }[] | null }>(`select p.id, p.product_id, p.per, p.amount::text, p.cost::text, p.tiers, (select jsonb_agg(jsonb_build_object('from', t.from_quantity::text, 'amount', t.amount::text) order by t.from_quantity) from app.price_tier t where t.price_id = p.id) as steps from app.price p where p.price_book_id = $1 and p.product_id = any ($2::uuid[]) order by p.per`, [bookId, all])).rows;
  const from = term.startsOn, to = from && term.months ? after(from, term.months) : undefined;
  const one = (w: Wish, at: string, inside: boolean): Priced => {
    const product = products.get(w.productId); if (!product) throw notFound('product');
    if (!product.is_active) throw broken(`${product.name} is no longer for sale`, [{ field: at, why: 'no longer for sale' }]);
    const mine = prices.filter((p) => p.product_id === w.productId && (!w.per || p.per === w.per)), quantity = plain(w.quantity, 4), discount = plain(w.discount ?? 0, 5), parts = items.filter((i) => i.bundle_id === w.productId);
    if (!mine.length && parts.length && !inside) {
      const children = parts.map((i) => one({ ...w, productId: i.product_id, quantity: times(quantity, i.quantity), discount }, at, true)), sum = add(children);
      return { ...sum, productId: w.productId, name: product.name, per: children[0]!.per, quantity, discountShare: discount, one: text(sum.list, digits), each: text(sum.list, digits), words: `${product.name}: ${children.map((c) => c.words).join('; ')}`, children, ...(children[0]!.fromDay ? { fromDay: children[0]!.fromDay } : {}), ...(children[0]!.toDay ? { toDay: children[0]!.toDay } : {}) };
    }
    if (!mine.length) throw broken(`${product.name} has no price${w.per ? ` per ${w.per}` : ''} in ${b.name}`, [{ field: at, why: 'has no price in this price list' }]);
    if (mine.length > 1) throw wrong(`${at}.per`, `${product.name} has prices per ${mine.map((p) => p.per).join(' and per ')}. Choose one`);
    const p = mine[0]!, runs = p.per === 'month' || p.per === 'year', fromDay = w.fromDay ?? (runs ? from : undefined), toDay = w.toDay ?? (runs ? to : undefined);
    if (runs && (!fromDay || !toDay)) throw wrong(from ? 'months' : 'startsOn', `${product.name} is paid per ${p.per}, so it needs a first day and a number of months`);
    const line: Line = { quantity, price: { per: p.per, amount: money(p.amount), ...(p.cost === null ? {} : { cost: money(p.cost) }), tiers: p.tiers, steps: (p.steps ?? []).map((s) => ({ from: money(s.from), amount: money(s.amount) })) }, discount, ...(fromDay && toDay ? { fromDay, toDay } : {}) };
    let t: Total; try { t = lineTotal(line, digits); } catch (e) { throw wrong(at, (e as Error).message); }
    const [part, of] = runs ? monthsIn(fromDay!, toDay!) : [1n, 1n], long = runs ? ` × ${part % of === 0n ? part / of : (Number(part) / Number(of)).toFixed(2)} months` : '';
    return { ...t, productId: w.productId, name: product.name, per: p.per, quantity, discountShare: discount, ...(fromDay && toDay ? { fromDay, toDay } : {}), one: text(BigInt(Math.round(Number(p.amount) * 10_000)), digits), each: p.tiers === 'none' ? money(p.amount) : p.tiers === 'volume' ? money((p.steps ?? []).filter((s) => Number(s.from) <= Number(quantity)).at(-1)?.amount ?? p.amount) : money((Number(t.list) / 10_000 / Number(quantity) / (runs ? Number(part) / Number(of) / (p.per === 'year' ? 12 : 1) : 1)).toFixed(4)), words: `${quantity} × ${product.name}${p.tiers === 'none' ? ` at ${money(p.amount)}` : ` with ${p.tiers === 'volume' ? 'the price of its step' : 'a price for each step'}`}${p.per === 'once' || p.per === 'unit' ? '' : ` per ${p.per}`}${long}${Number(discount) ? `, less ${Number((Number(discount) * 100).toFixed(3))}%` : ''}` };
  };
  const lines = wishes.map((w, i) => one(w, `lines.${i}`, false)), sum = add(lines);
  return { ...sum, currency: b.currency, digits, lines, margin: sum.net > 0n ? Number(sum.net - sum.cost) / Number(sum.net) : null };
}
const add = (list: readonly Total[]): Total => list.reduce((a, b) => ({ list: a.list + b.list, discount: a.discount + b.discount, net: a.net + b.net, cost: a.cost + b.cost }), { list: 0n, discount: 0n, net: 0n, cost: 0n });
/** "12.5000" is 12.5 here, because the price function takes at most four places and no letters. */
const money = (v: string): string => (v.includes('.') ? v.replace(/0+$/, '').replace(/\.$/, '') : v);
const times = (a: string, b: string): string => { const x = BigInt(Math.round(Number(a) * 10_000)) * BigInt(Math.round(Number(b) * 10_000)); return money((Number(x / 10_000n) / 10_000).toFixed(4)); };
/** Costs and margins only go to people whose role may see them. */
export const seesCost = async (tx: Tx, userId: string, productIds: readonly string[]): Promise<boolean> => { const refs = productIds.map((id) => ({ type: 'product', id })), hide = await hiderFor(tx, userId, refs); return !refs.some((r) => hide(r, 'cost')); };
