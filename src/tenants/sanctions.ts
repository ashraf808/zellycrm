// Compares the name of a customer with the public sanctions lists. A clear hit blocks, and a near one waits for a person.
import type { Ports } from '../core/action.ts';

export interface NameList { list: string; day: string; names: string[] }
/** Where the lists come from. The worker fetches the official files once a day, and the tests bring their own. */
export interface Sanctions { lists(): Promise<NameList[]> }
declare module '../core/action.ts' { interface Ports { sanctions: Sanctions } }
export type SanctionsPort = Ports['sanctions'];

/** We sell nothing to customers based there: decision 23 in SPEC.md. */
export const BLOCKED_COUNTRIES: ReadonlySet<string> = new Set(['RU']);
const FORMS = new Set('ag gmbh kg ohg ug se sa sas sarl srl spa bv nv ab as oy aps ltd limited llc llp lp inc incorporated corp corporation co company plc pte pty ooo oao pao zao ao jsc ojsc pjsc jv kk gk ltda sl holding holdings group the and und et of'.split(' '));
/** Accents, capitals, punctuation and legal forms don't make a different company. */
export const wordsOf = (name: string): string[] => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter((w) => w && !FORMS.has(w));

/** 1 means the same letters, 0 means nothing in common. It forgives a typing mistake and swapped letters. */
export function alike(a: string, b: string): number {
  if (a === b) return 1;
  const far = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1), hitA = Array<boolean>(a.length).fill(false), hitB = Array<boolean>(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i += 1) for (let j = Math.max(0, i - far); j <= Math.min(b.length - 1, i + far); j += 1) if (!hitB[j] && a[i] === b[j]) { hitA[i] = hitB[j] = true; m += 1; break; }
  if (!m) return 0;
  let k = 0, swaps = 0;
  for (let i = 0; i < a.length; i += 1) if (hitA[i]) { while (!hitB[k]) k += 1; if (a[i] !== b[k]) swaps += 1; k += 1; }
  const jaro = (m / a.length + m / b.length + (m - swaps / 2) / m) / 3;
  let same = 0; while (same < 4 && a[same] && a[same] === b[same]) same += 1;
  return jaro + same * 0.1 * (1 - jaro);
}
/** How much of the longer name finds a partner in the other one, whatever the order of the words. */
export function nameMatch(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const [long, short] = a.length >= b.length ? [a, [...b]] : [b, [...a]], n = long.length;
  let sum = 0;
  for (const w of long) { let best = 0, at = -1; short.forEach((x, i) => { const s = alike(w, x); if (s > best) { best = s; at = i; } }); if (at >= 0 && best >= 0.8) { sum += best; short.splice(at, 1); } }
  return sum / n;
}
export type Finding = { list: string; day: string; result: 'clear' | 'possible match' | 'blocked'; note?: string };
export function checkName(name: string, lists: readonly NameList[]): Finding[] {
  const mine = wordsOf(name), joined = mine.join('');
  return lists.map((l) => {
    let best = 0, who = '';
    for (const other of l.names) { const w = wordsOf(other), s = w.join('') === joined && joined ? 1 : nameMatch(mine, w); if (s > best) { best = s; who = other; } if (best === 1) break; }
    return { list: l.list, day: l.day, result: best >= 0.995 ? 'blocked' : best >= 0.88 ? 'possible match' : 'clear', ...(best >= 0.88 ? { note: `${who} (${Math.round(best * 100)}%)` } : {}) };
  });
}
/** Lists that nobody refreshed for a week count as missing. */
export const areFresh = (lists: readonly NameList[], now: Date): boolean => lists.length > 0 && lists.every((l) => now.getTime() - new Date(l.day).getTime() < 8 * 86_400_000);
