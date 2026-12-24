// The one function that works out a price. Quotes, contracts, invoices, reports and the agent all call it. SPEC.md 6.6.
// Money is counted in ten-thousandths with whole numbers, so nothing is ever rounded by accident.
const ONE = 10_000n;
/** "12.5" becomes 125000n. More than four places after the point is an error, not a rounding. */
export function units(s: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(s);
  if (!m) throw new Error(`not an amount: ${s}`);
  const v = BigInt(m[2]!) * ONE + BigInt((m[3] ?? '').padEnd(4, '0'));
  return m[1] ? -v : v;
}
export const text = (v: bigint, digits = 2): string => { const a = v < 0n ? -v : v, r = round(a, digits), f = (r % ONE).toString().padStart(4, '0').slice(0, digits); return `${v < 0n && r ? '-' : ''}${r / ONE}${digits ? `.${f}` : ''}`; };
/** a × b ÷ c, with half rounded up. */
const share = (a: bigint, b: bigint, c: bigint) => (2n * a * b + c) / (2n * c);
/** Rounds to the smallest coin of a currency: 2 places for the euro, 0 for the yen. */
export const round = (v: bigint, digits: number) => { const coin = 10n ** BigInt(4 - digits); return share(v, 1n, coin) * coin; };

export interface Price { per: 'once' | 'month' | 'year' | 'unit'; amount: string; cost?: string; tiers?: 'none' | 'volume' | 'graduated'; steps?: { from: string; amount: string }[] }
export interface Line { quantity: string; price: Price; discount?: string; fromDay?: string; toDay?: string }
export interface Total { list: bigint; discount: bigint; net: bigint; cost: bigint }

/** The months between two days, as a fraction. A part of a month counts by its days, so 15 of 30 days are half a month. toDay is the first day after the end. */
export function months(fromDay: string, toDay: string): [part: bigint, of: bigint] {
  const a = new Date(`${fromDay}T00:00:00Z`), b = new Date(`${toDay}T00:00:00Z`);
  if (!(b > a)) throw new Error('the end must be after the start');
  const plus = (n: number) => { const last = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + n + 1, 0)).getUTCDate(); return Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + n, Math.min(a.getUTCDate(), last)); };
  let n = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  if (plus(n) > +b) n -= 1;
  const rest = BigInt(Math.round((+b - plus(n)) / 86_400_000)), inMonth = BigInt(Math.round((plus(n + 1) - plus(n)) / 86_400_000));
  return [BigInt(n) * inMonth + rest, inMonth];
}

export function lineTotal(l: Line, digits = 2): Total {
  const q = units(l.quantity), p = l.price, steps = [...(p.steps ?? [])].map((s) => [units(s.from), units(s.amount)] as const).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  if (q <= 0n) throw new Error('the quantity must be above zero');
  let one = q * units(p.amount);                                                  // ten-thousandths of ten-thousandths
  if (p.tiers === 'volume') one = q * (steps.filter((s) => s[0] <= q).at(-1)?.[1] ?? units(p.amount));   // all pieces get the price of the highest step
  if (p.tiers === 'graduated') { let at = 0n, amount = units(p.amount); one = 0n; for (const [from, a] of [...steps, [q + ONE, 0n] as const]) { const end = from - ONE < q ? from - ONE : q; if (end > at) { one += (end - at) * amount; at = end; } amount = a; } }   // each piece gets the price of its own step
  let [part, of]: [bigint, bigint] = [1n, 1n];
  if (p.per === 'month' || p.per === 'year') { if (!l.fromDay || !l.toDay) throw new Error('a price by month or year needs a first and a last day'); [part, of] = months(l.fromDay, l.toDay); if (p.per === 'year') of *= 12n; }
  const list = round(share(one, part, of * ONE), digits), d = /^(?:0(?:\.\d{1,5})?|1(?:\.0{1,5})?)$/.test(l.discount ?? '0') ? BigInt(Math.round(+(l.discount ?? '0') * 100_000)) : -1n;
  if (d < 0n) throw new Error('a discount lies between 0 and 1, with at most five places');
  const discount = round(share(list, d, 100_000n), digits);
  return { list, discount, net: list - discount, cost: round(share(q * units(p.cost ?? '0'), part, of * ONE), digits) };
}
export function quoteTotal(lines: Line[], digits = 2): Total & { margin: number | null } {
  const t = lines.map((l) => lineTotal(l, digits)).reduce((a, b) => ({ list: a.list + b.list, discount: a.discount + b.discount, net: a.net + b.net, cost: a.cost + b.cost }), { list: 0n, discount: 0n, net: 0n, cost: 0n });
  return { ...t, margin: t.net > 0n ? Number(t.net - t.cost) / Number(t.net) : null };
}
