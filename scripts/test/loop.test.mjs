// Tests of the plan and the loop, with a stand-in agent and a throwaway git project. Run: npm run check:loop
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { loadPlan, checkPlan, readyTasks, ancestors } from '../lib/plan.mjs';
import { forecast } from '../lib/forecast.mjs';
import { HERE, git, task, you, project, loop, status, inbox, answer, clean } from './helpers.mjs';

test('the real plan is sound, and a broken plan is caught', () => {
  const plan = loadPlan(HERE);
  assert.deepEqual(checkPlan(plan), []);
  const broken = (change) => { const p = JSON.parse(JSON.stringify({ stages: plan.stages, tasks: plan.tasks })); change(p); p.by = new Map(p.tasks.map((t) => [t.id, t])); return checkPlan(p); };
  assert.match(broken((p) => p.tasks.find((t) => t.id === '1.1').needs.push('8.9'))[0], /^loop:/);
  assert.match(broken((p) => p.tasks[3].needs.push('99.9'))[0], /does not exist/);
  assert.match(broken((p) => { p.tasks[5].check = ''; })[0], /no check/);
  assert.match(broken((p) => { const c = p.tasks.find((t) => t.id === '2.13'); c.needs = c.needs.filter((n) => n !== '2.8'); })[0], /without waiting for 2.8/);
});

test('no customer data before the safety tasks', () => {
  const plan = loadPlan(HERE), before = ancestors(plan, '7.15');
  const change = (n) => plan.tasks.filter((t) => t.changes?.includes(n)).map((t) => t.id);
  // changes 1 to 5, 12, 15, 18 and 19 must be in place before real customer data goes in
  for (const n of [1, 2, 3, 4, 5, 12, 15, 18, 19]) assert.ok(change(n).filter((id) => +id.split('.')[0] < 8).every((id) => before.has(id)) && change(n).some((id) => before.has(id)), `change ${n}`);
  for (const id of ['B.4', 'B.5', 'B.9', 'C.6']) assert.ok(ancestors(plan, '8.5').has(id), `${id} comes before the first customer`);
});

test('a simple chain runs to the end, and main only holds checked work', async () => {
  const p = project([task('a'), task('b', ['a']), task('c', ['a']), task('d', ['b', 'c'])]);
  const r = await loop(p);
  assert.equal(r.code, 0, r.out);
  for (const id of 'abcd') assert.equal(status(r, id), 'done', r.out);
  assert.equal(r.log[0], 'build a ok'); assert.equal(r.log.at(-1), 'review d ok');
  assert.ok(fs.existsSync(path.join(p.d, 'work/d.md')));
  assert.ok(!fs.existsSync(path.join(p.d, 'work/broken-by-reviewer.txt')), 'what the reviewer breaks is thrown away');
  assert.ok(!fs.readFileSync(path.join(p.d, 'work/a.md'), 'utf8').includes('reviewer'));
  assert.equal(r.state.spent.reduce((a, x) => a + x.usd, 0), 5);
  assert.equal(git(p.d, 'branch'), '* main'); clean(p);
});

test('--once does exactly one task', async () => {
  const p = project([task('a'), task('b'), task('c')]);
  const r = await loop(p, {}, ['--once']);
  assert.equal(Object.values(r.state.tasks).filter((x) => x.status === 'done').length, 1, r.out); assert.match(r.out, /as you asked/); clean(p);
});

test('an owner who saves the inbox while git reads it does not stop the loop', async () => {
  const p = project([task('a'), task('b', ['a'])]), bin = path.join(p.fake, 'bin'), real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  fs.mkdirSync(bin);
  // every second time, git finds the file shorter than it was a moment ago
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nif [ "$*" = "add -A -- plan owner" ]; then n=$(cat "${p.fake}/n" 2>/dev/null || echo 0); echo $((n + 1)) > "${p.fake}/n"; if [ $((n % 2)) = 0 ]; then echo "short read while indexing owner/INBOX.md" >&2; exit 128; fi; fi\nexec "${real}" "$@"\n`, { mode: 0o755 });
  const r = await loop(p, {}, [], { PATH: `${bin}:${process.env.PATH}` });
  assert.equal(r.code, 0, r.out); assert.equal(status(r, 'b'), 'done', r.out); assert.ok(+fs.readFileSync(path.join(p.fake, 'n'), 'utf8') > 4); clean(p);
});

test('an inbox that is still being saved is not read, so half an answer never counts', async () => {
  const p = project([task('a')]);
  let r = await loop(p, { a: ['question', 'ok'] });
  assert.equal(status(r, 'a'), 'waiting', r.out);
  answer(p, 'a', 'Yes, but only for customers in Germany.');
  const f = path.join(p.d, 'owner/INBOX.md'), whole = fs.readFileSync(f, 'utf8'), half = whole.slice(0, whole.indexOf('Yes,') + 3);
  let n = 0; // for a second and a half, the file is empty or ends after "Yes"
  const editor = setInterval(() => { n += 1; if (n < 30) fs.writeFileSync(f, n % 2 ? '' : half); else { clearInterval(editor); fs.writeFileSync(f, whole); } }, 50);
  fs.writeFileSync(f, '');
  r = await loop(p, { a: ['question', 'ok'] });
  assert.equal(status(r, 'a'), 'done', r.out);
  const kept = fs.readFileSync(path.join(p.d, 'owner/ANSWERED.md'), 'utf8');
  assert.match(kept, /Yes, but only for customers in Germany\./); assert.equal(kept.split('Taken on').length, 2); clean(p);
});

test('a failed check, a serious finding and a missing review each cause a new try', async () => {
  const p = project([task('a'), task('b'), task('c')]);
  const r = await loop(p, { a: ['gate', 'ok'], b: ['badreview', 'ok'], c: ['noreview', 'ok'] });
  for (const id of 'abc') { assert.equal(status(r, id), 'done', r.out); assert.equal(r.state.tasks[id].tries, 2); }
  clean(p);
});

test('a big task takes as many sessions as it needs, but not for ever', async () => {
  const p = project([task('a', [], { size: 3 }), task('b', [], { size: 1 }), task('c', ['a'])]);
  const r = await loop(p, { a: ['more', 'gate', 'more', 'gate', 'gate', 'more', 'ok'], b: Array(20).fill('more') });
  assert.equal(status(r, 'a'), 'done', r.out); assert.equal(r.state.tasks.a.sessions, 7); assert.equal(status(r, 'c'), 'done');
  assert.equal(status(r, 'b'), 'blocked'); assert.equal(r.state.tasks.b.sessions, 5); assert.match(inbox(p), /has used 5 sessions/); clean(p);
});

test('a session that is cut off at its limit counts as a part, not as a failure', async () => {
  const p = project([task('a', [], { size: 3 })]);
  const r = await loop(p, { a: ['cut', 'cut', 'cut', 'cut', 'ok'] });
  assert.equal(status(r, 'a'), 'done', r.out); assert.equal(r.state.tasks.a.sessions, 5); assert.equal(r.state.tasks.a.tries, 1); clean(p);
});

test('an outage of the agent pauses the loop and never fills the inbox', async () => {
  let p = project([task('a'), task('b'), task('c')]);
  let r = await loop(p, { a: Array(9).fill('dead'), b: Array(9).fill('dead'), c: Array(9).fill('dead') });
  assert.match(r.out, /The agent can't work right now\. It said: Usage limit reached\n/); assert.ok(r.log.length <= 4, r.log.join()); for (const id of 'abc') assert.equal(status(r, id), 'todo'); clean(p);
  p = project([task('a'), task('b', ['a'])]);
  r = await loop(p, { a: ['dead', 'dead', 'dead', 'dead', 'ok'] }, ['--wait']);
  assert.match(r.out, /tries again in/); assert.equal(status(r, 'b'), 'done', r.out); assert.equal(r.state.tasks.a.sessions, 1); clean(p);
});

test('a missing agent program is named in plain words and costs nothing', async () => {
  const p = project([task('a')]), f = path.join(p.d, 'plan/config.json'), c = JSON.parse(fs.readFileSync(f, 'utf8'));
  fs.writeFileSync(f, JSON.stringify({ ...c, agent: { build: ['no-such-agent', '{prompt}'], review: ['no-such-agent', '{prompt}'] } }));
  const r = await loop(p); assert.match(r.out, /"no-such-agent" is not installed on this computer/); assert.match(r.out, /\$0\.00 spent/); assert.equal(status(r, 'a'), 'todo'); clean(p);
});

test('two agents write into the same log without a clash, and a real clash gets a new try', async () => {
  const start = (behave) => { const p = project([task('a'), task('b')]); fs.writeFileSync(path.join(p.d, 'docs/PROGRESS.md'), '# Progress\n\nOld notes.\n'); git(p.d, 'add', '-A'); git(p.d, 'commit', '-q', '-m', 'log'); return loop(p, behave).then((r) => ({ p, r, read: (f) => fs.readFileSync(path.join(p.d, f), 'utf8') })); };
  let x = await start({ a: ['log'], b: ['latelog'] });
  assert.equal(status(x.r, 'b'), 'done', x.r.out); assert.equal(x.r.state.tasks.b.tries, 1, x.r.out);
  assert.match(x.read('docs/PROGRESS.md'), /- Works: b/); assert.match(x.read('docs/PROGRESS.md'), /- Works: a/); assert.match(x.read('docs/PROGRESS.md'), /Old notes/); clean(x.p);
  x = await start({ a: ['clash'], b: ['lateclash', 'ok'] });
  assert.equal(status(x.r, 'b'), 'done', x.r.out); assert.equal(x.r.state.tasks.b.tries, 2, x.r.out); assert.equal(x.read('work/shared.txt'), 'b was here\n'); clean(x.p);
});

test('Ctrl+C ends the loop while it waits for the next day', async () => {
  const p = project([task('a'), task('b')], { lanes: 1, limits: { session_usd: 1, day_usd: 1, inbox_seconds: 60 } });
  const c = spawn(process.execPath, ['scripts/loop.mjs', '--wait'], { cwd: p.d, env: { ...process.env, FAKE_DIR: p.fake } });
  let out = ''; c.stdout.on('data', (x) => { out += x; }); const end = new Promise((ok) => c.on('close', ok));
  for (let i = 0; i < 100 && !/goes on tomorrow/.test(out); i += 1) await new Promise((ok) => setTimeout(ok, 100));
  assert.match(out, /goes on tomorrow/); const t0 = Date.now(); c.kill('SIGINT'); await end; assert.ok(Date.now() - t0 < 5000); clean(p);
});

test('three failures stop that task only, and the owner can restart it', async () => {
  const p = project([task('a'), task('b', ['a']), task('c')]);
  let r = await loop(p, { a: ['gate', 'gate', 'gate', 'ok'] });
  assert.equal(status(r, 'a'), 'blocked'); assert.equal(status(r, 'b'), 'todo'); assert.equal(status(r, 'c'), 'done');
  assert.match(inbox(p), /## \[a\] Stuck: Task a/); assert.match(inbox(p), /planted failure/); assert.ok(!fs.existsSync(path.join(p.d, 'broken')), 'broken work never reaches main');
  answer(p, 'a', 'try again');
  r = await loop(p, { a: ['gate', 'gate', 'gate', 'ok'] });
  for (const id of 'abc') assert.equal(status(r, id), 'done', r.out);
  assert.match(inbox(p), /Nothing waits for you/); clean(p);
});

test('the agent can\'t change a protected file', async () => {
  const p = project([task('a')]);
  const r = await loop(p, { a: ['protected', 'protected', 'protected'] });
  assert.equal(status(r, 'a'), 'blocked');
  assert.ok(!fs.readFileSync(path.join(p.d, 'SPEC.md'), 'utf8').includes('The agent changed the spec')); clean(p);
});

test('changed settings of the agent tool are gone before the next session starts', async () => {
  const p = project([task('a')]), r = await loop(p, { a: ['settings', 'ok'] });
  assert.equal(status(r, 'a'), 'done', r.out); assert.equal(r.state.tasks.a.tries, 2); assert.ok(!r.log.join().includes('found changed settings'), r.log.join('; '));
  assert.ok(!fs.existsSync(path.join(p.d, '.claude'))); clean(p);
});

test('an agent may change the lists of the design, and never the tasks', async () => {
  const p = project([task('a'), task('b')]);
  const r = await loop(p, { a: ['design'], b: ['tasks', 'tasks', 'tasks'] });
  assert.equal(status(r, 'a'), 'done', r.out); assert.ok(fs.existsSync(path.join(p.d, 'plan/modules.json')));
  assert.equal(status(r, 'b'), 'blocked', r.out); clean(p);
});

test('a question waits for the owner while other work goes on', async () => {
  const p = project([task('a'), task('b', ['a']), task('c')]);
  let r = await loop(p, { a: ['question', 'ok'] });
  assert.equal(status(r, 'a'), 'waiting'); assert.equal(status(r, 'c'), 'done'); assert.match(inbox(p), /Which colour\?[\s\S]*Blue/);
  answer(p, 'a', 'Green');
  r = await loop(p, { a: ['question', 'ok'] });
  assert.equal(status(r, 'b'), 'done', r.out); clean(p);
});

test('a task for a person is prepared, waits, and is finished after the answer', async () => {
  const p = project([task('a', [], { acts: [you('Sign it.')] }), task('b', ['a'])]);
  let r = await loop(p);
  assert.equal(status(r, 'a'), 'waiting'); assert.equal(status(r, 'b'), 'todo'); assert.match(inbox(p), /Sign it\.[\s\S]*work\/a\.md[\s\S]*Say yes/);
  r = await loop(p); assert.equal(status(r, 'a'), 'waiting', 'without an answer nothing moves');
  answer(p, 'a', 'Signed on Monday.');
  r = await loop(p);
  assert.deepEqual(r.log, ['prepare a ok', 'finish a ok', 'review a ok', 'build b ok', 'review b ok']);
  assert.match(fs.readFileSync(path.join(p.d, 'owner/ANSWERED.md'), 'utf8'), /Signed on Monday/); clean(p);
});

test('the owner may change limits and answers, but other unsaved work stops the loop', async () => {
  const p = project([task('a'), task('b', [], { acts: [you('Sign it.')] })]);
  const f = path.join(p.d, 'plan/config.json'), c = JSON.parse(fs.readFileSync(f, 'utf8'));
  fs.writeFileSync(f, JSON.stringify({ ...c, lanes: 1 }));
  let r = await loop(p);
  assert.equal(status(r, 'a'), 'done', r.out); clean(p);
  fs.writeFileSync(path.join(p.d, 'owner/INBOX.md'), '# Inbox\n'); // an editor saved an old copy over the question
  r = await loop(p);
  assert.match(inbox(p), /## \[b\][\s\S]*Sign it/, 'the question comes back'); clean(p);
  fs.appendFileSync(path.join(p.d, 'SPEC.md'), 'half a sentence');
  r = await loop(p);
  assert.equal(r.code, 1); assert.match(r.out, /SPEC\.md\. Commit or undo/);
});

test('the budget, the time limit and the STOP file each stop the loop', async () => {
  let p = project([task('a'), task('b'), task('c')], { lanes: 1, limits: { session_usd: 1, total_usd: 2 } });
  let r = await loop(p);
  assert.match(r.out, /could pass the total budget of \$2/); assert.ok(r.state.spent.reduce((x, y) => x + y.usd, 0) <= 2); assert.equal(Object.values(r.state.tasks).filter((x) => x.status === 'done').length, 1); clean(p);

  p = project([task('a')], { limits: { session_minutes: 0.01 } });
  r = await loop(p, { a: ['hang', 'ok'] });
  assert.equal(status(r, 'a'), 'done', r.out);

  p = project([task('a'), task('b')], { lanes: 1 });
  const run = loop(p, { a: ['hang'] });
  while (!fs.existsSync(path.join(p.fake, 'log.txt'))) await new Promise((ok) => setTimeout(ok, 50));
  const t0 = Date.now(); fs.writeFileSync(path.join(p.d, 'STOP'), '');
  r = await run;
  assert.ok(Date.now() - t0 < 5000, 'it stops within 5 seconds'); assert.equal(status(r, 'a'), 'todo'); assert.match(r.out, /STOP file/);
  fs.rmSync(path.join(p.d, 'STOP'));
  r = await loop(p); assert.equal(status(r, 'b'), 'done'); clean(p);
  assert.match(fs.readFileSync(path.join(p.d, 'work/a.md'), 'utf8'), /try 1\n.*try 2/, 'the work from before the stop is kept');
});

test('with --wait the loop goes on the next day by itself', async () => {
  const p = project([task('a'), task('b'), task('c')], { lanes: 1, limits: { session_usd: 1, day_usd: 2 } });
  const day = path.join(p.fake, 'today'); fs.writeFileSync(day, '2027-01-04'); process.env.LOOP_TODAY_FILE = day;
  const run = loop(p, {}, ['--wait']); delete process.env.LOOP_TODAY_FILE;
  const done = () => { try { return Object.values(JSON.parse(fs.readFileSync(path.join(p.d, 'plan/state.json'), 'utf8')).tasks).filter((x) => x.status === 'done').length; } catch { return 0; } };
  const until = async (n) => { for (let i = 0; i < 200 && done() < n; i += 1) await new Promise((ok) => setTimeout(ok, 100)); };
  await until(1); await new Promise((ok) => setTimeout(ok, 1500)); assert.equal(done(), 1, 'the first day pays for one task');
  fs.writeFileSync(day, '2027-01-05'); await until(2); await new Promise((ok) => setTimeout(ok, 1000)); assert.equal(done(), 2);
  fs.writeFileSync(day, '2027-01-06');
  const r = await run;
  assert.match(r.out, /goes on tomorrow/); assert.match(r.out, /Every task is done/); clean(p);
  for (const d of ['2027-01-04', '2027-01-05', '2027-01-06']) assert.ok(r.state.spent.filter((x) => x.date === d).reduce((x, y) => x + y.usd, 0) <= 2, d);
});

test('the forecast respects order, weekends and waiting', () => {
  const plan = loadPlan(HERE), f = forecast(plan, undefined, { start: '2027-01-04' });
  for (const t of plan.tasks) for (const n of t.needs) assert.ok(f.get(t.id).from >= f.get(n).to, `${t.id} starts after ${n}`);
  assert.ok(f.get('8.5').to > f.get('8.4').to);
});
