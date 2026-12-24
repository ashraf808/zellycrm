// The one door for acts outside this project. Agents prepare acts, and only this code carries them out.
// It checks each act against the mandate, calls the service that task 0.11 connected, and writes down what happened.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { allows, readLog, readMandate, THROUGH_DOOR } from './mandate.mjs';

const key = (act) => JSON.stringify(Object.keys(act).sort().map((k) => [k, act[k]]));
const doneBefore = (log, act) => act.kind !== 'decide' && log.find((x) => x.ok && key(x.act) === key(act));

function call(cmd, cwd, act, ms = 120000) {
  return new Promise((resolve) => {
    let out = '', err = '';
    const p = spawn(cmd[0], cmd.slice(1), { cwd, stdio: ['pipe', 'pipe', 'pipe'] }), timer = setTimeout(() => p.kill('SIGKILL'), ms);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('error', (e) => { err += e.message; }); p.stdin.on('error', () => {});
    p.on('close', (code) => {
      clearTimeout(timer);
      let a = {}; try { a = JSON.parse(out.trim().split('\n').at(-1)); } catch { /* no answer */ }
      const ok = code === 0 && a.ok === true;
      resolve({ ok, ref: a.ref ?? '', why: ok ? '' : a.why ?? `The service gave no clear answer: ${(err || out).trim().slice(0, 200) || 'it said nothing'}` });
    });
    p.stdin.end(JSON.stringify(act));
  });
}

/** Looks at the whole list first. Nothing starts when one act lies outside, so no list is carried out by half. */
export function check(root, task, acts, today) {
  const rules = readMandate(root), log = readLog(root), tried = [];
  for (const a of acts) {
    const act = { ...a, task };
    if (doneBefore(log, act)) continue;
    const r = allows(act, rules, [...log, ...tried], today, root);
    if (!r.ok) return { ok: false, act, why: r.why };
    tried.push({ ok: true, day: today, act }); // the next act has to count this one, too
  }
  return { ok: true };
}

/** `by` says whose yes it is: the mandate, or the owner for this one list. */
export async function carryOut(root, services, task, acts, today, by = 'the mandate') {
  const out = [];
  for (const a of acts) {
    const act = { ...a, task }, log = readLog(root), before = doneBefore(log, act);
    if (before) { out.push({ act, ok: true, ref: before.ref, note: 'was done before' }); continue; } // a second try never does it twice
    const r = by === 'the mandate' ? allows(act, readMandate(root), log, today, root) : { ok: true, rule: 'your yes' };
    let s = { ok: r.ok, ref: '', why: r.why ?? '' };
    if (r.ok && by !== 'the owner, by hand' && THROUGH_DOOR.includes(act.kind)) {
      const cmd = services?.[act.kind];
      s = cmd ? await call(cmd, root, act) : { ok: false, ref: '', why: `No service is connected for this kind of act yet (${act.kind}). Task 0.11 connects them.` };
    }
    fs.mkdirSync(path.join(root, 'owner'), { recursive: true });
    fs.appendFileSync(path.join(root, 'owner/acts.jsonl'), JSON.stringify({ day: today, at: new Date().toISOString(), by, rule: r.rule ?? '', ...s, act }) + '\n');
    out.push({ act, ...s });
    if (!s.ok) break;
  }
  return out;
}
