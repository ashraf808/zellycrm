// What a program or an agent has to know before it calls an action: its fields, and what stands inside its rows. The plan calls such fields only "rows", and the code of each action knows more.
import { z } from 'zod';
import type { Action } from './core/action.ts';
import type { Module } from './core/runtime.ts';

export type Schema = { [k: string]: any };
/** The shape as JSON Schema, as a caller has to send it. Our own marks, such as "a condition", turn into words. */
const MARKS: Record<string, string> = { fields: 'Names of fields', field: 'The name of a field', kind: 'The name of a kind of record', who: '"manager", {"manager": 2} for the manager\'s manager, or {"type": "app_user" or "role", "id"}', people: 'IDs of colleagues, or {"userId", "job"}', hours: 'Open hours a day, such as [["09:00", "17:00"]]' };
export const schemaOf = (t: z.ZodType): Schema => { const s = JSON.parse(JSON.stringify(z.toJSONSchema(t, { io: 'input', unrepresentable: 'any' }))) as Schema; delete s.$schema; delete s['~standard']; return s; };
export function plainSchema(s: Schema): Schema {
  if (Array.isArray(s)) return s.map(plainSchema) as unknown as Schema;
  if (typeof s !== 'object' || s === null) return s;
  if (s.is === 'filter') return { $ref: '#/components/schemas/Filter' };
  const { is, $defs: _, ...rest } = s; if (rest.format) delete rest.pattern;
  const out = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, typeof v === 'object' && v !== null ? plainSchema(v as Schema) : v]));
  return typeof is === 'string' && MARKS[is] ? { ...out, description: MARKS[is] } : out;
}
/** The schemas of all rows and maps, action by action. */
export const rowsOf = (a: Pick<Action<any, any>, 'shapes'>): Record<string, Schema> => Object.fromEntries(Object.entries(a.shapes ?? {}).map(([k, t]) => [k, schemaOf(t)]));
/** Puts these shapes, and the words of each action, into the description that docs/api/openapi.json brings along. */
export function described(text: string, modules: readonly Module[]): string {
  const doc = JSON.parse(text) as Schema, all = new Map(modules.flatMap((m) => [...(m.actions ?? []), ...(m.questions ?? [])]).map((a) => [a.name, a]));
  const follow = (s: Schema | undefined): Schema | undefined => { const at = s?.$ref as string | undefined; return at ? at.slice(2).split('/').reduce((o: any, k) => o?.[k], doc) : s; };
  for (const [name, a] of all) {
    const call = doc.paths?.[`/${name.replace('.', '/')}`]?.post ?? doc.paths?.[`/v1/${name.replace('.', '/')}`]?.post; if (!call) continue;
    call.description = `${a.description} ${String(call.description ?? '').replace(`${a.title}. `, '')}`.trim();
    const body = follow(call.requestBody?.content?.['application/json']?.schema);
    for (const [k, s] of Object.entries(rowsOf(a as Action<any, any>))) if (body?.properties?.[k]) body.properties[k] = plainSchema(s);
  }
  return JSON.stringify(doc);
}
