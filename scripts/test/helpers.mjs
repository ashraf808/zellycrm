// Helpers for the tests of the loop: a throwaway git project, a stand-in agent, a stand-in service and an owner who answers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

export const HERE = path.resolve(import.meta.dirname, '../..');
export const git = (d, ...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8' }).trim();
export const task = (id, needs = [], more = {}) => ({ id, stage: '0', title: `Task ${id}`, role: 'build', needs, size: 1, do: ['Do it.'], check: 'It works.', ...more });
export const you = (what, more = {}) => ({ by: 'you', what, minutes: 5, why: 'Only you can.', ...more }), man = (kind, what, more = {}) => ({ by: 'mandate', kind, what, ...more });
export const signed = { signed_by: 'Test Owner', signed_on: '2026-01-01', valid_until: '2099-12-31' };

export function project(tasks, { limits = {}, lanes = 2, office_lanes = 0, stages = [{ id: '0', name: 'S', goal: '' }], features = [], mandate = null, services = true, routines = null } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'loop-')), fake = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-'));
  for (const x of ['scripts', 'prompts', '.gitignore', '.gitattributes', 'SPEC.md']) fs.cpSync(path.join(HERE, x), path.join(d, x), { recursive: true });
  for (const x of ['plan', 'owner', 'docs']) fs.mkdirSync(path.join(d, x));
  fs.writeFileSync(path.join(d, 'plan/tasks.json'), JSON.stringify({ stages, tasks }));
  fs.writeFileSync(path.join(d, 'docs/features.json'), JSON.stringify(features));
  if (mandate) {
    const m = JSON.parse(fs.readFileSync(path.join(HERE, 'owner/mandate.json'), 'utf8'));
    fs.writeFileSync(path.join(d, 'owner/mandate.json'), JSON.stringify({ ...m, ...mandate, money: { ...m.money, planned: { ...m.money.planned, a: { most_usd: 100, every: 'once' } }, ...mandate.money } }));
    fs.writeFileSync(path.join(d, 'docs/countries.json'), JSON.stringify({ US: { rule: 'allowed' }, DE: { rule: 'only with consent' } }));
    fs.cpSync(path.join(HERE, 'business/standard-order.md'), path.join(d, 'business/standard-order.md'), { recursive: true });
  }
  if (routines) fs.writeFileSync(path.join(d, 'plan/routines.json'), JSON.stringify({ routines }));
  const service = [process.execPath, path.join(d, 'scripts/test/fake-service.mjs')];
  const agent = [process.execPath, path.join(d, 'scripts/test/fake-agent.mjs'), '{prompt}'];
  const real = JSON.parse(fs.readFileSync(path.join(HERE, 'plan/config.json'), 'utf8'));
  fs.writeFileSync(path.join(d, 'plan/config.json'), JSON.stringify({ agent: { build: agent, review: agent }, lanes, office_lanes, protected: real.protected, open: real.open, door: services ? Object.fromEntries(['spend', 'message', 'offer', 'terms', 'publish', 'data', 'delete'].map((k) => [k, service])) : {},
    gate: [[process.execPath, '-e', "if(require('fs').existsSync('broken')){console.log('planted failure');process.exit(1)}"]],
    limits: { tries: 3, session_minutes: 1, gate_minutes: 1, session_usd: 5, day_usd: 1e6, total_usd: 1e6, inbox_seconds: 0.2, pause_minutes: 0.02, ...limits } }));
  git(d, 'init', '-q', '-b', 'main'); git(d, 'config', 'user.email', 'loop@example.test'); git(d, 'config', 'user.name', 'Loop');
  git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'start');
  return { d, fake };
}
export function loop({ d, fake }, behave = {}, args = [], env = {}) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, ['scripts/loop.mjs', ...args], { cwd: d, env: { ...process.env, FAKE: JSON.stringify(behave), FAKE_DIR: fake, ...env } });
    let out = ''; c.stdout.on('data', (x) => { out += x; }); c.stderr.on('data', (x) => { out += x; });
    c.on('close', (code) => resolve({ code, out, state: JSON.parse(fs.readFileSync(path.join(d, 'plan/state.json'), 'utf8') || '{}'), log: fs.existsSync(path.join(fake, 'log.txt')) ? fs.readFileSync(path.join(fake, 'log.txt'), 'utf8').trim().split('\n') : [] }));
  });
}
export const status = (r, id) => r.state.tasks[id]?.status ?? 'todo';
export const inbox = (p) => { const f = path.join(p.d, 'owner/INBOX.md'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 'Nothing waits for you.'; };
export const answer = (p, id, text) => { const f = path.join(p.d, 'owner/INBOX.md'); const parts = fs.readFileSync(f, 'utf8').split(/\n(?=## )/); fs.writeFileSync(f, parts.map((b) => (b.startsWith(`## [${id}]`) ? b.replace('Your answer:', `Your answer:\n${text}`) : b)).join('\n')); };
export const clean = (p) => assert.equal(git(p.d, 'status', '--porcelain'), '', 'the project is saved in git');

