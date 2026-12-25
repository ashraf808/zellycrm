// Writes the lists of actions for the web app. The command menu and every generated form come from them, so they can't differ from the API.
// node tools/generate/web.ts writes them, and with "check" it only compares.
import fs from 'node:fs';
import { rowsOf, type Schema } from '../../src/describe.ts';
import { modules } from '../../src/registry.ts';

interface Planned { name: string; title: string; module: string; risk: string; undo: string; input: Record<string, string>; connection_only?: boolean }
const plan = (JSON.parse(fs.readFileSync('plan/actions.json', 'utf8')) as { actions: Planned[] }).actions.filter((a) => !a.connection_only);
const built = new Map(modules.flatMap((m) => [...(m.actions ?? []), ...(m.questions ?? [])]).map((a) => [a.name, a]));
/** The short language of the plan, for what stands inside rows too: {"productId": "id", "quantity?": "number"}. A list in brackets means rows. */
type Mini = string | { [k: string]: Mini } | [{ [k: string]: Mini }];
function mini(s: Schema): Mini {
  if (typeof s.is === 'string') return s.is;
  if (s.enum) return (s.enum as string[]).join('|');
  const any = (s.anyOf ?? s.oneOf) as Schema[] | undefined;
  if (any) {
    // Rows of several sorts, such as the steps of a macro: {"|": "do", "note": {…}, "task": {…}}. The word in "|" says which field holds the sort.
    const sorts = any.filter((x) => x.type !== 'null'), of = (x: Schema) => (x.properties ?? {}) as Record<string, Schema>, key = sorts.length > 1 ? Object.keys(of(sorts[0]!)).find((k) => sorts.every((x) => of(x)[k]?.const !== undefined)) : undefined;
    if (key) return { '|': key, ...Object.fromEntries(sorts.map((x) => { const { [key]: sort, ...rest } = of(x); return [String(sort!.const), mini({ ...x, properties: rest })]; })) };
    return mini(sorts[0] ?? any[0]!);
  }
  if (s.type === 'array') { const inner = mini(s.items ?? {}); return typeof inner === 'object' && !Array.isArray(inner) ? [inner] : inner === 'id' ? 'ids' : typeof inner === 'string' && inner.includes('|') ? `${inner}[]` : 'list'; }
  if (s.type === 'object' && s.properties) return Object.fromEntries(Object.entries(s.properties as Record<string, Schema>).map(([k, v]) => [s.required?.includes(k) ? k : `${k}?`, mini(v)]));
  return s.type === 'string' ? (s.format === 'uuid' ? 'id' : s.format === 'date' ? 'date' : 'text') : s.type === 'integer' ? 'int' : s.type === 'number' ? 'number' : s.type === 'boolean' ? 'bool' : 'map';
}
const head = '// Made by tools/generate/web.ts from plan/actions.json and the actions themselves. Don\'t change it by hand: run npm run generate.\n';
const list = plan.map((a) => `  ${JSON.stringify({ name: a.name, title: a.title, module: a.module, risk: a.risk, ...(a.risk === 'read' || a.undo === 'yes' ? {} : { noUndo: a.undo.replace(/^no: /, '') }), ...(built.has(a.name) ? {} : { notYet: true }) })},`);
const forms = plan.map((a) => { const b = built.get(a.name) as { description: string; shapes?: Record<string, never> } | undefined, rows = b ? Object.entries(rowsOf(b)) : []; // What only programs and agents write, such as the steps of an automation, has no box in a form.
  const programs = new Set(rows.filter(([, s]) => s.is === 'program').map(([k]) => k)), input = Object.fromEntries(Object.entries(a.input).filter(([k]) => !programs.has(k.replace('?', '')))), shown = rows.filter(([k]) => !programs.has(k));
  return `  ${JSON.stringify(a.name)}: ${JSON.stringify({ about: b?.description ?? '', input, ...(shown.length ? { rows: Object.fromEntries(shown.map(([k, s]) => [k, mini(s)])) } : {}) })},`; });
const files: Record<string, string> = {
  'web/src/data/actions.gen.ts': `${head}export type Risk = 'read' | 'internal' | 'external' | 'restricted';
export interface ActionInfo { name: string; title: string; module: string; risk: Risk; /** Why it can't be put back. Without it, every run can be undone. */ noUndo?: string; /** It stands in the plan, and the server doesn't have it yet. */ notYet?: true }
export const ACTIONS: readonly ActionInfo[] = [
${list.join('\n')}
];
`,
  'web/src/data/forms.gen.ts': `${head}export type Mini = string | { [k: string]: Mini } | [{ [k: string]: Mini }];
/** about: plain words. input: the language of plan/actions.json, where a question mark means that a field may be left out. rows: what stands inside a field that holds rows. */
export interface FormInfo { about: string; input: Record<string, string>; rows?: Record<string, Mini> }
export const FORMS: Readonly<Record<string, FormInfo>> = {
${forms.join('\n')}
};
`,
};
let old = 0;
for (const [file, text] of Object.entries(files)) {
  if (process.argv[2] !== 'check') { fs.mkdirSync('web/src/data', { recursive: true }); fs.writeFileSync(file, text); console.log(`${file}: ${plan.length} actions`); } else if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) { console.error(`${file} is old. Run npm run generate`); old = 1; }
}
if (process.argv[2] === 'check' && !old) console.log('The web app knows the actions as they are.');
process.exit(old);
