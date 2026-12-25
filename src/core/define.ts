// How an action or a question is written down. The name brings its input, its risk, its event and its undo from the plan, so the code adds only what is special.
import { z } from 'zod';
import type { Action, Actor, Around, Change, Ran, Ref, Touched, Tx } from './action.ts';
import type { Question } from './ask.ts';
import { compare, plain } from './filter.ts';
import { readBack } from './kinds.ts';
import { NAMES_A, OWN } from './names.ts';
import { changes, reads, type ChangeName, type ReadName } from './plan.ts';
import { rehearse, reverse, Work } from './work.ts';

export type In<N extends ChangeName | ReadName> = N extends ChangeName ? z.output<(typeof changes)[N]['input']> : N extends ReadName ? z.output<(typeof reads)[N]['input']> : never;
export type Gives<N extends ReadName> = z.output<(typeof reads)[N]['gives']>;
export type Saved = Record<string, unknown>;

/** Every record that an input names. The action's own kind needs write, and every other one needs read. */
export function touchedBy(name: string, input: Record<string, unknown>, reading = false): Touched[] {
  const own = OWN[name.split('.')[0]!], out: Touched[] = [], need = (type: string) => (reading || (type !== own && own !== undefined) ? 'read' as const : 'write' as const);
  for (const [k, v] of Object.entries(input)) {
    const type = NAMES_A[k];
    if (type) for (const id of Array.isArray(v) ? v : v === undefined ? [] : [v]) out.push({ type, id: String(id), need: need(type) });
    else if (k === 'record' && v) out.push({ ...(v as Ref), need: reading ? 'read' : 'write' });
    else if ((k === 'records' || k === 'people') && Array.isArray(v)) out.push(...(v as Ref[]).map((r) => ({ ...r, need: reading || own !== undefined ? 'read' as const : 'write' as const })));
  }
  return out;
}
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
/** Each part of the request that the saved record shows differently. Capitals, spaces and empty decimals don't count. */
export function notAsAsked(input: Record<string, unknown>, saved: Saved): string[] {
  const out: string[] = [], look = (k: string, want: unknown) => {
    const field = snake(k), a = plain(want), b = plain(saved[field]);
    if (want === undefined || !(field in saved) || typeof want === 'object' && want !== null && !('amount' in want) || k === 'version') return;
    if (a === null || a === '' ? !(b === null || b === undefined || b === '') : b === null || b === undefined || compare(typeof a === 'string' ? a.trim() : a, b) !== 0) out.push(field.replaceAll('_', ' '));
  };
  for (const [k, v] of Object.entries(input)) if (k !== 'change') look(k, v);
  if (input.change && typeof input.change === 'object') for (const [k, v] of Object.entries(input.change)) look(k, v);
  return out;
}

export interface ChangeSpec<N extends ChangeName> {
  /** Plain words that an AI model can follow: what it does, when to use it, what it needs. */
  description: string;
  /** What stands inside the rows and maps of the input. The API, the forms and the tools for agents tell it to whoever calls. */
  shapes?: { [K in keyof In<N>]?: z.ZodType };
  touches?(input: In<N>): Touched[];
  /** The work itself, through the journal alone. It gives back the main record. */
  run(w: Work, input: In<N>): Promise<Ref>;
  read?(tx: Tx, ref: Ref): Promise<Saved>;
  /** Says what the saved record doesn't show. false means that the journal's own check is enough. */
  differences?: ((input: In<N>, saved: Saved) => string[]) | false;
  goesTo?(input: In<N>): string | undefined;
  safeReply?(tx: Tx, input: In<N>, actor: Actor): Promise<boolean>;
  /** How many days the way back stays open. */
  undoDays?: number;
  /** Work that only the undo has to do, such as starting a job that hands records back. It runs after the values are back. */
  afterUndo?(w: Work, changes: Change[]): Promise<void>;
}
const SAVED = z.record(z.string(), z.unknown());
/** Marks a condition on the fields of a record, for the forms and for the description of the API. */
export const When = z.any().meta({ is: 'filter' });

export function action<N extends ChangeName>(name: N, spec: ChangeSpec<N>): Action<In<N>, Saved> {
  const plan = changes[name] as { title: string; risk: 'internal' | 'external' | 'restricted'; work: string; event: string; undo: boolean; noUndo?: string; peopleOnly?: boolean; connectionOnly?: boolean; long?: boolean; input: z.ZodType };
  const differences = spec.differences;
  return {
    name, title: plan.title, description: spec.description, risk: plan.risk, work: plan.work, event: plan.event, input: plan.input as z.ZodType<In<N>>, output: SAVED, journal: true,
    ...(plan.peopleOnly ? { peopleOnly: true } : {}), ...(plan.connectionOnly ? { connectionOnly: true } : {}), ...(plan.long ? { long: true } : {}), ...(plan.noUndo ? { noUndo: plan.noUndo } : {}),
    touches: spec.touches ?? ((i) => touchedBy(name, i as Record<string, unknown>)),
    preview: (tx, i, actor, around) => rehearse(tx, actor, around, (w) => spec.run(w, i)),
    async run(tx, i, actor, around): Promise<Ran> {
      const w = new Work(tx, actor, around, around.trying ?? false), ref = await spec.run(w, i);
      await w.check();
      return { type: ref.type, id: ref.id, changes: w.changes, ...(w.told.length ? { tell: w.told } : {}), ...(w.jobId ? { jobId: w.jobId } : {}), ...(w.once ? { once: w.once } : {}) };
    },
    read: spec.read ?? readBack,
    differences: differences === false ? () => [] : differences ?? ((i, saved) => (saved.deleted ? [] : notAsAsked(i as Record<string, unknown>, saved))),
    ...(plan.undo ? { undo: async (tx, list, actor) => { await reverse(tx, list, actor); if (spec.afterUndo) await spec.afterUndo(new Work(tx, actor, { permissions: { mayDo: async () => null }, runId: '' }), list); } } : {}),
    ...(spec.shapes ? { shapes: spec.shapes as Record<string, z.ZodType> } : {}), ...(spec.undoDays ? { undoDays: spec.undoDays } : {}), ...(spec.goesTo ? { goesTo: spec.goesTo } : {}), ...(spec.safeReply ? { safeReply: spec.safeReply } : {}),
  };
}

export interface ReadSpec<N extends ReadName> {
  description: string;
  touches?(input: In<N>): Touched[];
  outside?: boolean;
  milliseconds?: number;
  fetch?(input: In<N>, actor: Actor, around: Around, tenantId: string): Promise<any>;
  answer(tx: Tx, input: In<N>, actor: Actor, around: Around, fetched?: any): Promise<Gives<N>>;
  keep?(tx: Tx, input: In<N>, answer: Gives<N>, actor: Actor, fetched?: any): Promise<Gives<N>>;
}
export function question<N extends ReadName>(name: N, spec: ReadSpec<N>): Question<In<N>, Gives<N>> {
  const plan = reads[name] as { title: string; work: string; input: z.ZodType; gives: z.ZodType };
  return { name, title: plan.title, risk: 'read', work: plan.work, input: plan.input as z.ZodType<In<N>>, output: plan.gives as z.ZodType<Gives<N>>, touches: spec.touches ?? ((i) => touchedBy(name, i as Record<string, unknown>, true)), ...spec } as Question<In<N>, Gives<N>>;
}
/** Goes page by page after the last row, never by a page number, so nothing is skipped or shown twice. */
export const pageAfter = (values: unknown): string => Buffer.from(JSON.stringify(values)).toString('base64url');
export function pageFrom<T>(after: string | undefined): T | undefined {
  if (!after) return undefined;
  try { return JSON.parse(Buffer.from(after, 'base64url').toString()) as T; } catch { return undefined; }
}
export const pageSize = (limit: number | undefined, most = 200): number => Math.min(Math.max(1, limit ?? 50), most);
