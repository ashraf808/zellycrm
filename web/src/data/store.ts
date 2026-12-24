// Answers of the server, kept while a screen shows them. The live line says which records changed, and only what is on the screen asks again.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { ask, Trouble } from './api.ts';

export interface Said { topic: string; type?: string; id?: string; run?: string; by?: string }
export interface Answer<T> { value?: T; trouble?: Trouble; isBusy: boolean }
interface Entry { name: string; input: any; now: Answer<any>; ears: Set<() => void>; on: readonly string[]; old: boolean; busy?: Promise<void> | undefined; timer?: number | undefined; used: number }
const entries = new Map<string, Entry>(), NOTHING: Answer<never> = { isBusy: true }, KEPT = 120;
const keyOf = (name: string, input: object): string => `${name} ${JSON.stringify(input)}`;
const tell = (e: Entry): void => { for (const f of e.ears) f(); };
const wrap = (e: unknown): Trouble => (e instanceof Trouble ? e : new Trouble({ status: 0, code: 'broken', title: String((e as Error)?.message ?? e) }));

function load(e: Entry): Promise<void> {
  if (e.busy) { e.old = true; return e.busy; }
  e.old = false; if (!e.now.isBusy) { e.now = { ...e.now, isBusy: true }; tell(e); }
  const work = ask(e.name, e.input).then((value) => { e.now = { value, isBusy: false }; }, (x: unknown) => { e.now = { ...(e.now.value !== undefined && wrap(x).p.status === 0 ? { value: e.now.value } : {}), trouble: wrap(x), isBusy: false }; })
    .finally(() => { e.busy = undefined; tell(e); if (e.old && e.ears.size) void load(e); });
  e.busy = work; return work;
}
function entry(name: string, input: object, on: readonly string[]): Entry {
  const key = keyOf(name, input); let e = entries.get(key);
  if (!e) {
    e = { name, input, now: { isBusy: true }, ears: new Set(), on, old: true, used: Date.now() }; entries.set(key, e);
    if (entries.size > KEPT) for (const [k, x] of [...entries].sort((a, b) => a[1].used - b[1].used)) { if (entries.size <= KEPT) break; if (!x.ears.size) entries.delete(k); }
  }
  e.on = on; e.used = Date.now(); return e;
}
/** Asks a question and keeps the answer fresh. on: kinds of record whose changes matter beside the one in the question. No name means that there is nothing to ask yet. */
export function useAsk<T = any>(name: string | undefined, input: object = {}, on: readonly string[] = []): Answer<T> & { again(): void } {
  const key = name ? keyOf(name, input) : '', e = useMemo(() => (name ? entry(name, input, on) : undefined), [key]);
  const now = useSyncExternalStore(useCallback((f: () => void) => { if (!e) return () => undefined; e.ears.add(f); return () => { e.ears.delete(f); e.used = Date.now(); }; }, [e]), () => (e ? e.now : NOTHING));
  useEffect(() => { if (e && e.old) void load(e); }, [e]);
  return { ...(e ? now : { isBusy: false }), again: () => { if (e) void load(e); } };
}
/** Puts a value that the server just gave back into the answers that show it, so nobody waits for the next question. */
export function patch(type: string, id: string, change: (row: any) => any): void {
  for (const e of entries.values()) {
    const v = e.now.value; if (!v) continue;
    if (e.name === 'record.get' && e.input.type === type && e.input.id === id) { e.now = { ...e.now, value: { ...v, record: change(v.record), version: change(v.record).version ?? v.version } }; tell(e); }
    else if (e.name === 'record.find' && e.input.type === type && v.rows?.some((r: any) => r.id === id)) { e.now = { ...e.now, value: { ...v, rows: v.rows.map((r: any) => (r.id === id ? change(r) : r)) } }; tell(e); }
  }
}
const ALSO: Record<string, string> = { task: 'activity', case: 'support_case', approval_card: 'approval' };
const matters = (e: Entry, s: Said): boolean => {
  const type = ALSO[s.type ?? ''] ?? s.type, own = ALSO[e.input.type] ?? e.input.type;
  if (type && e.on.includes(type)) return true;
  if (e.name === 'record.find') return own === 'any' ? false : own === type;
  if (e.name === 'record.get') return e.input.id === s.id || Boolean(s.id && JSON.stringify(e.now.value ?? '').includes(s.id)) || (s.topic === 'activity.logged' || s.topic.startsWith('approval.'));
  if (e.name === 'record.history') return e.input.record?.id === s.id;
  if (e.name.startsWith('approval.')) return s.topic.startsWith('approval') || s.topic.startsWith('job.');
  if (e.name === 'job.get') return e.input.jobId === s.id;
  return false;
};
/** Something changed. What nobody looks at is only marked as old. Many changes in a row become one question. */
export function heard(s: Said): void {
  for (const f of listeners) f(s);
  for (const e of entries.values()) if (matters(e, s)) { if (!e.ears.size) { e.old = true; continue; } if (e.timer === undefined) e.timer = window.setTimeout(() => { e.timer = undefined; void load(e); }, 250); }
}
/** After a break in the line everything may be old. */
export function allAgain(): void { for (const e of entries.values()) if (e.ears.size) void load(e); else e.old = true; }
const listeners = new Set<(s: Said) => void>();
export const listen = (f: (s: Said) => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** The line to the server. When it breaks, the browser opens it again, and then the screen asks what it has missed. */
export function openLine(over: () => void): () => void {
  const line = new EventSource('/v1/live'); let broken = false;
  line.addEventListener('message', (m) => { try { heard(JSON.parse(m.data) as Said); } catch { /* a word that this version doesn't know */ } });
  line.addEventListener('ready', () => { if (broken) allAgain(); broken = false; });
  line.addEventListener('error', () => { broken = true; });
  line.addEventListener('over', () => { line.close(); over(); });
  const back = () => { if (document.visibilityState === 'visible' && line.readyState === EventSource.CLOSED) allAgain(); };
  document.addEventListener('visibilitychange', back);
  return () => { line.close(); document.removeEventListener('visibilitychange', back); };
}
