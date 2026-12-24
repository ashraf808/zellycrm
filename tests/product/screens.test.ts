// What the server adds for the screens: panels next to a record, cards with their values, and lists of settings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { receiveFile } from '../../src/objects/files.ts';
import { agentFor, customer, store, world, type Customer, type World } from './world.ts';

let w: World;
beforeAll(async () => { const { files, scanner } = store(); w = await world({ files, scanner }); });
afterAll(() => w.close());
const people = { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' } } as const;
const panels = async (c: Customer, type: string, id: string, who: string) => (await c.ask('record.get', { type, id }, who)).panels as Record<string, any>;

describe('next to a record', () => {
  it('shows its open tasks and its files, and says when a file is still being checked', async () => {
    const c = await customer(w, people), id = await c.make('account.create', { name: 'Tulip' }, 'rina'), about = { type: 'account', id };
    expect(await panels(c, 'account', id, 'rina')).not.toHaveProperty('tasks');
    const call = await c.make('task.create', { subject: 'Call back', dueAt: '2027-01-02T09:00:00Z', records: [about] }, 'rina'), done = await c.make('task.create', { subject: 'Already done', records: [about] }, 'rina');
    await c.act('task.complete', { taskId: done }, 'rina');
    const up = await receiveFile(w.rt, c.id, c.people.rina!, { name: 'plan.txt', mediaType: 'text/plain', bytes: Buffer.from('fine') });
    await c.act('file.attach', { record: about, name: 'plan.txt', uploadId: up.uploadId }, 'rina');
    const p = await panels(c, 'account', id, 'rina');
    expect(p.tasks).toEqual([expect.objectContaining({ task: { type: 'activity', id: call, name: 'Call back' }, owner: expect.objectContaining({ id: c.people.rina }) })]);
    expect(p.files).toEqual([expect.objectContaining({ file: expect.objectContaining({ name: 'plan.txt' }), bytes: 4, check: 'waiting' })]);
    await c.settle(); expect((await panels(c, 'account', id, 'rina')).files[0].check).toBe('clean');
  });
  it('shows the way through a policy, step by step, with the notes that people left', async () => {
    const c = await customer(w, people);
    await c.act('approval_policy.save', { type: 'deal', name: 'Big deals', when: { field: 'amount', is: '>', value: 1000 }, steps: [{ who: 'manager', looksAt: ['amount'] }] });
    const account = await c.make('account.create', { name: 'Tulip' }, 'rina'), stage = (await c.sql<{ id: string }>('select id from app.stage order by position limit 1'))[0]!.id, id = await c.make('deal.create', { name: 'Tulip: seats', accountId: account, stageId: stage, amount: { amount: '5000', currency: 'EUR' } }, 'rina');
    await c.act('approval.request', { record: { type: 'deal', id }, note: 'They would sign this week' }, 'rina');
    expect((await panels(c, 'deal', id, 'rina')).approval).toMatchObject({ status: 'running', policy: 'Big deals', askedBy: { id: c.people.rina }, steps: [{ n: 1, who: { id: c.people.vera }, status: 'waiting' }] });
    // The card of the one who has to agree names the sum with its currency.
    const card = (await c.ask('approval.list', {}, 'vera')).waiting[0];
    expect(card).toMatchObject({ kind: 'request', why: 'They would sign this week. 0 of 1 have agreed.', changes: [{ field: 'amount', label: 'Amount', value: { amount: '5000', currency: 'EUR' } }] });
    await c.act('approval.decide', { approvalId: card.approvalId, answer: 'no', seen: card.seen, note: 'Ask for a longer term' }, 'vera');
    expect((await panels(c, 'deal', id, 'rina')).approval).toMatchObject({ status: 'refused', steps: [{ status: 'refused', note: 'Ask for a longer term' }] });
  });
  it('shows a card that would change the record, and never the name of a field that this person may not see', async () => {
    const c = await customer(w, people), id = await c.make('account.create', { name: 'Tulip', country: 'NL' }, 'rina'), agent = await agentFor(c, 'rina', { 'accounts-contacts-leads': 2 });
    const asked = await c.try('account.update', { accountId: id, version: 1, change: { country: 'DE', domain: 'tulip.test' } }, agent);
    expect(asked.status).toBe('needs a yes');
    expect((await panels(c, 'account', id, 'rina')).waiting).toEqual([expect.objectContaining({ action: 'account.update', askedBy: expect.objectContaining({ type: 'agent' }), isMine: true, fields: expect.arrayContaining(['country', 'domain']) })]);
    const role = (await c.sql<{ id: string }>(`select id from app.role where name = 'Sales manager'`))[0]!.id;
    await c.act('role.update', { roleId: role, hiddenFields: ['account.domain'] }); await c.settle();
    expect((await panels(c, 'account', id, 'vera')).waiting[0].fields).toEqual(['country']);
  });
});

describe('settings as lists', () => {
  it('lists a kind of setting that has only one row, and one without a name', async () => {
    const c = await customer(w);
    expect((await c.ask('record.find', { type: 'sign_in_rule' })).rows).toHaveLength(1);
    await c.act('sign_in.set_rules', { sessionMinutes: 600, idleMinutes: 60 });
    expect((await c.ask('record.find', { type: 'sign_in_rule' })).rows).toEqual([expect.objectContaining({ session_minutes: 600, idle_minutes: 60 })]);
    expect((await c.ask('record.find', { type: 'user_role' })).rows).toHaveLength(1);
  });
  it('knows which fields the product sets itself', async () => {
    const c = await customer(w), rows = (await c.ask('record.find', { type: 'field_def', filter: { all: [{ field: 'object_type', is: '=', value: 'deal' }] }, limit: 100 })).rows as { name: string; settings: { fixed?: boolean } }[];
    expect(rows.find((r) => r.name === 'closed_on')?.settings.fixed).toBe(true);
    expect(rows.find((r) => r.name === 'next_step')?.settings.fixed).toBeUndefined();
  });
});
