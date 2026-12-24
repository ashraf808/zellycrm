// Runs the whole real plan with stand-ins: an agent, the services outside, people outside, and an owner who answers at once.
// The calendar moves on whenever everybody waits. It proves that no task waits for ever, and it counts how often the owner is needed.
// Run: node scripts/test/full-plan.mjs             with a signed mandate
//      node scripts/test/full-plan.mjs --unsigned  without one, so that the agents ask before each act
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
const HERE = path.resolve(import.meta.dirname, '../..'), unsigned = process.argv.includes('--unsigned');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'full-')), fake = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-'));
for (const x of ['scripts', 'prompts', '.gitignore', 'SPEC.md', 'plan', 'docs', 'owner', 'business']) fs.cpSync(path.join(HERE, x), path.join(d, x), { recursive: true });
for (const f of ['plan/state.json', 'owner/acts.jsonl', 'owner/signed.json']) fs.rmSync(path.join(d, f), { force: true });
const json = (f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')), save = (f, x) => fs.writeFileSync(path.join(d, f), JSON.stringify(x));
const c = json('plan/config.json'), node = process.execPath, agent = [node, path.join(d, 'scripts/test/fake-agent.mjs'), '{prompt}'], service = [node, path.join(d, 'scripts/test/fake-service.mjs')];
save('plan/config.json', { ...c, agent: { build: agent, review: agent }, door: Object.fromEntries(['spend', 'message', 'offer', 'terms', 'publish', 'data', 'delete'].map((k) => [k, service])), gate: [[node, '-e', "process.exit(require('fs').existsSync('broken')?1:0)"]], limits: { ...c.limits, day_usd: 1e6, total_usd: 1e6, inbox_seconds: 0.1 } });
save('docs/countries.json', { US: { rule: 'allowed' } });
// the stand-ins need days where people need months, so all purchases fall into the same few weeks. The limits for a month and for everything are lifted here, and tested in mandate.test.mjs
const m = json('owner/mandate.json');
if (!unsigned) save('owner/mandate.json', { ...m, signed_by: 'Test Owner', signed_on: '2027-01-04', valid_until: '2099-12-31', people: { security_contact: 'Test Owner', privacy_contact: 'Test Owner' }, money: { ...m.money, month_usd: 1e6, total_usd: 1e6 } });
const git = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8' }).trim();
git('init', '-q', '-b', 'main'); git('config', 'user.email', 'loop@example.test'); git('config', 'user.name', 'Loop'); git('add', '-A'); git('commit', '-q', '-m', 'start');
// a few planted problems on the way
const FAKE = { 1.4: ['gate', 'badreview', 'ok'], 2.2: ['more', 'gate', 'more', 'ok'], 2.3: ['question', 'ok'], 5.8: ['gate', 'ok'], '10.3': ['badreview', 'ok'], 'B.4': ['ok', 'silent', 'ok'], 'M.7': ['badreview', 'ok'] };
const inbox = path.join(d, 'owner/INBOX.md'), asked = [];
const owner = setInterval(() => {
  if (!fs.existsSync(inbox)) return;
  const text = fs.readFileSync(inbox, 'utf8'), blocks = text.split(/\n(?=## )/), open = blocks.filter((b) => /Your answer:\s*(\n---\s*)?$/.test(b));
  if (!open.length) return;
  for (const b of open) asked.push({ id: b.match(/## \[([^\]]+)\]/)[1], what: b.split('\n')[0].replace(/^## \[[^\]]+\] /, ''), minutes: +(b.match(/about (\d+) minutes/)?.[1] ?? 0), only: /Why only you/.test(b) });
  fs.writeFileSync(inbox, text.replace(/Your answer:(?=\s*(\n---|\n*$))/g, 'Your answer:\nYes, done.'));
}, 60);
const day = path.join(fake, 'today'), logFile = path.join(fake, 'log.txt'); fs.writeFileSync(day, '2027-01-04');
let last = '', still = 0;
const calendar = setInterval(() => { const now = `${fs.existsSync(logFile) ? fs.statSync(logFile).size : 0}`; still = now === last ? still + 1 : 0; last = now; if (still >= 3) { still = 0; fs.writeFileSync(`${day}.new`, new Date(Date.parse(fs.readFileSync(day, 'utf8')) + 86400000).toISOString().slice(0, 10)); fs.renameSync(`${day}.new`, day); } }, 250);
const t0 = Date.now(), p = spawn(node, ['scripts/loop.mjs', '--wait'], { cwd: d, env: { ...process.env, FAKE: JSON.stringify(FAKE), FAKE_DIR: fake, LOOP_TODAY_FILE: day } });
let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
p.on('close', () => {
  clearInterval(owner); clearInterval(calendar);
  const plan = json('plan/tasks.json'), state = json('plan/state.json'), log = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => l.split(' '));
  const first = new Map(), end = new Map(); log.forEach(([, id], i) => { if (!first.has(id)) first.set(id, i); end.set(id, i); });
  const wrong = plan.tasks.flatMap((t) => t.needs.filter((n) => first.get(t.id) < end.get(n)).map((n) => `${t.id} started before ${n} was done`));
  const done = plan.tasks.filter((t) => state.tasks[t.id]?.status === 'done').length, acts = fs.readFileSync(path.join(d, 'owner/acts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)), only = asked.filter((x) => x.only);
  console.log(out.trim().split('\n').slice(process.env.FULL ? -40 : -2).join('\n'));
  console.log(`${done} of ${plan.tasks.length} tasks done, ${wrong.length} started too early, ${log.length} sessions, ${log.filter(([k]) => k === 'routine').length} of them daily work, ${Math.round((Date.now() - t0) / 1000)} seconds.`);
  console.log(`${acts.filter((x) => x.ok).length} acts through the door, ${acts.filter((x) => x.ok && x.by === 'the mandate').length} of them by the mandate. The owner was asked ${asked.length} times: ${only.length} acts that only a person can do (${only.reduce((s, x) => s + x.minutes, 0)} minutes), and ${asked.length - only.length} other questions.`);
  if (process.env.FULL) console.log(asked.map((x) => `${x.id} ${x.what}`).join('\n'));
  if (wrong.length) console.log(wrong.slice(0, 5));
  process.exit(done === plan.tasks.length && !wrong.length ? 0 : 1);
});
