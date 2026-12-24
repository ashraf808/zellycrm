#!/usr/bin/env node
// Is this computer ready for the agents? It looks at everything that the loop needs, and ends with one tiny session that costs a few cents.
//   node scripts/ready.mjs
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readJson } from './lib/plan.mjs';

const build = readJson('plan/config.json').agent.build, tool = build[0], isClaude = /(^|\/)claude$/.test(tool);
const run = (cmd, ...a) => { const r = spawnSync(cmd, a, { encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'] }); return { ok: r.status === 0, raw: r.stdout ?? '', out: `${r.stdout ?? ''}`.trim(), all: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }; };
const newer = (have, need) => { const [a, b] = [have, need].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i += 1) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0); return true; };
let good = true;
const say = (ok, yes, no) => { good &&= ok; console.log(`${ok ? 'ok    ' : 'NOT OK'}  ${ok ? yes : no}`); return ok; };

say(newer(process.versions.node, '22.18.0'), `Node.js ${process.versions.node}`, `Node.js ${process.versions.node} is too old. Install the newest LTS version from nodejs.org`);
say(fs.existsSync('node_modules/vitest'), 'The packages are installed', 'The packages are missing. Run: npm install');
if (say(run('git', '--version').ok, 'Git is installed', 'Git is missing. On a Mac, run: xcode-select --install')) {
  if (say(run('git', 'rev-parse', 'HEAD').ok, 'This folder is a git project', 'This folder is not a git project yet. Do step 2 of owner/FIRST-DAY.md')) {
    const left = run('git', 'status', '--porcelain').raw.split('\n').map((l) => l.slice(3)).filter((f) => f && !f.startsWith('owner/') && f !== 'plan/config.json');
    say(!left.length, 'Every change is saved in git', `These files are not saved in git: ${left.slice(0, 5).join(', ')}. Run: git add -A && git commit -m "Save"`);
    say(['user.name', 'user.email'].every((k) => run('git', 'config', k).out), 'Git knows your name and email', 'Git doesn\'t know your name yet. Do step 2 of owner/FIRST-DAY.md');
  }
}
const version = run(tool, '--version'), number = version.out.match(/\d+\.\d+\.\d+/)?.[0];
if (say(version.ok, `${isClaude ? 'Claude Code' : tool} ${number ?? 'is installed'}`, `${isClaude ? 'Claude Code' : tool} is not installed, or this window was open before you installed it. Open a new Terminal window and try again`)) {
  if (isClaude) {
    say(newer(number ?? '0', '2.1.259'), 'It is new enough', 'It is too old. Run: claude update');
    say(run(tool, 'auth', 'status').ok, 'You are signed in', 'You are not signed in. Run claude, sign in, and end it with /exit');
  }
  if (good) {
    // the same command as in the loop, with one harmless order that the safety check of Claude Code has to allow
    const file = '.ready-check', order = `node -e "require('fs').writeFileSync('${file}', 'ok')"`;
    fs.rmSync(file, { force: true });
    console.log('        One tiny session runs now. It takes up to a minute.');
    const prompt = `This is a test of the computer. Run exactly this one command with Bash, and change nothing else:\n\n${order}\n\nThen answer with one word: ready`;
    const s = run(tool, ...build.slice(1).map((x) => x.replaceAll('{limit}', '1').replaceAll('{prompt}', () => prompt)));
    let r = {}; try { r = JSON.parse(s.out.split('\n').findLast((l) => l.startsWith('{'))); } catch { /* another tool, or no answer */ }
    const did = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === 'ok', why = r.permission_denials?.length ? `its safety check refused a harmless command. ${r.errors?.join(' ') ?? ''}` : r.result || r.errors?.join(' ') || s.all.slice(-300);
    fs.rmSync(file, { force: true });
    say(did && !r.is_error, `The agent works${r.total_cost_usd ? `. This test cost $${r.total_cost_usd.toFixed(2)}, or a little of your plan` : ''}`, `The agent didn't do the test: ${why.trim()}\n        Paste these lines into a chat with Claude to get help.`);
  }
}
console.log(good ? '\nThis computer is ready. Next: owner/FIRST-DAY.md, step 3.' : '\nNot ready yet. Fix the first line with NOT OK, and run this again.');
process.exitCode = good ? 0 : 1;
