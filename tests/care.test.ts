// The caretaker and the improvement loop, on a small made-up product with planted faults.
import { expect, test } from 'vitest';
import { care, careRound, type CareJob, type CareRun, type Look } from '../src/care/caretaker.ts';
import { learnRules, type Decided } from '../src/care/learn.ts';
import { known, showTo, workOut } from '../src/core/labels.ts';
import { pick, random } from '../src/growth/random.ts';

/** A product with settings. `wrong` counts the settings that differ from what works. */
function product() {
  const s = { stageField: 'StageName', poison: 'record 88', model: 'large', index: 'old', login: 'expired', spend: 140 };
  const job = (name: string, look: () => Look, repairs: CareJob['repairs']): CareJob => ({ name, title: name, look: async () => look(), repairs });
  const set = <K extends keyof typeof s>(key: K, to: (typeof s)[K], name: string, fits: (l: Look) => boolean = () => true) => { let old = s[key]; return { name, fits, do: async () => { old = s[key]; s[key] = to; }, undo: async () => { s[key] = old; } }; };
  const jobs = [
    job('mapping', () => ({ wrong: s.stageField === 'Stage__c' ? 0 : 214, found: { renamedTo: 'Stage__c' } }), [set('stageField', 'Stage__c', 'map the renamed field')]),
    job('queue', () => ({ wrong: s.poison ? 1 : 0, found: { stuckOn: s.poison } }), [set('poison', '', 'set the bad record aside')]),
    job('cost', () => ({ wrong: s.model === 'large' ? s.spend - 100 : 0, found: { spend: s.spend } }), [set('model', 'small', 'use the small model for simple steps')]),
    job('search', () => ({ wrong: s.index === 'new' ? 0 : s.index === 'broken' ? 90 : 12, found: {} }), [set('index', 'broken', 'change the memory setting'), set('index', 'new', 'build the index again')]),
    job('login', () => ({ wrong: s.login === 'expired' ? 1 : 0, found: { needs: 'a person signs in again' } }), []),
  ];
  return { s, jobs };
}
const settings = { level: 4 as const, past: [] as CareRun[], now: Date.parse('2027-06-01T10:00:00Z') };

test('it finds every planted fault, repairs four of five alone, and calls a person for the sign-in that only a person can do', async () => {
  const { s, jobs } = product(), saved: CareRun[] = [], runs = await careRound(jobs, settings, async (r) => { saved.push(r); });
  expect(runs.map((r) => `${r.job}: ${r.did}`)).toEqual(['mapping: repaired', 'queue: repaired', 'cost: repaired', 'search: repaired', 'login: called a person']);
  expect(s).toMatchObject({ stageField: 'Stage__c', poison: '', model: 'small', index: 'new' });
  expect(runs[3]!.tried).toEqual(['change the memory setting', 'build the index again']); // the first one made it worse and was put back
  expect((await careRound(jobs, settings, async () => {})).map((r) => r.did)).toEqual(['nothing', 'nothing', 'nothing', 'nothing', 'called a person']);
  expect(saved).toHaveLength(5);
});
test('when no repair helps, everything is as before', async () => {
  const { s, jobs } = product(), job = { ...jobs[3]!, repairs: [jobs[3]!.repairs[0]!] };
  expect(await care(job, settings)).toMatchObject({ did: 'put back', before: 12, after: 12 });
  expect(s.index).toBe('old');
});
test('below level 4, or without a way back, it asks', async () => {
  const { s, jobs } = product(), noWayBack = { ...jobs[1]!, repairs: jobs[1]!.repairs.map(({ undo: _, ...r }) => r) };
  expect(await care(jobs[0]!, { ...settings, level: 3 })).toMatchObject({ did: 'asked', why: 'it suggests: map the renamed field' });
  expect(await care(noWayBack, settings)).toMatchObject({ did: 'asked' });
  expect(s).toMatchObject({ stageField: 'StageName', poison: 'record 88' });
});
test('the same repair three times in a day means that a person has to look', async () => {
  const past = [1, 5, 9].map((h): CareRun => ({ job: 'queue', did: 'repaired', before: 1, after: 0, tried: [], why: '', at: settings.now - h * 3_600_000 }));
  expect(await care(product().jobs[1]!, { ...settings, past })).toMatchObject({ did: 'called a person' });
  expect(await care(product().jobs[1]!, { ...settings, past: past.slice(1) })).toMatchObject({ did: 'repaired' });
});
test('a repair that breaks is put back, and a check that breaks doesn\'t stop the others', async () => {
  const { s, jobs } = product(), breaks: CareJob = { ...jobs[0]!, repairs: [{ ...jobs[0]!.repairs[0]!, do: async () => { s.stageField = 'half'; throw new Error('no connection'); }, undo: async () => { s.stageField = 'StageName'; } }] };
  expect(await care(breaks, settings)).toMatchObject({ did: 'put back' });
  expect(s.stageField).toBe('StageName');
  const runs = await careRound([{ ...jobs[0]!, look: async () => { throw new Error('the check timed out'); } }, jobs[1]!], settings, async () => {});
  expect(runs.map((r) => r.did)).toEqual(['called a person', 'repaired']);
});

const decisions = (seed: string, n: number, rule: (a: Decided['about']) => string | null, noise: number, good = true): Decided[] => { const r = random(seed); return Array.from({ length: n }, (_, at) => { const about = { sector: pick(r, ['public', 'health', 'retail', 'energy']), size: pick(r, ['small', 'big']), discount: Math.round(r() * 30), renewal: r() < 0.3 }, other = r() < noise; return { at, about, proposed: 'send the offer', chosen: other ? pick(r, ['send the offer', 'ask legal first', 'call first']) : rule(about) ?? 'send the offer', good: good || rule(about) === null }; }); };
const legal = (a: Decided['about']) => (a.sector === 'public' && Number(a.discount) >= 12 ? 'ask legal first' : null);
test('it learns the rule behind people\'s decisions, and never makes one up from noise', () => {
  const found = Array.from({ length: 50 }, (_, i) => learnRules(decisions(`rule ${i}`, 250, legal, 0.06)));
  expect(found.filter((rules) => rules.some((x) => x.then === 'ask legal first' && x.after > x.before)).length).toBeGreaterThan(40);
  expect(found[0]![0]!.text).toMatch(/^When sector is public and discount is 1\d or more, choose: ask legal first$/);
  expect(Array.from({ length: 100 }, (_, i) => learnRules(decisions(`noise ${i}`, 250, () => null, 0.3))).filter((x) => x.length).length).toBeLessThan(3);
});
test('a habit that people gave up is not proposed as a rule', () => {
  const old = decisions('habit', 240, legal, 0.02), now = decisions('habit now', 160, () => null, 0.02).map((d) => ({ ...d, at: d.at + 240 }));
  expect(learnRules(old).length).toBe(1);
  expect(learnRules([...old, ...now])).toEqual([]);
});
test('a choice that went badly teaches nothing', () => { expect(learnRules(decisions('bad', 400, legal, 0.02, false))).toEqual([]); });

test('a total carries the sources and the labels of everything in it', () => {
  const a = known(300000, { system: 'crm', id: 'deal 1' }), b = known(480000, { system: 'crm', id: 'deal 2' }, 'confidential'), total = workOut([a, b], (x, y) => x + y);
  expect(total).toEqual({ value: 780000, from: [{ system: 'crm', id: 'deal 1' }, { system: 'crm', id: 'deal 2' }], labels: ['confidential'] });
  expect(showTo(total, () => false)).toEqual({ shown: false, because: 'it is labelled confidential' });
  expect(showTo(total, (l) => l === 'confidential')).toMatchObject({ shown: true, value: 780000 });
  expect(showTo(workOut([total], (t) => t > 1), () => false).shown).toBe(false); // a yes or no about it is confidential too
});
