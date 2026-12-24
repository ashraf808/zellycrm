// Tests of the mandate and of the door. Every rule gets an act that is just inside and one that is just outside.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { allows, middle, readLog, readMandate, sha } from '../lib/mandate.mjs';
import { carryOut, check } from '../lib/door.mjs';
import { due, period, aMonth } from '../lib/routines.mjs';
import { loadPlan } from '../lib/plan.mjs';

const HERE = path.resolve(import.meta.dirname, '../..'), day = '2027-03-10';
const real = JSON.parse(fs.readFileSync(path.join(HERE, 'owner/mandate.json'), 'utf8')), config = JSON.parse(fs.readFileSync(path.join(HERE, 'plan/config.json'), 'utf8'));
const mandate = { ...real, signed_by: 'Test Owner', signed_on: '2027-01-07', people: { security_contact: 'A', privacy_contact: 'B' } };
const countries = { US: { rule: 'allowed' }, DE: { rule: 'only with consent' } };
const rules = (more = {}) => ({ mandate, countries, signed: {}, stop: [], ...more });
const ok = (act, log = [], more, root) => allows({ what: 'Something', ...act }, rules(more), log, day, root).ok;
const why = (act, log = [], more, root) => allows({ what: 'Something', ...act }, rules(more), log, day, root).why;
const was = (act, on = day) => ({ ok: true, day: on, act: { what: 'Something', ...act } });
const mail = (more = {}) => ({ kind: 'message', to: 'kim@example.test', country: 'US', reason: 'runs sales operations', says_ai: true, stop_line: true, ...more });
const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'door-')); for (const x of ['owner', 'docs', 'business']) fs.mkdirSync(path.join(d, x)); fs.writeFileSync(path.join(d, 'owner/mandate.json'), JSON.stringify(mandate)); fs.writeFileSync(path.join(d, 'docs/countries.json'), JSON.stringify(countries)); return d; };

test('the mandate in the pack is not signed, and without a signature nothing is allowed', () => {
  assert.equal(real.signed_by, ''); assert.equal(real.signed_on, '');
  const acts = [{ kind: 'spend', usd: 1 }, mail(), { kind: 'terms', region: 'EU', trains_on_our_data: false }, { kind: 'publish', claims: [] }, { kind: 'decide', marks: [9, 9, 9], least: 1 }, { kind: 'fill' }];
  for (const m of [real, null, { ...mandate, signed_by: ' ' }, { ...mandate, signed_on: 'soon' }, { ...mandate, signed_on: '2027-03-11' }, { ...mandate, valid_until: '2027-03-09' }, { ...mandate, valid_until: undefined }])
    for (const a of acts) assert.equal(allows({ what: 'x', ...a }, rules({ mandate: m }), [], day).ok, false);
  for (const a of acts) assert.ok(ok(a), JSON.stringify(a));
  assert.ok(!ok({ kind: 'borrow', usd: 1 })); assert.ok(!allows({ kind: 'spend', usd: 1 }, rules(), [], day).ok, 'an act says what it is');
  assert.ok(config.protected.includes('owner/') && config.protected.includes('scripts/') && config.protected.includes('plan/'), 'no agent can sign, or change the check');
  assert.deepEqual(config.open.filter((f) => !/^plan\/(modules|actions|errors|threats|capacity)\.json$/.test(f)), [], 'only the lists of the design are open');
});

test('money: planned purchases, small ones, a month and everything', () => {
  const buy = (usd, task, more = {}) => ({ kind: 'spend', usd, task, every: 'once', ...more });
  assert.ok(ok(buy(1650, 'B.3'))); assert.match(why(buy(1651, 'B.3')), /allows \$1,650/);
  assert.match(why(buy(700, 'B.3'), [was(buy(1000, 'B.3'), '2027-01-20')]), /\$1,700 would be spent/, 'two halves count together');
  assert.ok(ok(buy(300, 'M.1'))); assert.match(why(buy(301, 'M.1')), /isn't in the plan/);
  assert.match(why(buy(200, 'M.1'), Array.from({ length: 7 }, () => was(buy(200, 'M.2')))), /Small purchases/); assert.ok(ok(buy(200, 'M.1'), Array.from({ length: 7 }, () => was(buy(200, 'M.2'), '2027-02-28'))), 'a new month starts at zero');
  const host = (month) => buy(2310, '7.8', { every: 'month', for: month });
  assert.ok(ok(host('2027-03'))); assert.ok(!ok(host('2027-03b'), [was(host('2027-03'))]), 'not twice in one month'); assert.ok(ok(host('2027-03'), [was(host('2027-02'), '2027-02-10')])); assert.match(why(buy(2100, '7.8', { every: 'month' })), /which month/);
  const year = buy(11000, 'B.5', { every: 'year', for: '2027' }); assert.ok(!ok(year, [was(year, '2026-06-01')])); assert.ok(ok(year, [was(year, '2026-04-01')]));
  assert.match(why(buy(20000, 'C.3'), [was(buy(22000, 'X'))]), /\$41,000 for one month/); assert.match(why(buy(20000, 'C.3'), [was(buy(120000, 'X'), '2027-01-10')]), /\$138,000 in all/);
  for (const usd of [0, -5, NaN, Infinity, undefined, '5']) assert.ok(!ok(buy(usd, 'B.3')), String(usd));
  assert.match(why(buy(10, 'B.3', { new_bank_details: true })), /Bank details/);
  assert.ok(ok(buy(1650, 'B.3'), [{ ...was(buy(1650, 'B.3')), ok: false }]), 'a payment that failed costs nothing');
});

test('messages: one person at a time, an honest sender and a way out', () => {
  assert.ok(ok(mail()));
  for (const [more, m] of [[{ says_ai: false }, /AI agent/], [{ stop_line: false }, /how to stop/], [{ reason: ' ' }, /why it goes/], [{ country: 'DE' }, /only with consent/], [{ country: 'FR' }, /no line for FR/], [{ country: undefined }, /no line/], [{ to: 'a@x.test, b@x.test' }, /one address/], [{ to: 'team' }, /one address/]]) assert.match(why(mail(more)), m);
  assert.match(why(mail({ to: 'Kim@Example.test ' }), [], { stop: ['kim@example.test'] }), /no more messages/); assert.match(why(mail({ they_wrote_first: true }), [], { stop: ['kim@example.test'] }), /no more/);
  assert.match(why(mail(), [was(mail(), '2027-03-06')]), /waits 5 days/); assert.ok(ok(mail(), [was(mail(), '2027-03-05')])); assert.match(why(mail(), [was(mail(), '2027-02-01'), was(mail(), '2027-02-10')]), /had 2 messages/);
  const many = (n, on) => Array.from({ length: n }, (_, i) => was(mail({ to: `p${on}${i}@example.test` }), on));
  assert.ok(ok(mail(), many(19, day))); assert.match(why(mail(), many(20, day)), /limit of 20 new people/); assert.ok(ok(mail(), many(20, '2027-03-09')));
  assert.ok(ok(mail(), many(399, '2027-02-01'))); assert.match(why(mail(), many(400, '2027-02-01')), /400 new people in all/);
  assert.ok(ok(mail({ they_wrote_first: true, stop_line: false, country: 'DE' }), many(400, day)), 'an answer is always possible'); assert.ok(ok(mail({ works_for_us: true, stop_line: false })), 'mail to the lawyer');
  const sent = many(40, '2027-02-01'), who = sent.map((x) => x.act.to);
  assert.ok(ok(mail(), sent, { stop: who.slice(0, 2) })); assert.match(why(mail(), sent, { stop: who.slice(0, 3) }), /3 of the last 40/);
});

test('offers: only the order that the owner signed, word for word', () => {
  const d = folder(), f = path.join(d, 'business/standard-order.md'); fs.writeFileSync(f, 'The order');
  const signed = { 'business/standard-order.md': { sha: sha('The order') } }, offer = (more = {}) => ({ kind: 'offer', document: 'business/standard-order.md', usd_year: 60000, months: 12, discount: 0.1, ...more });
  assert.ok(ok(offer(), [], { signed }, d)); assert.match(why(offer(), [], {}, d), /haven't signed/);
  for (const more of [{ usd_year: 60001 }, { usd_year: 0 }, { usd_year: undefined }, { months: 13 }, { months: undefined }, { discount: 0.11 }, { discount: undefined }, { discount: -1 }, { other_terms: true }, { document: 'business/other.md' }]) assert.ok(!ok(offer(more), [], { signed }, d), JSON.stringify(more));
  fs.writeFileSync(f, 'The order, with one word more'); assert.match(why(offer(), [], { signed }, d), /has changed since you signed/);
});

test('terms, pages, data, deletions, choices and names', () => {
  const d = folder(); fs.writeFileSync(path.join(d, 'docs/proof.md'), 'x');
  const terms = { kind: 'terms', region: 'EU', months: 12, trains_on_our_data: false };
  assert.ok(ok(terms)); for (const more of [{ region: 'CN' }, { region: undefined }, { trains_on_our_data: true }, { trains_on_our_data: undefined }, { months: 24 }]) assert.ok(!ok({ ...terms, ...more }));
  const page = (claims, names) => ({ kind: 'publish', claims, names });
  assert.ok(ok(page([{ text: 'fast', proof: 'docs/proof.md' }], [{ name: 'Kim', consent: 'docs/proof.md' }]), [], {}, d)); assert.match(why(page([{ text: 'the best' }]), [], {}, d), /No proof on file for: the best/); assert.match(why(page([{ text: 'fast', proof: 'docs/none.md' }]), [], {}, d), /No proof/); assert.match(why(page([], [{ name: 'Kim' }]), [], {}, d), /consent on file from Kim/); assert.ok(!ok({ kind: 'publish' }));
  assert.ok(!ok({ kind: 'data', whose: 'our agency', go_ahead: true }), 'the word of an agent is not enough'); assert.ok(ok({ kind: 'data', whose: 'our agency' }, [], { realData: true }));
  fs.mkdirSync(path.join(d, 'plan')); for (const [words, yes] of [['The owner: yes, go', true], ['The owner: No, not yet', false], ['Done by the mandate: The owner said yes', false]]) { fs.writeFileSync(path.join(d, 'plan/state.json'), JSON.stringify({ tasks: { 7.15: { notes: [`2027-07-01: ${words}`] } } })); assert.equal(readMandate(d).realData, yes, words); } assert.ok(!ok({ kind: 'data', whose: 'a prospect' }, [], {}, d)); assert.ok(ok({ kind: 'data', whose: 'a prospect', paper: 'docs/proof.md' }, [], {}, d));
  const gone = (on, reason = 'the contract ended') => ({ kind: 'delete', copy_tested: on, reason });
  assert.ok(ok(gone('2027-02-08'))); for (const x of [gone('2027-02-07'), gone('2027-03-11'), gone(undefined), gone('2027-03-01', '')]) assert.ok(!ok(x));
  const pick = (marks, more = {}) => ({ kind: 'decide', marks, least: 7, ...more });
  assert.ok(ok(pick([10, 7, 2]))); assert.match(why(pick([10, 6, 6])), /middle mark is 6/); for (const m of [[9], [9, 9], [9, 9, 9, 9], [], [9, 9, 11], undefined]) assert.ok(!ok(pick(m)), String(m));
  assert.ok(ok(pick([8, 8, 8], { price_user_month: 90 }))); assert.ok(!ok(pick([8, 8, 8], { price_user_month: 91 }))); assert.ok(!ok(pick([8, 8, 8], { price_user_month: 39 }))); assert.ok(!ok(pick([9, 9, 9], { changes_section_4: true })));
  assert.equal(middle([48.2, 71.3, 60]), 60); assert.ok(ok({ kind: 'fill' })); assert.match(why({ kind: 'fill' }, [], { mandate: { ...mandate, people: { ...mandate.people, privacy_contact: '' } } }), /no privacy contact/);
});

test('the door looks at the whole list first, never acts twice, and stops when a service says no', async () => {
  const d = folder(), got = path.join(d, 'got.txt'), service = [process.execPath, '-e', `let t='';process.stdin.on('data',c=>t+=c).on('end',()=>{const a=JSON.parse(t);if(a.what==='Bad')return console.log(JSON.stringify({ok:false,why:'Over the limit of the card'}));if(a.what==='Broken')process.exit(3);require('fs').appendFileSync(${JSON.stringify(got)},a.what+'\\n');console.log(JSON.stringify({ok:true,ref:'r1'}))})`];
  const all = { spend: service, message: service }, buy = (what, usd = 10) => ({ kind: 'spend', what, usd, every: 'once' }), sent = () => (fs.existsSync(got) ? fs.readFileSync(got, 'utf8').trim().split('\n') : []);
  assert.match(check(d, 'M.1', [buy('One'), buy('Too much', 5000)], day).why, /isn't in the plan/); assert.match(check(d, 'M.1', Array.from({ length: 6 }, (_, i) => buy(`Part ${i}`, 300)), day).why, /Small purchases/, 'the acts of one list count together');
  let r = await carryOut(d, all, 'M.1', [buy('One'), buy('Two')], day); assert.deepEqual(r.map((x) => x.ok), [true, true]); assert.deepEqual(sent(), ['One', 'Two']);
  r = await carryOut(d, all, 'M.1', [buy('One'), buy('Two'), buy('Three')], day); assert.deepEqual(sent(), ['One', 'Two', 'Three'], 'after a crash, only the missing one is done'); assert.equal(r[0].note, 'was done before');
  r = await carryOut(d, all, 'M.1', [buy('Bad'), buy('Four')], day); assert.equal(r.length, 1); assert.match(r[0].why, /limit of the card/); r = await carryOut(d, all, 'M.1', [buy('Broken')], day); assert.equal(r[0].ok, false); assert.equal(sent().length, 3);
  r = await carryOut(d, {}, 'M.1', [buy('Five')], day); assert.match(r[0].why, /No service is connected/);
  r = await carryOut(d, all, 'M.1', [buy('Too much', 5000)], day); assert.equal(r[0].ok, false, 'the door checks again by itself'); r = await carryOut(d, all, 'M.1', [buy('Too much', 5000)], day, 'the owner'); assert.equal(r[0].ok, true); r = await carryOut(d, {}, 'M.1', [buy('By hand', 9000)], day, 'the owner, by hand'); assert.equal(r[0].ok, true);
  const log = readLog(d); assert.equal(log.filter((x) => x.ok).length, 5); assert.equal(log.find((x) => x.act.what === 'Two').rule, 'small purchase'); assert.equal(log.find((x) => x.act.what === 'By hand').by, 'the owner, by hand'); assert.ok(log.every((x) => x.act.task === 'M.1' && x.at));
});

test('routines run once in each period, and only after their task', () => {
  assert.equal(period('week', '2027-01-10'), '2027-01-04'); assert.equal(period('week', '2027-01-11'), '2027-01-11'); assert.equal(period('quarter', '2027-04-01'), '2027-Q2'); assert.equal(period('month', '2027-12-31'), '2027-12');
  const r = [{ id: 'd', every: 'day', after: 'x' }, { id: 'w', every: 'week', after: 'x' }, { id: 'm', every: 'month', after: 'y' }, { id: 'c', every: 'minutes', after: 'x', by: 'code' }], ids = (last, on, done = () => true) => due(r, last, on, done).map((x) => x.id);
  assert.deepEqual(ids({}, '2027-01-08'), ['d', 'w', 'm']); assert.deepEqual(ids({}, '2027-01-08', (t) => t === 'x'), ['d', 'w']); assert.deepEqual(ids({ d: '2027-01-08', w: '2027-01-05', m: '2027-01-02' }, '2027-01-08'), []);
  assert.deepEqual(ids({ d: '2027-01-08', w: '2027-01-05', m: '2027-01-02' }, '2027-01-09'), [], 'no daily work on Saturday'); assert.deepEqual(ids({ d: '2027-01-08', w: '2027-01-05', m: '2027-01-02' }, '2027-02-01'), ['m', 'w', 'd'], 'the one that waited longest comes first');
  const plan = loadPlan(HERE), mine = JSON.parse(fs.readFileSync(path.join(HERE, 'plan/routines.json'), 'utf8')).routines, team = new Set(JSON.parse(fs.readFileSync(path.join(HERE, 'plan/team.json'), 'utf8')).agents.map((a) => a.id));
  for (const x of mine) { assert.ok(plan.by.has(x.after), `${x.id} starts after ${x.after}`); assert.ok(team.has(x.role), x.id); assert.ok(x.do.length && x.proof && (x.by === 'code' || x.usd > 0), x.id); }
  assert.equal(new Set(mine.map((x) => x.id)).size, mine.length); assert.ok(aMonth(mine) > 100 && aMonth(mine) < 5000);
});

test('the mandate covers what the plan buys, and nothing in the plan is hidden from it', () => {
  const plan = loadPlan(HERE);
  for (const t of plan.tasks) for (const a of t.acts ?? []) if (a.by === 'mandate' && a.kind === 'spend') {
    assert.ok(mandate.money.planned[t.id], `${t.id} has no line in the mandate`);
    assert.ok(allows({ what: a.what, kind: 'spend', usd: a.usd, task: t.id, every: a.every, for: a.every === 'once' ? undefined : '2027' }, rules(), [], day).ok, `${t.id} costs more than the mandate allows`);
  }
  for (const t of plan.tasks) for (const a of t.acts ?? []) if (a.kind === 'offer') assert.ok(a.usd_year <= mandate.offers.most_usd_year && a.months <= mandate.offers.most_months, t.id);
  for (const id of Object.keys(mandate.money.planned)) assert.ok(plan.by.has(id), id);
});
