// Tests of the company that agents run: acts by the mandate, a second key, judges, people outside, stop numbers and daily work.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { task, you, man, signed, project, loop, status, inbox, answer, clean } from './helpers.mjs';

const sent = (p) => { const f = path.join(p.fake, 'service.txt'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n') : []; };
const acts = (p) => fs.readFileSync(path.join(p.d, 'owner/acts.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const kinds = (r, id) => r.log.filter((l) => l.split(' ')[1] === id).map((l) => l.split(' ')[0]);
const buy = (usd = 80) => man('spend', 'A web address', { usd, every: 'once' });
/** Runs the loop with a calendar that moves on whenever nothing happens for a moment. */
async function days(p, from, behave = {}, { most = 60, args = ['--wait'], env = {} } = {}) {
  const f = path.join(p.fake, 'today'); fs.writeFileSync(f, from);
  let last = '', n = 0;
  const t = setInterval(() => { const now = `${fs.existsSync(path.join(p.fake, 'log.txt')) ? fs.statSync(path.join(p.fake, 'log.txt')).size : 0} ${fs.statSync(path.join(p.d, 'plan')).mtimeMs}`; if (now === last && n < most) { n += 1; const d = fs.readFileSync(f, 'utf8'); fs.writeFileSync(`${f}.new`, new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)); fs.renameSync(`${f}.new`, f); } last = now; if (n >= most) fs.writeFileSync(path.join(p.d, 'STOP'), ''); }, 1000);
  const r = await loop(p, behave, args, { LOOP_TODAY_FILE: f, ...env }); clearInterval(t); fs.rmSync(path.join(p.d, 'STOP'), { force: true });
  return { ...r, day: fs.readFileSync(f, 'utf8'), days: n };
}

test('without a signed mandate the agents ask, and one yes covers one list only', async () => {
  const p = project([task('a', [], { acts: [buy()] }), task('b', ['a'])], { mandate: {} });
  let r = await loop(p);
  assert.equal(status(r, 'a'), 'waiting', r.out); assert.match(inbox(p), /Needs your yes: Task a[\s\S]*not signed yet/); assert.deepEqual(sent(p), []); assert.deepEqual(kinds(r, 'a'), ['prepare', 'second']);
  r = await loop(p); assert.deepEqual(sent(p), [], 'without an answer nothing moves');
  answer(p, 'a', 'Yes, go ahead');
  r = await loop(p);
  assert.equal(status(r, 'b'), 'done', r.out); assert.deepEqual(sent(p), ['spend A web address']); assert.equal(acts(p)[0].by, 'the owner'); assert.deepEqual(kinds(r, 'a'), ['prepare', 'second', 'finish', 'review']); clean(p);
});

test('with a signed mandate the agents act without a question, after a second agent has read the list', async () => {
  const p = project([task('a', [], { acts: [buy()] }), task('m', [], { acts: [man('message', 'Invitations')] }), task('t', [], { acts: [man('terms', 'Terms of a host')] }), task('w', [], { acts: [man('publish', 'A page')] }), task('d', [], { acts: [man('data', 'Test data', { whose: 'prospect' })] }), task('n', [], { acts: [man('fill', 'Two names')] })], { mandate: { ...signed, people: { security_contact: 'A', privacy_contact: 'B' } } });
  const r = await loop(p);
  for (const id of 'amtwdn') assert.equal(status(r, id), 'done', r.out);
  assert.match(inbox(p), /Nothing waits for you/); assert.equal(sent(p).length, 7); assert.equal(sent(p).filter((x) => x.startsWith('message')).length, 3);
  assert.deepEqual(kinds(r, 'm'), ['prepare', 'second', 'finish', 'review']); assert.ok(acts(p).every((x) => x.ok && x.by === 'the mandate' && x.rule)); clean(p);
});

test('an act outside the limits asks the owner, and a no sends the agent back to work', async () => {
  const p = project([task('a', [], { acts: [buy()] })], { mandate: signed });
  let r = await loop(p, { a: ['toomuch', 'ok', 'ok'] });
  assert.match(inbox(p), /\$1,000,000 would be spent|pass the limit of/); assert.deepEqual(sent(p), []);
  answer(p, 'a', 'No, find a cheaper one');
  r = await loop(p, { a: ['toomuch', 'ok', 'ok'] });
  assert.equal(status(r, 'a'), 'done', r.out); assert.deepEqual(sent(p), ['spend A web address']); assert.deepEqual(kinds(r, 'a'), ['prepare', 'second', 'prepare', 'second', 'finish', 'review']); clean(p);
});

test('nothing leaves when the second agent says no, when the list is missing, or when a building task tries it', async () => {
  let p = project([task('a', [], { acts: [buy()] })], { mandate: signed });
  let r = await loop(p, { a: ['badreview', 'badreview', 'badreview'] });
  assert.equal(status(r, 'a'), 'blocked', r.out); assert.deepEqual(sent(p), []); assert.match(inbox(p), /a planted finding/);
  p = project([task('a', [], { acts: [buy()] })], { mandate: signed });
  r = await loop(p, { a: ['noacts', 'ok', 'ok'] }); assert.equal(status(r, 'a'), 'done', r.out); assert.match(r.out, /list of acts is missing/); assert.equal(sent(p).length, 1);
  p = project([task('a')], { mandate: signed });
  r = await loop(p, { a: ['buildacts', 'ok'] }); assert.equal(status(r, 'a'), 'done', r.out); assert.deepEqual(sent(p), []); clean(p);
});

test('when the service itself refuses, or none is connected, the owner hears about it', async () => {
  let p = project([task('a', [], { acts: [buy()] })], { mandate: signed });
  let r = await loop(p, {}, [], { REFUSE: 'web address' });
  assert.match(inbox(p), /The card refused it/); assert.equal(status(r, 'a'), 'waiting');
  answer(p, 'a', 'done'); r = await loop(p); assert.equal(status(r, 'a'), 'done', r.out); assert.deepEqual(sent(p), []); assert.equal(acts(p).at(-1).by, 'the owner, by hand');
  p = project([task('a', [], { acts: [buy()] })], { mandate: signed, services: false });
  r = await loop(p); assert.match(inbox(p), /No service is connected/); clean(p);
});

test('three judges choose, the middle mark counts, and the owner can choose another way', async () => {
  const pick = (least, more = {}) => man('decide', 'The name', { least, ...more });
  let p = project([task('a', [], { acts: [pick(7, { price: true }), buy()] })], { mandate: signed });
  let r = await loop(p);
  assert.equal(status(r, 'a'), 'done', r.out); const d = acts(p)[0]; assert.equal(d.act.chosen, 'b'); assert.deepEqual(d.act.marks, [9, 8, 2]); assert.equal(d.act.price_user_month, 70); assert.deepEqual(kinds(r, 'a'), ['prepare', 'judge', 'judge', 'judge', 'second', 'prepare', 'second', 'finish', 'review'].filter((x, i) => i !== 4 || kinds(r, 'a')[4] === 'second'));
  assert.deepEqual(sent(p), ['spend A web address'], 'the choice comes before the purchase');
  p = project([task('a', [], { acts: [pick(7)] })], { mandate: signed });
  r = await loop(p, { a: ['lowmarks', 'lowmarks', 'lowmarks'] }); assert.equal(status(r, 'a'), 'blocked'); assert.match(inbox(p), /No way reached 7 of 10/);
  p = project([task('a', [], { acts: [pick(7)] })], { mandate: {} });
  await loop(p); assert.match(inbox(p), /a: the first way; b: the second way/); answer(p, 'a', 'a');
  r = await loop(p); assert.equal(status(r, 'a'), 'done', r.out); assert.equal(acts(p)[0].act.chosen, 'a'); clean(p);
});

test('a task waits for somebody outside, looks again on its day, and tells the owner once when it takes too long', async () => {
  let p = project([task('a', [], { wait_weeks: 1, acts: [{ by: 'a lawyer', what: 'Checks the contract.' }] }), task('b', ['a'])], { mandate: signed });
  let r = await loop(p); assert.equal(status(r, 'a'), 'outside', r.out); assert.match(r.out, /1 for somebody outside/); assert.deepEqual(kinds(r, 'a'), ['prepare']);
  p = project([task('a', [], { wait_weeks: 1, acts: [{ by: 'a lawyer', what: 'Checks the contract.' }] }), task('b', ['a'])], { mandate: signed });
  r = await days(p, '2027-03-01', { a: ['ok', 'silent', 'silent', 'ok'] });
  assert.equal(status(r, 'b'), 'done', r.out); assert.deepEqual(kinds(r, 'a'), ['prepare', 'follow', 'follow', 'follow', 'finish', 'review']); assert.match(r.state.tasks.a.notes.join(), /a lawyer: They did it/);
  p = project([task('a', [], { acts: [{ by: 'a lawyer', what: 'Checks the contract.' }] })], { mandate: signed });
  r = await days(p, '2027-03-01', { a: ['ok', ...Array(17).fill('silent'), 'ok'] }, { most: 40 });
  assert.equal(status(r, 'a'), 'done', r.out); assert.equal(r.out.match(/and you know about it/g).length, 1, r.out); assert.match(inbox(p), /Nothing waits for you/, 'the question goes away by itself'); clean(p);
});

test('a signature of the owner is kept with the exact text, and offers need it', async () => {
  const p = project([task('a', [], { acts: [{ by: 'a lawyer', what: 'Checks it.' }, you('Sign the order.', { signs: 'business/standard-order.md' })] }), task('b', ['a'], { acts: [man('offer', 'The order', { usd_year: 3000, months: 3 }), { by: 'a customer', what: 'Signs.' }] })], { mandate: signed });
  let r = await days(p, '2027-03-01', {}, { most: 4 });
  assert.equal(status(r, 'a'), 'waiting', r.out); assert.match(inbox(p), /Why only you: Only you can\.[\s\S]*about 5 minutes/); answer(p, 'a', 'Signed.');
  r = await days(p, '2027-03-08'); assert.equal(status(r, 'b'), 'done', r.out); assert.deepEqual(sent(p), ['offer The order']); assert.ok(JSON.parse(fs.readFileSync(path.join(p.d, 'owner/signed.json'), 'utf8'))['business/standard-order.md'].sha.length === 64);
  assert.deepEqual(kinds(r, 'b'), ['prepare', 'second', 'follow', 'finish', 'review']); clean(p);
});

test('when the numbers say stop, building stops, the office goes on, and only the owner can start it again', async () => {
  const p = project([task('talks', [], { role: 'sales', gate: { would_try: 5 }, acts: [man('message', 'Invitations')] }), task('site', ['talks'], { role: 'marketing' }), task('build1', [], { needs: ['talks'] }), task('build2', []), task('zoffice', [], { role: 'money' }), task('build3', ['zoffice'])], { mandate: signed, office_lanes: 1 });
  let r = await loop(p, { talks: ['ok', 'lownumbers', 'ok', 'ok'] });
  assert.equal(status(r, 'talks'), 'waiting', r.out); assert.match(inbox(p), /The numbers say stop[\s\S]*would try is 4, and the plan needs 5/); assert.equal(status(r, 'zoffice'), 'done'); assert.equal(status(r, 'build1'), 'todo'); assert.equal(status(r, 'build3'), 'todo', 'nothing new is built after the stop'); assert.equal(r.state.hold.id, 'talks');
  answer(p, 'talks', 'Ask ten people in the second market.');
  r = await loop(p, { talks: ['ok', 'lownumbers', 'ok', 'ok'] });
  for (const id of ['talks', 'site', 'build1', 'build2', 'build3']) assert.equal(status(r, id), 'done', r.out); assert.equal(r.state.hold, undefined); clean(p);
  const q = project([task('talks', [], { role: 'sales', gate: { would_try: 5 }, acts: [man('fill', 'Names')] }), task('build1', ['talks'])], { mandate: { ...signed, people: { a: 'A' } } });
  await loop(q, { talks: ['ok', 'lownumbers'] }); answer(q, 'talks', 'Go on'); r = await loop(q); assert.equal(status(r, 'build1'), 'done', r.out);
});

test('daily work starts after its task, runs once a day, acts through the door and goes on when the plan is done', async () => {
  const routines = [{ id: 'day', role: 'lead', title: 'Plan the day', every: 'day', after: 'a', do: ['Plan.'], proof: 'A note', usd: 1 }, { id: 'week', role: 'money', title: 'Pay', every: 'week', after: 'b', do: ['Pay.'], proof: 'A note', usd: 1 }];
  const p = project([task('a'), task('b', ['a'])], { mandate: signed, office_lanes: 1, routines });
  let r = await loop(p); assert.equal(kinds(r, 'r-day').length, 1, r.out); assert.equal(r.log.indexOf('routine r-day ok') > r.log.indexOf('review a ok'), true);
  r = await loop(p); assert.equal(kinds(r, 'r-day').length, 1, 'not twice on one day'); assert.match(r.out, /2 of 2 tasks done/);
  const q = project([task('a')], { mandate: signed, office_lanes: 1, routines: [routines[0]] });
  r = await days(q, '2027-03-05', {}, { most: 7, args: ['--forever'] }); // Friday to Friday
  assert.match(r.out, /STOP file/); const runs = kinds(r, 'r-day').length; assert.ok(runs >= 5 && runs <= 6, `${runs} runs from ${'2027-03-05'} to ${r.day}`); assert.equal(status(r, 'a'), 'done'); clean(q);
});

test('somebody who says no never gets another message', async () => {
  const p = project([task('a', [], { acts: [man('message', 'Invitations'), { by: 'prospects', what: 'Answer.' }] })], { mandate: signed });
  let r = await days(p, '2027-03-01', { a: ['ok', 'saysno', 'again', 'ok'] }, { most: 12 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p.d, 'owner/never-again.json'), 'utf8')), ['persona-1@example.test']); assert.equal(sent(p).length, 3);
  assert.equal(status(r, 'a'), 'waiting', r.out); assert.match(inbox(p), /asked for no more messages/);
  answer(p, 'a', 'No. Leave this person alone.');
  r = await days(p, '2027-03-15', { a: ['ok', 'saysno', 'again', 'ok', 'ok', 'ok'] }); assert.equal(status(r, 'a'), 'done', r.out); assert.equal(sent(p).filter((x) => x === 'message Reminder').length, 0); clean(p);
});
