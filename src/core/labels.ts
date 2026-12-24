// Every value knows where it comes from and which labels it carries. A value that is worked out from others keeps all their sources and all their labels.
// So a total that holds one confidential amount is confidential too, and nobody can get around a label by asking for a sum or a summary.
export interface Source { system: string; id: string; seenAt?: string }
export interface Known<T> { value: T; from: readonly Source[]; labels: readonly string[] }

export const known = <T>(value: T, from: Source, ...labels: string[]): Known<T> => ({ value, from: [from], labels });
/** Works something out from known values. The result carries everything that its parts carry. */
export function workOut<P extends Known<any>[], R>(parts: readonly [...P], work: (...values: { [K in keyof P]: P[K] extends Known<infer V> ? V : never }) => R): Known<R> {
  const from = new Map(parts.flatMap((p) => p.from).map((s) => [`${s.system}|${s.id}`, s]));
  return { value: work(...(parts.map((p) => p.value) as never)), from: [...from.values()], labels: [...new Set(parts.flatMap((p) => p.labels))].sort() };
}
/** Shows a value only to somebody who may see all of its labels. The agent uses the same question for the person it works for, and for everyone who gets its message. */
export function showTo<T>(v: Known<T>, maySee: (label: string) => boolean): { shown: true; value: T; from: readonly Source[] } | { shown: false; because: string } {
  const hidden = v.labels.filter((l) => !maySee(l));
  return hidden.length ? { shown: false, because: `it is labelled ${hidden.join(' and ')}` } : { shown: true, value: v.value, from: v.from };
}
