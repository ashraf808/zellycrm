// Ways to people. It finds who can open a door, over people who really talk to each other, and shows nothing that the viewer may not see.

export interface Tie { a: string; b: string; how: string; /** Talks in the last 90 days, when we can see them. */ talks?: number; /** Days since the last contact. */ last?: number }
export interface Way { people: string[]; how: string[]; strength: number }

/** 0 to 1. Many talks help, and an old contact fades by half every 180 days. A tie that somebody only told us counts little. */
export const strengthOf = (t: Tie): number => (t.talks === undefined ? 0.35 : 1 - Math.exp(-(t.talks + 1) / 2)) * 0.5 ** ((t.last ?? 180) / 180);

/** The strongest way from one of our people to somebody, over at most `most` steps. `maySee` is the permission service: a hidden person is never passed, and never named. */
export function wayTo(target: string, ours: readonly string[], ties: readonly Tie[], maySee: (id: string) => boolean = () => true, most = 4): Way | null {
  if (!maySee(target)) return null;
  const next = new Map<string, { to: string; tie: Tie }[]>();
  for (const t of ties) for (const [x, y] of [[t.a, t.b], [t.b, t.a]] as const) if (maySee(x) && maySee(y)) (next.get(x) ?? next.set(x, []).get(x)!).push({ to: y, tie: t });
  let front = ours.filter(maySee).map((id) => ({ people: [id], how: [] as string[], strength: 1 })), found: Way | null = null;
  const best = new Map<string, number>(); // the strongest way to each person with this number of steps or fewer
  for (let k = 0; k < most && front.length; k += 1) {
    const reached = new Map<string, Way>();
    for (const w of front) for (const { to, tie } of next.get(w.people.at(-1)!) ?? []) {
      if (w.people.includes(to) || ours.includes(to)) continue;
      const strength = w.strength * strengthOf(tie);
      if (strength > (best.get(to) ?? 0)) { best.set(to, strength); reached.set(to, { people: [...w.people, to], how: [...w.how, tie.how], strength }); }
    }
    const hit = reached.get(target);
    if (hit && hit.strength > (found?.strength ?? 0)) found = hit;
    reached.delete(target);
    front = [...reached.values()];
  }
  return found;
}
