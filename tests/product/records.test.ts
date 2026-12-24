// Companies, people and leads, their timeline, duplicates, imports and exports.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readCsv, shapeOf } from '../../src/core/csv.ts';
import { workOn } from '../../src/core/jobs.ts';
import { readXlsx, writeXlsx } from '../../src/core/xlsx.ts';
import { receiveFile } from '../../src/objects/files.ts';
import { alike } from '../../src/records/duplicates.ts';
import { amountOf, dateOf } from '../../src/records/imports.ts';
import { customer, refused, store, world, type Customer, type World } from './world.ts';

let w: World; const s = store();
beforeAll(async () => { w = await world({ files: s.files, scanner: s.scanner }); });
afterAll(() => w.close());
const get = (c: Customer, type: string, id: string, who = 'admin') => c.ask('record.get', { type, id }, who);
const upload = async (c: Customer, text: string | Buffer, name = 'list.csv', who = 'admin') => (await receiveFile(w.rt, c.id, c.people[who]!, { name, mediaType: 'text/csv', bytes: Buffer.from(text) })).uploadId;
const pipeline = async (c: Customer) => { await c.sql(`with p as (insert into app.pipeline (tenant_id, name) values (app.tenant(), 'Sales') returning id) insert into app.stage (tenant_id, pipeline_id, name, position, kind) select app.tenant(), id, x.n, x.p, x.k from p, (values ('New', 1, 'open'), ('Talks', 2, 'open'), ('Won', 3, 'won')) x (n, p, k)`); };

describe('people and companies', () => {
  it('puts a person at companies, and changes that list later', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), a = await c.make('account.create', { name: 'Acme' }, 'rina'), b = await c.make('account.create', { name: 'Beta' }, 'rina'), other = await c.make('account.create', { name: 'Sam only' }, 'sam');
    const p = await c.make('contact.create', { name: 'Eva Roth', email: 'Eva@Acme.example', phone: '0151 234 5678', custom: { country: 'DE' }, accountIds: [a] }, 'rina');
    expect((await get(c, 'contact', p, 'rina')).record).toMatchObject({ email: 'eva@acme.example', email_as_typed: 'Eva@Acme.example', phone: '+491512345678', owner_id: c.people.rina });
    expect(await refused(c.act('contact.create', { name: 'X', accountIds: [other] }, 'rina'))).toMatchObject({ code: 'not_found' });
    const run = await c.act('contact.update', { contactId: p, version: 1, change: { accountIds: [b] } }, 'rina');
    expect((await c.sql('select account_id as id from app.account_contact where contact_id = $1', [p]))).toEqual([{ id: b }]);
    expect(await refused(c.act('contact.update', { contactId: p, version: 1, change: { name: 'Eva' } }, 'rina'))).toMatchObject({ code: 'changed_meanwhile' });
    await c.undo(run.runId, 'rina'); expect((await c.sql('select account_id as id from app.account_contact where contact_id = $1', [p]))).toEqual([{ id: a }]);
    expect(await refused(c.act('contact.create', { name: 'X', email: 'not an address' }))).toMatchObject({ code: 'input_wrong', details: { fields: [{ field: 'email' }] } });
  });
  it('turns a lead into a person, a company and a deal, and its history moves with it', async () => {
    const c = await customer(w, { rina: 'Sales' }); await pipeline(c);
    const l = await c.make('lead.create', { name: 'Eva Roth', email: 'eva@roth.example', company: 'Roth Metall', source: 'fair' }, 'rina');
    const note = await c.make('activity.log', { kind: 'call', subject: 'First call', happenedAt: '2027-01-02T10:00:00Z', records: [{ type: 'lead', id: l }] }, 'rina');
    await c.act('lead.update', { leadId: l, version: 1, change: { status: 'qualified' } }, 'rina');
    const run = await c.act('lead.convert', { leadId: l, makeDeal: true }, 'rina'), to = run.result.converted_to as { accountId: string; contactId: string; dealId: string }; await c.settle();
    expect((await get(c, 'deal', to.dealId, 'rina')).record).toMatchObject({ name: 'Roth Metall: new deal', account_id: to.accountId, $names: { account_id: 'Roth Metall', stage_id: 'New' } });
    expect((await get(c, 'account', to.accountId, 'rina')).record).toMatchObject({ name: 'Roth Metall', domain: 'roth.example' });
    expect((await get(c, 'contact', to.contactId, 'rina')).timeline.map((x: any) => x.words)).toContain('First call');
    expect((await c.sql('select count(*)::int as n from app.activity_link where activity_id = $1', [note]))[0]).toEqual({ n: 4 });
    expect(await refused(c.act('lead.convert', { leadId: l, makeDeal: true }, 'rina'))).toMatchObject({ code: 'rule_broken' });
    expect(await refused(c.act('lead.update', { leadId: l, version: 3, change: { name: 'X' } }, 'rina'))).toMatchObject({ code: 'rule_broken' });
    // The same person comes back as a new lead: the person is used again.
    const l2 = await c.make('lead.create', { name: 'Eva Roth', email: 'eva@roth.example' }, 'rina'), again = await c.act('lead.convert', { leadId: l2, accountId: to.accountId, makeDeal: false }, 'rina');
    expect(again.result.converted_to).toEqual({ accountId: to.accountId, contactId: to.contactId });
    await c.undo(run.runId, 'rina').catch((e: Error) => expect(e.message).toContain('since'));
    const l3 = await c.make('lead.create', { name: 'Tom', email: 'tom@gmail.com' }, 'rina'), third = await c.act('lead.convert', { leadId: l3, makeDeal: true, dealName: 'Tom\'s deal' }, 'rina'), t3 = third.result.converted_to as { accountId: string; dealId: string };
    expect((await get(c, 'account', t3.accountId, 'rina')).record.domain).toBeNull();
    await c.undo(third.runId, 'rina'); expect((await get(c, 'lead', l3, 'rina')).record).toMatchObject({ status: 'new', converted_to: null }); expect((await get(c, 'deal', t3.dealId)).record.deleted).toBe(true);
  });
  it('keeps a private entry private, and gives a task to a colleague', async () => {
    const c = await customer(w, { rina: 'Sales', vera: 'Sales manager', sam: 'Sales' }), a = await c.make('account.create', { name: 'Acme' }, 'rina'), record = { type: 'account', id: a };
    await c.act('activity.log', { kind: 'note', body: 'He is ill', happenedAt: '2027-01-02T10:00:00Z', records: [record], isPrivate: true }, 'rina'); await c.settle();
    expect((await get(c, 'account', a, 'rina')).timeline.map((x: any) => x.words)).toContain('He is ill');
    expect(JSON.stringify((await get(c, 'account', a)).timeline)).not.toContain('ill');
    expect((await c.ask('record.find', { type: 'any', words: 'ill' })).rows).toEqual([]);
    const t = await c.make('task.create', { subject: 'Call back', dueAt: '2027-01-05T09:00:00Z', ownerId: c.people.sam!, records: [record] }, 'rina');
    expect(await refused(c.act('task.complete', { taskId: t }, 'vera'))).toBeTruthy();
    const run = await c.act('task.complete', { taskId: t }, 'sam'); expect(await refused(c.act('task.complete', { taskId: t }, 'sam'))).toMatchObject({ code: 'rule_broken' });
    await c.undo(run.runId, 'sam'); expect((await get(c, 'activity', t, 'sam')).record.done_at).toBeNull();
  });
});

describe('duplicates', () => {
  it('compares names the way people read them', () => {
    expect(alike('Acme GmbH', 'ACME, Inc.', true)).toBe(1); expect(alike('Weber, Anna', 'Anna Weber')).toBe(1); expect(alike('Müller Maschinenbau', 'Mueller Maschinenbau GmbH', true)).toBeGreaterThan(0.8);
    expect(alike('Brightwell Software', 'Brighton Bakery', true)).toBeLessThan(0.5); expect(alike('A.C.M.E.', 'Acme', true)).toBe(1);
  });
  it('finds pairs by itself, remembers a no, and lets the rule choose the values of a merge', async () => {
    const c = await customer(w, { rina: 'Sales' });
    const a = await c.make('account.create', { name: 'Acme GmbH', domain: 'acme.example' }), b = await c.make('account.create', { name: 'ACME', domain: 'acme.example', country: 'DE' }), x = await c.make('account.create', { name: 'Acne Skin Care' });
    const p = await c.make('contact.create', { name: 'Eva Roth', email: 'eva@acme.example' }), q = await c.make('contact.create', { name: 'E. Roth', email: 'eva@acme.example' }); await c.settle();
    const pairs = (await c.ask('duplicate.find', { type: 'account' })).pairs;
    expect(pairs).toEqual([expect.objectContaining({ sureness: 0.98, because: ['the same web domain', 'the same name'], first: expect.objectContaining({ name: expect.stringMatching(/acme/i) }) })]);
    expect((await c.ask('duplicate.find', { type: 'contact', id: p })).pairs[0]).toMatchObject({ second: { id: q }, because: ['the same email', 'a name that looks alike'] });
    expect((await c.ask('duplicate.find', { type: 'account' }, 'rina')).pairs).toEqual([]);                       // two companies that Rina can't see
    const people = (await c.ask('duplicate.find', { type: 'contact' })).pairs[0];
    await c.act('duplicate.dismiss', { pairId: people.pairId }); await c.act('contact.update', { contactId: p, version: 1, change: { name: 'Eva M. Roth' } }); await c.settle();
    expect((await c.ask('duplicate.find', { type: 'contact' })).pairs).toEqual([]); expect((await c.ask('duplicate.find', { type: 'contact', id: p })).pairs).toEqual([]);
    await c.act('duplicate_rule.save', { type: 'account', compare: [{ field: 'domain', how: 'same', points: 0.9 }, { field: 'name', how: 'similar', points: 0.8 }], sureFrom: 0.9, maybeFrom: 0.7, whichWins: { '*': 'kept', name: 'longest' } });
    const run = await c.act('record.merge', { type: 'account', keepId: b, otherId: a }); await c.settle();
    expect((await get(c, 'account', b)).record).toMatchObject({ name: 'Acme GmbH', country: 'DE' }); expect((await c.ask('duplicate.find', { type: 'account' })).pairs).toEqual([]);
    await c.undo(run.runId); await c.settle(); expect((await c.ask('duplicate.find', { type: 'account' })).pairs.length).toBe(1); expect(x).toBeTruthy();
  });
});

describe('imports', () => {
  it('reads amounts, dates and files the way people write them', () => {
    for (const [t, a, cur] of [['1.234,50 €', '1234.50', 'EUR'], ['$1,234.50', '1234.50', 'USD'], ['1,234', '1234', undefined], ['12,5', '12.5', undefined], ['1.234.567', '1234567', undefined], ['CHF 99', '99', 'CHF'], ['-3.5', '-3.5', undefined]] as const) expect(amountOf(t), t).toEqual({ amount: a, ...(cur ? { currency: cur } : {}) });
    expect([dateOf('31.12.2026', false), dateOf('12/31/2026', true), dateOf('2026-02-30', false), dateOf('1.2.27', false)]).toEqual(['2026-12-31', '2026-12-31', undefined, '2027-02-01']);
    const text = Buffer.from('\ufeffName;Note\r\n"Weber; Anna";"says ""hi""\nand more"\r\n\r\nTom;x'), shape = shapeOf(text), rows = readCsv(text, shape, shape.skip, true);
    expect(rows.map((r) => r.cells)).toEqual([['Name', 'Note'], ['Weber; Anna', 'says "hi"\nand more'], ['Tom', 'x']]);
    for (let cut = 1; cut < text.length; cut += 1) { const first = readCsv(text.subarray(0, cut), shape, shape.skip, false), at = first.at(-1)?.end ?? shape.skip; expect([...first, ...readCsv(text, shape, at, true)].map((r) => r.cells), String(cut)).toEqual(rows.map((r) => r.cells)); }
    const old = Buffer.from('Name,City\nJ\xf6rg,K\xf6ln', 'latin1'); expect(readCsv(old, shapeOf(old), 0, true)[1]!.cells).toEqual(['Jörg', 'Köln']);
    expect(readXlsx(writeXlsx(['Name', 'Seats', 'Note'], [['Müller & Söhne', 12.5, 'a < b'], ['Tom', null, '']]))).toEqual([['Name', 'Seats', 'Note'], ['Müller & Söhne', '12.5', 'a < b'], ['Tom', '', '']]);
  });
  it('maps, tries, runs and undoes a file, and gives back the rows to repair', async () => {
    const c = await customer(w, { vera: 'Sales manager' });
    await c.act('field.create', { type: 'contact', name: 'budget', label: 'Budget', kind: 'money', holdsPersonalData: false, canFilter: true });
    const old = await c.make('contact.create', { name: 'Eva Roth', email: 'eva@roth.example', phone: '+49301234567' }); await c.settle();
    const csv = 'Full name;E-Mail;Firma;Land;Budget;Betreuer;Junk\nEva M. Roth;EVA@roth.example;Roth Metall;Germany;1.200,50 €;vera@example.test;a\nTom Berg;tom@berg.example;Roth Metall;Austria;99;;b\n;nobody@x.example;;;;;c\nAnna;anna(at)x;;;;;d\nTom B;tom@berg.example;;;;;e\n';
    const uploadId = await upload(c, csv), t = await c.ask('import.preview', { uploadId, type: 'contact' });
    expect(t).toMatchObject({ rowsRead: 5, rowsChecked: 5, wouldAdd: 1, wouldChange: 1 });
    expect(Object.fromEntries(t.columns.map((x: any) => [x.column, x.field]))).toEqual({ 'Full name': 'name', 'E-Mail': 'email', Firma: 'company_name', Land: 'country', Budget: 'budget', Betreuer: 'owner_id', Junk: undefined });
    expect(t.problems).toEqual([{ row: 4, column: 'Full name', why: 'is missing' }, { row: 5, column: 'E-Mail', why: expect.stringContaining('not an email address') }]);
    expect((await c.sql('select count(*)::int as n from app.contact'))[0]).toEqual({ n: 1 });              // the try left nothing behind
    const run = await c.act('import.start', { jobId: t.jobId }); await c.settle();
    const job = await c.ask('job.get', { jobId: run.jobId! }); expect(job).toMatchObject({ state: 'done', done: 5, fileId: expect.any(String) });
    expect((await c.sql('select result from app.job where id = $1', [run.jobId]))[0].result).toEqual({ type: 'contact', added: 1, changed: 1, skipped: 1, failed: 2 });
    expect((await get(c, 'contact', old)).record).toMatchObject({ name: 'Eva M. Roth', phone: '+49301234567', country: 'DE', budget: { amount: '1200.5', currency: 'EUR' }, owner_id: c.people.vera });
    expect(await c.sql(`select a.name, count(*)::int as n from app.account a join app.account_contact l on l.account_id = a.id group by 1`)).toEqual([{ name: 'Roth Metall', n: 2 }]);
    expect((await c.ask('record.find', { type: 'contact', filter: { field: 'budget', is: '>', value: 50 }, sort: { field: 'name' } })).rows.length).toBe(2);
    const link = await c.ask('file.get_link', { fileId: job.fileId }), errors = Buffer.from(s.all.get(link.link.split('test/')[1].split('?')[0])!).toString(); expect(errors).toContain('nobody@x.example'); expect(errors).toContain('What was wrong');
    expect((await c.ask('value.explain', { record: { type: 'contact', id: old }, field: 'name' })).older[0]).toMatchObject({ value: 'Eva Roth' });
    await c.act('contact.update', { contactId: old, version: 2, change: { country: 'FR' } });
    await c.undo(run.runId); await c.settle();
    expect((await get(c, 'contact', old)).record).toMatchObject({ name: 'Eva Roth', country: 'FR' }); expect((await get(c, 'contact', old)).record.budget ?? null).toBeNull(); expect((await c.ask('record.find', { type: 'contact' })).count).toBe(1);
    expect((await c.sql(`select problems from app.job where kind = 'import.undo'`))[0].problems).toEqual([{ record: old, why: 'Country was changed since, so it stayed' }]);
  });
  it('goes on at the next row after a kill, and writes no row twice', async () => {
    const c = await customer(w), n = 2300, lines = ['Name,Domain', ...Array.from({ length: n }, (_, i) => `Company ${i},c${i}.example`)].join('\n');
    const t = await c.ask('import.preview', { uploadId: await upload(c, lines), type: 'account' }); expect(t).toMatchObject({ rowsRead: n, wouldAdd: n });
    const run = await c.act('import.start', { jobId: t.jobId });
    // The worker dies after the third batch: its connection is gone in the middle of the fourth.
    const real = w.rt.db.transaction; let left = 5;
    (w.rt.db as { transaction: unknown }).transaction = (work: never) => { left -= 1; if (left < 0) throw new Error('the worker was killed'); return real(work); };
    await workOn(w.rt, c.id, run.jobId!).catch(() => undefined); (w.rt.db as { transaction: unknown }).transaction = real;
    const half = (await c.sql('select count(*)::int as n from app.account'))[0].n; expect(half).toBeGreaterThan(0); expect(half).toBeLessThan(n);
    await c.sql(`update app.job set locked_until = null, next_at = now() where id = $1`, [run.jobId]); await c.settle();
    expect(await c.sql('select count(*)::int as n, count(distinct domain)::int as d, (select count(*)::int from app.import_row) as r from app.account')).toEqual([{ n, d: n, r: n }]);
    expect(await refused(c.act('import.start', { jobId: t.jobId }))).toMatchObject({ code: 'rule_broken' });
  });
});

describe('exports', () => {
  it('writes only what this person sees, in both formats, and ends after a week', async () => {
    const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: 'Sales' });
    for (const [n, o] of [['Acme', 'rina'], ['=cmd()', 'rina'], ['Sam only', 'sam']] as const) await c.make('account.create', { name: n, country: 'DE' }, o); await c.settle();
    expect(await refused(c.act('export.start', { type: 'account', filter: {}, columns: ['name'], format: 'csv' }, 'rina'))).toMatchObject({ code: 'not_allowed' });
    const run = await c.act('export.start', { type: 'account', filter: {}, columns: ['name', 'country'], format: 'csv' }, 'vera'); await c.settle();
    const mine = (await c.ask('job.get', { jobId: run.jobId! }, 'vera')).fileId, k0 = (await c.sql('select store_key as k from app.file where id = $1', [mine]))[0].k;
    expect(Buffer.from(s.all.get(k0)!).toString().split('\r\n').sort()).toEqual(['', 'Acme,DE', "'=cmd(),DE", '\ufeffName,Country'].sort());                     // Sam's company isn't hers to see
    expect(await refused(c.ask('file.get_link', { fileId: mine }, 'rina'))).toMatchObject({ code: 'not_found' });
    const done = await c.act('export.start', { type: 'account', filter: { field: 'owner_id', is: '=', value: c.people.rina! }, columns: ['name', 'owner_id'], format: 'csv' }); await c.settle();
    const fileId = (await c.ask('job.get', { jobId: done.jobId! })).fileId, key = (await c.sql('select store_key as k from app.file where id = $1', [fileId]))[0].k;
    expect(Buffer.from(s.all.get(key)!).toString()).toBe('\ufeffName,Owner\r\nAcme,Rina\r\n\'=cmd(),Rina\r\n'.replace('Acme,Rina\r\n\'=cmd(),Rina', '\'=cmd(),Rina\r\nAcme,Rina'));
    const x = await c.act('export.start', { type: 'account', filter: {}, columns: ['name'], format: 'xlsx' }); await c.settle();
    const k2 = (await c.sql('select f.store_key as k from app.file f join app.job j on j.file_id = f.id where j.id = $1', [x.jobId]))[0].k; expect(readXlsx(s.all.get(k2)!).length).toBe(4);
    await c.sql(`update app.export_job set ends_at = now() - interval '1 minute'`); await w.rt.duties.find((d) => d.name === 'records: delete old imports and exports')!.outside!(w.rt, c.id);
    expect(s.all.has(key)).toBe(false); expect(await refused(c.ask('file.get_link', { fileId }))).toMatchObject({ code: 'not_found' });
  });
});
