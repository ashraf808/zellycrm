// What an automation is made of: when it starts, and its steps. All of it is data. SPEC.md 6.3.
// next() finds the place where a run goes on, from the rows of what it has done. So a worker can die at any moment, and another one carries on at the same step.
import { z } from 'zod';
import type { Ref } from '../core/action.ts';
import { Filter, type MaybeFilter } from '../core/filter.ts';
import { When } from '../core/define.ts';

export const MOST = { definition: 60, run: 1000, items: 200, deep: 5, rounds: 10, days: 365 } as const;
const Name = z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, 'has to be a short name in small letters'), Words = z.string().trim().min(1).max(5000), Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'has to look like 08:30'), Id = z.uuid();
export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const, WORKDAYS = DAYS.slice(1, 6);
const Topic = z.string().regex(/^[a-z_]+\.([a-z_]+|\*)$/, 'has to look like deal.changed'), Kind = z.string().min(2).max(60).meta({ is: 'kind' }), Cond = Filter.meta({ is: 'filter' }) as z.ZodType<Filter>;

export const Starts = z.discriminatedUnion('on', [
  /** Something happened in the CRM. type: the kind of record that the run is about. fields: it starts only when one of these changed. */
  z.strictObject({ on: z.literal('event'), topic: Topic, type: Kind.optional(), when: Cond.optional(), fields: z.array(z.string().max(100)).min(1).max(20).optional(), /** Also for records that come out of a file. Off by default, or one import would send a thousand emails. */ imports: z.boolean().optional() }),
  /** By the clock. With a type, one run for each record that fits. */
  z.strictObject({ on: z.literal('clock'), every: z.enum(['hour', 'day', 'week', 'month']), at: Time.default('08:00'), days: z.array(z.enum(DAYS)).min(1).max(7).optional(), day: z.int().min(1).max(31).optional(), zone: z.string().max(60).optional(), type: Kind.optional(), when: Cond.optional() }),
  /** Somebody filled in a form on the website. */
  z.strictObject({ on: z.literal('form'), formId: Id.optional(), when: Cond.optional() }),
  /** Somebody outside wrote or called. */
  z.strictObject({ on: z.literal('message'), channel: z.enum(['email', 'chat', 'phone', 'any']), type: Kind.optional(), when: Cond.optional() }),
  /** Another program calls the address of this automation. */
  z.strictObject({ on: z.literal('webhook') }),
  /** Only when another automation calls it. */
  z.strictObject({ on: z.literal('flow'), type: Kind.optional() }),
]);
export type Starts = z.output<typeof Starts>;

export type Who = 'owner' | 'manager' | { type: 'app_user' | 'role'; id: string };
export type Step =
  | { do: 'act'; action: string; input: Record<string, unknown>; name?: string | undefined }
  | { do: 'ask'; question: string; input: Record<string, unknown>; name: string }
  | { do: 'if'; when: Filter; then: Step[]; else?: Step[] | undefined }
  | { do: 'each'; of?: string | undefined; find?: { type: string; filter?: MaybeFilter | undefined; most?: number | undefined } | undefined; as?: string | undefined; steps: Step[] }
  | { do: 'wait'; minutes?: number | undefined; hours?: number | undefined; days?: number | undefined; workingDays?: number | undefined; until?: string | undefined; for?: string | undefined; name?: string | undefined }
  | { do: 'approve'; who: Who; words: string; else?: Step[] | undefined; name?: string | undefined }
  | { do: 'flow'; automationId: string; record?: string | undefined }
  | { do: 'think'; words: string; gives: Record<string, 'text' | 'number' | 'yes or no' | string[]>; name: string }
  | { do: 'stop' };
const Input = z.record(z.string().max(100), z.unknown()), Steps: z.ZodType<Step[]> = z.lazy(() => z.array(Step).min(1).max(MOST.definition)).meta({ id: 'AutomationSteps' });
export const WhoSays = z.union([z.enum(['owner', 'manager']), z.strictObject({ type: z.enum(['app_user', 'role']), id: Id })]).meta({ is: 'who' }) as z.ZodType<Who>;
/** One step. Values in double braces are filled in when the step runs: {{record.name}}, {{today + 3 days}}, {{task.id}} of a step with the name task, {{item.name}} inside a loop. */
export const Step: z.ZodType<Step> = z.lazy(() => z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('act'), action: z.string().max(100), input: Input.default({}), name: Name.optional() }),
  z.strictObject({ do: z.literal('ask'), question: z.string().max(100), input: Input.default({}), name: Name }),
  z.strictObject({ do: z.literal('if'), when: Cond, then: Steps, else: Steps.optional() }),
  z.strictObject({ do: z.literal('each'), of: z.string().max(200).optional(), find: z.strictObject({ type: Kind, filter: Cond.optional(), most: z.int().min(1).max(MOST.items).optional() }).optional(), as: Name.optional(), steps: Steps }),
  z.strictObject({ do: z.literal('wait'), minutes: z.int().min(1).max(100_000).optional(), hours: z.int().min(1).max(10_000).optional(), days: z.int().min(1).max(MOST.days).optional(), workingDays: z.int().min(1).max(260).optional(), until: z.string().max(200).optional(), for: Topic.optional(), name: Name.optional() }),
  z.strictObject({ do: z.literal('approve'), who: WhoSays, words: Words, else: Steps.optional(), name: Name.optional() }),
  z.strictObject({ do: z.literal('flow'), automationId: Id, record: z.string().max(200).optional() }),
  z.strictObject({ do: z.literal('think'), words: Words, gives: z.record(Name, z.union([z.enum(['text', 'number', 'yes or no']), z.array(z.string().min(1).max(100)).min(2).max(50)])), name: Name }),
  z.strictObject({ do: z.literal('stop') }),
])).meta({ id: 'AutomationStep' }) as z.ZodType<Step>;
export interface Plan { starts: Starts; steps: Step[] }
/** The same rows in the description of the API and of the tools for agents. People write words instead, so no form shows them. */
export const SHAPES = { starts: Starts.meta({ is: 'program' }), steps: z.array(Step).meta({ is: 'program' }) };
export { When };

const MESSAGES = { email: ['mail.received'], chat: ['chat.received'], phone: ['call.received'], any: ['mail.received', 'chat.received', 'call.received'] } as const;
/** The events that start it. They are saved next to the definition, so that one look finds every automation that waits for an event. */
export const topicsOf = (s: Starts): string[] => (s.on === 'event' ? [s.topic] : s.on === 'form' ? ['form.entry_taken'] : s.on === 'message' ? [...MESSAGES[s.channel]] : []);

/** Every step of a definition with its place, such as steps.2.then.0. */
export function* everyStep(steps: readonly Step[], at = 'steps'): Generator<{ step: Step; at: string }> {
  for (const [i, step] of steps.entries()) {
    yield { step, at: `${at}.${i}` };
    for (const k of ['then', 'else', 'steps'] as const) { const inner = (step as Record<string, unknown>)[k]; if (Array.isArray(inner)) yield* everyStep(inner as Step[], `${at}.${i}.${k}`); }
  }
}

export interface Row { status: 'running' | 'done' | 'failed' | 'skipped'; input?: any; output?: any }
export type Names = Readonly<Record<string, unknown>>;
export interface At { n: number; step: Step; /** What earlier steps gave, and the record of the loop. */ names: Names; record: Ref | null; row: Row | undefined; deep: number }
/** Where a run goes on: the first step in its order that isn't done. Every choice that was made stands in a row, so the same rows always lead to the same place. */
export function next(steps: readonly Step[], rows: ReadonlyMap<number, Row>, record: Ref | null, flow: (automationId: string, version: number) => readonly Step[]): At | null {
  let n = 0;
  const walk = (list: readonly Step[], names: Record<string, unknown>, about: Ref | null, deep: number): 'on' | 'end' | At => {
    for (const step of list) {
      n += 1;
      const row = rows.get(n);
      if (row?.status === 'skipped') continue;                                   // a message to somebody who may not be contacted
      if (row?.status !== 'done') return { n, step, names, record: about, row, deep };
      const out = (row.output ?? {}) as Record<string, any>;
      if ('name' in step && step.name) names[step.name] = out;
      let went: 'on' | 'end' | At = 'on';
      if (step.do === 'if') went = walk(out.yes ? step.then : step.else ?? [], names, about, deep);
      else if (step.do === 'each') { for (const item of out.items as unknown[]) { went = walk(step.steps, { ...names, [step.as ?? 'item']: item }, about, deep); if (went !== 'on') break; } }
      else if (step.do === 'approve' && !out.yes) { went = walk(step.else ?? [], names, about, deep); if (went === 'on') went = 'end'; }      // after a no it goes no further
      else if (step.do === 'flow') { went = walk(flow(out.automationId, out.version), {}, out.record ?? about, deep + 1); if (went === 'end') went = 'on'; }   // the end of the inner one isn't the end of this one
      else if (step.do === 'stop') went = 'end';
      if (went !== 'on') return went;
    }
    return 'on';
  };
  const at = walk(steps, {}, record, 0);
  return typeof at === 'string' ? null : at;
}
