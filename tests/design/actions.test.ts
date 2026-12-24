// The code and the plan say the same about every action. A new action goes into plan/actions.json first.
import { existsSync, globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { z } from 'zod';
import { shape } from '../../scripts/lib/shapes.mjs';
import type { Action } from '../../src/core/action.ts';

interface Planned { name: string; risk: string; work: string; event?: string; undo?: string; module: string; input: Record<string, string> }
const plan = new Map((JSON.parse(readFileSync('plan/actions.json', 'utf8')) as { actions: Planned[] }).actions.map((a) => [a.name, a]));
const SAMPLE_ONLY = new Set(['deal.delete']);   // shows an action that always needs an admin. The product uses record.delete
const isAction = (x: unknown): x is Action<any, any> => typeof x === 'object' && x !== null && 'risk' in x && 'preview' in x && 'run' in x;
const inCode = (await Promise.all(globSync('src/**/*.ts').filter((f) => /(^|[/\\])(actions?|sample-actions)[^/\\]*\.ts$/.test(f) && existsSync(f)).map(async (f) => Object.values(await import(/* @vite-ignore */ resolve(f)) as object).filter(isAction)))).flat();

test('every action in the code stands in the plan, with the same risk, work, event, undo and input', () => {
  expect(inCode.length).toBeGreaterThan(0);
  for (const a of inCode.filter((x) => !SAMPLE_ONLY.has(x.name))) {
    const p = plan.get(a.name); expect(p, `${a.name} is not in plan/actions.json`).toBeTruthy();
    expect({ risk: a.risk, work: a.work, event: a.event, undo: Boolean(a.undo) }, a.name).toEqual({ risk: p!.risk, work: p!.work, event: p!.event, undo: p!.undo === 'yes' });
    const code = z.toJSONSchema(a.input) as { properties: Record<string, { type?: string }>; required?: string[] }, planned = shape(p!.input) as { properties: Record<string, { type?: string }>; required?: string[] };
    expect(Object.keys(code.properties).sort(), a.name).toEqual(Object.keys(planned.properties).sort());
    expect([...(code.required ?? [])].sort(), a.name).toEqual([...(planned.required ?? [])].sort());
    for (const [k, v] of Object.entries(planned.properties)) if (v.type) expect(code.properties[k]!.type, `${a.name}.${k}`).toBe(v.type);
    expect(a.description.length, `${a.name} needs a description in plain words`).toBeGreaterThan(40);
  }
});
