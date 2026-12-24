// The growth proof. It says how much revenue the agent really added, by comparing accounts with the agent and a random group without it.
// Counting every won deal that the agent touched isn't a proof, because many of them would have closed anyway.
import { mean, quantile, random, sum, textHash } from './random.ts';

export interface AccountResult { id: string; /** Revenue in this period. */ now: number; /** Revenue in the same period before the agent came. */ earlier: number }
export interface Proof {
  added: number; low: number; high: number; proven: boolean;
  /** Revenue that the accounts with the agent would have brought without it. */
  without: number; error: number; accounts: [withAgent: number, without: number];
}

/** One account in ten stays without the agent's growth work. Code draws them, and nobody can move an account later. This group keeps its full share of the team's hours. */
export const staysWithout = (accountId: string, share = 0.1): boolean => textHash(`growth proof|${accountId}`) / 4294967296 < share;

export function proveGrowth(withAgent: readonly AccountResult[], without: readonly AccountResult[]): Proof {
  if (withAgent.length < 20 || without.length < 20) throw new Error('at least 20 accounts are needed in each group');
  // Earlier revenue explains part of the difference between a big and a small account, so it is taken out first.
  const x = [...withAgent, ...without].map((a) => a.earlier), y = [...withAgent, ...without].map((a) => a.now), mx = mean(x), my = mean(y);
  const spread = sum(x.map((v) => (v - mx) ** 2)), slope = spread ? sum(x.map((v, i) => (v - mx) * (y[i]! - my))) / spread : 0;
  const clean = (list: readonly AccountResult[]) => list.map((a) => a.now - slope * (a.earlier - mx)), a = clean(withAgent), b = clean(without), n = a.length, each = mean(a) - mean(b);
  // How large a difference can chance alone make? The groups are drawn again 2,000 times, on data without any effect. This stays right when a few very large deals decide a lot.
  const flat = [...a.map((v) => v - each), ...b], all = sum(flat), r = random(`${withAgent[0]!.id}|${flat.length}`), chance: number[] = [];
  for (let k = 0; k < 2000; k += 1) {
    let out = 0;
    for (let i = 0; i < b.length; i += 1) { const j = i + Math.floor(r() * (flat.length - i)), v = flat[j]!; flat[j] = flat[i]!; flat[i] = v; out += v; }
    chance.push((all - out) / n - out / b.length);
  }
  const low = each - quantile(chance, 0.975), high = each - quantile(chance, 0.025);
  return { added: each * n, low: low * n, high: high * n, proven: low > 0, without: mean(b) * n, error: Math.sqrt(mean(chance.map((c) => c ** 2))) * n, accounts: [n, b.length] };
}

/** Puts proofs together: quarter after quarter for one customer, or many customers at once. One customer alone often has too few deals for a clear answer. */
export function together(parts: readonly Proof[]): { share: number; low: number; high: number; proven: boolean } {
  // First the sums, and then the share. An average of shares would give the lucky customers too much weight.
  const without = sum(parts.map((p) => p.without)), share = sum(parts.map((p) => p.added)) / without, e = (1.96 * Math.sqrt(sum(parts.map((p) => p.error ** 2)))) / without;
  return { share, low: share - e, high: share + e, proven: share - e > 0 };
}
