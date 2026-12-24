// Reads the plan and its state, and decides what can start next. No outside packages.
import fs from 'node:fs';
import path from 'node:path';
import { KINDS, THROUGH_DOOR } from './mandate.mjs';

export const readJson = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback);

export function loadPlan(root = '.') {
  const plan = readJson(path.join(root, 'plan/tasks.json'));
  plan.by = new Map(plan.tasks.map((t) => [t.id, t]));
  plan.kids = new Map(plan.tasks.map((t) => [t.id, []]));
  for (const t of plan.tasks) for (const n of t.needs) plan.kids.get(n)?.push(t.id);
  return plan;
}

export const loadState = (root = '.') => readJson(path.join(root, 'plan/state.json'), { tasks: {}, spent: [] });
export function writeState(root, state) {
  fs.writeFileSync(path.join(root, 'plan/state.json'), JSON.stringify(state, null, 1) + '\n');
}
export const statusOf = (state, id) => state.tasks[id]?.status ?? 'todo';

/** An agent does the work in every task. This says who else has to act: nobody, you, or somebody outside. */
export const whoElse = (t) => { const by = (t.acts ?? []).map((a) => a.by).filter((b) => b !== 'mandate'); return by.includes('you') ? 'you' : by.length ? 'outside' : 'nobody'; };
/** Agents for the office work: company, sales, law and money. They have a lane of their own, so they never wait for the builders. */
export const OFFICE = ['lead', 'research', 'marketing', 'sales', 'customer', 'law', 'money'];
export const isOffice = (t) => OFFICE.includes(t.role);

/** Every mistake that would stop or mislead the loop. An empty list means the plan is sound. */
export function checkPlan(plan, team = null) {
  const bad = [];
  const seen = new Set();
  const stages = new Set(plan.stages.map((s) => s.id));
  for (const t of plan.tasks) {
    if (seen.has(t.id)) bad.push(`${t.id}: the number is used twice`);
    seen.add(t.id);
    if (!stages.has(t.stage)) bad.push(`${t.id}: unknown stage ${t.stage}`);
    if (team && !team.has(t.role)) bad.push(`${t.id}: no such agent in plan/team.json: ${t.role}`);
    for (const a of t.acts ?? []) {
      if (!a.by || !a.what) bad.push(`${t.id}: an act says neither who nor what`);
      if (a.by === 'you' && !(a.minutes > 0 && a.why)) bad.push(`${t.id}: an act by you needs the minutes and the reason why no agent can do it`);
      if (a.by === 'mandate' && !KINDS.includes(a.kind)) bad.push(`${t.id}: unknown kind of act ${a.kind}`);
    }
    if (!t.check) bad.push(`${t.id}: no check`);
    if (!t.do?.length) bad.push(`${t.id}: no steps`);
    for (const n of t.needs) if (!plan.by.has(n)) bad.push(`${t.id}: waits for ${n}, which does not exist`);
  }
  const mark = new Map();
  const visit = (id, trail) => {
    if (mark.get(id) === 2) return;
    if (mark.get(id) === 1) { bad.push(`loop: ${[...trail, id].join(' > ')}`); return; }
    mark.set(id, 1);
    for (const n of plan.by.get(id)?.needs ?? []) visit(n, [...trail, id]);
    mark.set(id, 2);
  };
  for (const t of plan.tasks) visit(t.id, []);
  if (bad.length) return bad;
  // nothing leaves the project before the door is built
  if (plan.by.has('0.11')) for (const t of plan.tasks) if (t.acts?.some((a) => a.by === 'mandate' && THROUGH_DOOR.includes(a.kind)) && !ancestors(plan, t.id).has('0.11')) bad.push(`${t.id} acts outside the project before task 0.11 has built the door`);
  // the task that closes a stage must come after every task of that stage that can't wait
  for (const s of plan.stages) {
    const own = plan.tasks.filter((t) => t.stage === s.id && !t.can_wait);
    const close = own.find((t) => t.title.startsWith('Close stage'));
    if (!close) continue;
    const before = ancestors(plan, close.id);
    for (const t of own) if (t !== close && !before.has(t.id)) bad.push(`${close.id} closes stage ${s.id} without waiting for ${t.id}`);
  }
  return bad;
}

export function ancestors(plan, id, set = new Set()) {
  for (const n of plan.by.get(id).needs) if (!set.has(n)) { set.add(n); ancestors(plan, n, set); }
  return set;
}

/** Days of work and waiting that still hang on a task. The longest tail goes first. */
export function tails(plan, perDay = 3) {
  const memo = new Map();
  const own = (t) => (t.size / perDay / 5) * 7 + (t.wait_weeks ?? 0) * 7;
  const tail = (id) => {
    if (!memo.has(id)) memo.set(id, own(plan.by.get(id)) + Math.max(0, ...plan.kids.get(id).map(tail)));
    return memo.get(id);
  };
  for (const t of plan.tasks) tail(t.id);
  return memo;
}

/** Company, sales and certificates first, because they are small and then wait for others. Then the product, stage by stage. A task of stage G carries its own place in `order`. */
export const rank = (t) => t.order ?? (/^\d+$/.test(t.stage) ? +t.stage : -1);

export function byOrder(plan, perDay) {
  const tail = tails(plan, perDay);
  return (a, b) => Number(!!a.can_wait) - Number(!!b.can_wait) || rank(a) - rank(b) || tail.get(b.id) - tail.get(a.id) || (a.id < b.id ? -1 : 1);
}

/** Tasks that a session can work on now. A task that waits for somebody outside comes back on the day of its next look. */
export function readyTasks(plan, state, today = '9999') {
  const hold = state.hold; // buyers said no: only the office goes on
  return plan.tasks
    .filter((t) => (['todo', 'answered'].includes(statusOf(state, t.id)) || (statusOf(state, t.id) === 'outside' && state.tasks[t.id].next <= today)) && t.needs.every((n) => statusOf(state, n) === 'done') && !(hold && !isOffice(t)))
    .sort(byOrder(plan));
}

/** How many tasks can't start before this one is done. */
export function blockedBy(plan, id, set = new Set()) {
  for (const k of plan.kids.get(id)) if (!set.has(k)) { set.add(k); blockedBy(plan, k, set); }
  return set;
}

export function summary(plan, state) {
  const n = { done: 0, waiting: 0, outside: 0, blocked: 0, running: 0, todo: 0 };
  let size = 0, doneSize = 0;
  for (const t of plan.tasks) {
    const s = statusOf(state, t.id);
    n[s === 'answered' ? 'todo' : s] += 1;
    size += t.size;
    if (s === 'done') doneSize += t.size;
  }
  const usd = state.spent.reduce((a, x) => a + x.usd, 0);
  return { ...n, total: plan.tasks.length, size, doneSize, usd };
}
