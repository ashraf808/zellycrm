// A screen changes data only through a registered action. This reads the source of the web app and says where a screen goes around that.
// The exit test of task 1.5 asks for a proof, so the last test hands the same check two bad screens.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { changes, reads } from '../../src/core/plan.ts';
import { tables } from '../../src/core/tables.ts';
import { ACTIONS } from '../../web/src/data/actions.gen.ts';
import { FORMS } from '../../web/src/data/forms.gen.ts';
import { typeOfId } from '../../web/src/data/shapes.ts';

/** The only files that talk with a server. Everything else goes through ask() and act(). */
const DOORS: Record<string, RegExp> = { 'data/api.ts': /\bfetch\(/, 'data/store.ts': /\bEventSource\(/ };
const OTHER_WAYS = /\bfetch\(|\bXMLHttpRequest\b|\bsendBeacon\(|\bWebSocket\(|\bEventSource\(|\bimportScripts\(|<form[^>]*\saction=/g;
const CALLS = /\b(act|doAct|perform|ask|useAsk)(?:<[^()]*>)?\(\s*(?:w,\s*)?(['"`])([^'"`]+)\2/g;
function problems(file: string, text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(OTHER_WAYS)) if (!DOORS[file]?.test(m[0])) out.push(`${file} goes around the actions: ${m[0]}`);
  for (const [, way, , name] of text.matchAll(CALLS)) {
    const asks = way === 'ask' || way === 'useAsk';
    if (!(name! in changes) && !(name! in reads)) out.push(`${file} calls ${name}, and no such action is registered`);
    else if (asks && !(name! in reads)) out.push(`${file} asks ${name}, and that changes data`);
    else if (!asks && !(name! in changes)) out.push(`${file} runs ${name}, and that only reads`);
  }
  return out;
}
const files = fs.readdirSync('web/src', { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)).map((f) => f.split(path.sep).join('/'));

describe('the screens and the actions', () => {
  it('change data only through a registered action', () => {
    expect(files.length).toBeGreaterThan(40);
    expect(files.flatMap((f) => problems(f, fs.readFileSync(path.join('web/src', f), 'utf8')))).toEqual([]);
  });
  it('name only actions that exist, also in their lists of buttons and settings', () => {
    const all = new Set(ACTIONS.map((a) => a.name)), own = new Set(ACTIONS.map((a) => a.name.split('.')[0])), wrong: string[] = [];
    for (const f of ['data/kinds.ts', 'data/setup.ts']) for (const [, name] of fs.readFileSync(path.join('web/src', f), 'utf8').matchAll(/(?:add|change|end|actions?): \[?'([a-z_]+\.[a-z_]+)'/g)) if (own.has(name!.split('.')[0]!) && !all.has(name!)) wrong.push(`${f}: ${name}`);
    expect(wrong).toEqual([]);
  });
  it('know for every ID in every form which kind of record it is, so that people pick a name and never type an ID', () => {
    const wrong: string[] = [];
    for (const [name, form] of Object.entries(FORMS)) for (const [k, t] of Object.entries(form.input)) if (t === 'id' || t === 'ids') {
      const type = typeOfId(name, k.replace('?', ''), {}); if (!(type in tables) && type !== 'custom_record') wrong.push(`${name} ${k}: ${type}`);
    }
    expect(wrong).toEqual([]);
  });
  it('would be caught: a screen that writes by itself, and one with an action that nobody registered', () => {
    expect(problems('screens/bad.tsx', `await fetch('/v1/deal/update', { method: 'POST' })`)).toEqual(['screens/bad.tsx goes around the actions: fetch(']);
    expect(problems('screens/bad.tsx', `const r = await act('deal.make_free', { dealId })`)).toEqual(['screens/bad.tsx calls deal.make_free, and no such action is registered']);
    expect(problems('screens/bad.tsx', `await ask('deal.update', {})`)).toEqual(['screens/bad.tsx asks deal.update, and that changes data']);
  });
});
