#!/usr/bin/env node
// The money plan, month by month. Dates come from the plan itself, and every other number from business/assumptions.json.
//   node business/model.mjs            the three cases in short
//   node business/model.mjs --csv      every month, for a spreadsheet
import fs from 'node:fs';
import path from 'node:path';
import { loadPlan, loadState } from '../scripts/lib/plan.mjs';
import { addDays, forecast } from '../scripts/lib/forecast.mjs';
import { aMonth } from '../scripts/lib/routines.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
export const A = JSON.parse(fs.readFileSync(path.join(ROOT, 'business/assumptions.json'), 'utf8'));
const plan = loadPlan(ROOT), state = loadState(ROOT);
export const routines = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan/routines.json'), 'utf8')).routines;
const first = A.start.slice(0, 7);
const monthOf = (iso) => (+iso.slice(0, 4) - +first.slice(0, 4)) * 12 + +iso.slice(5, 7) - +first.slice(5, 7);
export const monthName = (m) => { const x = +first.slice(5, 7) - 1 + m; return `${+first.slice(0, 4) + Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}`; };

export function runCase(name, { stopAtGate = false, pace = A.cases[name].agents_win, monthly = A.monthly, daily = true } = {}) {
  const c = A.cases[name];
  const when = forecast(plan, state, { start: A.start, lanes: c.lanes, perDay: c.per_day, slowWait: c.slow_wait });
  const gate = monthOf(when.get('8.9').to), pilot = monthOf(when.get('8.5').from);
  const rows = Array.from({ length: A.months }, (_, m) => ({ month: monthName(m), customers: 0, users: 0, income: 0, 'agents that build': 0, 'agents that run the company': 0, 'hosting and tools': 0, people: 0, 'law and insurance': 0, certificates: 0, 'cost of serving users': 0 }));
  const put = (m, group, usd) => { if (m >= 0 && m < A.months && !(stopAtGate && m > gate)) rows[m][group] += usd; };

  // building: each task's changes, spread over the days it takes
  for (const t of plan.tasks) {
    const from = when.get(t.id).from, days = Math.max(1, Math.ceil((t.size / c.per_day / 5) * 7));
    for (let d = 0; d < days; d += 1) put(monthOf(addDays(from, d)), 'agents that build', (t.size / days) * A.per_change.value);
  }
  // running the company: each routine from the month after its task, and the work for each new customer
  if (daily) for (const r of routines) for (let m = monthOf(when.get(r.after).to) + (r.usd > 20 ? 1 : 0); m < A.months; m += 1) put(m, 'agents that run the company', aMonth([r]));
  for (const x of monthly) for (let m = x.from ? monthOf(when.get(x.from).from) : monthOf(when.get(x.after).to) + 1; m < A.months; m += 1) put(m, x.group, x.usd);
  for (const x of A.once) for (let m = monthOf(when.get(x.at).to), n = 0; m < A.months; m += 12, n += 1) { if (n && !x.yearly) break; put(m, x.group, n && typeof x.yearly === 'number' ? x.yearly : x.usd); }

  // income: one pilot fee, then the first customer after gate 1, two more after pilots two and three, then a steady flow
  put(pilot, 'income', A.income.pilot_fee_once.value);
  if (!stopAtGate) {
    const starts = [[gate + 1, 1], [monthOf(when.get('M.11').to) + 3, 2]];
    for (let m = gate + 1; m < A.months; m += 1) { const rate = (c.new_customers.filter(([after]) => m > gate + after).at(-1)?.[1] ?? 0) * pace; if (rate) starts.push([m, rate]); }
    if (daily) for (const [s, n] of starts) put(s - 1, 'agents that run the company', n * A.per_new_customer.value);
    for (let m = 0; m < A.months; m += 1) for (const [s, n] of starts) if (m >= s) {
      const users = Math.min(c.most_users, c.first_users + c.users_added_a_month * (m - s)) * n;
      rows[m].customers += n; rows[m].users += users;
      put(m, 'income', users * A.income.price_user_month.value);
      put(m, 'cost of serving users', users * (A.per_user_month.ai.value + A.per_user_month.hosting.value + A.income.price_user_month.value * A.share_of_income.support_and_other.value));
    }
  }
  let cash = 0;
  for (const r of rows) {
    r.cost = ['agents that build', 'agents that run the company', 'hosting and tools', 'people', 'law and insurance', 'certificates', 'cost of serving users'].reduce((s, k) => s + r[k], 0);
    cash += r.income - r.cost; r.cash = cash;
  }
  const low = rows.reduce((a, r, m) => (r.cash < rows[a].cash ? m : a), 0);
  const plus = rows.findIndex((r, m) => m > gate && r.income >= r.cost && rows.slice(m, m + 3).every((x) => x.income >= x.cost));
  return { name, rows, gate, when, low: { month: monthName(low), usd: rows[low].cash }, monthly_plus: plus < 0 ? null : monthName(plus), beforeGate: rows.slice(0, gate + 1).reduce((s, r) => s + r.cost, 0) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const usd = (x) => `${x < 0 ? '-' : ''}$${Math.round(Math.abs(x)).toLocaleString('en-US')}`;
  const cases = ['slow', 'plan', 'fast'].map((n) => runCase(n));
  if (process.argv.includes('--csv')) {
    const keys = Object.keys(cases[0].rows[0]);
    console.log(['case', ...keys].join(','));
    for (const c of cases) for (const r of c.rows) console.log([c.name, ...keys.map((k) => (typeof r[k] === 'number' ? Math.round(r[k] * 100) / 100 : r[k]))].join(','));
  } else {
    for (const c of cases) {
      const end = c.rows.at(-1);
      console.log(`${c.name.padEnd(5)} gate 1 in ${monthName(c.gate)}, spent by then ${usd(c.beforeGate)}. Lowest cash ${usd(c.low.usd)} in ${c.low.month}. Income covers cost from ${c.monthly_plus ?? 'after the last month'}. Last month: ${end.customers.toFixed(1)} customers, ${Math.round(end.users)} users, income ${usd(end.income)}, cost ${usd(end.cost)}, cash ${usd(end.cash)}.`);
    }
    const g = cases[1], sum = (k) => g.rows.slice(0, g.gate + 1).reduce((s, r) => s + r[k], 0);
    console.log(`\nPlan case, spent before gate 1: ${['agents that build', 'agents that run the company', 'hosting and tools', 'people', 'law and insurance', 'certificates', 'cost of serving users'].map((k) => `${k} ${usd(sum(k))}`).join(', ')}.`);
    if (state.cash_in_bank) { const burn = g.rows.slice(0, 3).reduce((s, r) => s + r.cost - r.income, 0) / 3; console.log(`Cash in the bank lasts about ${(state.cash_in_bank / burn).toFixed(1)} months.`); }
  }
}
