import { expect, test } from 'vitest';
import { decide, hostOf, type Level, type Question, type Risk } from '../src/core/policy.ts';

const all: Question[] = [];
for (const risk of ['read', 'internal', 'external', 'restricted'] as Risk[]) for (const level of [1, 2, 3, 4, 5] as Level[]) for (const records of [1, 50, 51, 10000])
  for (const readOutside of [true, false]) for (const canUndo of [true, false]) for (const safeReply of [true, false]) for (const goesTo of [undefined, 'https://ok.example/x', 'https://evil.example/x'])
    for (const approved of [undefined, 'one', 'batch', 'admin'] as const) all.push({ actor: 'agent', risk, level, records, readOutside, canUndo, safeReply, allowedPlaces: ['ok.example'], ...(goesTo ? { goesTo } : {}), ...(approved ? { approved } : {}) });
const alone = (q: Question) => decide(q).decision === 'allow' && !q.approved;

test(`the safety rules hold in all ${all.length} combinations`, () => {
  for (const q of all) {
    const d = decide(q).decision, where = JSON.stringify(q);
    if (q.goesTo?.includes('evil')) expect(d, where).toBe('refuse');
    if (q.risk === 'restricted' && q.approved !== 'admin') expect(d, where).not.toBe('allow');
    if (q.risk !== 'read' && q.level === 1 && q.risk !== 'restricted') expect(['suggest only', 'refuse'], where).toContain(d);
    if (q.risk === 'external' && q.readOutside && !q.safeReply) expect(alone(q), where).toBe(false);
    if (q.risk === 'internal' && (!q.canUndo || q.records > 50 || q.level < 4)) expect(alone(q), where).toBe(false);
  }
});
test('a level lower never allows more', () => {
  for (const q of all) if (q.level < 5 && alone(q)) expect(alone({ ...q, level: (q.level + 1) as Level }), JSON.stringify(q)).toBe(true);
});
test('tricks with addresses don\'t get through', () => {
  for (const bad of ['http://ok.example', 'https://ok.example@evil.example', 'https://ok.example:8443', 'javascript:alert(1)', '//ok.example', 'https://ok.example.evil.example', 'https://evil.example/?u=https://ok.example', ''])
    expect(decide({ actor: 'agent', risk: 'read', level: 5, records: 0, readOutside: false, canUndo: true, goesTo: bad, allowedPlaces: ['ok.example'] }).decision, bad).toBe('refuse');
  expect(hostOf('https://OK.example./x')).toBe('ok.example');
});
