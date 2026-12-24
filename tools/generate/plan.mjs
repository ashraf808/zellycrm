#!/usr/bin/env node
// Writes src/core/plan.ts from plan/actions.json and plan/errors.json. So the inputs, the risks, the events and the errors in the code are the ones in the plan.
//   node tools/generate/plan.mjs         writes the file
//   node tools/generate/plan.mjs check   fails when the file is out of date
import fs from 'node:fs';
import { cut } from '../../scripts/lib/shapes.mjs';

const OUT = 'src/core/plan.ts';
const TYPES = {
  text: 'text', id: 'id', ids: 'ids', int: 'int', ints: 'ints', number: 'number', bool: 'bool', date: 'date', time: 'time', email: 'email', phone: 'phone', address: 'address',
  country: 'country', currency: 'currency', list: 'list', map: 'map', maps: 'maps', money: 'money', period: 'period', ref: 'ref', refs: 'refs', filter: 'filter', sort: 'sort',
};
const q = (s) => `'${String(s).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
function typeOf(word, needed) {
  const w = word.trim();
  if (w.startsWith('[') && w.endsWith(']')) return `list_of(${shape(Object.fromEntries(cut(w.slice(1, -1)).map((x) => { const i = x.indexOf(': '); return [x.slice(0, i), x.slice(i + 2)]; })), false)})`;
  if (w.includes('|')) return `z.enum([${w.split('|').map((x) => q(x.trim())).join(', ')}])`;
  if (!TYPES[w]) throw new Error(`unknown type: ${w}`);
  return needed && w === 'text' ? 'words' : TYPES[w];
}
/** A text that has to be there may not be empty. In an answer it may. */
function shape(fields, isInput) {
  const parts = Object.entries(fields).map(([name, type]) => { const may = name.endsWith('?'), t = typeOf(type, isInput && !may); return `${name.replace('?', '')}: ${t}${may ? '.optional()' : ''}`; });
  return `z.strictObject({${parts.length ? ` ${parts.join(', ')} ` : ''}})`;
}

const { actions } = JSON.parse(fs.readFileSync('plan/actions.json', 'utf8')), { errors } = JSON.parse(fs.readFileSync('plan/errors.json', 'utf8'));
const flags = (a) => [a.long && 'long: true', a.people_only && 'peopleOnly: true', a.connection_only && 'connectionOnly: true', a.direct && 'direct: true'].filter(Boolean).map((x) => `, ${x}`).join('');
const head = (a) => `module: ${q(a.module)}, title: ${q(a.title)}, risk: ${q(a.risk)}, work: ${q(a.work)}${flags(a)}`;
const text = `// Made by tools/generate/plan.mjs from plan/actions.json and plan/errors.json. Don't change it by hand: change the plan and run npm run generate.
import { z } from 'zod';
import { Filter } from './filter.ts';

const text = z.string().max(100_000), words = text.min(1), id = z.uuid(), int = z.int(), number = z.number(), bool = z.boolean(), date = z.iso.date(), time = z.iso.datetime({ offset: true });
const email = z.email().max(320), phone = z.string().overwrite((v) => v.replace(/\\(0\\)/g, '').replace(/[\\s().\\-/]/g, '')).regex(/^\\+?[0-9]{5,16}$/, 'is not a phone number. Write it with its country code, such as +4915112345678'), address = z.url().max(2000), country = z.string().regex(/^[A-Z]{2}$/), currency = z.string().regex(/^[A-Z]{3}$/);
const ids = z.array(id).max(1000), ints = z.array(int).max(1000), list = z.array(z.string().max(10_000)).max(1000), map = z.record(z.string(), z.unknown()), maps = z.array(map).max(1000);
const money = z.strictObject({ amount: z.string().regex(/^-?[0-9]{1,15}(\\.[0-9]{1,4})?$/), currency }), period = z.strictObject({ from: date, to: date });
const ref = z.strictObject({ type: z.string().max(60), id, name: z.string().optional() }), refs = z.array(ref).max(1000), filter = z.union([z.strictObject({}), Filter]), sort = z.strictObject({ field: z.string(), down: bool.optional() });
const list_of = <T extends z.ZodType>(row: T) => z.array(row);

/** Everything that changes something. */
export const changes = {
${actions.filter((a) => a.risk !== 'read').map((a) => `  ${q(a.name)}: { ${head(a)}, event: ${q(a.event)}, ${a.undo === 'yes' ? 'undo: true' : `undo: false, noUndo: ${q(a.undo.replace(/^no: /, ''))}`}, input: ${shape(a.input, true)} },`).join('\n')}
} as const;

/** Everything that only reads. */
export const reads = {
${actions.filter((a) => a.risk === 'read').map((a) => `  ${q(a.name)}: { ${head(a)}, input: ${shape(a.input, true)}, gives: ${shape(a.gives, false)} },`).join('\n')}
} as const;

export const errors = {
${errors.map((e) => `  ${e.code}: { status: ${e.status}, title: ${q(e.title)}, todo: ${q(e.do)} },`).join('\n')}
} as const;

export type ChangeName = keyof typeof changes;
export type ReadName = keyof typeof reads;
export type ErrorCode = keyof typeof errors;
`;
if (process.argv[2] === 'check') {
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) { console.error(`${OUT} is out of date. Run npm run generate`); process.exit(1); }
  console.log(`${OUT} says the same as the plan.`);
} else { fs.writeFileSync(OUT, text); console.log(`${OUT}: ${actions.length} actions, ${errors.length} errors.`); }
