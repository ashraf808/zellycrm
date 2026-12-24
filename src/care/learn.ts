// The improvement loop. It reads what people decided instead of what the agent proposed, and looks for a rule behind it.
// A rule is found on older decisions and tested on newer ones. Only a rule that gets the newer ones right is proposed, and an admin says yes.
export type Facts = Record<string, string | number | boolean>;
export interface Decided { at: number; about: Facts; proposed: string; chosen: string; /** What came of it later. A choice that went badly teaches nothing. */ good?: boolean }
export interface Condition { fact: string; is: '=' | 'from' | 'below'; value: string | number | boolean }
export interface Rule { when: Condition[]; then: string; text: string; /** Newer decisions that it was tested on, and the share that was right without and with it. */ tested: number; before: number; after: number }

export const applies = (when: readonly Condition[], about: Facts): boolean => when.every((c) => { const v = about[c.fact]; return c.is === '=' ? v === c.value : typeof v === 'number' && (c.is === 'from' ? v >= (c.value as number) : v < (c.value as number)); });

export function learnRules(decisions: readonly Decided[], { most = 5, least = 8 } = {}): Rule[] {
  const list = decisions.filter((d) => d.good !== false).sort((a, b) => a.at - b.at), cut = Math.floor(list.length * 0.6);
  let older = list.slice(0, cut), newer = list.slice(cut);
  const rules: Rule[] = [], single = conditions(older), pairs = single.flatMap((a, i) => single.slice(i + 1).filter((b) => b.fact !== a.fact).map((b) => [a, b]));
  while (rules.length < most) {
    let best: { when: Condition[]; then: string; gain: number } | undefined;
    for (const when of [...single.map((c) => [c]), ...pairs]) {
      const part = older.filter((d) => applies(when, d.about));
      if (part.length < least) continue;
      const votes = new Map<string, number>();
      for (const d of part) votes.set(d.chosen, (votes.get(d.chosen) ?? 0) + 1);
      const [then, n] = [...votes].sort((a, b) => b[1] - a[1])[0]!, gain = n - part.filter((d) => d.proposed === d.chosen).length;
      if (n / part.length >= 0.85 && gain >= 4 && gain > (best?.gain ?? 0) + (when.length > 1 ? 1 : 0)) best = { when, then, gain };
    }
    if (!best) break;
    const { when, then } = best, test = newer.filter((d) => applies(when, d.about)), old = test.filter((d) => d.proposed === d.chosen).length, right = test.filter((d) => d.chosen === then).length;
    const helped = test.filter((d) => d.chosen === then && d.proposed !== then).length, hurt = test.filter((d) => d.chosen === d.proposed && d.proposed !== then).length;
    if (right / test.length >= 0.8 && luck(helped, hurt) < 0.02) rules.push({ when, then, text: `When ${when.map(words).join(' and ')}, choose: ${then}`, tested: test.length, before: old / test.length, after: right / test.length });
    older = older.filter((d) => !applies(when, d.about)); newer = newer.filter((d) => !applies(when, d.about)); // look for the next rule in what is left
  }
  return rules;
}
/** Chance that a useless rule would look this good on the newer decisions. */
function luck(helped: number, hurt: number): number { const n = helped + hurt; let p = 0, c = 1; for (let k = 0; k <= n; k += 1) { if (k >= helped) p += c; c = (c * (n - k)) / (k + 1); } return n ? p / 2 ** n : 1; }
const words = (c: Condition) => `${c.fact} is ${c.is === '=' ? (c.value === true ? 'yes' : c.value === false ? 'no' : c.value) : c.is === 'from' ? `${c.value} or more` : `below ${c.value}`}`;
function conditions(list: readonly Decided[]): Condition[] {
  const out: Condition[] = [];
  for (const fact of new Set(list.flatMap((d) => Object.keys(d.about)))) {
    const values = list.map((d) => d.about[fact]).filter((v) => v !== undefined);
    if (values.every((v) => typeof v === 'number')) { const s = [...values].sort((a, b) => a - b); for (const v of new Set([0.2, 0.4, 0.5, 0.6, 0.8].map((q) => s[Math.floor(s.length * q)]!))) out.push({ fact, is: 'from', value: v }, { fact, is: 'below', value: v }); }
    else for (const v of new Set(values)) if (values.filter((x) => x === v).length >= 5) out.push({ fact, is: '=', value: v });
  }
  return out;
}
