#!/usr/bin/env node
// node scripts/plan.mjs check | status | next [n] | show <id> | forecast [date] | inbox | you [date] | acts [n]
import { loadPlan, loadState, checkPlan, readJson, readyTasks, summary, statusOf, blockedBy, whoElse } from './lib/plan.mjs';
import { readInbox } from './lib/inbox.mjs';
import { forecast } from './lib/forecast.mjs';
import { readLog } from './lib/mandate.mjs';

const [cmd = 'status', arg] = process.argv.slice(2);
const plan = loadPlan(), state = loadState();
const team = readJson('plan/team.json'), names = new Map(team.agents.map((a) => [a.id, a.name]));
const line = (t) => `${t.id.padEnd(6)} ${t.title}  (${names.get(t.role)} agent, size ${t.size})`;
const yours = plan.tasks.flatMap((t) => (t.acts ?? []).filter((a) => a.by === 'you').map((a) => ({ t, a })));

if (cmd === 'check') {
  const bad = checkPlan(plan, new Set(names.keys()));
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const n = (w) => plan.tasks.filter((t) => whoElse(t) === w).length;
  console.log(`The plan is sound: ${plan.tasks.length} tasks in ${plan.stages.length} groups, and an agent does the work in each one. ${n('nobody')} need nobody else, ${n('outside')} also need somebody outside, and ${n('you')} also need you: ${yours.length} acts, about ${yours.reduce((s, x) => s + x.a.minutes, 0)} minutes in all.`);
} else if (cmd === 'next') {
  const r = readyTasks(plan, state, new Date().toISOString().slice(0, 10)).slice(0, +(arg ?? 5));
  console.log(r.length ? r.map(line).join('\n') : 'Nothing can start. Look at owner/INBOX.md.');
} else if (cmd === 'show') {
  const t = plan.by.get(arg);
  if (!t) { console.error(`There is no task ${arg}.`); process.exit(1); }
  console.log(`${line(t)}\nState: ${statusOf(state, t.id)}\nWaits for: ${t.needs.join(', ') || 'nothing'}\nHolds up: ${blockedBy(plan, t.id).size} tasks\nSteps:\n${t.do.map((d) => `  - ${d}`).join('\n')}\nDone when: ${t.check}${(t.acts ?? []).map((a, i) => `\nAct ${i + 1}, ${a.by === 'mandate' ? 'by the mandate' : a.by}: ${a.what}`).join('')}`);
} else if (cmd === 'forecast') {
  const start = arg ?? new Date().toISOString().slice(0, 10);
  for (const [name, o] of [['Slow', { lanes: 2, perDay: 1.5, slowWait: 1.5 }], ['Plan', { lanes: 2, perDay: 3 }], ['Fast', { lanes: 4, perDay: 3 }]]) {
    const f = forecast(plan, state, { start, ...o });
    const d = (id) => f.get(id).to;
    console.log(`${name.padEnd(5)} pilot product ready ${d('7.15')}   gate 1 ${d('8.9')}   full CRM built ${d('15.12')}   gate 2 ${d('16.5')}`);
  }
} else if (cmd === 'inbox') {
  const items = readInbox('.');
  console.log(items.length ? items.map((x) => x.block).join('\n\n') : 'Nothing waits for you.');
} else if (cmd === 'you') {
  const f = forecast(plan, state, { start: arg ?? new Date().toISOString().slice(0, 10) });
  const open = yours.filter(({ t }) => statusOf(state, t.id) !== 'done').map((x) => ({ ...x, day: f.get(x.t.id).to })).sort((x, y) => x.day.localeCompare(y.day));
  console.log(open.map(({ t, a, day }) => `${day}  ${String(a.minutes).padStart(3)} min  ${t.id.padEnd(5)} ${a.what}`).join('\n') || 'Nothing is left for you.');
} else if (cmd === 'acts') {
  const log = readLog('.').slice(-(arg ?? 20));
  console.log(log.map((x) => `${x.day}  ${x.ok ? 'done   ' : 'refused'}  ${x.act.task.padEnd(6)} ${x.act.what}  (${x.ok ? x.rule : x.why})`).join('\n') || 'No act outside the project yet.');
} else if (cmd === 'status') {
  const s = summary(plan, state);
  console.log(`${s.done} of ${s.total} tasks done (${Math.round((100 * s.doneSize) / s.size)}% of the work). ${s.running} running, ${s.waiting} waiting for you, ${s.outside} for somebody outside, ${s.blocked} stuck. $${s.usd.toFixed(2)} spent on agents.`);
} else { console.error('Unknown command. Use check, status, next, show, forecast, inbox, you or acts.'); process.exit(1); }
