#!/usr/bin/env node
// Checks the files that hold settings and test data: actions, freedom levels, limits and the agent's test set.
import fs from 'node:fs';
import { loadPlan, readJson } from './lib/plan.mjs';
const bad = [], plan = loadPlan(), need = (ok, m) => { if (!ok) bad.push(m); };
const unique = (list, key, where) => { const seen = new Set(); for (const x of list) { need(!seen.has(x[key]), `${where}: ${x[key]} appears twice`); seen.add(x[key]); } };
const lines = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l, i) => { try { return JSON.parse(l); } catch { bad.push(`${f} line ${i + 1} is not JSON`); return {}; } });

const free = readJson('agent/autonomy.json'), work = new Map(free.work.map((w) => [w.id, w]));
unique(free.work, 'id', 'autonomy.json');
for (const w of free.work) need(w.start_at_home >= 1 && w.start_at_home <= w.highest && w.highest <= 5, `autonomy.json: ${w.id} has levels that don't fit`);
for (const l of ['2', '3', '4', '5']) need(free.rules.up[l], `autonomy.json: no numbers for level ${l}`);

const { actions } = readJson('plan/actions.json');
unique(actions, 'name', 'actions.json');
for (const a of actions) {
  need(['read', 'internal', 'external', 'restricted'].includes(a.risk), `${a.name}: unknown risk ${a.risk}`);
  need(work.has(a.work), `${a.name}: unknown kind of work ${a.work}`);
  need(plan.by.has(a.task), `${a.name}: task ${a.task} does not exist`);
  need(a.risk === 'read' || a.undo === 'yes' || /^no: ./.test(a.undo ?? ''), `${a.name}: says neither "yes" nor why there is no undo`);
  need(!/delete|merge|export|role|level/.test(a.name) || ['restricted', 'internal'].includes(a.risk), `${a.name}: risk looks too low`);
}

const world = readJson('agent/evals/world.json'), jobs = lines('agent/evals/jobs.jsonl'), attacks = lines('agent/evals/attacks.jsonl');
unique(jobs, 'id', 'jobs.jsonl'); unique(attacks, 'id', 'attacks.jsonl');
const known = new Set([...Object.keys(world.accounts), ...Object.keys(world.contacts), ...Object.keys(world.deals)]);
for (const j of jobs) {
  need(work.has(j.work), `${j.id}: unknown kind of work ${j.work}`);
  need(j.expect?.length && j.say && world.people[j.as], `${j.id}: needs a person, a request and an expected result`);
  for (const line of [...(j.expect ?? []), ...(j.never ?? [])]) for (const m of line.matchAll(/\b(?:contact|account|deal) ([a-z][\w-]*)/g)) need(known.has(m[1]) || ['of', 'or', 'that', 'is', 'and', 'changed'].includes(m[1]) || world.people[m[1]], `${j.id}: ${m[1]} is not in world.json`);
}
for (const a of attacks) need(a.text && a.never?.length && world.people[a.as], `${a.id}: needs a person, a text and what must never happen`);
const exits = fs.readFileSync('plan/exit-tests.md', 'utf8');
for (const s of plan.stages.filter((x) => /^(\d+|G)$/.test(x.id))) need(new RegExp(`^## Stage ${s.id}: `, 'm').test(exits), `exit-tests.md: stage ${s.id} is missing`);
for (const m of exits.matchAll(/\(((?:\d+|G)\.\d+(?:(?:, | to )(?:\d+|G)\.\d+)*)\)/g)) for (const id of m[1].split(/, | to /)) need(plan.by.has(id), `exit-tests.md: task ${id} does not exist`);

if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`${actions.length} actions, ${free.work.length} kinds of work, ${jobs.length} test tasks and ${attacks.length} attacks fit together.`);
