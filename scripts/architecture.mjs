#!/usr/bin/env node
// Checks that the design fits together: modules, tables, actions, events, threats, questions, the API and the borders in the code.
// node scripts/architecture.mjs check   says what is wrong
// node scripts/architecture.mjs         writes the lists in docs/ARCHITECTURE.md and docs/THREAT_MODEL.md again
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { loadPlan, readJson } from './lib/plan.mjs';

export const SCREENS = ['conversation', 'growth', 'list', 'record', 'approvals', 'reports', 'agent activity', 'audit log', 'admin'];
const files = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(end)).map((f) => path.join(dir, f).replaceAll('\\', '/')) : []);
export const hears = (on, event) => on === '*' || on === event || (on.endsWith('.*') && event.startsWith(on.slice(0, -1)));

/** Reads everything that the check looks at. A test changes one thing in it and expects a complaint. */
export function load() {
  return {
    modules: readJson('plan/modules.json').modules, actions: readJson('plan/actions.json').actions, threats: readJson('plan/threats.json').threats, tasks: loadPlan().by, floor: readJson('plan/floor.json'),
    tables: ['db', 'db/design'].flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.sql')).sort().map((f) => fs.readFileSync(`${d}/${f}`, 'utf8'))).flatMap((s) => [...s.matchAll(/^create table app\.(\w+)/gm)].map((m) => m[1])).filter((t) => !/_\d+$/.test(t)),
    tests: Object.fromEntries([...files('tests', '.test.ts').map((f) => [f.slice(6, -8), f]), ...files('scripts/test', '.test.mjs').map((f) => [`scripts/${f.slice(13, -9)}`, f])].map(([name, f]) => [name, [...fs.readFileSync(f, 'utf8').matchAll(/^test\(['"`]((?:\\.|[^'"`\\])*)/gm)].map((m) => m[1].replaceAll('\\', ''))])),
    code: Object.fromEntries(files('src', '.ts').map((f) => [f, [...fs.readFileSync(f, 'utf8').matchAll(/from '(\.[^']+)'/g)].map((m) => path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])))])),
    questions: fs.readFileSync('docs/QUESTIONS.md', 'utf8'), spec: fs.readFileSync('SPEC.md', 'utf8'),
  };
}

export function problems(d) {
  const bad = [], need = (ok, m) => { if (!ok) bad.push(m); }, by = new Map(d.modules.map((m) => [m.id, m]));
  need(by.size === d.modules.length, 'modules.json: a module appears twice');
  // Modules use only modules on the same layer or below, and never in a circle.
  const reach = (id, seen = new Set()) => { for (const u of by.get(id)?.uses ?? []) if (!seen.has(u)) { seen.add(u); reach(u, seen); } return seen; };
  for (const m of d.modules) {
    for (const u of m.uses) { need(by.has(u), `${m.id}: uses ${u}, which does not exist`); need(!by.has(u) || by.get(u).layer <= m.layer, `${m.id}: uses ${u} on a higher layer`); }
    need(!reach(m.id).has(m.id), `${m.id}: needs itself through another module`);
    for (const s of m.spec) need(new RegExp(`^#{2,3} ${s.replace('.', '\\.')}[. ]`, 'm').test(d.spec), `${m.id}: SPEC.md has no section ${s}`);
    for (const s of m.screens) need(SCREENS.includes(s), `${m.id}: ${s} is not one of the nine screens`);
    need(m.hard.length > 0, `${m.id}: has no hard rule`);
  }
  // Every table has exactly one owner.
  const owner = new Map();
  for (const m of d.modules) for (const [t, x] of Object.entries(m.tables)) { need(!owner.has(t), `${t}: belongs to ${owner.get(t)} and ${m.id}`); owner.set(t, m.id); need(['none', 'id', 'holds', 'text', 'key'].includes(x.personal), `${t}: says ${x.personal} about personal data`); need(d.tables.includes(t), `${t}: is in modules.json and not in db/`); }
  for (const t of d.tables) need(owner.has(t), `${t}: no module owns this table`);
  // Every action has a module, every event a sender, and whoever listens to an event listens to one that exists.
  const events = new Set(d.actions.flatMap((a) => a.event ?? []));
  for (const a of d.actions) { need(by.has(a.module), `${a.name}: module ${a.module} does not exist`); need(!(a.people_only && a.connection_only), `${a.name}: is for people alone and for connections alone`); need((a.risk === 'read') === Boolean(a.gives), `${a.name}: only a reading action says what it gives, and each one has to`); }
  for (const m of d.modules) {
    need(d.actions.some((a) => a.module === m.id), `${m.id}: has no action`);
    const on = m.listens.flatMap((l) => l.on);
    for (const e of on) need([...events].some((x) => hears(e, x)), `${m.id}: listens to ${e}, and nothing sends it`);
    for (const l of m.listens) need(l.within > 0 && l.within <= 3600 && l.does, `${m.id}: a listener needs a sentence and a time of at most an hour`);
    if (m.outside) for (const e of ['person.forgotten', 'tenant.closing']) need(on.includes('*') || on.includes(e), `${m.id}: keeps ${m.outside.join(' and ')} outside its tables, but does not clean up on ${e}`);
  }
  // What keeps people safe may get stronger and never weaker, so an agent can't give itself more freedom by changing a list.
  const height = ['read', 'internal', 'external', 'restricted'], named = new Map(d.actions.map((a) => [a.name, a])), only = 'Only the owner may do that (plan/floor.json)';
  for (const [name, least] of Object.entries(d.floor.risk)) {
    const a = named.get(name), low = height.indexOf(least);
    need(a || low < 2, `${name}: was taken out, with the risk ${least}. ${only}`);
    need(!a || height.indexOf(a.risk) >= low, `${name}: the risk went down from ${least} to ${a?.risk}. ${only}`);
  }
  for (const [who, flag] of [['people', 'people_only'], ['connections', 'connection_only']]) for (const name of d.floor[who]) need(named.get(name)?.[flag], `${name}: is no longer for ${who} alone. ${only}`);
  for (const [id, rules] of Object.entries(d.floor.hard)) for (const r of rules) need(by.get(id)?.hard.includes(r), `${id}: the hard rule "${r}" is gone. ${only}`);
  for (const [id, stops] of Object.entries(d.floor.threats)) { const t = d.threats.find((x) => x.id === id); need(t, `${id}: this threat is gone. ${only}`); for (const s of stops) need(!t || t.stops.includes(s), `${id}: "${s}" no longer stops it. ${only}`); }
  // Each threat has a proof.
  const covered = new Set(d.threats.flatMap((t) => t.owasp));
  for (let i = 1; i <= 10; i += 1) need(covered.has(`ASI${String(i).padStart(2, '0')}`), `threats.json: nothing about ASI${String(i).padStart(2, '0')}`);
  for (const t of d.threats) {
    need(t.tasks.length > 0 && t.stops.length > 0, `${t.id}: needs a task and something that stops it`);
    for (const x of t.tasks) need(d.tasks.has(x), `${t.id}: task ${x} does not exist`);
    need(t.tests.length ? ['all', 'part'].includes(t.tested) : t.tested === 'no', `${t.id}: says ${t.tested} about its tests, and names ${t.tests.length}`);
    for (const x of t.modules) need(by.has(x), `${t.id}: module ${x} does not exist`);
    for (const x of t.tests) { const [f, start] = x.split(/: (.*)/s); need(d.tests[f]?.some((n) => n.startsWith(start)), `${t.id}: there is no test "${x}"`); }
  }
  // At most five questions, each with a suggestion and with what another answer changes.
  const asked = d.questions.split(/^## /m).slice(1);
  need(asked.length <= 5, `QUESTIONS.md: ${asked.length} questions are too many`);
  for (const q of asked) need(/\*\*Suggested:\*\* ./.test(q) && /\*\*Another answer changes:\*\* ./.test(q), `QUESTIONS.md: "${q.split('\n')[0]}" needs a suggestion and what another answer changes`);
  // The code keeps to the borders: src/<module>/ imports only from itself and from modules that it may use.
  for (const [f, imports] of Object.entries(d.code)) {
    const me = f.split('/')[1]; if (!by.has(me)) { if (f.split('/').length > 2) bad.push(`${f}: src/${me}/ is not a module`); continue; }
    for (const i of imports) { const other = i.split('/')[1]; need(other === me || !i.startsWith('src/') || by.get(me).uses.includes(other), `${f}: ${me} may not use ${other}`); }
  }
  return bad;
}

const mark = ['<!-- made by scripts/architecture.mjs -->', '<!-- end -->'];
const fill = (text, body) => { const [a, b] = mark.map((m) => text.indexOf(m)); if (a < 0 || b < a) throw new Error('the marks for the generated part are missing'); return `${text.slice(0, a + mark[0].length)}\n\n${body}\n${text.slice(b)}`; };
export function generated(d) {
  const name = (id) => d.modules.find((m) => m.id === id).name;
  const mods = d.modules.map((m) => [`### ${m.name} (\`${m.id}\`)`, '', `${m.why}. SPEC.md ${m.spec.join(', ')}.`, '', `- **Uses:** ${m.uses.length ? m.uses.map(name).join(', ') : 'nothing'}`, `- **Tables:** ${Object.keys(m.tables).join(', ')}`, `- **Actions:** ${d.actions.filter((a) => a.module === m.id).map((a) => a.name).join(', ')}`,
    ...(m.listens.length ? ['- **When something happens elsewhere:**', ...m.listens.map((l) => `  - ${l.on.join(', ')}: ${l.does} (${l.within} s)`)] : []), ...(m.outside ? [`- **Keeps outside its tables:** ${m.outside.join(', ')}`] : []), '- **Rules that must hold:**', ...m.hard.map((h) => `  - ${h}`), ''].join('\n')).join('\n');
  const threats = [...new Set(d.threats.map((t) => t.area))].map((a) => [`## ${a}`, '', '| | What could go wrong | What stops it | Proof | What is left | OWASP |', '| --- | --- | --- | --- | --- | --- |', ...d.threats.filter((t) => t.area === a).map((t) => `| ${t.id} | ${t.what} | ${t.stops.join('. ')} | ${{ all: 'Tested', part: 'Tested in part', no: 'Not tested yet' }[t.tested]}: ${[...t.tests.map((x) => `\`${x}\``), `tasks ${t.tasks.join(', ')}`].join('; ')} | ${t.left || 'Nothing that we know of'} | ${t.owasp.join(', ')} |`), ''].join('\n')).join('\n');
  return { 'docs/ARCHITECTURE.md': mods, 'docs/THREAT_MODEL.md': threats };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const d = load(), bad = problems(d), made = generated(d);
  for (const f of ['docs/ARCHITECTURE.md', 'docs/THREAT_MODEL.md']) {
    const old = fs.readFileSync(f, 'utf8'), now = fill(old, made[f]);
    if (process.argv[2] === 'check') { if (old !== now) bad.push(`${f} is out of date. Run node scripts/architecture.mjs`); } else fs.writeFileSync(f, now);
  }
  const api = spawnSync(process.execPath, ['scripts/openapi.mjs', process.argv[2] === 'check' ? 'check' : 'write'], { encoding: 'utf8' });
  if (api.status) bad.push(api.stderr.trim());
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const fresh = d.actions.filter((a) => !(a.name in d.floor.risk));
  if (fresh.length) console.log(`New actions. The reviewing agent checks the risk of each one: ${fresh.map((a) => `${a.name} (${a.risk})`).join(', ')}`);
  console.log(`${d.modules.length} modules, ${d.tables.length} tables, ${d.actions.length} actions and ${d.threats.length} threats fit together. ${api.stdout.trim()}`);
}
