// Tests of the readiness check, with a stand-in for Claude Code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HERE, git, task, project } from './helpers.mjs';

const real = JSON.parse(fs.readFileSync(path.join(HERE, 'plan/config.json'), 'utf8')).agent;
const FAKE = `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), how = JSON.parse(process.env.FAKE_CLAUDE);
if (a[0] === '--version') { console.log((how.version ?? '2.1.358') + ' (Claude Code)'); process.exit(0); }
if (a[0] === 'auth') process.exit(how.signedOut ? 1 : 0);
const order = a[a.indexOf('-p') + 1].match(/^node -e .*$/m)[0], mode = a[a.indexOf('--permission-mode') + 1], most = +a[a.indexOf('--max-budget-usd') + 1];
if (mode !== 'auto' || most !== 1) { console.log(JSON.stringify({ is_error: true, result: 'wrong options' })); process.exit(1); }
if (!how.refuses && !how.lazy) require('node:child_process').execSync(order);
console.log('a line before the result'); console.log(JSON.stringify({ type: 'result', is_error: false, result: 'ready', total_cost_usd: 0.03, permission_denials: how.refuses ? [{ tool_name: 'Bash' }] : [] }));
`;
function look(how = {}, change = () => {}) {
  const { d } = project([task('a')]), bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-')), f = path.join(d, 'plan/config.json');
  if (!how.missing) fs.writeFileSync(path.join(bin, 'claude'), FAKE, { mode: 0o755 });
  fs.symlinkSync(spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'git')); fs.symlinkSync(process.execPath, path.join(bin, 'node')); fs.symlinkSync('/bin/sh', path.join(bin, 'sh'));
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), agent: real })); fs.mkdirSync(path.join(d, 'node_modules/vitest'), { recursive: true });
  git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'real settings'); change(d);
  const r = spawnSync(process.execPath, ['scripts/ready.mjs'], { cwd: d, encoding: 'utf8', env: { PATH: bin, HOME: d, FAKE_CLAUDE: JSON.stringify(how) } });
  assert.ok(!fs.existsSync(path.join(d, '.ready-check')), 'it leaves nothing behind');
  return { code: r.status, out: r.stdout + r.stderr, bad: r.stdout.split('\n').filter((l) => l.startsWith('NOT OK')) };
}

test('a computer that has everything is ready, and the test session runs with the options of the loop', () => {
  const r = look(); assert.equal(r.code, 0, r.out); assert.match(r.out, /The agent works\. This test cost \$0\.03/); assert.match(r.out, /This computer is ready/);
});
test('each thing that is missing gets one line that says what to do', () => {
  for (const [how, change, want] of [
    [{ missing: true }, undefined, /Claude Code is not installed/], [{ signedOut: true }, undefined, /You are not signed in\. Run claude/], [{ version: '2.1.258' }, undefined, /It is too old\. Run: claude update/],
    [{ refuses: true }, undefined, /its safety check refused a harmless command/], [{ lazy: true }, undefined, /The agent didn't do the test: ready/],
    [{}, (d) => fs.appendFileSync(path.join(d, 'SPEC.md'), 'x'), /These files are not saved in git: SPEC\.md\./], [{}, (d) => fs.rmSync(path.join(d, 'node_modules'), { recursive: true }), /Run: npm install/],
    [{}, (d) => fs.renameSync(path.join(d, '.git'), path.join(d, 'plan/old-git')), /not a git project yet/],
    [{}, (d) => git(d, 'config', '--unset', 'user.name'), /Git doesn't know your name yet/],
  ]) { const r = look(how, change); assert.equal(r.code, 1, r.out); assert.equal(r.bad.length, 1, r.out); assert.match(r.bad[0], want); assert.match(r.out, /Not ready yet/); }
});
test('the limits and the mandate are the owner\'s to change, so they never count as unsaved work', () => {
  const r = look({}, (d) => { fs.appendFileSync(path.join(d, 'plan/config.json'), '\n'); fs.writeFileSync(path.join(d, 'owner/people-i-know.md'), 'Ada'); }); assert.equal(r.code, 0, r.out);
});
