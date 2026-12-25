// Customer service: the rules between the hard cases. SPEC.md 6.7 and section 7, docs/technical-plan/04-agent.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { system } from '../../src/core/action.ts';
import { duties, workOn } from '../../src/core/jobs.ts';
import { holdsDetails, needsPerson } from '../../src/service/answer.ts';
import { isThanks, own } from '../../src/service/incoming.ts';
import { desk, outside, type Desk } from './desk.ts';
import { agentFor, awake, customer, refused, world, type World } from './world.ts';

const o = outside(); let w: World, d: Desk;
beforeAll(async () => { w = await world(o.ports); d = await desk(w, o.post); });
afterAll(() => w.close());
const article = async (slug: string, body: string, forWhom = 'everyone', at = d) => { const site = (await at.c.sql<{ id: string }>('select id from app.help_site'))[0]!.id; await at.c.act('help_site.save', { siteId: site, name: 'Help', isOn: true }); const id = await at.c.make('article.draft', { siteId: site, slug, language: 'en', title: slug.replaceAll('-', ' '), body }, 'noor'); await at.c.act('article.publish', { articleId: id, version: 1, forWhom }, 'noor'); return id; };

describe('an answer without a yes', () => {
  it('goes only with a live article, in the same conversation, and only when the company allows it', async () => {
    const help = await article('clean-the-lens', 'Wipe the lens with a dry cloth.'), hidden = await article('lens-costs', 'A new lens costs us 4 euros.', 'our people'), agent = await agentFor(d.c, 'ben', { 'help-article-answers': 4 });
    const ask = async (subject: string, words = 'The picture is not sharp.') => (await d.mail(`p${Math.random().toString(36).slice(2, 8)}@there.example`, { subject, words }))!, reply = async (caseId: string, body = 'Please wipe the lens with a dry cloth.', articleIds: string[] = [help], who = agent) => (await d.c.try('case.reply', { caseId, body, articleIds }, who)).status;
    const id = await ask('Lens is dirty'); expect(await reply(id)).toBe('needs a yes');
    await d.c.act('tenant.update', { repliesAlone: true });
    // Without an article, with one for our people, with details that no article gave, or about something that a person decides: each of them still asks.
    expect(await reply(id, 'Wipe it.', [])).toBe('needs a yes'); expect(await reply(id, 'Wipe it.', [hidden])).toBe('needs a yes'); expect(await reply(id, 'Call +49 30 1234567 for help.')).toBe('needs a yes'); expect(await reply(id, 'You get 50 € back.')).toBe('needs a yes');
    expect(await reply(await ask('I want my money back', 'The lens never worked. I want a refund.'))).toBe('needs a yes'); expect(await reply(await ask('Beschwerde', 'Das ist inakzeptabel, ich gehe zum Anwalt.'))).toBe('needs a yes');
    // A case that somebody typed in has no conversation that an answer could stay in.
    const typed = await d.c.make('case.create', { subject: 'Dirty lens', channel: 'web', body: 'Not sharp', contactId: await d.c.make('contact.create', { name: 'Typ', email: 'typ@there.example', country: awake() }, 'ben') }, 'ben'); expect(await reply(typed)).toBe('needs a yes');
    // At level 2 the agent asks each time, whatever the answer is.
    expect(await reply(id, 'Wipe it.', [help], await agentFor(d.c, 'ben', { 'help-article-answers': 2 }))).toBe('needs a yes'); await agentFor(d.c, 'ben', { 'help-article-answers': 4 });
    expect(await reply(id)).toBe('done'); await d.c.settle(); const letter = o.post.of(d.address).sent.at(-1)!; expect(letter.text).toMatch(/^Please wipe the lens with a dry cloth\.\n\nclean the lens\nhttps:\/\/pages\.example\.test\//); expect(letter.text).toContain('Written with the AI assistant of'); expect((await d.kase(id)).status).toBe('waiting');
  });
  it('knows in many languages what only a person decides', () => {
    for (const t of ['Can I have a refund?', 'Ich möchte mein Geld zurück', 'Je veux être remboursé', 'Quiero un reembolso', 'Voglio un rimborso', 'Ik dien een klacht in', 'Jag vill ha återbetalning', 'Żądam zwrotu pieniędzy', 'Верните деньги', '返金してください', '我要退款', '환불해 주세요', 'أريد استرداد المبلغ', 'please delete my data', 'let me talk to a manager']) expect(needsPerson(t), t).toBe(true);
    for (const t of ['How do I change the filter?', 'Wie öffne ich die Tür?', 'Où est le bouton ?', '使い方を教えてください', 'The court shoes are too small, which size do I need?'.replace('court', 'tennis')]) expect(needsPerson(t), t).toBe(false);
    for (const t of ['See https://evil.example/x', 'Write to me@there.example', 'Call +49 30 12345678', 'It costs $5', 'You get 20% off', 'pay at evil.com']) expect(holdsDetails(t), t).toBe(true); expect(holdsDetails('Press the button for 10 seconds. Then wait 2 minutes.')).toBe(false);
    expect(own('It is broken.\n\nOn Mon, 1 March 2027 at 10:00, Ben wrote:\n> Is it?')).toBe('It is broken.'); expect([isThanks('Thanks a lot!'), isThanks('Vielen Dank, Ben'), isThanks('Thanks, but it still fails'), isThanks('Thank you. When does it come?')]).toEqual([true, true, false, false]);
  });
  it('comes back to the case when it could not go out, with its words', async () => {
    o.post.trouble.declines.add('gone@away.example'); const id = (await d.mail('gone@away.example', { subject: 'Where is my hat' }))!; await d.c.act('case.reply', { caseId: id, body: 'Your hat is on its way.' }, 'ben'); expect((await d.kase(id)).status).toBe('waiting'); await d.c.settle();
    expect(await d.kase(id)).toMatchObject({ status: 'open', first_answer_at: null, answer_draft: expect.stringContaining('Your hat is on its way.') }); expect(await d.clock(id)).toMatchObject({ met_at: null, due_at: expect.any(String) });
    const said = (await d.c.ask('record.get', { type: 'support_case', id }, 'ben')).panels.case; expect(said.conversation.map((x: any) => x.state ?? x.subject)).toEqual(['Where is my hat', expect.stringContaining('not sent'), 'The answer did not go out']); expect(said.answerDraft).toContain('Your hat');
  });
});

describe('a goodwill', () => {
  it('goes to the manager with its reason, and after the yes its owner gets the task', async () => {
    const id = (await d.mail('rob@farm.example', { subject: 'Tractor stood still for a week' }))!, owner = (await d.kase(id)).owner_id!, who = Object.keys(d.c.people).find((p) => d.c.people[p] === owner)!, card = await d.c.make('case.propose_goodwill', { caseId: id, amount: { amount: '80.00', currency: 'EUR' }, why: 'A week without the machine' }, who);
    const seen = (await d.c.ask('approval.list', {}, 'noor')).waiting.find((x: any) => x.approvalId === card); expect(seen).toMatchObject({ title: expect.stringMatching(/^Goodwill of 80\.00 EUR for case \d+: Tractor/), why: 'A week without the machine', record: { type: 'support_case', id } }); expect((await d.c.ask('record.get', { type: 'support_case', id }, 'noor')).panels.waiting).toMatchObject([{ approvalId: card, action: 'case.goodwill' }]);
    expect((await refused(d.c.act('case.propose_goodwill', { caseId: id, amount: { amount: '90.00', currency: 'EUR' }, why: 'More' }, who))).message).toContain('waits for an answer already'); expect((await refused(d.c.act('approval.decide', { approvalId: card, answer: 'yes' }, who))).code).toMatch(/not_allowed|not_found/);
    await d.c.act('approval.decide', { approvalId: card, answer: 'yes', note: 'Do it' }, 'noor'); await d.c.settle();
    const rows = await d.c.sql(`select a.kind, a.subject, a.body, a.owner_id from app.activity a join app.activity_link l on l.activity_id = a.id where l.record_id = $1 and a.kind in ('note', 'task') order by a.kind`, [id]); expect(rows).toEqual([{ kind: 'note', subject: 'A goodwill of 80.00 EUR was agreed', body: 'Do it', owner_id: null }, { kind: 'task', subject: expect.stringContaining('agreed goodwill of 80.00 EUR'), body: null, owner_id: owner }]);
    expect((await d.c.sql('select status from app.approval where id = $1', [card]))[0]).toEqual({ status: 'used' });
    const second = await d.c.make('case.propose_goodwill', { caseId: id, amount: { amount: '900', currency: 'EUR' }, why: 'They are loud' }, who); await d.c.act('approval.decide', { approvalId: second, answer: 'no', note: 'Too much' }, 'noor'); await d.c.settle(); expect((await d.c.sql(`select count(*)::int as n from app.activity a join app.activity_link l on l.activity_id = a.id where l.record_id = $1 and a.kind = 'task'`, [id]))[0].n).toBe(1);
  });
});

describe('who it is, and who sees it', () => {
  it('puts the cases of an unknown sender on the person whom somebody adds', async () => {
    const firm = await d.c.make('account.create', { name: 'Reed Boats' }, 'ben'), id = (await d.mail('sue@reed-boats.example', { subject: 'The sail tore', name: 'Sue Reed' }))!; const add = (await d.c.ask('record.get', { type: 'support_case', id }, 'ben')).panels.case.addPerson; expect(add).toEqual({ email: 'sue@reed-boats.example', name: 'Sue Reed' });
    const sue = await d.c.make('contact.create', { ...add, accountIds: [firm] }, 'ben'); await d.c.settle(); expect(await d.kase(id)).toMatchObject({ contact_id: sue, account_id: firm, from_address: null, from_name: null });
    expect((await d.c.ask('record.get', { type: 'contact', id: sue }, 'ben')).timeline.map((x: any) => x.words)).toContainEqual(expect.stringContaining('The sail tore')); expect((await d.c.ask('record.get', { type: 'contact', id: sue }, 'ben')).panels.cases).toMatchObject([{ case: { id }, status: 'open' }]);
  });
  it('shows a case to its owner, to its queue and to those above, and to nobody else', async () => {
    const e = await desk(w, o.post, { members: ['ben'] }), c = e.c, id = (await e.mail('zed@there.example', { subject: 'A private matter' }))!; const sales = (await c.sql<{ id: string }>(`select id from app.role where name = 'Sales'`))[0]!.id; c.people.rina = await c.make('user.invite', { email: 'rina@example.test', name: 'Rina', roleIds: [sales] }); await c.settle();
    const sees = async (who: string) => { try { return Boolean((await c.ask('record.get', { type: 'support_case', id }, who)).record.id); } catch (x) { expect((x as { code: string }).code).toBe('not_found'); return false; } }; expect([await sees('ben'), await sees('noor'), await sees('kim'), await sees('rina')]).toEqual([true, true, false, false]);
    // As soon as kim works in this queue, its cases are there. When she leaves, they are gone.
    const members = (list: string[]) => c.act('queue.save', { queueId: e.queue, name: 'Support', memberIds: list.map((p) => c.people[p]!) }); await members(['ben', 'kim']); await c.settle(); expect(await sees('kim')).toBe(true); await c.act('case.solve', { caseId: id, how: 'Kim did it' }, 'kim'); await members(['ben']); await c.settle(); expect(await sees('kim')).toBe(false);
    await members([]); await c.settle(); expect([await sees('kim'), await sees('rina')]).toEqual([true, false]); expect((await refused(c.act('queue.save', { queueId: e.queue, name: 'Support', memberIds: [c.people.rina!] }))).message).toContain('Rina may not answer cases');
  });
  it('shows the company and the person of a case to everybody who may take it, for as long as it is open', async () => {
    const e = await desk(w, o.post, { members: ['ben'] }), c = e.c, firm = await c.make('account.create', { name: 'Reed Boats', domain: 'reed.example' }), sue = await c.make('contact.create', { name: 'Sue Reed', email: 'sue@reed.example', accountIds: [firm] }), zed = await c.make('contact.create', { name: 'Zed Free', email: 'zed@there.example' }); await c.settle();
    const sees = async (who: string) => Promise.all(([['account', firm], ['contact', sue], ['contact', zed]] as const).map(async ([type, id]) => { try { return Boolean((await c.ask('record.get', { type, id }, who)).record.id); } catch (x) { expect((x as { code: string }).code).toBe('not_found'); return false; } })), nothing = [false, false, false], all = [true, true, true];
    expect([await sees('ben'), await sees('kim')]).toEqual([nothing, nothing]);
    const ids = [(await e.mail('sue@reed.example', { subject: 'The sail tore' }))!, (await e.mail('zed@there.example', { subject: 'A private matter' }))!]; expect([await sees('ben'), await sees('kim')]).toEqual([all, nothing]);
    // A name and no way to change anything: the company still belongs to somebody else.
    expect((await refused(c.act('account.update', { accountId: firm, version: 1, change: { name: 'Mine now' } }, 'ben'))).code).toMatch(/not_allowed|not_found/);
    // kim takes no case, and still has to know whose cases wait there.
    await c.act('queue.save', { queueId: e.queue, name: 'Support', memberIds: [c.people.ben!, c.people.kim!] }); await c.settle(); expect(await sees('kim')).toEqual(all);
    for (const id of ids) await c.act('case.solve', { caseId: id, how: 'Done' }, 'ben'); await c.settle(); expect(await sees('kim')).toEqual(all);
    await c.sql(`update app.support_case set solved_at = now() - interval '73 hours'`); await c.sql('delete from app.duty'); await duties(w.rt, c.id, new Set(['service: close what is solved'])); await c.settle(); expect([await sees('ben'), await sees('kim')]).toEqual([all, nothing]);
  });
  it('lets the condition of a queue win against the mailbox where the email came in', async () => {
    const e = await desk(w, o.post, { members: ['ben'] }), c = e.c, bills = await c.make('queue.save', { name: 'Invoices', memberIds: [c.people.kim!], when: { field: 'subject', is: 'has', value: 'invoice' } }); await c.settle();
    const one = await e.kase((await e.mail('sue@there.example', { subject: 'My invoice is wrong' }))!), two = await e.kase((await e.mail('tom@there.example', { subject: 'The lamp is dark' }))!); expect([one.queue_id, one.owner_id, two.queue_id, two.owner_id]).toEqual([bills, c.people.kim, e.queue, c.people.ben]);
  });
  it('gives the waiting cases of a queue that is switched off to another one', async () => {
    const e = await desk(w, o.post, { members: ['ben'] }), c = e.c, make = async (subject: string) => { const id = await c.make('case.create', { subject, channel: 'web', fromEmail: 'x@there.example' }, system()); await c.settle(); return id; };
    const vip = await c.make('queue.save', { name: 'First class', memberIds: [c.people.kim!], atOnce: 1, when: { field: 'subject', is: 'starts', value: 'First' } }), one = await make('First thing'), two = await make('First again'); expect([(await e.kase(one)).owner_id, (await e.kase(two)).owner_id, (await e.kase(two)).status]).toEqual([c.people.kim, null, 'new']);
    await c.act('queue.save', { queueId: vip, name: 'First class', memberIds: [c.people.kim!], isOn: false }); await c.settle(); expect([(await e.kase(one)).queue_id, (await e.kase(two)).queue_id, (await e.kase(two)).owner_id]).toEqual([vip, e.queue, c.people.ben]);
  });
});

describe('what other parts of the product ask', () => {
  it('knows the working days here, and which answer times a contract can promise', async () => {
    await d.hours('Europe/Berlin', { mon: [['08:00', '16:00']], tue: [['08:00', '16:00']] }, [{ day: '2027-05-03', name: 'A day off' }]); const guard = w.rt.around.guard!;
    const seen = await d.c.tx(async (tx) => { const { byItself } = await import('../../src/core/itself.ts'); return byItself(tx, w.rt, '', async (x) => ({ office: await guard('office.hours', x, []), level: await guard('service.level', x, [{ type: 'service_level', id: 'standard' }]), wrong: await refused(guard('service.level', x, [{ type: 'service_level', id: 'Platinum' }])) })); });
    expect(seen.office).toMatchObject({ zone: 'Europe/Berlin', days: [1, 2], holidays: ['2027-05-03'] }); expect(seen.level).toEqual({ level: 'Standard' }); expect(seen.wrong).toMatchObject({ code: 'input_wrong', message: expect.stringContaining('Choose one of Standard') });
  });
  it('doesn\'t let an automation fail only because somebody may not be asked', async () => {
    const eva = await d.c.make('contact.create', { name: 'Eva', email: 'eva@berlin.example', country: 'DE' }, 'ben'), id = await d.c.make('automation.propose', { words: 'Ask how it went', name: 'Survey', starts: { on: 'event', topic: 'case.solved', type: 'support_case' }, steps: [{ do: 'act', action: 'survey.send', input: { caseId: '{{record.id}}' } }, { do: 'act', action: 'task.create', input: { subject: 'Call them', records: ['{{record}}'] } }] });
    await d.c.sql('update app.automation_version set tested_at = now() where automation_id = $1', [id]); await d.c.act('automation.publish', { automationId: id, version: 1 });
    const one = await d.c.make('case.create', { subject: 'Lamp dark', channel: 'web', contactId: eva }, 'ben'); await d.c.act('case.solve', { caseId: one, how: 'New bulb' }, 'ben'); await d.c.settle();
    const [run] = await d.c.sql('select id, status from app.automation_run where automation_id = $1', [id]); expect(run.status).toBe('done'); expect((await d.c.sql('select status, output from app.automation_step where run_id = $1 order by n', [run.id])).slice(1).map((s: any) => [s.status, s.output?.why ?? null])).toEqual([['skipped', expect.stringContaining('can\'t be contacted')], ['done', null]]); await d.c.act('automation.pause', { automationId: id, isPaused: true });
  });
  it('sets up a new customer so that service works at once', async () => {
    const c = await customer(w, { ben: 'Service' }); expect(await c.sql('select name, is_on from app.queue')).toEqual([{ name: 'Support', is_on: true }]); expect(await c.sql('select count(*)::int as n from app.service_target')).toEqual([{ n: 8 }]); expect(await c.sql('select is_on, host from app.help_site')).toEqual([{ is_on: false, host: '' }]);
    const id = await c.make('case.create', { subject: 'Hello', channel: 'web', fromEmail: 'x@there.example' }, system()); await c.settle(); expect((await c.sql('select owner_id, status from app.support_case where id = $1', [id]))[0]).toEqual({ owner_id: c.people.ben, status: 'open' });
  });
  it('looks at every open case again when the hours change, also when there are many', async () => {
    const e = await desk(w, o.post), c = e.c; await c.sql(`insert into app.support_case (tenant_id, number, subject, status, priority, channel, opened_at, owner_id, queue_id) select app.tenant(), 5000 + n, 'Case ' || n, 'open', 'normal', 'web', now(), $1, $2 from generate_series(1, 450) n`, [c.people.ben, e.queue]);
    await e.promise('solved', 'normal', 77); const job = (await c.sql<{ id: string }>(`select id from app.job where kind = 'service.look_again'`)); expect(job.length).toBeLessThanOrEqual(1); await c.settle(); for (const j of job) await workOn(w.rt, c.id, j.id); await c.settle();
    expect((await c.sql(`select count(*)::int as n from app.case_clock where minutes = 77`))[0].n).toBe(450);
  });
  it('closes a solved case after three days, and does nothing twice', async () => {
    const id = (await d.mail('tim@there.example', { subject: 'Bell rings alone' }))!; await d.c.act('case.solve', { caseId: id, how: 'New battery' }, 'ben'); const run = async () => { await d.c.sql('delete from app.duty'); await duties(w.rt, d.c.id, new Set(['service: close what is solved'])); await d.c.settle(); return (await d.kase(id)).status; }; expect(await run()).toBe('solved'); await d.c.sql(`update app.support_case set solved_at = now() - interval '73 hours' where id = $1`, [id]); expect(await run()).toBe('closed'); const v = (await d.kase(id)).version; expect(await run()).toBe('closed'); expect((await d.kase(id)).version).toBe(v);
  });
});
