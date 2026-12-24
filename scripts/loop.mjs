#!/usr/bin/env node
// The loop that runs the plan and the company. One session for each task, checks by code, then a second session that looks for mistakes.
//   node scripts/loop.mjs            run until nothing is left, you are needed, or a limit is reached
//   node scripts/loop.mjs --wait     the same, but wait for answers, the next day's budget and the end of an outage instead of ending
//   node scripts/loop.mjs --forever  like --wait, and go on with the daily work when every task is done
//   node scripts/loop.mjs --once     finish one task and stop
//   node scripts/loop.mjs --dry-run  show what would start, and change nothing
// Put a file named STOP in this folder to stop everything at once. Delete it to start again.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { loadPlan, loadState, writeState, checkPlan, readyTasks, statusOf, blockedBy, readJson, summary, isOffice, whoElse } from './lib/plan.mjs';
import { ask, drop, readInbox, takeAnswers } from './lib/inbox.mjs';
import { check as lookAt, carryOut } from './lib/door.mjs';
import { middle, sha, THROUGH_DOOR } from './lib/mandate.mjs';
import { due } from './lib/routines.mjs';
import { addDays } from './lib/forecast.mjs';

const args = process.argv.slice(2);
const ROOT = process.cwd();
const config = readJson('plan/config.json');
const plan = loadPlan(ROOT);
const state = loadState(ROOT);
const features = readJson('docs/features.json', []);
const team = readJson('plan/team.json', null);
const routines = readJson('plan/routines.json', { routines: [] }).routines;
const waits = args.includes('--wait') || args.includes('--forever');
// a routine is worked on like a task, but it belongs to no stage and comes back
for (const r of routines) { const t = { ...r, id: `r-${r.id}`, routine: r, needs: [], size: 0, check: r.proof }; plan.by.set(t.id, t); plan.kids.set(t.id, []); }
const today = () => (process.env.LOOP_TODAY_FILE ? fs.readFileSync(process.env.LOOP_TODAY_FILE, 'utf8').trim() : new Date().toISOString().slice(0, 10)); // the file is for tests only
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)}  ${m}`);
const children = new Set();
let stopping = ''; // why no new session may start
let quit = false; // a person ended the loop, or the loop itself broke
const sleep = (ms) => new Promise((ok) => { const end = Date.now() + ms, i = setInterval(() => { if (quit || Date.now() >= end) { clearInterval(i); ok(); } }, 200); });

const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (dir, ...a) => { try { return { ok: true, out: git(dir, ...a) }; } catch (e) { return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` }; } };

// Only one lane at a time may touch the main branch, the state or the door.
let chain = Promise.resolve();
const alone = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };

/** The owner's editor may save a file while git reads it. So a failed try is repeated for some seconds before it counts as an error. */
function add(...files) {
  for (let i = 1; ; i += 1) {
    const r = tryGit(ROOT, 'add', '-A', '--', ...files);
    if (r.ok) return;
    if (i === 25) throw new Error(r.out);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
}
/** An editor empties a file before it writes it again. So the inbox counts only after it has been still for a moment, and half an answer is never read. */
async function stillInbox() {
  const f = path.join(ROOT, 'owner/INBOX.md'), moment = Math.min(2000, config.limits.inbox_seconds * 1000);
  for (let i = 0; i < 100 && !quit && fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < moment; i += 1) await sleep(200);
}
function saveMain(message) {
  writeState(ROOT, state);
  add('plan', 'owner');
  if (!tryGit(ROOT, 'diff', '--cached', '--quiet').ok) git(ROOT, 'commit', '-q', '-m', message);
}
const set = (id, change) => { state.tasks[id] = { ...state.tasks[id], ...change }; };
/** Asks the owner, and keeps the question in the state, in case an editor overwrites the inbox. */
const askOwner = (t, item) => { const full = { id: t.id, title: t.title, holds: blockedBy(plan, t.id).size, date: today(), ...item }; set(t.id, { status: 'waiting', ask: full }); ask(ROOT, full); };
const note = (t, line) => set(t.id, { notes: [...(state.tasks[t.id]?.notes ?? []), `${today()}: ${line}`] });
const notesOf = (t) => (state.tasks[t.id]?.notes ?? []).join('\n');

function run(cmd, cwd, minutes) {
  return new Promise((resolve) => {
    let out = '', late = false, missing = false;
    const child = spawn(cmd[0], cmd.slice(1), { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    const timer = setTimeout(() => { late = true; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); }, minutes * 60000);
    const keep = (d) => { out = (out + d).slice(-2_000_000); };
    child.stdout.on('data', keep); child.stderr.on('data', keep);
    child.on('error', (e) => { missing = e.code === 'ENOENT'; out += missing ? `"${cmd[0]}" is not installed on this computer.` : e.message; });
    child.on('close', (code) => { clearTimeout(timer); children.delete(child); resolve({ ok: code === 0 && !late, out, late, missing }); });
  });
}

let running = 0; // sessions that run right now
let fullDay = ''; // the day whose budget is used up
let dead = 0; // sessions in a row that ended with an error and left nothing behind
let pause = 0; // when to try again after such a series
function overBudget() {
  const all = state.spent.reduce((a, x) => a + x.usd, 0);
  const day = state.spent.filter((x) => x.date === today()).reduce((a, x) => a + x.usd, 0);
  // every running session is counted at its full limit, so the budget can't be passed
  const next = (running + 1) * config.limits.session_usd;
  if (all + next > config.limits.total_usd) return `The next session could pass the total budget of $${config.limits.total_usd}.`;
  if (day + next > config.limits.day_usd) { fullDay = today(); return `The next session could pass today's budget of $${config.limits.day_usd}.`; }
  return '';
}

/** Three sessions in a row without any work mean that the agent tool has a problem: an outage, a used-up plan or a lost sign-in. */
function empty(s) {
  dead += 1;
  if (dead < 3) return;
  stopping ||= `The agent can't work right now. It said: ${s.last}`;
  pause = Date.now() + config.limits.pause_minutes * 60000;
}

/** The last words of a session, for people. Claude Code prints one long line of JSON, and its words stand in the middle. */
function lastWords(out) {
  for (const line of out.trim().split('\n').reverse()) {
    try { const r = JSON.parse(line), w = r.result || r.errors?.join(' '); if (w) return String(w).slice(0, 500); } catch { /* this line is no JSON */ }
  }
  return out.trim().slice(-500);
}

const CHECKERS = ['review', 'second', 'judge']; // these can run on a model from another company
/** Runs one session. `failed` means that it was cut off at a limit or ended with an error. */
async function session(kind, prompt, cwd, t) {
  const over = overBudget();
  if (over) { stopping ||= over; return { failed: true, last: over }; } // sessions that already run may finish
  const file = path.join(cwd, '.prompt.md');
  fs.writeFileSync(file, prompt);
  const a = config.agent, cmd = (a[kind] ?? (CHECKERS.includes(kind) ? a.review : a.roles?.[t.role] ?? a.build))
    .map((x) => x.replaceAll('{limit}', String(config.limits.session_usd)).replaceAll('{prompt_file}', file).replaceAll('{prompt}', () => prompt));
  running += 1;
  const t0 = Date.now(), r = await run(cmd, cwd, config.limits.session_minutes);
  running -= 1;
  const failed = !r.ok || /"is_error"\s*:\s*true/.test(r.out);
  // a tool that doesn't report its cost counts as a full session, unless it failed at once
  let usd = r.missing ? 0 : failed && Date.now() - t0 < 60000 ? Math.min(1, config.limits.session_usd) : config.limits.session_usd;
  const m = r.out.match(/"total_cost_usd"\s*:\s*([\d.]+)/g);
  if (m) usd = +m.at(-1).split(':')[1];
  state.spent.push({ date: today(), id: t.id, kind, usd });
  set(t.id, { usd: +((state.tasks[t.id]?.usd ?? 0) + usd).toFixed(4) });
  return { failed, last: r.late ? `It ran for more than ${config.limits.session_minutes} minutes.` : lastWords(r.out) };
}

const read = (...f) => { const p = path.join(ROOT, ...f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : ''; };
const wordsOf = (a) => (a.by === 'mandate' ? `By the mandate, kind "${a.kind}": ${a.what}` : `${a.by === 'you' ? 'The owner' : a.by[0].toUpperCase() + a.by.slice(1)}: ${a.what}`);
function promptFor(kind, t, extra = {}) {
  const rules = features.filter((f) => f.tasks.includes(t.id)).map((f) => `- ${f.id} (${f.kind}): ${f.text}`).join('\n') || '- none';
  const text = [t.routine ? '' : `Waits for: ${t.needs.join(', ') || 'nothing'}`, t.routine ? '' : `SPEC.md sections: ${(t.spec ?? []).join(', ') || 'none'}`, 'Steps:', ...t.do.map((d) => `- ${d}`),
    t.output ? `Leave behind: ${t.output}` : '', ...(t.acts ?? []).map((a, i) => `Act ${i + 1}. ${wordsOf(a)}`), kind === 'prepare' ? `This session prepares act ${(state.tasks[t.id]?.step ?? 0) + 1}.` : '',
    t.gate ? `Numbers for .gate.json: ${Object.entries(t.gate).map(([k, v]) => `${k} at least ${v}`).join(', ')}` : '', `Done when: ${t.check}`].filter(Boolean).join('\n');
  const step = t.acts?.[state.tasks[t.id]?.step ?? 0];
  const fill = { id: t.id, title: t.title, task: text, rules, sheet: read('prompts/roles', `${CHECKERS.includes(kind) ? 'review' : t.role}.md`), feedback: extra.feedback || 'This is the first try.',
    answer: extra.answer || notesOf(t) || 'none', every: t.every ?? '', today: today(), waits_for: step ? wordsOf(step) : '', acts: extra.acts ?? '', options: extra.options ?? '' };
  return read('prompts', `${kind}.md`).replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k] ?? '');
}

const take = (f) => { if (!fs.existsSync(f)) return null; let v = null; try { v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { v = {}; } fs.rmSync(f); return v; };
const LEFT = { question: '.question.json', more: '.more.json', hint: '.ask.json', acts: '.acts.json', options: '.options.json', outside: '.outside.json', stop: '.stop.json', numbers: '.gate.json', review: '.review.json', marks: '.marks.json' };
const takeAll = (dir) => Object.fromEntries(Object.entries(LEFT).map(([k, f]) => [k, take(path.join(dir, f))]));

async function gate(dir) {
  for (const cmd of config.gate) {
    const r = await run(cmd, dir, config.limits.gate_minutes);
    if (!r.ok) return `This check failed: ${cmd.join(' ')}\n\n${r.out.slice(-4000)}`;
  }
  return '';
}

/** What the next session of a task is. A task with acts is prepared, then waits for each act in turn, and is finished at the end. */
function nextKind(t) {
  if (t.routine) return 'routine';
  const x = state.tasks[t.id] ?? {}, acts = t.acts ?? [];
  if (!acts.length) return 'build';
  if ((x.step ?? 0) >= acts.length) return 'finish';
  return x.prepared ? 'follow' : 'prepare';
}
/** The state that a task goes back to when its session was cut off. */
const restingStatus = (t) => ({ finish: 'answered', follow: 'outside' })[nextKind(t)] ?? 'todo';
const daysBetweenLooks = (t) => Math.max(1, Math.round(((t.wait_weeks ?? 0) * 7) / 10));

/** Moves a task on to its next act. An act by the mandate gets a session of its own, the owner gets a question, and somebody outside gets time. */
function advance(t, hint = {}) {
  const x = state.tasks[t.id] ?? {}, a = t.acts?.[x.step ?? 0];
  if (!a) { set(t.id, { status: 'answered' }); return 'has everything it waited for'; }
  if (a.by === 'mandate') { set(t.id, { status: 'todo', prepared: false }); return 'prepares its next act'; }
  if (a.by === 'you') { askOwner(t, { need: hint.need ?? a.what, look: hint.look ?? t.output, suggestion: hint.suggestion, minutes: a.minutes, why: a.why }); return 'waits for you'; }
  set(t.id, { status: 'outside', since: today(), next: addDays(today(), daysBetweenLooks(t)), late: false });
  return `waits for ${a.by}`;
}

/** The second key. Another agent reads the work, or the list of acts, and may say no. Returns the reason for a new try. */
async function secondLook(kind, t, dir, extra) {
  let review = null;
  for (let k = 0; k < 2 && !review?.findings && !stopping; k += 1) { // a reviewer that was cut off gets a second chance
    const s = await session(kind, promptFor(kind, t, extra), dir, t);
    review = take(path.join(dir, LEFT.review));
    git(dir, 'reset', '-q', '--hard', 'HEAD'); // the reviewer may break things on purpose, so its changes are dropped
    git(dir, 'clean', '-fdq');
    if (review) dead = 0; else if (s.failed && !stopping) empty(s);
  }
  if (stopping) return '';
  if (!review?.findings) return 'The reviewer left no result.';
  const bad = review.findings.filter((f) => ['critical', 'high'].includes(f.severity));
  if (bad.length) return `The reviewer found:\n${bad.map((f) => `- ${f.severity}: ${f.what}\n  How to repeat: ${f.repeat}`).join('\n')}`;
  set(t.id, { review: review.findings });
  return '';
}

/** Three judges mark each way on their own. The middle mark counts, because one judge alone is too noisy. */
async function judge(t, dir, o, a) {
  const ways = o?.options ?? [];
  if (!ways.length || !ways.every((w) => w.id && w.what) || (a.price && !ways.every((w) => w.price_user_month > 0))) return { why: `Leave .options.json with every way, its id and what it means${a.price ? ', and its price_user_month' : ''}.` };
  const marks = Object.fromEntries(ways.map((w) => [w.id, []]));
  for (let j = 0, tries = 0; j < 3 && tries < 6 && !stopping; tries += 1) {
    const s = await session('judge', promptFor('judge', t, { options: JSON.stringify(o, null, 1) }), dir, t), m = take(path.join(dir, LEFT.marks))?.marks;
    git(dir, 'reset', '-q', '--hard', 'HEAD'); git(dir, 'clean', '-fdq');
    if (m && ways.every((w) => m[w.id] >= 0 && m[w.id] <= 10)) { for (const w of ways) marks[w.id].push(m[w.id]); j += 1; dead = 0; } else if (s.failed && !stopping) empty(s);
  }
  if (stopping) return { why: '' };
  const spread = (w) => Math.max(...marks[w.id]) - Math.min(...marks[w.id]);
  if (marks[ways[0].id].length < 3) return { why: 'The judges left no marks that count.' };
  const best = [...ways].sort((x, y) => middle(marks[y.id]) - middle(marks[x.id]) || spread(x) - spread(y))[0];
  if (middle(marks[best.id]) < a.least) return { why: `No way reached ${a.least} of 10. Marks: ${ways.map((w) => `${w.id} ${marks[w.id].join(', ')}`).join('; ')}. Find a better way.` };
  return { act: { kind: 'decide', what: `${o.question ?? t.title} ${best.what}`, chosen: best.id, marks: marks[best.id], least: a.least, ...(best.price_user_month ? { price_user_month: best.price_user_month } : {}) }, ways, marks };
}

/** Carries out a list of acts, or asks the owner. Returns true when everything was done. */
async function acting(t, list, by = 'the mandate', extra = {}) {
  if (!list?.length) return true;
  const ok = by === 'the mandate' ? lookAt(ROOT, t.id, list, today()) : { ok: true };
  const results = ok.ok ? await carryOut(ROOT, config.door, t.id, list, today(), by) : [], broken = ok.ok ? results.find((r) => !r.ok) : { act: ok.act, why: ok.why };
  for (const r of results.filter((r) => r.ok)) note(t, `Done by ${by}: ${r.act.what}${r.ref ? ` (${r.ref})` : ''}`);
  if (!broken) { set(t.id, { pending: null }); return true; }
  set(t.id, { pending: { list, ...extra } });
  askOwner(t, { title: `Needs your yes: ${t.title}`, need: `${broken.act.what}. ${broken.why} Write "yes" to allow this list once, "done" if you did it yourself, or say what should change.${extra.ways ? ` The ways were: ${extra.ways.map((w) => `${w.id}: ${w.what}`).join('; ')}. You can also write the letter of another way.` : ''}`, look: extra.look ?? t.output, suggestion: extra.suggestion, minutes: 5 });
  return false;
}

async function work(t, lane, before) {
  const dir = path.join(ROOT, '.lanes', String(lane)), branch = t.routine ? `routine/${t.routine.id}` : `task/${t.id}`;
  const kind = nextKind(t), step = t.acts?.[state.tasks[t.id]?.step ?? 0];
  const fresh = await alone(() => {
    set(t.id, { status: 'running', started: state.tasks[t.id]?.started ?? today() });
    saveMain(`Start ${t.id}`);
    tryGit(ROOT, 'worktree', 'remove', '--force', dir);
    const has = tryGit(ROOT, 'rev-parse', '--verify', '-q', branch).ok;
    git(ROOT, 'worktree', 'add', '-q', ...(has ? [dir, branch] : ['-b', branch, dir, main]));
    return !has;
  });
  say(`${t.id} ${kind}: ${t.title}${fresh ? '' : ' (carries on)'}`);
  let feedback = state.tasks[t.id]?.feedback ?? '';
  const most = 2 * t.size + config.limits.tries; // sessions for one task, so that a big task can't run for ever
  for (let n = 1; n <= config.limits.tries && !stopping; n += 1) {
    const sessions = (state.tasks[t.id]?.sessions ?? 0) + 1;
    set(t.id, { sessions });
    const head = git(dir, 'rev-parse', 'HEAD'), s = await session(kind, promptFor(kind, t, { feedback }), dir, t);
    if (stopping) break;
    const left = takeAll(dir);
    git(dir, 'add', '-A');
    if (git(dir, 'status', '--porcelain')) git(dir, 'commit', '-q', '-m', `${t.id} ${t.title}`);
    const moved = git(dir, 'rev-parse', 'HEAD') !== head || left.outside;
    if (s.failed && !moved && !left.question) {
      set(t.id, { sessions: sessions - 1 }); empty(s);
      feedback ||= `The last session ended with an error and left no work: ${s.last}`;
      say(`${t.id} try ${n}: the agent ended with an error and no work`);
      if (stopping) break;
      continue;
    }
    dead = 0;
    if (left.question) {
      await alone(() => {
        set(t.id, { feedback: '' });
        askOwner(t, { title: `Question about: ${t.title}`, need: left.question.question ?? 'See the task.', look: left.question.look, suggestion: left.question.suggestion });
        set(t.id, { question: true });
        saveMain(`Question about ${t.id}`);
      });
      return 'asks you a question';
    }
    const touched = git(dir, 'diff', '--name-only', `${main}...HEAD`).split('\n').filter((f) => !(config.open ?? []).includes(f) && config.protected.some((p) => f === p || f.startsWith(p)));
    if (touched.length) { // the loop puts them back itself, because a changed setting of the agent tool would already work in the next session
      const base = git(dir, 'merge-base', main, 'HEAD');
      for (const f of touched) if (!tryGit(dir, 'checkout', '-q', base, '--', f).ok) git(dir, 'rm', '-q', '-f', '--', f);
      git(dir, 'commit', '-q', '-m', `${t.id} protected files put back`);
      feedback = `You changed files that only the owner may change: ${touched.join(', ')}. The loop has put them back. If the task needs such a change, ask with .question.json.`; say(`${t.id} try ${n}: protected files put back`); continue;
    }
    feedback = await gate(dir);
    if (feedback) { say(`${t.id} try ${n}: a check failed`); continue; }
    // a big task, or a session that was cut off at its limit: this part works, and a fresh session carries on from here
    const part = left.more ?? (s.failed ? { done: 'The last session was cut off before it could say', left: 'compare docs/PROGRESS.md and the last commits with the steps of the task' } : null);
    if (part) {
      if (sessions >= most) { feedback = `This task has used ${sessions} sessions and still isn't done. Left: ${part.left ?? 'not said'}`; break; }
      const m = tryGit(dir, 'merge', '-q', '--no-edit', main);
      if (!m.ok) tryGit(dir, 'merge', '--abort');
      feedback = `The last session finished a part. Done: ${part.done ?? 'see docs/PROGRESS.md'}. Left: ${part.left ?? 'see docs/PROGRESS.md'}.`;
      say(`${t.id} session ${sessions}: a part is done`);
      n = 0; continue; // real progress starts the count of failed tries again
    }
    const acts = Array.isArray(left.acts) ? left.acts : [];
    let choice = null;
    if (left.acts && !acts.length) { feedback = '.acts.json has to be a list with one entry for each act.'; continue; }
    if (acts.length && kind === 'build') { feedback = 'This task has no act outside the project. If it needs one, ask with .question.json.'; continue; }
    if (kind === 'follow' && typeof left.outside?.answered !== 'boolean') { feedback = 'Say in .outside.json whether the other side has done its part.'; continue; }
    if (kind === 'prepare' && step.by === 'mandate') {
      if (THROUGH_DOOR.includes(step.kind) && !acts.some((a) => a.kind === step.kind)) { feedback = `Leave .acts.json with the act itself. The task needs the kind "${step.kind}".`; say(`${t.id} try ${n}: the list of acts is missing`); continue; }
      if (step.kind === 'decide') {
        choice = await judge(t, dir, left.options, step);
        if (stopping) break;
        if (!choice.act) { feedback = choice.why; say(`${t.id} try ${n}: the judges found no way good enough`); continue; }
      }
      if (step.kind === 'fill') acts.push({ kind: 'fill', what: step.what });
    }
    if (kind === 'finish' && t.gate && !Object.keys(t.gate).every((k) => Number.isFinite(left.numbers?.[k]))) { feedback = `Count the numbers that decide, and write them into .gate.json: ${Object.keys(t.gate).join(', ')}.`; continue; }
    if (['build', 'finish'].includes(kind) || acts.length) {
      feedback = await secondLook(['build', 'finish'].includes(kind) ? 'review' : 'second', t, dir, { acts: JSON.stringify(acts, null, 1) });
      if (stopping) break;
      if (feedback) { say(`${t.id} try ${n}: ${/^The reviewer left/.test(feedback) ? 'no review' : `${feedback.split('\n- ').length - 1} serious finding(s)`}`); continue; }
    }
    let after = '';
    const merged = await alone(async () => {
      if (git(ROOT, 'rev-parse', main) !== git(dir, 'merge-base', main, 'HEAD')) {
        const m = tryGit(dir, 'merge', '-q', '--no-edit', main);
        if (!m.ok) { const f = git(dir, 'diff', '--name-only', '--diff-filter=U'); tryGit(dir, 'merge', '--abort'); return `Your change clashes with newer work in: ${f}. Merge the main branch into yours and solve it.`; }
        const again = await gate(dir);
        if (again) return again;
      }
      git(ROOT, 'merge', '-q', '--ff-only', branch);
      if (left.stop?.length) { const f = path.join(ROOT, 'owner/never-again.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify([...new Set([...readJson(f, []), ...left.stop.map((x) => String(x).trim().toLowerCase())])], null, 1) + '\n'); }
      set(t.id, { feedback: '', tries: n, sessions: ['prepare', 'follow'].includes(kind) ? 0 : sessions });
      after = await settle(t, kind, { ...left, acts, choice });
      saveMain(`${t.id}: ${after}`);
      git(ROOT, 'worktree', 'remove', '--force', dir);
      git(ROOT, 'branch', '-q', '-D', branch);
      return '';
    });
    if (merged) { feedback = merged; continue; }
    return after === 'done' ? `done after ${n} ${n === 1 ? 'try' : 'tries'}` : after;
  }
  await alone(() => {
    for (const f of Object.values(LEFT)) fs.rmSync(path.join(dir, f), { force: true });
    git(dir, 'add', '-A'); // half-done work stays on its branch, and the next session carries on from there
    if (git(dir, 'status', '--porcelain')) git(dir, 'commit', '-q', '-m', `${t.id} not finished yet`);
    if (stopping) set(t.id, { status: before === 'running' ? restingStatus(t) : before, feedback });
    else {
      askOwner(t, { title: `Stuck: ${t.title}`, need: 'Read the last problem below, and write how to go on. Write "try again" to give it new tries.', look: `branch ${branch}`, suggestion: feedback.split('\n').slice(0, 6).join(' ').slice(0, 600) });
      set(t.id, { status: 'blocked', feedback });
    }
    saveMain(stopping ? `Pause ${t.id}` : `Stuck at ${t.id}`);
  });
  return stopping ? 'paused' : 'stuck, and in your inbox';
}

/** Work is merged. Now the acts happen, and the task moves on. */
async function settle(t, kind, { acts, choice, hint, outside, numbers }) {
  if (kind === 'routine') {
    state.routines = { ...state.routines, [t.routine.id]: today() };
    return (await acting(t, acts)) ? (set(t.id, { status: 'done', notes: [] }), 'done') : 'needs your yes';
  }
  if (kind === 'build' || kind === 'finish') {
    if (!(await acting(t, acts))) return 'needs your yes';
    const low = Object.entries(t.gate ?? {}).filter(([k, v]) => numbers[k] < v);
    if (low.length) {
      state.hold = { id: t.id, day: today(), numbers };
      askOwner(t, { title: `The numbers say stop: ${t.title}`, need: `${low.map(([k, v]) => `${k.replaceAll('_', ' ')} is ${numbers[k]}, and the plan needs ${v}`).join('. ')}. Building has stopped, so that no more money goes into it. Write "go on" to build anyway, or say what to try next.`, look: 'docs/DECISIONS.md', suggestion: 'Try the second market, or change the job that the agent does, before you spend more.', minutes: 15 });
      set(t.id, { gate: true });
      return 'the numbers say stop';
    }
    if (state.hold?.id === t.id) delete state.hold;
    set(t.id, { status: 'done', finished: today() });
    return 'done';
  }
  if (kind === 'prepare') {
    set(t.id, { prepared: true, hint: hint ?? null });
    const list = choice ? [choice.act, ...acts] : acts, extra = choice ? { ways: choice.ways, look: hint?.look, suggestion: `${choice.act.chosen}, with the marks ${choice.act.marks.join(', ')}` } : { look: hint?.look, suggestion: hint?.suggestion };
    if (!(await acting(t, list, 'the mandate', extra))) return 'needs your yes';
    const i = state.tasks[t.id].step ?? 0;
    if (t.acts[i].by === 'mandate') set(t.id, { step: i + 1 });
    return advance(t, hint ?? {});
  }
  // follow: somebody outside
  if (!(await acting(t, acts))) return 'needs your yes';
  const i = state.tasks[t.id].step ?? 0;
  if (outside.answered) {
    if (state.tasks[t.id].late) drop(ROOT, t.id);
    note(t, `${t.acts[i].by}: ${outside.what}`);
    set(t.id, { step: i + 1 });
    return advance(t, state.tasks[t.id].hint ?? {});
  }
  set(t.id, { status: 'outside', next: addDays(today(), daysBetweenLooks(t)) });
  const x = state.tasks[t.id], limit = Math.max(14, 2 * 7 * (t.wait_weeks ?? 0));
  const tell = !x.late && addDays(x.since, limit) < today();
  if (tell) { askOwner(t, { title: `Still waiting: ${t.title}`, need: `${t.acts[i].by} hasn't done this for ${Math.round(limit / 7)} weeks: ${outside.what ?? t.acts[i].what}. The agent goes on asking. Write here if you know a quicker way, or "nothing".`, minutes: 5 }); set(t.id, { status: 'outside', late: true, ask: null }); }
  return `still waits for ${t.acts[i].by}${tell ? ', and you know about it' : ''}`;
}

/** One answer from the owner. */
async function heard({ id, answer }) {
  const t = plan.by.get(id), x = state.tasks[id] ?? {}, yes = /^(yes|ok|okay|agreed)\b/i.test(answer), again = (why) => set(id, { status: 'todo', feedback: why, prepared: false });
  set(id, { ask: null });
  if (x.status === 'blocked') return set(id, { sessions: 0, status: restingStatus(t), next: today(), feedback: `The owner says: ${answer}` });
  if (x.question) return set(id, { question: false, status: restingStatus(t), next: today(), feedback: `The owner answers your question: ${answer}` });
  if (x.status === 'outside') { note(t, `The owner says: ${answer}`); return set(id, { next: today() }); }
  if (x.gate) {
    set(id, { gate: false }); note(t, `The numbers said stop. The owner says: ${answer}`);
    if (/^go on\b/i.test(answer)) { delete state.hold; return set(id, { status: 'done', finished: today() }); }
    set(id, { step: 0 }); return again(`The numbers said stop. The owner says: ${answer}`);
  }
  if (x.pending) {
    const { list, ways } = x.pending, other = ways?.find((w) => w.id.toLowerCase() === answer.trim().toLowerCase()), kind = nextKind(t);
    if (!yes && !other && !/^done\b/i.test(answer)) { set(id, { pending: null }); return t.routine || kind !== 'prepare' && !x.prepared ? set(id, { status: 'todo', feedback: `The owner says no: ${answer}` }) : again(`The owner says no: ${answer}`); }
    if (other) { list[0] = { ...list[0], what: `The owner chose: ${other.what}`, chosen: other.id }; }
    if (!(await acting(t, list, /^done\b/i.test(answer) ? 'the owner, by hand' : 'the owner'))) return undefined;
    if (t.routine) return set(id, { status: 'done', notes: [] });
    if (kind === 'finish') return set(id, { status: 'answered' });
    const a = t.acts[x.step ?? 0];
    if (a.by === 'mandate') set(id, { step: (x.step ?? 0) + 1 });
    else if (x.since && a.by !== 'you') return set(id, { status: 'outside', next: today() });
    return advance(t, x.hint ?? {});
  }
  const a = t.acts?.[x.step ?? 0];
  if (a?.by !== 'you') return again(`The owner says: ${answer}`);
  note(t, `The owner: ${answer}`);
  if (a.signs && fs.existsSync(path.join(ROOT, a.signs))) { const f = path.join(ROOT, 'owner/signed.json'); fs.writeFileSync(f, JSON.stringify({ ...readJson(f, {}), [a.signs]: { day: today(), sha: sha(fs.readFileSync(path.join(ROOT, a.signs), 'utf8')), words: answer } }, null, 1) + '\n'); }
  set(id, { step: (x.step ?? 0) + 1 });
  return advance(t, x.hint ?? {});
}

// ---------- start ----------
const bad = checkPlan(plan, team && new Set(team.agents.map((a) => a.id)));
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
const lanesFor = (once) => (once ? { product: 1, office: 0 } : { product: config.lanes, office: config.office_lanes ?? 0 });
/** Tasks and routines that can start now, the routines last. With no office lane, everything shares the others. */
function startable() {
  const last = state.routines ?? {}, now = due(routines, last, today(), (id) => !plan.by.has(id) || statusOf(state, id) === 'done').map((r) => plan.by.get(`r-${r.id}`)).filter((t) => !['waiting', 'blocked', 'running'].includes(statusOf(state, t.id)));
  return [...readyTasks(plan, state, today()), ...now];
}
if (args.includes('--dry-run')) {
  const r = startable().slice(0, config.lanes + (config.office_lanes ?? 0));
  console.log(r.length ? `Would start: ${r.map((t) => `${t.id} ${t.title}`).join('; ')}` : 'Nothing can start. Look at owner/INBOX.md.');
  process.exit(0);
}
const changed = git(ROOT, 'diff', '--name-only', 'HEAD').split('\n').filter(Boolean);
const owners = changed.filter((f) => f.startsWith('owner/') || f === 'plan/config.json');
if (changed.length > owners.length) { console.error(`These files have changes that are not saved in git: ${changed.filter((f) => !owners.includes(f)).join(', ')}. Commit or undo them first.`); process.exit(1); }
if (owners.length) { add(...owners); git(ROOT, 'commit', '-q', '-m', 'Changes by the owner'); }
const main = git(ROOT, 'rev-parse', '--abbrev-ref', 'HEAD');
for (const [id, x] of Object.entries(state.tasks)) if (x.status === 'running' && plan.by.has(id)) set(id, { status: restingStatus(plan.by.get(id)), next: today() });

const stop = (why) => { if (quit) return; quit = true; stopping = why; for (const c of children) { c.kill('SIGTERM'); setTimeout(() => c.kill('SIGKILL'), 4000).unref(); } };
const watch = setInterval(() => { if (fs.existsSync('STOP')) stop('You put a STOP file here.'); }, 500);
process.on('SIGINT', () => stop('You pressed Ctrl+C.'));
process.on('SIGTERM', () => stop('The loop was told to stop.'));
if (fs.existsSync('STOP')) stop('A STOP file is here. Delete it to start.');

const once = args.includes('--once'), lanes = lanesFor(once);
const active = new Map();
let finished = 0;
while (true) {
  if (!stopping) {
    const answers = await alone(async () => {
      await stillInbox();
      const shown = new Set(readInbox(ROOT).map((x) => x.id));
      const lost = Object.entries(state.tasks).filter(([id, x]) => ['waiting', 'blocked'].includes(x.status) && x.ask && !shown.has(id));
      for (const [, x] of lost) ask(ROOT, x.ask);
      const got = takeAnswers(ROOT, today()).filter((a) => plan.by.has(a.id));
      for (const a of got) await heard(a);
      if (got.length || lost.length) saveMain(got.length ? `Read ${got.length} answer(s)` : 'Ask again');
      return got;
    });
    for (const a of answers) say(`${a.id}: read your answer`);
  }
  if (!stopping && !(once && finished + active.size > 0)) {
    for (const t of startable()) {
      if (once && active.size) break;
      const office = lanes.office > 0 && isOffice(t), most = office ? lanes.office : lanes.product;
      if (active.has(t.id) || [...active.values()].filter((a) => a.office === office).length >= most) continue; // its lane is full, or its last session is still closing
      let lane = 1; while ([...active.values()].some((a) => a.lane === lane)) lane += 1;
      const entry = { lane, office }, before = statusOf(state, t.id);
      active.set(t.id, entry);
      set(t.id, { status: 'running' });
      entry.done = work(t, lane, before)
        .then((r) => say(`${t.id} ${r}`), (e) => { say(`${t.id} broke: ${e.message}`); stop(`An error in the loop at ${t.id}: ${e.message}`); })
        .finally(() => { if (active.get(t.id) === entry) active.delete(t.id); finished += 1; });
    }
  }
  if (!active.size) {
    if ((fullDay || pause) && waits && !quit) {
      say(fullDay ? "Today's budget is used up. The loop goes on tomorrow." : `${stopping} The loop tries again in ${config.limits.pause_minutes} minutes.`);
      while (!quit && (fullDay ? today() === fullDay : Date.now() < pause)) await sleep(config.limits.inbox_seconds * 1000);
      if (quit) break;
      if (!fullDay) dead = 2; // one more empty session is enough for the next pause
      stopping = ''; fullDay = ''; pause = 0;
      continue;
    }
    const left = args.includes('--forever') || plan.tasks.some((t) => statusOf(state, t.id) !== 'done');
    if (!waits || stopping || !left) break;
    await sleep(config.limits.inbox_seconds * 1000); // look at the inbox and the calendar again later
    continue;
  }
  await Promise.race([...active.values()].map((a) => a.done));
}
clearInterval(watch);
const s = summary(plan, state);
if (stopping) say(`Stopped. ${stopping}`);
else if (s.done === s.total) say('Every task is done.');
else if (once) say('One task is through, as you asked.');
else say(`Nothing more can start. ${s.waiting + s.blocked} task(s) wait for you in owner/INBOX.md${s.outside ? `, and ${s.outside} for somebody outside` : ''}.`);
say(`${s.done} of ${s.total} tasks done. $${s.usd.toFixed(2)} spent on agents.`);
process.exit(stopping.startsWith('An error') ? 1 : 0);
