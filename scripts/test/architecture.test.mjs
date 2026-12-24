// Plants one mistake after the other into the design, and expects a complaint about exactly that mistake.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hears, load, problems } from '../architecture.mjs';
import { cut, shape, typeOf } from '../lib/shapes.mjs';

const good = load(), mod = (d, id) => d.modules.find((m) => m.id === id), copy = () => ({ ...structuredClone({ ...good, tasks: null }), tasks: good.tasks });
test('the design in this folder fits together', () => assert.deepEqual(problems(good), []));
const planted = [
  ['two modules need each other', (d) => { mod(d, 'sales').uses.push('messages'); mod(d, 'messages').uses.push('sales'); }, /needs itself/],
  ['a module uses a higher one', (d) => mod(d, 'records').uses.push('sales'), /higher layer/],
  ['a table has no owner', (d) => { delete mod(d, 'sales').tables.quota; }, /quota: no module owns/],
  ['a table has two owners', (d) => { mod(d, 'quotes').tables.quota = { for: 'x', personal: 'none' }; }, /quota: belongs to sales and quotes|quota: belongs to/],
  ['a table is only on paper', (d) => { mod(d, 'sales').tables.dream = { for: 'x', personal: 'none' }; }, /dream: is in modules\.json and not/],
  ['nobody said whether a table holds personal data', (d) => { mod(d, 'sales').tables.quota.personal = 'maybe'; }, /says maybe/],
  ['an action belongs to nobody', (d) => { d.actions[0].module = 'ghost'; }, /module ghost does not exist/],
  ['a reading action does not say what it gives', (d) => { delete d.actions.find((a) => a.risk === 'read').gives; }, /has to/],
  ['an agent lowers a risk', (d) => { d.actions.find((a) => a.name === 'record.delete').risk = 'internal'; }, /record\.delete: the risk went down from restricted to internal\. Only the owner/],
  ['an agent lets itself say yes', (d) => { delete d.actions.find((a) => a.name === 'approval.decide').people_only; }, /approval\.decide: is no longer for people alone/],
  ['an agent lets itself do what only a connection may', (d) => { delete d.actions.find((a) => a.name === 'mail.take').connection_only; }, /mail\.take: is no longer for connections alone/],
  ['a hard rule gets softer', (d) => { const m = mod(d, 'sales'); m.hard[0] += ', if possible'; }, /sales: the hard rule ".*" is gone/],
  ['a threat disappears', (d) => { d.threats = d.threats.filter((t) => t.id !== 'T9'); }, /T9: this threat is gone/],
  ['a threat loses one of its answers', (d) => { d.threats[0].stops.pop(); }, /T1: ".*" no longer stops it/],
  ['a guarded action disappears', (d) => { d.actions = d.actions.filter((a) => a.name !== 'hold.place'); }, /hold\.place: was taken out, with the risk restricted/],
  ['a module listens to an event that nothing sends', (d) => mod(d, 'sales').listens.push({ on: ['deal.dreamed'], does: 'x', within: 5 }), /deal\.dreamed, and nothing sends it/],
  ['a module forgets to delete a person outside its tables', (d) => { const m = mod(d, 'quotes'); m.listens = m.listens.filter((l) => !l.on.includes('person.forgotten')); }, /quotes: keeps .* does not clean up on person\.forgotten/],
  ['a screen is invented', (d) => mod(d, 'sales').screens.push('wizard'), /wizard is not one of the nine/],
  ['a threat names a test that does not exist', (d) => { d.threats[0].tests[0] = 'isolation: all is well'; }, /there is no test/],
  ['a threat names a task that does not exist', (d) => d.threats[0].tasks.push('99.9'), /task 99\.9/],
  ['a threat claims to be tested and names no test', (d) => { d.threats[0].tests = []; }, /T1: says all about its tests, and names 0/],
  ['nothing is said about poisoned memory', (d) => { for (const t of d.threats) t.owasp = t.owasp.filter((x) => x !== 'ASI06'); }, /nothing about ASI06/],
  ['a sixth question', (d) => { d.questions += '\n## 6. More?\n- **Suggested:** x\n- **Another answer changes:** y\n'; }, /6 questions are too many/],
  ['a question without a suggestion', (d) => { d.questions = d.questions.replace('**Suggested:**', ''); }, /needs a suggestion/],
  ['code reaches into a module that it may not use', (d) => d.code['src/quotes/price.ts'].push('src/service/clock.ts'), /quotes may not use service/],
  ['code sits in a folder that is no module', (d) => { d.code['src/helpers/all.ts'] = []; }, /src\/helpers\/ is not a module/],
];
for (const [what, plant, complaint] of planted) test(`caught: ${what}`, () => { const d = copy(); plant(d); assert.match(problems(d).join('\n'), complaint); });

test('an agent may add to the design, raise a risk and take out a reading action', () => {
  const d = copy(), read = d.actions.find((a) => a.name === 'record.explain_access');
  d.actions.push({ ...structuredClone(read), name: 'record.explain_more' }); d.actions = d.actions.filter((a) => a !== read);
  d.actions.find((a) => a.name === 'record.delete').people_only = true; d.actions.find((a) => a.name === 'task.create').risk = 'external';
  mod(d, 'sales').hard.push('A new rule'); d.threats.push({ ...structuredClone(d.threats[0]), id: 'T99' });
  assert.deepEqual(problems(d), []);
});

test('the short language for fields becomes the right JSON Schema', () => {
  assert.deepEqual(cut('a: x, b: [c: y, d: z], e: w'), ['a: x', 'b: [c: y, d: z]', 'e: w']);
  const s = shape({ dealId: 'id', 'note?': 'text', kind: 'a|b', rows: '[n: int, who?: ref]' });
  assert.deepEqual(s.required, ['dealId', 'kind', 'rows']); assert.equal(s.additionalProperties, false); assert.deepEqual(s.properties.kind.enum, ['a', 'b']); assert.deepEqual(s.properties.rows.items.required, ['n']);
  assert.throws(() => typeOf('txt'), /unknown type/); assert.throws(() => shape({ 'Deal ID': 'id' }), /not a name/); assert.throws(() => typeOf('toString'), /unknown type/);
  assert.ok(hears('deal.*', 'deal.created') && hears('*', 'x') && !hears('deal.*', 'deals.created') && !hears('deal.created', 'deal.changed'));
});
