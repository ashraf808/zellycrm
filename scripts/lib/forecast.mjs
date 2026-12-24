// Turns the plan into dates: agents work on weekdays, waiting runs in calendar weeks. The office lane does company, sales, law and money.
import { byOrder, isOffice, statusOf } from './plan.mjs';

const DAY = 86400000;
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

export function forecast(plan, state = { tasks: {} }, { start, lanes = 2, office = 1, perDay = 3, slowWait = 1 } = {}) {
  const order = byOrder(plan, perDay);
  const weekday = (d) => { const w = new Date(Date.parse(start + 'T00:00:00Z') + d * DAY).getUTCDay(); return w > 0 && w < 6; };
  const fin = new Map(), began = new Map(), active = new Map();
  const todo = new Set(plan.tasks.map((t) => t.id));
  let waiting = [];
  for (const t of plan.tasks) if (statusOf(state, t.id) === 'done') { fin.set(t.id, 0); began.set(t.id, 0); todo.delete(t.id); }
  const wait = (t) => (t.wait_weeks ?? 0) * 7 * slowWait;
  for (let day = 0; todo.size || active.size || waiting.length; day += 1) {
    if (day > 6000) throw new Error(`stuck at ${[...todo].slice(0, 10)}`);
    waiting = waiting.filter((w) => { if (w.at <= day) { fin.set(w.id, w.at); return false; } return true; });
    if (!weekday(day)) continue;
    for (let lane = 0; lane < lanes + office; lane += 1) {
      const mine = (t) => !office || isOffice(t) === lane >= lanes;
      let left = perDay;
      while (left > 1e-9) {
        let id = [...active].find(([, a]) => a.lane === lane)?.[0];
        if (!id) {
          const next = plan.tasks.filter((t) => todo.has(t.id) && mine(t) && t.needs.every((n) => fin.has(n) && fin.get(n) <= day)).sort(order)[0];
          if (!next) break;
          todo.delete(next.id); began.set(next.id, day);
          if (next.size === 0) { waiting.push({ at: day + Math.max(1, wait(next)), id: next.id }); continue; }
          active.set(next.id, { left: next.size, lane }); id = next.id;
        }
        const a = active.get(id), use = Math.min(left, a.left);
        a.left -= use; left -= use;
        if (a.left <= 1e-9) { active.delete(id); waiting.push({ at: day + 1 + wait(plan.by.get(id)), id }); }
      }
    }
  }
  return new Map(plan.tasks.map((t) => [t.id, { from: addDays(start, began.get(t.id)), to: addDays(start, Math.max(began.get(t.id), Math.ceil(fin.get(t.id)) - 1)) }]));
}
