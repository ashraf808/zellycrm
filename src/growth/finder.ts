// The growth finder. It looks for revenue that is hidden among the customers you already have: what similar customers use and this one doesn't.
import { quantile } from './random.ts';

export interface Customer {
  id: string; name: string; industry: string; people: number;
  /** What each product brings a year. */
  uses: Record<string, number>;
  /** A reason to repair something before selling, such as a late case. */
  trouble?: string;
}
export interface Find { customer: string; product: string; /** Chance that it fits, from similar customers. */ fits: number; worth: number; expected: number; like: string[]; users: number; similar: number; first?: string }

/** Every product that a customer doesn't use yet and that similar customers do, best first. `similar` is how many look-alikes are asked. */
export function findGrowth(customers: readonly Customer[], { similar = 25, least = 0.3 } = {}): Find[] {
  const products = [...new Set(customers.flatMap((c) => Object.keys(c.uses)))], n = customers.length, out: Find[] = [];
  const has = customers.map((c) => products.map((p) => (p in c.uses ? 1 : 0))), count = has.map((h) => h.reduce<number>((a, b) => a + b, 0)), size = customers.map((c) => Math.log(c.people + 1));
  const overall = products.map((_, k) => has.reduce((s, h) => s + h[k]!, 0) / n);
  customers.forEach((c, i) => {
    const open = products.flatMap((_, k) => (has[i]![k] ? [] : [k]));
    if (!open.length) return;
    const base = new Float64Array(n), both = new Float64Array(n);
    for (let j = 0; j < n; j += 1) {
      let b = 0;
      for (let k = 0; k < products.length; k += 1) b += has[i]![k]! & has[j]![k]!;
      both[j] = b;
      base[j] = 0.35 * (c.industry === customers[j]!.industry ? 1 : 0) + 0.3 * Math.exp(-Math.abs(size[i]! - size[j]!));
    }
    for (const k of open) {
      // The product in question is left out of the comparison. Otherwise the customers who use it would look less similar just because they use it.
      const like: { j: number; s: number }[] = [];
      for (let j = 0; j < n; j += 1) {
        if (j === i) continue;
        const any = count[i]! + count[j]! - both[j]! - has[j]![k]!, s = base[j]! + 0.35 * (any ? both[j]! / any : 0);
        if (like.length < similar || s > like.at(-1)!.s) { let at = like.length; while (at > 0 && like[at - 1]!.s < s) at -= 1; like.splice(at, 0, { j, s }); if (like.length > similar) like.pop(); }
      }
      const users = like.filter((l) => has[l.j]![k]), weight = like.reduce((s, l) => s + l.s, 0);
      // Five extra look-alikes with the average share keep a handful of customers from giving a wild result.
      const fits = (users.reduce((s, l) => s + l.s, 0) + 2.5 * overall[k]!) / (weight + 2.5);
      if (fits < least || users.length < 3) continue;
      const worth = quantile(users.map((l) => customers[l.j]!.uses[products[k]!]! / Math.sqrt(customers[l.j]!.people)), 0.5) * Math.sqrt(c.people);
      out.push({ customer: c.id, product: products[k]!, fits, worth, expected: fits * worth, like: users.slice(0, 3).map((l) => customers[l.j]!.name), users: users.length, similar: like.length, ...(c.trouble ? { first: c.trouble } : {}) });
    }
  });
  return out.sort((a, b) => Number(Boolean(a.first)) - Number(Boolean(b.first)) || b.expected - a.expected); // customers with a problem come last, because the problem comes first
}
