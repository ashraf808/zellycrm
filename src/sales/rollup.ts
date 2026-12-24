// Adds deals up through the chain of managers. SPEC.md 6.5: a $100,000 deal that is split 60 to 40 shows $60,000 and $40,000 to the two people, and $100,000 once to every manager above both.
export interface Deal { id: string; amount: bigint; splits: { userId: string; share: number }[] }
export interface Sum { own: bigint; team: bigint }

/** Cuts an amount into shares without losing a cent. The rest goes to the largest remainders. */
export function cut(amount: bigint, shares: number[]): bigint[] {
  const parts = shares.map((s) => BigInt(Math.round(s * 100_000)));
  if (parts.reduce((a, b) => a + b, 0n) !== 100_000n) throw new Error('the shares must add up to 1');
  const out = parts.map((p) => amount * p / 100_000n), rest = parts.map((p, i) => [amount * p % 100_000n, i] as const).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] > b[0] ? -1 : 1));
  for (let left = amount - out.reduce((a, b) => a + b, 0n), i = 0; left > 0n; left -= 1n, i += 1) out[rest[i]![1]]! += 1n;
  return out;
}

/** own is the person's share. team is their share plus the shares of everybody below. It adds up shares and never whole deals, so no deal counts twice. */
export function rollUp(deals: Deal[], managerOf: ReadonlyMap<string, string | null>): Map<string, Sum> {
  const sums = new Map<string, Sum>([...managerOf.keys()].map((u) => [u, { own: 0n, team: 0n }]));
  for (const d of deals) {
    const parts = cut(d.amount, d.splits.map((s) => s.share));
    d.splits.forEach((s, i) => { const x = sums.get(s.userId); if (!x) throw new Error(`nobody has the number ${s.userId}`); x.own += parts[i]!; });
  }
  for (const [user, sum] of sums) {
    const seen = new Set<string>();
    for (let u: string | null | undefined = user; u; u = managerOf.get(u)) {
      if (seen.has(u)) throw new Error('the chain of managers goes in a circle');
      seen.add(u); sums.get(u)!.team += sum.own;
    }
  }
  return sums;
}
