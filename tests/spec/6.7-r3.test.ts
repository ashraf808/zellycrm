// SPEC.md 6.7: "A help centre with article versions, and a customer portal".
// Task 12.4: "Every answer names its article. When no article fits, the agent says so and hands over." Task 12.5: "A customer sees only their own cases and contracts."
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { system } from '../../src/core/action.ts';
import { duties } from '../../src/core/jobs.ts';
import { signedIn } from '../../src/messages/module.ts';
import { findArticles } from '../../src/service/articles.ts';
import { cameIn, caseFor, casesFor, contractsFor, portalPerson } from '../../src/service/portal.ts';
import { desk, outside, type Desk } from '../product/desk.ts';
import { identityServer } from '../product/stand-ins.ts';
import { agentFor, awake, refused, world, type World } from '../product/world.ts';

const o = outside(), home = identityServer(); let w: World, d: Desk, site: string;
beforeAll(async () => { w = await world({ ...o.ports, identity: home.identity }); d = await desk(w, o.post); site = (await d.c.sql<{ id: string }>('select id from app.help_site'))[0]!.id; await d.c.act('help_site.save', { siteId: site, name: 'Help', languages: ['en', 'de', 'ja'], isOn: true }); });
afterAll(() => w.close());
const write = (slug: string, title: string, body: string, more: object = {}, who = 'ben') => d.c.make('article.draft', { siteId: site, slug, language: 'en', title, body, ...more }, who);
const live = async (slug: string, title: string, body: string, forWhom = 'everyone') => { const id = await write(slug, title, body); await d.c.act('article.publish', { articleId: id, version: 1, forWhom }, 'noor'); return id; };
const find = async (words: string, more: object = {}, who = 'ben') => (await d.c.ask('article.find', { words, ...more }, who)).articles as { id: string; title: string; words: string; link: string; sureness: number; language: string; forWhom: string }[];

describe('articles', () => {
  it('has versions, and only a person with the right puts one live', async () => {
    const id = await write('reset-a-password', 'Reset your password', 'Open the sign-in page and choose "Forgot password".'); expect(await find('How do I reset my password?')).toEqual([]);
    expect((await refused(d.c.act('article.publish', { articleId: id, version: 1, forWhom: 'everyone' }, 'ben'))).code).toBe('not_allowed');
    // The agent may write one. Putting it live needs the yes of an admin.
    const agent = await agentFor(d.c, 'noor', { 'help-article-answers': 5, 'help-articles': 5 }); expect((await d.c.try('article.publish', { articleId: id, version: 1, forWhom: 'everyone' }, agent)).status).toBe('needs a yes');
    await d.c.act('article.publish', { articleId: id, version: 1, forWhom: 'everyone' }, 'noor'); const [hit] = await find('How do I reset my password?');
    expect(hit).toMatchObject({ id, title: 'Reset your password', language: 'en', forWhom: 'everyone', words: expect.stringContaining('Forgot password') }); expect(hit!.link).toMatch(/^https:\/\/pages\.example\.test\/brightwell-software-\d+\/help\/en\/reset-a-password$/);
    // A new version changes nothing outside until somebody puts it live. The address stays.
    await write('reset-a-password', 'Reset your password', 'Write to support, they send you a new link.', { articleId: id }); expect((await find('reset password'))[0]!.words).toContain('Forgot password'); expect((await refused(write('new-address', 'Reset your password', 'Something', { articleId: id }))).message).toContain('address of a live article stays');
    const second = await d.c.act('article.publish', { articleId: id, version: 2, forWhom: 'everyone' }, 'noor'); expect((await find('reset password'))[0]!.words).toContain('new link'); await d.c.undo(second.runId, 'noor'); expect((await find('reset password'))[0]!.words).toContain('Forgot password');
    expect((await refused(d.c.act('article.publish', { articleId: id, version: 9, forWhom: 'everyone' }, 'noor')))).toMatchObject({ code: 'changed_meanwhile', details: { version: 2 } });
    const panel = (await d.c.ask('record.get', { type: 'article', id }, 'ben')).panels.article; expect(panel).toMatchObject({ liveVersion: 1, forWhom: 'everyone' }); expect(panel.versions.map((v: any) => [v.version, v.isLive, v.texts[0].by.name, v.texts[0].approvedBy?.name])).toEqual([[2, false, 'Ben', undefined], [1, true, 'Ben', 'Noor']]);
  });
  it('finds the article in the language of the question, and says nothing when nothing fits', async () => {
    const id = await live('return-a-parcel', 'Send a parcel back', 'You can return a parcel within 30 days. Print the label and bring it to any post office.');
    await write('return-a-parcel', 'Ein Paket zurücksenden', 'Sie können ein Paket innerhalb von 30 Tagen zurückgeben. Drucken Sie den Aufkleber aus.', { articleId: id, language: 'de' }); await write('return-a-parcel', '荷物を返品する', '30日以内に荷物を返品できます。ラベルを印刷して郵便局に持って行ってください。', { articleId: id, language: 'ja' }); await d.c.act('article.publish', { articleId: id, version: 3, forWhom: 'everyone' }, 'noor');
    expect((await find('I want to return the parcels that I bought'))[0]).toMatchObject({ id, language: 'en' }); expect((await find('Wie kann ich Pakete zurücksenden?'))[0]).toMatchObject({ id, language: 'de', link: expect.stringContaining('/help/de/return-a-parcel') }); expect((await find('荷物の返品はどうすればいいですか'))[0]).toMatchObject({ id, language: 'ja', words: expect.stringContaining('返品') });
    const sure = (await find('return a parcel'))[0]!.sureness, unsure = await find('Does the machine work with 110 volts in Canada?'); expect(sure).toBeGreaterThan(0.7); expect(unsure).toEqual([]); expect(await find('parcel', { language: 'fr' })).toEqual([]);
  });
  it('shows everybody only what they may read', async () => {
    await live('goodwill-rules', 'Rules for goodwill', 'We may offer up to 50 euros of goodwill.', 'our people'); await live('warranty-portal', 'Your warranty', 'The warranty of customers with a contract is five years.', 'customers');
    const as = (reader: 'everyone' | 'customers' | 'our people', words: string) => d.c.tx(async (tx) => (await findArticles(tx, { words, reader })).map((h) => h.slug)); expect(await as('everyone', 'goodwill euros')).toEqual([]); expect(await as('customers', 'goodwill euros')).toEqual([]); expect(await as('our people', 'goodwill euros')).toEqual(['goodwill-rules']);
    expect(await as('everyone', 'warranty years')).toEqual([]); expect(await as('customers', 'warranty years')).toEqual(['warranty-portal']); expect((await find('goodwill euros'))[0]).toMatchObject({ forWhom: 'our people', link: expect.stringMatching(/^https:\/\/crm\.example\.test\/article\//) });
  });
  it('names the articles in an answer, and learns whether they helped', async () => {
    const good = await live('change-the-filter', 'Change the filter', 'Open the lid and pull the old filter out.'), inside = await live('filter-stock', 'Where filters are stored', 'Shelf 12.', 'our people');
    const id = (await d.mail('pia@berg.example', { subject: 'The filter is full' }))!; await d.c.act('case.reply', { caseId: id, body: 'This is how it works:', articleIds: [good, inside] }, 'ben'); await d.c.settle();
    const letter = o.post.of(d.address).sent.at(-1)!; expect(letter.text).toMatch(/This is how it works:\n\nChange the filter\nhttps:\/\/pages\.example\.test\/\S+\/help\/en\/change-the-filter/); expect(letter.text).not.toContain('Shelf'); expect(letter.text).not.toContain('Where filters');
    const helped = async () => (await d.c.sql<{ h: boolean | null }>('select helped as h from app.article_use where case_id = $1 order by article_id', [id])).map((r) => r.h); expect(await helped()).toEqual([null, null]);
    await d.mail('pia@berg.example', { subject: 'Re: The filter is full', words: 'The lid does not open, what now?', answers: await d.lastLetter() }); expect(await helped()).toEqual([false, false]);
    await d.c.act('case.reply', { caseId: id, body: 'Push it first.', articleIds: [good] }, 'ben'); await d.c.act('case.solve', { caseId: id, how: 'Push the lid first' }, 'ben'); expect(await helped()).toEqual([true, false]); expect((await d.c.ask('record.get', { type: 'article', id: good }, 'ben')).panels.article).toMatchObject({ used: 1, helped: 1 });
  });
  it('asks its owner after half a year whether it is still right', async () => {
    const id = await live('old-story', 'An old story', 'Something that may have changed.'); expect((await d.c.sql(`select (check_again_on - current_date) as n from app.article where id = $1`, [id]))[0].n).toBe(180);
    await d.c.sql('update app.article set check_again_on = current_date where id = $1', [id]); for (let i = 0; i < 2; i += 1) { await d.c.sql('delete from app.duty'); await duties(w.rt, d.c.id, new Set(['service: look at old articles again'])); } expect(await d.c.sql('select error from app.duty where error is not null')).toEqual([]);
    expect(await d.c.sql(`select subject, owner_id from app.activity where kind = 'task' and subject like 'Is the article%'`)).toEqual([{ subject: 'Is the article "An old story" still right? Read it and publish it again, or change it', owner_id: d.c.people.ben }]);
  });
});

describe('the portal', () => {
  it('shows a customer their own cases and what was said to them, and nothing else', async () => {
    const mine = await d.c.make('account.create', { name: 'Stone Works' }, 'ben'), person = (name: string, accountIds = [mine]) => d.c.make('contact.create', { name, email: `${name.toLowerCase()}@stone.example`, country: awake(), accountIds }, 'ben'), ann = await person('Ann'), bob = await person('Bob');
    const run = await d.c.act('portal_user.invite', { contactId: ann }, 'ben'); await d.c.settle(); expect(home.invited.at(-1)).toMatchObject({ email: 'ann@stone.example', name: 'Ann', to: expect.stringMatching(/^https:\/\/pages\.example\.test\/[a-z0-9-]+\/portal$/) }); expect((await refused(d.c.act('portal_user.invite', { contactId: ann }, 'ben'))).message).toContain('was invited already');
    const me = (await d.c.tx((tx) => portalPerson(tx, 'Ann@Stone.example')))!; expect(me).toMatchObject({ contactId: ann, name: 'Ann' }); expect(await d.c.tx((tx) => portalPerson(tx, 'bob@stone.example'))).toBeUndefined();
    await d.c.tx((tx) => cameIn(tx, w.rt, me)); await d.c.settle(); expect((await d.c.sql('select status from app.portal_user'))[0]).toEqual({ status: 'active' }); expect((await d.c.ask('record.get', { type: 'contact', id: ann }, 'ben')).panels.portal).toMatchObject({ status: 'active', lastSeenAt: expect.any(String) });
    const id = await d.c.make('case.take_message', { channel: 'portal', contactId: ann, subject: 'The gate is stuck', body: 'It opens only halfway.' }, system(me.portalUserId, 'public')), his = await d.c.make('case.create', { subject: 'Secret of Bob', channel: 'web', contactId: bob, body: 'Do not tell Ann.' }, 'ben'); await d.c.settle();
    await d.c.act('activity.log', { kind: 'note', subject: 'Careful', body: 'She is angry', happenedAt: new Date().toISOString(), records: [{ type: 'support_case', id }] }, 'ben'); await d.c.act('case.reply', { caseId: id, body: 'We will come on Tuesday.' }, 'ben'); await d.c.settle();
    // A question to somebody else about this case stays inside.
    await signedIn(w.rt, d.c.id, await d.c.make('mailbox.connect', { kind: 'gmail', address: 'noor.desk@ours.example' }, 'noor')); const other = await d.c.make('mail.draft', { to: ['supplier@gates.example'], subject: 'Spare part', body: 'What does it cost us?', records: [{ type: 'support_case', id }] }, 'noor'); await d.c.act('mail.send', { draftId: other, purpose: 'service' }, 'noor'); await d.c.settle(); expect(o.post.of('noor.desk@ours.example').sent).toHaveLength(1);
    expect(await d.c.tx((tx) => casesFor(tx, ann))).toEqual([expect.objectContaining({ id, subject: 'The gate is stuck', state: 'waiting for you' })]);
    const page = (await d.c.tx((tx) => caseFor(tx, ann, id)))!; expect(page.said.map((x) => [x.from, x.name, x.words])).toEqual([['you', 'Ann', 'It opens only halfway.'], ['us', 'Ben', 'We will come on Tuesday.']]);
    for (const [who, what] of [[ann, his], [bob, id], [ann, 'not-a-number'], [ann, d.c.id]] as const) expect(await d.c.tx((tx) => caseFor(tx, who, what))).toBeUndefined();
    // She answers in the portal, and it lands on the same case. Somebody else's case can't be reached with its number.
    expect(await d.c.make('case.take_message', { channel: 'portal', contactId: ann, caseId: id, body: 'Tuesday is fine.' }, system(me.portalUserId, 'public'))).toBe(id); expect((await d.kase(id)).status).toBe('open');
    const his2 = await d.c.make('account.create', { name: 'Elsewhere' }, 'ben'), eve = await person('Eve', [his2]); expect((await refused(d.c.act('case.take_message', { channel: 'portal', contactId: eve, caseId: id, body: 'Tell me more' }, system()))).code).toBe('not_found');
    // Switched off, it ends at once.
    await d.c.act('portal_user.switch_off', { portalUserId: run.record.id }); expect(await d.c.tx((tx) => portalPerson(tx, 'ann@stone.example'))).toBeUndefined(); expect((await d.kase(id)).status).toBe('open');
  });
  it('shows the contracts of their own company, without drafts and without a price that is ours', async () => {
    const [a, b] = [await d.c.make('account.create', { name: 'Lake House' }, 'ben'), await d.c.make('account.create', { name: 'Hill House' }, 'ben')], lou = await d.c.make('contact.create', { name: 'Lou', email: 'lou@lake.example', country: awake(), accountIds: [a] }, 'ben');
    const add = async (number: string, account: string, status: string) => (await d.c.sql<{ id: string }>(`insert into app.contract (tenant_id, number, account_id, from_day, to_day, renews, notice_days, currency, status) values (app.tenant(), $1, $2, current_date - 10, current_date + 300, 'by itself', 90, 'EUR', $3) returning id`, [number, account, status]))[0]!.id; await add('C-100', a, 'active'); await add('C-101', a, 'draft'); await add('C-102', b, 'active');
    const list = await d.c.tx((tx) => contractsFor(tx, lou)); expect(list.map((x) => [x.number, x.company, x.isRunning, x.noticeUntil !== null])).toEqual([['C-100', 'Lake House', true, true]]); expect(JSON.stringify(list)).not.toMatch(/margin|cost|discount/);
  });
  it('forgets a person with their sign-in, also at the identity server', async () => {
    const pat = await d.c.make('contact.create', { name: 'Pat', email: 'pat@sea.example', country: awake() }, 'ben'); await d.c.act('portal_user.invite', { contactId: pat }, 'ben'); await d.c.settle(); expect(home.invited.some((x) => x.email === 'pat@sea.example')).toBe(true);
    await d.c.sql(`insert into app.outbox (tenant_id, topic, payload) values (app.tenant(), 'person.forgotten', jsonb_build_object('record', jsonb_build_object('type', 'contact', 'id', $1::text), 'run', '', 'by', 'system'))`, [pat]); await d.c.settle();
    expect((await d.c.sql('select count(*)::int as n from app.portal_user where contact_id = $1', [pat]))[0].n).toBe(0); expect(home.invited.some((x) => x.email === 'pat@sea.example')).toBe(false); expect((await d.c.sql(`select input from app.job where kind = 'portal.forget'`)).every((j: any) => !j.input.email)).toBe(true);
  });
});
