// What a quote offers: its versions, its lines and their sums. A version that was sent never changes. SPEC.md 6.6.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { broken, parse, wrong, type Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { lineTotal, text } from '../catalog/price.ts';
import { after, digitsOf, workOut, type Priced } from '../catalog/prices.ts';

/** Days in quotes and contracts are the first and the last day. The price function counts to the first day after the end. */
export const nextDay = (day: string, n = 1): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const lastDay = (fromDay: string, months: number): string => nextDay(after(fromDay, months), -1);
const Day = z.iso.date();
export const LineIn = z.strictObject({
  productId: z.uuid(), quantity: z.number().positive().max(1e9), discount: z.number().min(0).max(1).optional(), per: z.enum(['once', 'month', 'year', 'unit']).optional(),
  fromDay: Day.optional(), toDay: Day.optional(), words: z.string().trim().max(500).optional(),
  /** Takes seats away from the contract that this offer changes. */
  less: z.boolean().optional(),
});
export type LineIn = z.output<typeof LineIn>;
export const linesFrom = (given: unknown): LineIn[] => parse(z.array(LineIn).max(500), given, 'lines');

export interface Terms { priceBookId: string; months?: number | undefined; startsOn?: string | undefined; contractId?: string | undefined; termsFileId?: string | null | undefined }
export interface Line { n: number; product_id: string; words: string | null; quantity: string; list_price: string; discount: string; per: 'once' | 'month' | 'year' | 'unit'; from_day: string | null; to_day: string | null; net_total: string; is_less: boolean }
export interface Offer { currency: string; months: number | null; startsOn: string | null; list: string; discount: string; net: string; cost: string; highest: string; margin: string | null; lines: Line[] }

/** What a contract holds on one day: how many of each product, and at which price. */
export async function runningOn(tx: Tx, contractId: string, day: string): Promise<{ product_id: string; name: string; per: 'month' | 'year' | 'unit'; quantity: string; price: string; a_month: string }[]> {
  return (await tx.query<{ product_id: string; name: string; per: 'month' | 'year' | 'unit'; quantity: string; price: string; a_month: string }>(`select s.product_id, p.name, s.per, sum(s.quantity)::text as quantity, (case when sum(s.quantity) = 0 then 0 else round(sum(s.quantity * s.price) / sum(s.quantity), 4) end)::text as price, sum(s.a_month)::text as a_month
    from app.subscription s join app.product p on p.id = s.product_id join app.contract c on c.id = s.contract_id where s.contract_id = $1 and $2::date between s.from_day and least(s.to_day, c.to_day) group by 1, 2, 3 having sum(s.quantity) <> 0 order by p.name, s.per`, [contractId, day])).rows;
}

/** Works out a whole offer. A part of a bundle without a price of its own becomes a line, so that a contract can count it. */
export async function offerOf(tx: Tx, lines: readonly LineIn[], t: Terms): Promise<Offer> {
  const contract = t.contractId ? (await tx.query<{ from_day: string; to_day: string; currency: string; status: string }>('select from_day::text, to_day::text, currency::text, status from app.contract where id = $1 and deleted_at is null', [t.contractId])).rows[0] : undefined;
  if (t.contractId && !contract) throw wrong('contractId', 'there is no such contract');
  if (contract && contract.status !== 'active') throw broken('only a running contract can be changed');
  if (contract && t.startsOn && (t.startsOn < contract.from_day || t.startsOn > contract.to_day)) throw broken(`the change has to start while the contract runs, from ${contract.from_day} to ${contract.to_day}`, [{ field: 'startsOn', why: 'lies outside the contract' }]);
  const plus = lines.filter((l) => !l.less), minus = lines.map((l, i) => [l, i] as const).filter(([l]) => l.less);
  if (minus.length && !contract) throw wrong(`lines.${minus[0]![1]}.less`, 'only a change of a running contract can take something away');
  // An addition ends on the same day as its contract, and costs only the time that is left.
  const end = contract && nextDay(contract.to_day), sum = await workOut(tx, t.priceBookId, plus.map((l) => ({ productId: l.productId, quantity: l.quantity, discount: l.discount, per: l.per, fromDay: l.fromDay ?? t.startsOn, toDay: l.toDay ? nextDay(l.toDay) : end })), { startsOn: t.startsOn, months: t.months });
  if (contract && sum.currency !== contract.currency.trim()) throw broken(`the contract runs in ${contract.currency}, and this price list is in ${sum.currency}`, [{ field: 'priceBookId', why: 'has another currency than the contract' }]);
  const out: Line[] = [], put = (p: Priced, l: LineIn, inside?: string) => out.push({ n: out.length + 1, product_id: p.productId, words: l.words ?? (inside ? `Part of ${inside}` : null), quantity: p.quantity, list_price: p.each, discount: p.discountShare, per: p.per, from_day: p.fromDay ?? null, to_day: p.toDay ? nextDay(p.toDay, -1) : null, net_total: text(p.net, sum.digits), is_less: false });
  for (const [i, p] of sum.lines.entries()) { if (p.children) for (const c of p.children) put(c, plus[i]!, p.name); else put(p, plus[i]!); }
  let list = sum.list, discount = sum.discount, net = sum.net, cost = sum.cost;
  if (minus.length && contract) {
    const from = t.startsOn; if (!from) throw wrong('startsOn', 'say from which day the contract gets smaller');
    const have = await runningOn(tx, t.contractId!, from), digits = digitsOf(sum.currency);
    for (const [l, i] of minus) {
      const h = have.filter((x) => x.product_id === l.productId && (!l.per || x.per === l.per)), one = h[0];
      if (!one || Number(one.quantity) < l.quantity) throw broken(`the contract holds ${one ? Number(one.quantity) : 0} of this product on ${from}, so ${l.quantity} can't be taken away`, [{ field: `lines.${i}.quantity`, why: 'is more than the contract holds' }]);
      if (one.per === 'unit') throw broken('a product that is paid by use has no seats to take away', [{ field: `lines.${i}.productId`, why: 'is paid by use' }]);
      const r = lineTotal({ quantity: String(l.quantity), price: { per: one.per, amount: plain(one.price) }, fromDay: from, toDay: end! }, digits);
      list -= r.list; net -= r.net;
      out.push({ n: out.length + 1, product_id: l.productId, words: l.words ?? null, quantity: String(l.quantity), list_price: plain(one.price), discount: '0', per: one.per, from_day: from, to_day: contract.to_day, net_total: text(r.net, digits), is_less: true });
    }
  }
  return { currency: sum.currency, months: t.months ?? null, startsOn: t.startsOn ?? null, list: text(list, sum.digits), discount: text(discount, sum.digits), net: text(net, sum.digits), cost: text(cost, sum.digits), highest: out.reduce((a, l) => (Number(l.discount) > Number(a) ? l.discount : a), '0'), margin: net > 0n ? (Number(net - cost) / Number(net)).toFixed(5) : null, lines: out };
}
export const plain = (v: string): string => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);

export const versionOf = async (tx: Tx, quoteId: string, n: number): Promise<Rows['quote_version'] & { starts_on: string | null }> => (await tx.query<Rows['quote_version'] & { starts_on: string | null }>('select v.*, v.starts_on::text as starts_on from app.quote_version v where quote_id = $1 and version_no = $2', [quoteId, n])).rows[0]!;
export const linesOf = async (tx: Tx, quoteId: string, n: number): Promise<(Line & { name: string; unit: string; kind: string })[]> => (await tx.query<Line & { name: string; unit: string; kind: string }>('select l.n, l.product_id, l.words, l.quantity::text, l.list_price::text, l.discount::text, l.per, l.from_day::text, l.to_day::text, l.net_total::text, l.is_less, p.name, p.unit, p.kind from app.quote_line l join app.product p on p.id = l.product_id where l.quote_id = $1 and l.version_no = $2 order by l.n', [quoteId, n])).rows;
/** The lines of a version as somebody would type them in again. */
export const asGiven = (lines: readonly Line[]): LineIn[] => lines.map((l) => ({ productId: l.product_id, quantity: Number(l.quantity), ...(Number(l.discount) ? { discount: Number(l.discount) } : {}), per: l.per, ...(l.from_day ? { fromDay: l.from_day } : {}), ...(l.to_day ? { toDay: l.to_day } : {}), ...(l.words ? { words: l.words } : {}), ...(l.is_less ? { less: true } : {}) }));

/** A saved version as an offer, with its prices as they were. */
export async function savedOffer(tx: Tx, quoteId: string, n: number): Promise<Offer> {
  const v = await versionOf(tx, quoteId, n), lines = await linesOf(tx, quoteId, n), net = Number(v.net_total), cost = Number(v.cost_total ?? 0);
  return { currency: String(v.currency), months: v.months, startsOn: v.starts_on, list: String(v.list_total), discount: String(v.discount_total), net: String(v.net_total), cost: String(v.cost_total ?? 0), highest: lines.reduce((a, l) => (Number(l.discount) > Number(a) ? l.discount : a), '0'), margin: net > 0 ? ((net - cost) / net).toFixed(5) : null,
    lines: lines.map(({ name: _n, unit: _u, kind: _k, ...l }) => l) };
}
/** What the quote itself shows of its version. */
export const headOf = (o: Offer) => ({ currency: o.currency, net_total: o.net, discount: o.highest, margin: o.margin, months: o.months, starts_on: o.startsOn, prices_changed: false });
/** Writes the lines of a version that is still open. */
export async function writeVersion(w: Work, quoteId: string, n: number, o: Offer, t: Terms, isNew: boolean): Promise<void> {
  const key = { quote_id: quoteId, version_no: n }, sums = { currency: o.currency, months: o.months, starts_on: o.startsOn, list_total: o.list, discount_total: o.discount, net_total: o.net, cost_total: o.cost, price_book_id: t.priceBookId, terms_file_id: t.termsFileId ?? null };
  if (isNew) await w.add('quote_version', { ...key, ...sums, made_by: w.by }, { quiet: true }); else await w.set('quote_version', key, sums, { quiet: true });
  const old = isNew ? [] : await linesOf(w.tx, quoteId, n);
  for (const l of old) await w.remove('quote_line', { ...key, n: l.n }, { quiet: true });
  for (const l of o.lines) await w.add('quote_line', { ...key, ...l }, { quiet: true });
}
/** The mark of everything that the other side agrees to. */
export async function hashOfVersion(tx: Tx, quoteId: string, n: number): Promise<string> {
  const v = await versionOf(tx, quoteId, n), lines = await linesOf(tx, quoteId, n);
  return createHash('sha256').update(JSON.stringify([v.currency, v.months, v.starts_on, plain(String(v.list_total)), plain(String(v.discount_total)), plain(String(v.net_total)), v.terms_file_id, lines.map((l) => [l.product_id, l.name, l.words, plain(l.quantity), plain(l.list_price), plain(l.discount), l.per, l.from_day, l.to_day, plain(l.net_total), l.is_less])])).digest('hex');
}
