// The description of the API that programs read: every part that it refers to is there, and the rows of each action are spelled out.
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { described } from '../../src/describe.ts';
import { modules } from '../../src/registry.ts';

const doc = JSON.parse(described(fs.readFileSync('docs/api/openapi.json', 'utf8'), modules));
it('refers only to parts that it brings along', () => {
  const missing = new Set<string>(), look = (o: any): void => {
    if (Array.isArray(o)) { o.forEach(look); return; } if (typeof o !== 'object' || o === null) return;
    if (typeof o.$ref === 'string') { const part = o.$ref.slice(2).split('/').reduce((x: any, k: string) => x?.[k], doc); if (!o.$ref.startsWith('#/') || part === undefined) missing.add(o.$ref); }
    Object.values(o).forEach(look);
  };
  look(doc); expect([...missing]).toEqual([]);
});
it('loses no field on the way', () => {
  const lost = new Set<string>(), look = (o: any, at: string): void => {
    if (typeof o !== 'object' || o === null) return; if (!Array.isArray(o) && Array.isArray(o.required) && o.properties) for (const k of o.required) if (!(k in o.properties)) lost.add(`${at}.${k}`);
    for (const [k, v] of Object.entries(o)) look(v, `${at}.${k}`);
  };
  look(doc.components, 'components'); look(doc.paths, 'paths'); expect([...lost]).toEqual([]);
});
it('spells out the steps of an automation, also the ones that stand inside others', () => {
  const steps = doc.components.schemas.AutomationStep.oneOf ?? doc.components.schemas.AutomationStep.anyOf; expect(steps.map((s: any) => s.properties.do.const)).toEqual(['act', 'ask', 'if', 'each', 'wait', 'approve', 'flow', 'think', 'stop']);
  expect(steps[2].properties.then).toEqual({ $ref: '#/components/schemas/AutomationSteps' }); expect(doc.components.schemas.AutomationSteps.items).toEqual({ $ref: '#/components/schemas/AutomationStep' }); expect(steps[2].properties.when).toEqual({ $ref: '#/components/schemas/Filter' });
});
it('gives every action the words that an agent needs to choose it', () => {
  for (const m of modules) for (const a of [...(m.actions ?? []), ...(m.questions ?? [])]) { const call = doc.paths[`/${a.name.replace('.', '/')}`]?.post ?? doc.paths[`/v1/${a.name.replace('.', '/')}`]?.post; if (call) expect(call.description, a.name).toContain(a.description.slice(0, 40)); }
});
