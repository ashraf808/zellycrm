// What every kind of record shares: fields, formulas, lists, search, history, links, files, merges and the bin.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { receiveFile } from '../../src/objects/files.ts';
import { customer, refused, store, world, type Customer, type World } from './world.ts';

let w: World; const s = store();
beforeAll(async () => { w = await world({ files: s.files, scanner: s.scanner }); });
afterAll(() => w.close());
const account = (c: Customer, name: string, more: object = {}, who = 'admin') => c.make('account.create', { name, ...more }, who);
const get = (c: Customer, type: string, id: string, who = 'admin') => c.ask('record.get', { type, id }, who);
const names = async (c: Customer, q: object, who = 'admin') => (await c.ask('record.find', q, who)).rows.map((r: { name: string }) => r.name);

describe('fields', () => {
  it('adds a kind of record with fields, rules and a form, without a release', async () => {
    const c = await customer(w, { rina: 'Sales' });
    const run = await c.act('object.create', { name: 'project', label: 'Project', labelMany: 'Projects', fields: [
      { name: 'budget', label: 'Budget', kind: 'money', canFilter: true }, { name: 'phase', label: 'Phase', kind: 'choice', settings: { choices: ['idea', 'build', 'done'] }, canFilter: true },
      { name: 'days', label: 'Days', kind: 'number', settings: { min: 0, max: 400 }, isNeeded: true }, { name: 'account', label: 'Customer', kind: 'link', settings: { to: 'account' }, canFilter: true }] });
    const acme = await account(c, 'Acme');
    const id = await c.make('custom_record.create', { type: 'project', name: 'New website', custom: { budget: { amount: '1200.50', currency: 'eur' }, phase: 'Build', days: 12, account: acme } });
    const got = await get(c, 'project', id);
    expect(got.record).toMatchObject({ name: 'New website', budget: { amount: '1200.5', currency: 'EUR' }, phase: 'build', days: 12, account: acme, $names: { account: 'Acme' } });
    expect(got.mayChange).toEqual(expect.arrayContaining(['name', 'budget', 'phase', 'days', 'owner_id']));
    expect(await refused(c.act('custom_record.create', { type: 'project', name: 'X', custom: { phase: 'party', days: 500 } }))).toMatchObject({ code: 'input_wrong', details: { fields: [{ field: 'phase' }, { field: 'days', why: 'is at most 400' }] } });
    expect(await refused(c.act('custom_record.create', { type: 'project', name: 'X' }))).toMatchObject({ code: 'rule_broken', details: { fields: [{ field: 'days' }] } });
    await c.act('custom_record.update', { recordId: id, version: got.version, change: { phase: 'done' } });
    expect(await refused(c.act('custom_record.update', { recordId: id, version: got.version, change: { phase: 'idea' } }))).toMatchObject({ code: 'changed_meanwhile', details: { version: 2 } });
    expect(await names(c, { type: 'project', filter: { field: 'budget', is: '>', value: 1000 } })).toEqual(['New website']);
    expect(await refused(c.act('object.delete', { type: 'project' }))).toMatchObject({ code: 'rule_broken', message: expect.stringContaining('1 Project') });
    expect(await refused(c.undo(run.runId))).toMatchObject({ code: 'no_undo' });
    expect(await refused(c.act('object.create', { name: 'account', label: 'X', labelMany: 'X' }))).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('object.create', { name: 'vehicle', label: 'X', labelMany: 'X' }, 'rina'))).toMatchObject({ code: 'not_allowed' });
  });
  it('works out formulas and roll-ups, and lets a list filter by them', async () => {
    const c = await customer(w);
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'seats', label: 'Seats', kind: 'number' });
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'size', label: 'Size', kind: 'formula', canFilter: true, settings: { formula: 'if(seats >= 100, "big", "small") & " " & country', gives: 'text' } });
    await c.act('object.create', { name: 'visit', label: 'Visit', labelMany: 'Visits', fields: [{ name: 'account', label: 'Customer', kind: 'link', settings: { to: 'account' }, canFilter: true }, { name: 'hours', label: 'Hours', kind: 'number' }] });
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'hours', label: 'Hours', kind: 'roll-up', canFilter: true, settings: { of: 'visit', via: 'account', how: 'sum', field: 'hours', when: { field: 'hours', is: '>', value: 1 } } });
    const a = await account(c, 'Acme', { country: 'DE', custom: { seats: 120 } }), b = await account(c, 'Small', { country: 'FR', custom: { seats: 3 } });
    expect((await get(c, 'account', a)).record).toMatchObject({ size: 'big DE' });
    const v = await c.make('custom_record.create', { type: 'visit', name: 'first', custom: { account: a, hours: 3 } });
    await c.make('custom_record.create', { type: 'visit', name: 'second', custom: { account: a, hours: 1 } }); await c.make('custom_record.create', { type: 'visit', name: 'third', custom: { account: a, hours: 2 } });
    await c.settle();
    expect((await get(c, 'account', a)).record).toMatchObject({ hours: 5 });
    expect(await names(c, { type: 'account', filter: { field: 'hours', is: '>=', value: 5 } })).toEqual(['Acme']);
    await c.act('custom_record.update', { recordId: v, version: 1, change: { account: b } }); await c.settle();
    expect([(await get(c, 'account', a)).record.hours, (await get(c, 'account', b)).record.hours]).toEqual([2, 3]);
    expect(await refused(c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'loop', label: 'Loop', kind: 'formula', settings: { formula: 'loop + 1' } }))).toMatchObject({ code: 'input_wrong' });
    const why = await c.ask('value.explain', { record: { type: 'account', id: a }, field: 'size' });
    expect(why).toMatchObject({ value: 'big DE', sources: [{ kind: 'formula', words: expect.stringContaining('Seats, Country') }] });
  });
  it('refuses a value that may exist only once, frees it with the record, and takes it back', async () => {
    const c = await customer(w);
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'vat', label: 'VAT number', kind: 'text', canFilter: true, settings: { unique: true } });
    const a = await account(c, 'One', { custom: { vat: 'DE 1' } });
    expect(await refused(account(c, 'Two', { custom: { vat: 'de 1' } }))).toMatchObject({ code: 'rule_broken', details: { fields: [{ field: 'vat' }] } });
    await c.act('record.delete', { record: { type: 'account', id: a }, version: 1 });
    const b = await account(c, 'Two', { custom: { vat: 'DE 1' } });
    expect(await refused(c.act('record.restore', { record: { type: 'account', id: a } }))).toMatchObject({ code: 'rule_broken' });
    await c.act('record.delete', { record: { type: 'account', id: b }, version: 1 });
    await c.act('record.restore', { record: { type: 'account', id: a } });
    expect(await names(c, { type: 'account', filter: { field: 'vat', is: '=', value: 'DE 1' } })).toEqual(['One']);
  });
  it('fills the index of a field that people want to search later, and keeps a field that something needs', async () => {
    const c = await customer(w);
    const f = await c.make('field.create', { type: 'account', holdsPersonalData: false, name: 'tier', label: 'Tier', kind: 'text' });
    for (const [n, t] of [['A', 'gold'], ['B', 'silver'], ['C', 'Gold']] as const) await account(c, n, { custom: { tier: t } });
    expect(await names(c, { type: 'account', filter: { field: 'tier', is: '=', value: 'gold' } })).toEqual(['A', 'C']);
    await c.act('field.update', { fieldId: f, canFilter: true }); await c.settle();
    expect((await c.sql('select count(*)::int as n from app.field_value'))[0]).toEqual({ n: 3 });
    expect(await names(c, { type: 'account', filter: { field: 'tier', is: '=', value: 'gold' } })).toEqual(['A', 'C']);
    await c.act('view.save', { type: 'account', name: 'Gold customers', filter: { field: 'tier', is: '=', value: 'gold' }, columns: ['name'] });
    await c.act('validation_rule.save', { type: 'account', name: 'Tier', mustBeTrue: { field: 'tier', is: 'filled' }, message: 'Every company needs a tier' });
    expect(await refused(c.act('field.delete', { fieldId: f }))).toMatchObject({ code: 'rule_broken', message: expect.stringMatching(/view "Gold customers" and rule "Tier"/) });
    expect(await refused(account(c, 'D'))).toMatchObject({ code: 'rule_broken', message: 'Every company needs a tier' });
  });
  it('gives a deleted field back with everything in it', async () => {
    const c = await customer(w), f = await c.make('field.create', { type: 'account', holdsPersonalData: false, name: 'tier', label: 'Tier', kind: 'text' }), a = await account(c, 'A', { custom: { tier: 'gold' } });
    const run = await c.act('field.delete', { fieldId: f });
    expect((await get(c, 'account', a)).record).not.toHaveProperty('tier');
    expect(await refused(c.ask('record.find', { type: 'account', filter: { field: 'tier', is: '=', value: 'gold' } }))).toMatchObject({ code: 'input_wrong' });
    await c.undo(run.runId);
    expect((await get(c, 'account', a)).record.tier).toBe('gold');
  });
});

describe('lists', () => {
  it('goes through pages without a gap or a double, also when values are missing or equal', async () => {
    const c = await customer(w, { rina: 'Sales', vera: { role: 'Sales' } });
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'size', label: 'Size', kind: 'number', canFilter: true });
    for (let i = 0; i < 25; i += 1) await account(c, `Company ${String(i).padStart(2, '0')}`, i % 3 ? { custom: { size: i % 4 } } : {}, i % 2 ? 'rina' : 'vera');
    for (const [who, sort, many] of [['admin', { field: 'size' }, 25], ['admin', { field: 'size', down: true }, 25], ['rina', { field: 'name' }, 12], ['vera', { field: 'size' }, 13], ['admin', undefined, 25], ['rina', { field: 'changed_at', down: true }, 12]] as const) {
      const seen: string[] = []; let after: string | undefined, sizes: (number | null)[] = [];
      do { const p = await c.ask('record.find', { type: 'account', ...(sort ? { sort } : {}), limit: 4, ...(after ? { after } : {}) }, who); expect(p).toMatchObject({ count: many, countIsExact: true }); seen.push(...p.rows.map((r: { id: string }) => r.id)); sizes = [...sizes, ...p.rows.map((r: { size?: number }) => r.size ?? null)]; after = p.next; } while (after);
      expect(new Set(seen).size, `${who} by ${sort?.field}`).toBe(many); expect(seen.length).toBe(many);
      if (sort?.field === 'size') { const full = sizes.filter((x): x is number => x !== null), down = 'down' in sort && sort.down; expect(full).toEqual([...full].sort((a, b) => (down ? b - a : a - b))); expect(sizes.slice(full.length).every((x) => x === null)).toBe(true); }
    }
  });
  it('shows each person their own records, through every way in', async () => {
    const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: 'Sales' });
    const mine = await account(c, 'Rina Industries', { domain: 'rina.example' }, 'rina'), other = await account(c, 'Sam Industries', {}, 'sam'); await c.settle();
    expect(await names(c, { type: 'account' }, 'rina')).toEqual(['Rina Industries']);
    expect(await names(c, { type: 'account', filter: { field: 'owner_id', is: '=', value: '@me' } }, 'admin')).toEqual([]);
    expect(await names(c, { type: 'account', words: 'indus' }, 'rina')).toEqual(['Rina Industries']);
    expect((await c.ask('record.find', { type: 'any', words: 'industries' }, 'rina')).rows).toEqual([expect.objectContaining({ type: 'account', id: mine, name: 'Rina Industries' })]);
    expect(await names(c, { type: 'account' }, 'vera')).toEqual(expect.arrayContaining(['Rina Industries']));
    expect(await refused(get(c, 'account', other, 'rina'))).toMatchObject({ code: 'not_found' });
    expect(await refused(c.ask('record.history', { record: { type: 'account', id: other } }, 'rina'))).toMatchObject({ code: 'not_found' });
    // One company is shared, and the search knows it within seconds.
    await c.act('record.share', { record: { type: 'account', id: other }, userId: c.people.rina!, access: 'read' }); await c.settle();
    expect(await names(c, { type: 'account', words: 'sam ind' }, 'rina')).toEqual(['Sam Industries']);
    expect((await get(c, 'account', other, 'rina')).mayChange).toEqual([]);
    expect(await refused(c.act('account.update', { accountId: other, version: 1, change: { name: 'Mine now' } }, 'rina'))).toMatchObject({ code: 'not_allowed' });
  });
  it('finds names with a typing mistake, an accent, a number and a part of a word', async () => {
    const c = await customer(w); await account(c, 'Müller Maschinenbau GmbH', { domain: 'mueller-bau.example' }); await account(c, 'Brightwell Software');
    await c.make('contact.create', { name: 'Zoë Brandt', email: 'zoe@brandt.example', phone: '+49 151 2345678' }); await c.settle();
    for (const [words, want] of [['muller masch', 'Müller Maschinenbau GmbH'], ['Müler Maschinenbau', 'Müller Maschinenbau GmbH'], ['mueller-bau.example', 'Müller Maschinenbau GmbH'], ['0151', undefined], ['zoe brandt', 'Zoë Brandt'], ['zoe@brandt.example', 'Zoë Brandt'], ['+49 (151) 234 5678', 'Zoë Brandt']] as const) {
      const rows = (await c.ask('record.find', { type: 'any', words })).rows; if (want) expect(rows[0]?.name, words).toBe(want); else expect(rows, words).toEqual([]);
    }
  });
  it('hides a field and a labelled value from a role, everywhere', async () => {
    const c = await customer(w, { rina: 'Sales', vera: 'Sales manager' });
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'margin', label: 'Margin', kind: 'number', canFilter: true });
    const sales = (await c.sql(`select id from app.role where name = 'Sales'`))[0].id, boss = (await c.sql(`select id from app.role where name = 'Sales manager'`))[0].id;
    const a = await account(c, 'Acme', { country: 'DE', custom: { margin: 30 } }, 'rina'); await account(c, 'Beta', { country: 'DE' }, 'rina');
    await c.act('role.update', { roleId: sales, hiddenFields: ['account.margin'] }); await c.settle();
    expect((await get(c, 'account', a, 'rina')).record).not.toHaveProperty('margin');
    for (const q of [{ filter: { field: 'margin', is: '>', value: 1 } }, { sort: { field: 'margin' } }, { columns: ['name', 'margin'] }]) expect(await refused(c.ask('record.find', { type: 'account', ...q }, 'rina')), JSON.stringify(q)).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('account.update', { accountId: a, version: 1, change: { margin: 1 } }, 'rina'))).toMatchObject({ code: 'not_allowed' });
    // A label on one value: the list neither shows it nor lets anybody guess it with a filter.
    await c.act('label.save', { name: 'board only', forRoles: [boss] }); await c.act('label.set', { record: { type: 'account', id: a }, field: 'country', label: 'board only', isOn: true }); await c.settle();
    expect((await c.ask('record.find', { type: 'account' }, 'rina')).rows.map((r: { name: string; country?: string }) => [r.name, r.country])).toEqual([['Acme', undefined], ['Beta', 'DE']]);
    expect(await names(c, { type: 'account', filter: { field: 'country', is: '=', value: 'DE' } }, 'rina')).toEqual(['Beta']);
    expect((await get(c, 'account', a, 'rina')).record).not.toHaveProperty('country');
    // A label on the whole record hides it.
    await c.act('label.set', { record: { type: 'account', id: a }, label: 'board only', isOn: true }); await c.settle();
    expect(await names(c, { type: 'account' }, 'rina')).toEqual(['Beta']);
    expect(await refused(get(c, 'account', a, 'rina'))).toMatchObject({ code: 'not_found' });
    expect((await c.ask('record.find', { type: 'any', words: 'acme' }, 'rina')).rows).toEqual([]);
  });
  it('saves a view for a team, and shows it to nobody else', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), team = await c.make('team.save', { name: 'North' });
    await c.act('user.update', { userId: c.people.sam!, teamId: team }); await c.settle();
    const v = await c.make('view.save', { type: 'account', name: 'Big ones', filter: { field: 'country', is: '=', value: 'DE' }, columns: ['name', 'country'], sort: { field: 'name' }, sharedWith: [team] }, 'rina');
    expect(await names(c, { type: 'saved_view' }, 'sam')).toEqual(['Big ones']);
    expect(await refused(c.act('view.delete', { viewId: v }, 'sam'))).toMatchObject({ code: 'not_allowed' });
    expect(await refused(c.act('view.save', { type: 'account', name: 'Bad', filter: { field: 'nothing', is: '=', value: 1 }, columns: ['name'] }, 'rina'))).toMatchObject({ code: 'input_wrong' });
    const run = await c.act('view.delete', { viewId: v }, 'rina'); expect(await names(c, { type: 'saved_view' }, 'rina')).toEqual([]);
    await c.undo(run.runId, 'rina'); expect(await names(c, { type: 'saved_view' }, 'rina')).toEqual(['Big ones']);
  });
});

describe('history, links and files', () => {
  it('shows who changed what, and takes one change back', async () => {
    const c = await customer(w, { rina: 'Sales' }), a = await account(c, 'Acme', { country: 'DE' }, 'rina');
    const run = await c.act('account.update', { accountId: a, version: 1, change: { name: 'Acme AG', country: 'AT' } }, 'rina');
    const h = await c.ask('record.history', { record: { type: 'account', id: a } }, 'rina');
    expect(h.changes.map((x: any) => [x.field, x.from, x.to, x.by.name, x.runId === run.runId]).sort()).toEqual([['country', 'DE', 'AT', 'Rina', true], ['name', 'Acme', 'Acme AG', 'Rina', true]]);
    expect((await get(c, 'account', a)).timeline[0]).toMatchObject({ kind: 'change', by: { name: 'Rina' } });
    await c.undo(run.runId, 'rina'); expect((await get(c, 'account', a)).record).toMatchObject({ name: 'Acme', country: 'DE' });
  });
  it('hands records to a colleague, and the old owner loses them', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), a = await account(c, 'Acme', {}, 'rina');
    const p = await c.make('contact.create', { name: 'Eva', accountIds: [a] }, 'rina');
    const run = await c.act('record.change_owner', { records: [{ type: 'account', id: a }, { type: 'contact', id: p }], ownerId: c.people.sam! }, 'rina'); await c.settle();
    expect(await names(c, { type: 'account' }, 'rina')).toEqual([]); expect(await names(c, { type: 'contact' }, 'sam')).toEqual(['Eva']);
    await c.undo(run.runId); await c.settle(); expect(await names(c, { type: 'account' }, 'rina')).toEqual(['Acme']);
    expect(await refused(c.act('account.update', { accountId: a, version: 3, change: { ownerId: c.people.sam! } }, 'rina'))).toMatchObject({ code: 'input_wrong' });
  });
  it('links two records with a kind of link that the admin added', async () => {
    const c = await customer(w), a = await account(c, 'Mother'), b = await account(c, 'Daughter');
    await c.act('link_type.create', { name: 'pays_for', fromType: 'account', toType: 'account', words: 'pays for', wordsBack: 'is paid by' });
    const l = await c.make('link.create', { linkType: 'pays_for', fromId: a, toId: b });
    expect((await get(c, 'account', b)).links).toEqual(expect.arrayContaining([expect.objectContaining({ id: a, name: 'Mother' })]));
    expect(await refused(c.act('link.create', { linkType: 'pays_for', fromId: a, toId: b }))).toMatchObject({ code: 'rule_broken' });
    await c.act('link.end', { linkId: l }); expect((await get(c, 'account', b)).links).toEqual([]);
  });
  it('opens a file only after the scan, and never an infected one', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), a = await account(c, 'Acme', {}, 'rina'), up = (text: string, name: string) => receiveFile(w.rt, c.id, c.people.rina!, { name, mediaType: 'application/pdf', bytes: Buffer.from(text) });
    const good = await up('hello', 'offer.pdf'), bad = await up('EICAR', 'bad.pdf'), record = { type: 'account', id: a };
    expect(await refused(c.act('file.attach', { record, uploadId: good.uploadId, name: 'offer.pdf' }, 'sam'))).toMatchObject({ code: 'not_found' });
    const run = await c.act('file.attach', { record, uploadId: good.uploadId, name: '../offer.pdf' }, 'rina'); await c.act('file.attach', { record, uploadId: bad.uploadId, name: 'bad.pdf' }, 'rina');
    expect(await refused(c.ask('file.get_link', { fileId: good.uploadId }, 'rina'))).toMatchObject({ code: 'still_running' });
    await c.settle();
    expect(await c.ask('file.get_link', { fileId: good.uploadId }, 'rina')).toMatchObject({ name: '__offer.pdf', bytes: 5, link: expect.stringContaining(c.id) });
    expect(await refused(c.ask('file.get_link', { fileId: good.uploadId }, 'sam'))).toMatchObject({ code: 'not_found' });
    expect(await refused(c.ask('file.get_link', { fileId: bad.uploadId }, 'rina'))).toMatchObject({ code: 'rule_broken' });
    expect([...s.all.keys()].filter((k) => k.startsWith(c.id)).length).toBe(1);
    await c.act('file.delete', { fileId: good.uploadId }); expect(await refused(c.ask('file.get_link', { fileId: good.uploadId }, 'rina'))).toMatchObject({ code: 'not_found' });
    expect(run.record.id).toBe(good.uploadId);
    expect(await refused(up('x', 'virus.exe'))).toMatchObject({ code: 'input_wrong' });
  });
});

describe('merge and bin', () => {
  it('merges two busy companies without a loss, and brings both back', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' });
    await c.act('field.create', { type: 'account', holdsPersonalData: false, name: 'vat', label: 'VAT', kind: 'text', canFilter: true, settings: { unique: true } });
    await c.act('object.create', { name: 'project', label: 'Project', labelMany: 'Projects', fields: [{ name: 'account', label: 'Customer', kind: 'link', settings: { to: 'account' } }] });
    const a = await account(c, 'Acme', { country: 'DE' }, 'rina'), b = await account(c, 'ACME GmbH', { domain: 'acme.example', custom: { vat: 'DE9' } }, 'sam');
    const stage = (await c.sql(`with p as (insert into app.pipeline (tenant_id, name) values (app.tenant(), 'Sales') returning id) insert into app.stage (tenant_id, pipeline_id, name, position) select app.tenant(), id, 'New', 1 from p returning id`))[0].id;
    for (const [x, o] of [[a, 'rina'], [b, 'sam'], [b, 'sam']] as const) await c.sql(`insert into app.deal (tenant_id, name, account_id, stage_id, owner_id) values (app.tenant(), 'Deal', $1, $2, $3)`, [x, stage, c.people[o]]);
    const p = await c.make('contact.create', { name: 'Eva', accountIds: [a, b] }, 'admin'), q = await c.make('contact.create', { name: 'Tom', accountIds: [b] }, 'sam'), note = await c.make('activity.log', { kind: 'note', subject: 'Met them', happenedAt: '2027-01-02T10:00:00Z', records: [{ type: 'account', id: b }] }, 'sam');
    const pr = await c.make('custom_record.create', { type: 'project', name: 'P', custom: { account: b } }); await c.settle();
    const before = await c.sql(`select (select jsonb_agg(to_jsonb(x) - 'version' - 'changed_at' - 'changed_by' order by id) from app.account x) as a, (select jsonb_agg(to_jsonb(x) order by account_id, contact_id) from app.account_contact x) as b, (select jsonb_agg(to_jsonb(x) order by id) from app.deal x) as c, (select jsonb_agg(to_jsonb(x)) from app.activity_link x) as d, (select jsonb_agg(to_jsonb(x)) from app.unique_value x) as e, (select jsonb_agg(custom) from app.custom_record) as f`);
    const run = await c.act('record.merge', { type: 'account', keepId: a, otherId: b }); await c.settle();
    const got = await get(c, 'account', a);
    expect(got.record).toMatchObject({ name: 'Acme', country: 'DE', domain: 'acme.example', vat: 'DE9' });
    expect((await c.sql('select distinct account_id as id, count(*)::int as n from app.deal group by 1'))).toEqual([{ id: a, n: 3 }]);
    expect((await c.sql('select contact_id as id from app.account_contact where account_id = $1', [a])).map((r) => r.id).sort()).toEqual([p, q].sort());
    expect((await c.sql('select record_id as id from app.activity_link where activity_id = $1', [note]))).toEqual([{ id: a }]);
    expect((await get(c, 'project', pr)).record.account).toBe(a);
    expect((await get(c, 'account', b, 'sam')).record).toMatchObject({ id: a });                     // the old number leads to the new record, and its owner still sees it
    expect(await names(c, { type: 'account', words: 'acme' }, 'sam')).toEqual(['Acme']);
    expect(await refused(c.act('record.restore', { record: { type: 'account', id: b } }))).toMatchObject({ code: 'rule_broken' });
    await c.undo(run.runId); await c.settle();
    expect(await c.sql(`select (select jsonb_agg(to_jsonb(x) - 'version' - 'changed_at' - 'changed_by' order by id) from app.account x) as a, (select jsonb_agg(to_jsonb(x) order by account_id, contact_id) from app.account_contact x) as b, (select jsonb_agg(to_jsonb(x) order by id) from app.deal x) as c, (select jsonb_agg(to_jsonb(x)) from app.activity_link x) as d, (select jsonb_agg(to_jsonb(x)) from app.unique_value x) as e, (select jsonb_agg(custom) from app.custom_record) as f`)).toEqual(before);
    expect(await names(c, { type: 'account', words: 'acme' }, 'rina')).toEqual(['Acme']);
  });
  it('closes the way back of a merge after 30 days', async () => {
    const c = await customer(w), a = await account(c, 'A'), b = await account(c, 'B'), run = await c.act('record.merge', { type: 'account', keepId: a, otherId: b, values: { name: 'AB' } });
    expect((await get(c, 'account', a)).record.name).toBe('AB');
    await w.pg.exec('reset role'); await w.pg.query(`update app.action_run set created_at = now() - interval '31 days' where id = $1`, [run.runId]); await w.pg.exec('set role crm_app');
    expect(await refused(c.undo(run.runId))).toMatchObject({ code: 'no_undo' });
  });
  it('doesn\'t delete a company with open work', async () => {
    const c = await customer(w), a = await account(c, 'A');
    const stage = (await c.sql(`with p as (insert into app.pipeline (tenant_id, name) values (app.tenant(), 'Sales') returning id) insert into app.stage (tenant_id, pipeline_id, name, position) select app.tenant(), id, 'New', 1 from p returning id`))[0].id;
    const d = (await c.sql(`insert into app.deal (tenant_id, name, account_id, stage_id) values (app.tenant(), 'Deal', $1, $2) returning id`, [a, stage]))[0].id;
    expect(await refused(c.act('record.delete', { record: { type: 'account', id: a }, version: 1 }))).toMatchObject({ code: 'rule_broken', message: expect.stringContaining('1 open deal') });
    await c.act('record.delete', { record: { type: 'deal', id: d }, version: 1 }); await c.act('record.delete', { record: { type: 'account', id: a }, version: 1 }); await c.settle();
    expect(await get(c, 'account', a)).toMatchObject({ record: { deleted: true }, mayChange: [] });
    expect((await c.ask('record.find', { type: 'any', words: 'A' })).rows).toEqual([]); expect(await names(c, { type: 'account' })).toEqual([]);
  });
});
