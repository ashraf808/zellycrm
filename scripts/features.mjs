#!/usr/bin/env node
// node scripts/features.mjs check [old features.json]
// Every rule in SPEC.md has an entry, every entry has a task, and nobody deleted or reworded an entry.
import fs from 'node:fs';
import { specRules } from './spec-rules.mjs';
import { loadPlan, readJson } from './lib/plan.mjs';

const [cmd = 'check', oldFile] = process.argv.slice(2);
if (cmd !== 'check') { console.error('Use: features.mjs check [old features.json]'); process.exit(1); }
const list = readJson('docs/features.json'), plan = loadPlan(), bad = [];
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const texts = new Set(list.map((x) => norm(x.text)));
for (const r of specRules()) if (!texts.has(norm(r.text))) bad.push(`SPEC.md ${r.section}: no entry for "${r.text.slice(0, 80)}"`);
for (const x of list) {
  if (!x.tasks?.length) bad.push(`${x.id}: no task`);
  for (const t of x.tasks ?? []) if (!plan.by.has(t)) bad.push(`${x.id}: task ${t} does not exist`);
  if (x.passes && !fs.existsSync(x.test)) bad.push(`${x.id}: marked as passing, but ${x.test} does not exist`);
}
if (oldFile) {
  const now = new Map(list.map((x) => [x.id, x]));
  for (const o of readJson(oldFile)) {
    if (!now.has(o.id)) bad.push(`${o.id}: the entry was deleted`);
    else if (norm(now.get(o.id).text) !== norm(o.text)) bad.push(`${o.id}: the entry was reworded`);
  }
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`${list.length} requirements, each tied to a task. ${list.filter((x) => x.passes).length} have a passing test.`);
