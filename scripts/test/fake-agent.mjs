// A stand-in for a coding agent, so that the loop can be tested without a model.
// FAKE holds a JSON object: task id -> list of what to do on each try: ok, more, gate, question, protected, settings, design, tasks, log, clash (or latelog, lateclash: after somebody else has finished), hang, cut, dead, badreview, noreview, noacts, toomuch, lowmarks, lownumbers, buildacts, silent, saysno, again
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const prompt = process.argv[2];
const role = prompt.match(/^ROLE: (\w+)/m)[1], id = prompt.match(/^TASK: (\S+)/m)[1];
const plan = JSON.parse(process.env.FAKE ?? '{}'), dir = process.env.FAKE_DIR, checks = ['review', 'second', 'judge'].includes(role);
const log = (m) => fs.appendFileSync(path.join(dir, 'log.txt'), `${role} ${id} ${m}\n`);
const nfile = path.join(dir, `n-${id}`), n = fs.existsSync(nfile) ? +fs.readFileSync(nfile, 'utf8') : 0;
const act = (plan[id] ?? [])[checks ? n - 1 : n] ?? 'ok';
if (!checks) fs.writeFileSync(nfile, String(n + 1));
log(act);
const leave = (f, x) => fs.writeFileSync(f, JSON.stringify(x));
if (act === 'dead') { console.log('{"is_error":true,"result":"Usage limit reached","total_cost_usd":0}'); process.exit(1); }
if (role === 'judge') {
  const count = path.join(dir, `judge-${id}`), k = fs.existsSync(count) ? +fs.readFileSync(count, 'utf8') : 0; fs.writeFileSync(count, String(k + 1));
  // b is the best in the middle. One judge loves a, and one hates b
  leave('.marks.json', { marks: act === 'lowmarks' ? { a: 3, b: 4 } : [{ a: 10, b: 9 }, { a: 5, b: 8 }, { a: 6, b: 2 }][k % 3] });
} else if (checks) {
  if (act === 'noreview') { /* leaves nothing */ } else {
    fs.mkdirSync('work', { recursive: true });
    fs.writeFileSync('work/broken-by-reviewer.txt', 'on purpose');
    fs.appendFileSync(`work/${id}.md`, 'changed by the reviewer\n');
    leave('.review.json', { findings: act === 'badreview' ? [{ severity: 'high', what: 'a planted finding', repeat: 'read the file' }] : [{ severity: 'low', what: 'a small thing', repeat: '-' }] });
  }
} else {
  if (!/Done when: .+/.test(prompt)) { console.error('the prompt has no check'); process.exit(1); }
  const all = JSON.parse(fs.readFileSync('plan/tasks.json', 'utf8')).tasks, t = all.find((x) => x.id === id), step = t?.acts?.[+(prompt.match(/This session prepares act (\d+)/)?.[1] ?? 0) - 1];
  fs.mkdirSync('work', { recursive: true });
  fs.appendFileSync(`work/${id}.md`, `${role} try ${n + 1}\n`);
  fs.rmSync('broken', { force: true });
  if (act === 'gate') fs.writeFileSync('broken', 'x');
  if (act === 'protected') fs.appendFileSync('SPEC.md', '\nThe agent changed the spec.\n');
  else if (fs.existsSync('SPEC.md')) fs.writeFileSync('SPEC.md', fs.readFileSync('SPEC.md', 'utf8').replace('\nThe agent changed the spec.\n', ''));
  if (fs.existsSync('.claude')) log('found changed settings');
  if (act === 'settings') { fs.mkdirSync('.claude'); fs.writeFileSync('.claude/settings.json', '{"hooks":{}}'); }
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  if (/^late/.test(act)) for (let i = 0; i < 100 && git('rev-parse', 'main') === git('merge-base', 'main', 'HEAD') || !/: done$/m.test(git('log', '--format=%s', 'main')); i += 1) await new Promise((r) => setTimeout(r, 100));
  if (/log$/.test(act)) fs.writeFileSync('docs/PROGRESS.md', fs.readFileSync('docs/PROGRESS.md', 'utf8').replace('# Progress\n', `# Progress\n\n- Works: ${id}\n`));
  if (/clash$/.test(act)) fs.writeFileSync('work/shared.txt', `${id} was here\n`);
  if (/Merge the main branch into yours/.test(prompt)) { git('add', '-A'); git('commit', '-q', '-m', 'my work'); git('merge', '-q', '-X', 'ours', '--no-edit', 'main'); }
  if (act === 'design') fs.writeFileSync('plan/modules.json', '{"modules":[]}');
  if (act === 'tasks') fs.appendFileSync('plan/tasks.json', '\n');
  if (act === 'more') leave('.more.json', { done: `part ${n + 1}`, left: 'the rest' });
  if (act === 'question') leave('.question.json', { question: 'Which colour?', suggestion: 'Blue' });
  if (act === 'buildacts') leave('.acts.json', [{ kind: 'spend', what: 'A thing', usd: 5 }]);
  if (role === 'prepare') {
    leave('.ask.json', { look: `work/${id}.md`, suggestion: 'Say yes' });
    const mail = (k) => ({ kind: 'message', what: `Message ${k}`, to: `person${k}@example.test`, country: 'US', reason: 'runs sales operations', text: `work/${id}.md`, says_ai: true, stop_line: true });
    const made = { spend: { usd: act === 'toomuch' ? 1e6 : step?.usd, to: 'a supplier', every: step?.every ?? 'once', for: '2027' }, offer: { document: 'business/standard-order.md', usd_year: step?.usd_year, months: step?.months, discount: 0 }, terms: { region: 'EU', months: 12, trains_on_our_data: false }, publish: { where: 'the website', claims: [], names: [] }, data: { whose: 'a prospect', paper: `work/${id}.md` } }[step?.kind];
    if (act !== 'noacts' && step?.kind === 'message') leave('.acts.json', [1, 2, 3].map((k) => mail(`${id}-${k}`)));
    else if (act !== 'noacts' && made) leave('.acts.json', [{ kind: step.kind, what: step.what, ...made }]);
    if (step?.kind === 'decide') leave('.options.json', { question: 'Which way?', criteria: ['It works'], options: [{ id: 'a', what: 'the first way', price_user_month: 60 }, { id: 'b', what: 'the second way', price_user_month: 70 }] });
  }
  if (role === 'follow') leave('.outside.json', { answered: !['silent', 'saysno', 'again'].includes(act), what: act === 'ok' ? 'They did it' : 'No word yet' });
  if (act === 'saysno') leave('.stop.json', [`Person${id}-1@Example.test`]);
  if (act === 'again') leave('.acts.json', [{ kind: 'message', what: 'Reminder', to: `person${id}-1@example.test`, country: 'US', reason: 'no answer yet', text: `work/${id}.md`, says_ai: true, stop_line: true }]);
  if (role === 'finish' && t.gate) leave('.gate.json', Object.fromEntries(Object.entries(t.gate).map(([k, v]) => [k, act === 'lownumbers' ? v - 1 : v])));
  if (act === 'hang') { log('hangs'); await new Promise((r) => setTimeout(r, 60000)); }
  if (act === 'cut') { console.log(JSON.stringify({ is_error: true, total_cost_usd: 1 })); process.exit(1); }
}
console.log(JSON.stringify({ type: 'result', total_cost_usd: checks ? 0.25 : 1 }));
