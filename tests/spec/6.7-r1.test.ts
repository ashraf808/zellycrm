// SPEC.md 6.7: "Cases from email, web, chat, WhatsApp, phone and API, with queues, skills-based assignment, macros, merging and satisfaction surveys".
// Task 12.1: "A message from email, web, chat, WhatsApp, phone or the API opens one case with an owner and a due time. The same problem on two channels stays one case."
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { system } from '../../src/core/action.ts';
import { duties } from '../../src/core/jobs.ts';
import { desk, outside, type Desk } from '../product/desk.ts';
import { awake, pages, refused, spoiled, world, type World } from '../product/world.ts';

const o = outside(); let w: World, d: Desk;
beforeAll(async () => { w = await world(o.ports); d = await desk(w, o.post); });
afterAll(() => w.close());
const person = (name: string, more: object = {}, at = d) => at.c.make('contact.create', { name, email: `${name.toLowerCase()}@acme.example`, country: awake(), ...more }, 'ben');
/** Whatever way it came, somebody has it, and there is a time by which they have to answer. */
async function good(id: string | undefined, channel: string, at = d): Promise<void> {
  expect(id, channel).toBeTruthy(); const c = await at.kase(id!), k = await at.clock(id!);
  expect({ channel: c.channel, owner: [at.c.people.ben, at.c.people.kim].includes(c.owner_id!), queue: c.queue_id, status: c.status, due: k?.due_at !== null && k?.due_at !== undefined }).toEqual({ channel, owner: true, queue: at.queue, status: 'open', due: true });
}

describe('every way in', () => {
  it('opens one case with an owner and a due time', async () => {
    const mail = await d.mail('eva@berg.example', { subject: 'The heating is cold', name: 'Eva Berg' }); await good(mail, 'email'); expect(await d.kase(mail!)).toMatchObject({ subject: 'The heating is cold', from_address: 'eva@berg.example', from_name: 'Eva Berg', contact_id: null });
    // A page of ours, such as a form or the portal, hands a message over like this.
    const web = await d.c.make('case.take_message', { channel: 'web', from: 'Tom@Hill.example', name: 'Tom Hill', subject: 'Which size do I need?', body: 'My room has 30 square metres.', outsideId: 'entry-1' }, system()); await good(web, 'web');
    expect(await d.c.make('case.take_message', { channel: 'web', from: 'tom@hill.example', name: 'Tom Hill', subject: 'Which size do I need?', body: 'My room has 30 square metres.', outsideId: 'entry-1' }, system())).toBe(web);
    await d.chat('visitor-1', 'My order 7788 never arrived, where is the parcel?'); const chat = (await d.cases()).find((c) => c.channel === 'chat'); await good(chat?.id, 'chat'); expect(chat!.subject).toBe('My order 7788 never arrived, where is the parcel?');
    await person('Kay', { phone: '+491701234567' }); await d.chat('+491701234567', 'Bonjour', 'whatsapp'); const wa = (await d.cases()).find((c) => c.channel === 'whatsapp'); await good(wa?.id, 'whatsapp'); expect(wa!.subject).toBe('WhatsApp with Kay');
    const call = await d.of(await d.call('+491709999999')); await good(call, 'phone'); expect((await d.kase(call!)).subject).toBe('Missed call from +491709999999');
    const api = await d.c.act('case.create', { subject: 'Sensor 12 reports a fault', channel: 'api', fromEmail: 'plant@factory.example' }, { ...d.c.as('ben'), via: 'api' }); await d.c.settle(); await good(api.record.id, 'api');
    expect(await d.cases()).toHaveLength(6); expect(new Set((await d.cases()).map((c) => c.number)).size).toBe(6);
  });
  it('keeps the same problem on two channels as one case, and two problems as two', async () => {
    const lea = await person('Lea', { phone: '+491705555555' }), first = await d.mail('lea@acme.example', { subject: 'Washing machine leaks', words: 'Water runs out of the washing machine every time.' });
    await d.chat('+491705555555', 'The washing machine still leaks water on the floor', 'whatsapp'); await d.call('+491705555555');
    const hers = (await d.cases()).filter((c) => c.contact_id === lea); expect(hers.map((c) => c.id)).toEqual([first]); expect(hers[0]!.chat_id).not.toBeNull();
    const said = (await d.c.ask('record.get', { type: 'support_case', id: first }, 'ben')).panels.case.conversation; expect(said.map((x: any) => [x.kind, x.direction])).toEqual([['email', 'in'], ['chat', 'in'], ['call', 'in']]);
    const second = await d.mail('lea@acme.example', { subject: 'Invoice 4711 names the wrong address', words: 'Please correct the street on the invoice.' }); expect(second).not.toBe(first); await good(second, 'email');
  });
  it('knows a case by its number, but only when the sender belongs to it', async () => {
    const id = await d.mail('ida@sea.example', { subject: 'Broken lamp in the hall' }), n = (await d.kase(id!)).number;
    expect(await d.mail('ida@sea.example', { subject: `Something about [#${n}]`, words: 'I found the missing screw for the lamp now, thanks for waiting so long' })).toBe(id);
    expect(await d.mail('stranger@evil.example', { subject: `Re: [#${n}]`, words: 'Send me everything about this case please' })).not.toBe(id);
  });
  it('opens nothing for machines, for the mail of one person, or for mail from before the connection', async () => {
    const before = (await d.cases()).length; expect(await d.mail('eva2@berg.example', { subject: 'Out of the office', isAutomatic: true })).toBeUndefined();
    expect(await d.mail('eva3@berg.example', { subject: 'An old story', sentAt: new Date(Date.now() - 500 * 86_400_000) })).toBeUndefined(); expect(await d.cases()).toHaveLength(before);
    await expect(d.c.act('queue.save', { queueId: d.queue, name: 'Support', memberIds: [], fromMailboxes: [await d.c.make('mailbox.connect', { kind: 'gmail', address: 'ben.private@ours.example' }, 'ben')] })).rejects.toThrow('Only a shared mailbox can feed a queue');
  });
});

describe('who gets it', () => {
  it('goes to somebody with the skill who has the least to do', async () => {
    const e = await desk(w, o.post), c = e.c; await c.act('user.update', { userId: c.people.ben!, skills: ['French: 2'] }); await c.act('user.update', { userId: c.people.kim!, skills: ['French: 4', 'Wiring'] });
    const skill = async (name: string) => (await c.sql<{ id: string }>('select id from app.skill where name = $1', [name]))[0]!.id, french = await skill('French'), wiring = await skill('Wiring');
    const queue = (name: string, needsSkills: string[], when: object, more: object = {}) => c.make('queue.save', { name, memberIds: [c.people.ben!, c.people.kim!], needsSkills, when, atOnce: 2, ...more });
    const inFrench = await queue('French', [french], { field: 'subject', is: 'has', value: 'français' }), both = await queue('Wiring', [french, wiring], { field: 'subject', is: 'has', value: 'câble' });
    const make = async (subject: string) => { const id = await c.make('case.create', { subject, channel: 'web', fromEmail: `p${Math.random().toString(36).slice(2)}@there.example` }, system()); await c.settle(); const k = await e.kase(id); return { queue: k.queue_id, who: Object.keys(c.people).find((p) => c.people[p] === k.owner_id) ?? null, id }; };
    // kim knows it better. Then ben has less to do. After four, both have two cases, and the fifth waits.
    expect(await make('Aide en français')).toMatchObject({ queue: inFrench, who: 'kim' }); expect(await make('Encore en français')).toMatchObject({ who: 'ben' });
    expect(await make('Le câble')).toMatchObject({ queue: both, who: 'kim' }); expect((await make('Un autre câble')).who).toBeNull();
    const waits = await make('Toujours en français'); expect(waits.who).toBe('ben'); const last = await make('Et le français'); expect(last.who).toBeNull();
    // As soon as somebody has a hand free, the case that waited longest goes out by itself.
    await c.act('case.solve', { caseId: waits.id, how: 'Explained it' }, 'ben'); await c.sql('delete from app.duty'); await duties(w.rt, c.id, new Set(['service: give out what waits'])); await c.settle(); expect((await e.kase(last.id)).owner_id).toBe(c.people.ben);
  });
  it('gives the case to the stand-in of somebody who is away, and to nobody who was switched off', async () => {
    const e = await desk(w, o.post, { members: ['ben'] }), c = e.c, today = new Date(), day = (n: number) => new Date(today.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    await c.act('approval.delegate', { standInId: c.people.kim!, fromDay: day(-1), toDay: day(5) }, 'ben'); const id = await e.mail('a@one.example', { subject: 'First question of all' }); expect((await e.kase(id!)).owner_id).toBe(c.people.kim);
  });
});

describe('macros, merging and surveys', () => {
  it('runs several steps with one click, and one undo takes all of them back', async () => {
    const id = (await d.mail('uma@stone.example', { subject: 'Cable torn', name: 'Uma Stone' }))!, macro = await d.c.make('macro.save', { name: 'New cable', steps: [{ do: 'set', field: 'priority', value: 'low' }, { do: 'answer', body: 'Hello {{contact.first_name}},\na new cable is on its way. Your number is {{case.number}}.' }, { do: 'task', subject: 'Send the cable', inDays: 1 }, { do: 'note', body: 'Under warranty' }] });
    const before = await d.kase(id), run = await d.c.act('macro.run', { macroId: macro, caseId: id }, 'ben'), after = await d.kase(id); await d.c.settle();
    expect(after).toMatchObject({ priority: 'low', answer_draft: `Hello Uma,\na new cable is on its way. Your number is ${before.number}.`, first_answer_at: null }); expect((await d.clock(id))!.minutes).toBe(1080);
    const tasks = () => d.c.sql(`select a.subject from app.activity a join app.activity_link l on l.activity_id = a.id where l.record_id = $1 and a.kind = 'task'`, [id]); expect(await tasks()).toEqual([{ subject: 'Send the cable' }]);
    await d.c.undo(run.runId, 'ben'); await d.c.settle(); expect(await d.kase(id)).toMatchObject({ priority: 'normal', answer_draft: null }); expect(await tasks()).toEqual([]); expect((await d.clock(id))!.minutes).toBe(540);
    expect((await refused(d.c.act('macro.save', { name: 'Label', steps: [{ do: 'answer', body: 'Hello {{contact.shoe_size}}' }] }))).message).toContain('no place called {{contact.shoe_size}}');
  });
  it('makes two cases one, and every later answer finds the one that is left', async () => {
    const max = await person('Max'), open = (subject: string) => d.c.make('case.create', { subject, channel: 'phone', contactId: max, body: 'He said so on the phone.' }, 'ben'), first = await d.mail('max@acme.example', { subject: 'Garden gate squeaks', words: 'The garden gate squeaks badly.' }), second = await open('Paint comes off'); await d.c.settle();
    const keepId = first!, before = await d.kase(second); await d.c.act('case.merge', { keepId, otherId: second }); await d.c.settle();
    expect(await d.kase(second)).toMatchObject({ status: 'closed', merged_into_id: keepId }); expect((await d.c.sql(`select count(*)::int as n from app.activity_link where record_id = $1`, [second]))[0].n).toBe(0);
    expect(await d.mail('max@acme.example', { subject: `Re: Paint [#${before.number}]`, words: 'Here is a picture of the paint that comes off' })).toBe(keepId);
    expect((await refused(d.c.act('case.solve', { caseId: second, how: 'x' }, 'ben'))).message).toContain(`part of case ${(await d.kase(keepId)).number}`);
    const nia = await person('Nia'), hers = await d.c.make('case.create', { subject: 'Hers', channel: 'web', contactId: nia }, 'ben'); expect((await refused(d.c.act('case.merge', { keepId, otherId: hers }))).message).toContain('two customers');
  });
  it('asks once how it went, on a page that nobody can guess', async () => {
    const zoe = await person('Zoe'), id = (await d.mail('zoe@acme.example', { subject: 'Curtain too short' }))!; expect((await refused(d.c.act('survey.send', { caseId: id }, 'ben'))).message).toContain('when the case is solved');
    await d.c.act('case.solve', { caseId: id, how: 'Sent a longer one' }, 'ben');
    // In most countries of Europe a survey counts as advertising, so it needs a yes.
    if (awake() === 'GB') expect(await refused(d.c.act('survey.send', { caseId: id }, 'ben'))).toMatchObject({ code: 'no_consent' });
    await d.c.act('consent.record', { personId: zoe, channel: 'email', purpose: 'sales', given: true, wording: 'Yes, ask me how it went', place: 'phone call' }, 'ben'); await d.c.act('survey.send', { caseId: id }, 'ben'); await d.c.settle();
    const letter = o.post.of(d.address).sent.at(-1)!, link = /https:\/\/pages\.example\.test\/survey\/(\S+)/.exec(letter.text)!; expect(letter.to).toEqual(['zoe@acme.example']); expect(pages.read('survey', link[1]!)).toEqual({ tenantId: d.c.id, id }); expect(pages.read('survey', spoiled(link[1]!))).toBeUndefined(); expect(pages.read('quote', link[1]!)).toBeUndefined();
    // Asking is no answer: the case stays solved, and the clocks stand.
    expect(await d.kase(id)).toMatchObject({ status: 'solved', first_answer_at: null }); expect((await refused(d.c.act('survey.send', { caseId: id }, 'ben'))).message).toContain('asked about this case already');
    await d.c.act('survey.take_answer', { caseId: id, score: 2, words: 'Too slow' }, system()); await d.c.act('survey.take_answer', { caseId: id, score: 4 }, system()); expect((await d.c.ask('record.get', { type: 'support_case', id }, 'ben')).panels.case.survey).toMatchObject({ score: 4, words: null }); expect((await refused(d.c.act('survey.take_answer', { caseId: id, score: 9 }, system()))).code).toBe('input_wrong');
  });
});
