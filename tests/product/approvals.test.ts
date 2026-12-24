// Who has to agree to what: policies, cards of the agent, stand-ins and batches. SPEC.md 6.3, 6.6 and 7.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { duties } from '../../src/core/jobs.ts';
import { agentFor, customer, refused, world, type Customer, type World } from './world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(() => w.close());
const sales = async () => {
  const c = await customer(w, { boss: 'Sales manager', vera: { role: 'Sales manager', manager: 'boss' }, rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' }, fin: 'Admin', law: 'Admin' });
  await c.sql(`with p as (insert into app.pipeline (tenant_id, name) values (app.tenant(), 'Sales') returning id) insert into app.stage (tenant_id, pipeline_id, name, position) select app.tenant(), id, 'New', 1 from p`);
  const a = await c.make('account.create', { name: 'Acme' }, 'rina'), deal = (await c.sql(`insert into app.deal (tenant_id, name, account_id, stage_id, owner_id, amount, currency, close_date, next_step) select app.tenant(), 'Big deal', $1, id, $2, 200000, 'EUR', '2027-03-31', 'Call' from app.stage returning id`, [a, c.people.rina]))[0].id as string;
  return { c, deal, record: { type: 'deal', id: deal } };
};
const waiting = async (c: Customer, who: string, status = 'waiting') => (await c.ask('approval.list', { status }, who)).waiting;
/** Changes a deal the way deal.update does, which belongs to a module above. */
const edit = async (c: Customer, id: string, set: string) => { await c.sql(`update app.deal set ${set}, version = version + 1 where id = $1`, [id]); await c.sql(`insert into app.outbox (tenant_id, topic, payload) values (app.tenant(), 'deal.changed', $1)`, [JSON.stringify({ record: { type: 'deal', id }, run: randomUUID(), by: 'person' })]); await c.settle(); };
const steps = async (c: Customer) => (await c.sql(`select s.n, s.branch, s.round, s.status, u.name from app.approval_step s join app.app_user u on u.id = s.approver_id order by s.request_id, 1, 2, 3`)).map((s) => `${s.n}.${s.branch}/${s.round} ${s.name} ${s.status}`);
const three = (c: Customer) => ({ type: 'deal', name: 'Large deals', when: { field: 'amount', is: '>=', value: 100000 }, steps: [
  { n: 1, who: 'manager', looksAt: ['amount', 'close_date'] }, { n: 2, who: { type: 'app_user', id: c.people.fin }, looksAt: ['amount'] }, { n: 2, who: { type: 'app_user', id: c.people.law }, looksAt: ['next_step'] }, { n: 3, who: { manager: 2 }, looksAt: ['amount'], when: { field: 'amount', is: '>=', value: 500000 } }] });

describe('policies', () => {
  it('starts again only the approvals that an edit affects', async () => {
    const { c, deal, record } = await sales(); await c.act('approval_policy.save', three(c));
    const run = await c.act('approval.request', { record, note: 'Please' }, 'rina'); expect(await steps(c)).toEqual(['1.1/1 Vera waiting', '2.1/1 Fin later', '2.2/1 Law later']);
    const [card] = await waiting(c, 'vera'); expect(card).toMatchObject({ approvalId: run.record.id, kind: 'request', title: 'Deal Big deal', askedBy: { name: 'Rina' }, why: 'Please. 0 of 3 have agreed.' }); expect(card.changes.map((x: any) => x.label).sort()).toEqual(['Amount', 'Expected close']);
    expect(await refused(c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'fin'))).toMatchObject({ code: 'not_allowed' }); expect(await refused(c.act('approval.request', { record }, 'rina'))).toMatchObject({ code: 'rule_broken' });
    await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes', seen: card.seen }, 'vera'); await c.settle();
    expect((await waiting(c, 'fin')).length + (await waiting(c, 'law')).length).toBe(2);
    await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'law');
    // Two of three have agreed. The next step changes, and only the lawyer looked at it.
    await edit(c, deal, `next_step = 'Send the contract'`); expect(await steps(c)).toEqual(['1.1/1 Vera approved', '2.1/1 Fin waiting', '2.2/1 Law starts again', '2.2/2 Law waiting']);
    expect((await waiting(c, 'law'))[0].why).toContain('changed after your last yes');
    // Now the amount changes. The manager and finance look at it, and so does the manager above from half a million on.
    await edit(c, deal, 'amount = 600000'); expect(await steps(c)).toEqual(['1.1/1 Vera starts again', '1.1/2 Vera waiting', '2.1/1 Fin later', '2.2/1 Law starts again', '2.2/2 Law later', '3.1/1 Boss later']);
    for (const who of ['vera', 'fin', 'law', 'boss']) { await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, who); await c.settle(); }
    expect((await c.sql('select status from app.approval_request'))[0].status).toBe('approved');
    // Even a finished approval counts only for exactly what everybody saw.
    await edit(c, deal, 'amount = 700000'); expect((await c.sql('select status from app.approval_request'))[0].status).toBe('running'); expect((await waiting(c, 'vera')).length).toBe(1);
    await edit(c, deal, `name = 'Other name'`); expect((await steps(c)).filter((s) => s.includes('waiting')).length).toBe(1);
  });
  it('ends with a no, and refuses a yes to something that the person didn\'t see', async () => {
    const { c, deal, record } = await sales(); await c.act('approval_policy.save', three(c)); const { record: r } = await c.act('approval.request', { record }, 'rina'), [card] = await waiting(c, 'vera');
    await c.sql(`update app.deal set amount = 150000 where id = $1`, [deal]);
    expect(await refused(c.act('approval.decide', { approvalId: r.id, answer: 'yes', seen: card.seen }, 'vera'))).toMatchObject({ code: 'changed_meanwhile' });
    await c.act('approval.decide', { approvalId: r.id, answer: 'no', note: 'Too early' }, 'vera'); expect((await c.sql('select status from app.approval_request'))[0].status).toBe('refused'); expect(await waiting(c, 'fin')).toEqual([]);
    expect((await waiting(c, 'vera', 'decided'))[0]).toMatchObject({ status: 'refused' }); expect(await refused(c.act('approval.decide', { approvalId: r.id, answer: 'yes' }, 'vera'))).toMatchObject({ code: 'rule_broken' });
    const again = await c.act('approval.request', { record }, 'rina'); await c.act('approval.withdraw', { requestId: again.record.id }, 'rina'); expect(await waiting(c, 'vera')).toEqual([]);
    expect(await refused(c.act('approval.withdraw', { requestId: again.record.id }, 'sam'))).toMatchObject({ code: 'not_found' });
  });
  it('gives the question to a stand-in, to the manager of somebody who left, and never to the person who asks', async () => {
    const { c, record } = await sales(); await c.act('approval_policy.save', { type: 'deal', name: 'All', when: {}, steps: [{ who: 'manager', looksAt: ['amount'] }] });
    const r = await c.act('approval.request', { record }, 'rina'), day = new Date().toISOString().slice(0, 10), run = await c.act('approval.delegate', { standInId: c.people.fin!, fromDay: day, toDay: day }, 'vera'); await c.settle();
    expect(await waiting(c, 'vera')).toEqual([]); expect((await waiting(c, 'fin'))[0].approvalId).toBe(r.record.id); await c.act('approval.withdraw', { requestId: r.record.id }, 'rina');
    await c.act('approval.request', { record }, 'sam').catch((e) => expect(e.code).toBe('not_found'));
    await c.act('approval.request', { record }, 'rina'); expect((await waiting(c, 'fin')).length).toBe(1); await c.undo(run.runId, 'vera'); await c.act('user.deactivate', { userId: c.people.fin!, newOwnerId: c.people.vera! }); await c.settle();
    expect((await steps(c)).at(-1)).not.toContain('Fin'); expect((await steps(c)).at(-1)).toContain('waiting');
    // Vera asks for a deal of her own: her manager decides, and not she herself.
    const mine = (await c.sql(`insert into app.deal (tenant_id, name, account_id, stage_id, owner_id, amount, currency) select app.tenant(), 'Mine', a.id, s.id, $1, 10, 'EUR' from app.stage s, app.account a returning id`, [c.people.rina]))[0].id;
    await c.act('approval.request', { record: { type: 'deal', id: mine } }, 'vera'); expect((await waiting(c, 'boss')).length).toBe(1); expect((await waiting(c, 'vera')).some((x: any) => x.title.includes('Mine'))).toBe(false);
  });
  it('reminds, and then asks the next level', async () => {
    const { c, record } = await sales(); await c.act('approval_policy.save', { type: 'deal', name: 'All', when: {}, steps: [{ who: 'manager', looksAt: ['amount'], remindAfterHours: 2, escalateAfterHours: 5 }] }); await c.act('approval.request', { record }, 'rina');
    const duty = async (sql: string) => { await c.sql(`update app.approval_step set ${sql}`); await duties(w.rt, c.id, new Set(['approvals: remind, ask the next level and let old cards run out'])); };
    await duty(`remind_at = now() - interval '1 minute'`); expect(await c.sql(`select topic from app.outbox where topic = 'approval.reminded'`)).toEqual([{ topic: 'approval.reminded' }]); expect((await waiting(c, 'vera')).length).toBe(1);
    await duty(`escalate_at = now() - interval '1 minute'`); expect(await waiting(c, 'vera')).toEqual([]); expect((await waiting(c, 'boss')).length).toBe(1);
  });
  it('refuses a policy that would let a yes survive any edit, or that names a field that isn\'t there', async () => {
    const c = await customer(w);
    expect(await refused(c.act('approval_policy.save', { type: 'deal', name: 'X', when: {}, steps: [{ who: 'manager' }] }))).toMatchObject({ code: 'input_wrong', details: { fields: [{ field: 'steps.0.looksAt' }] } });
    expect(await refused(c.act('approval_policy.save', { type: 'deal', name: 'X', when: {}, steps: [{ who: 'manager', looksAt: ['colour'] }] }))).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('approval_policy.save', { type: 'deal', name: 'X', when: { field: 'colour', is: '=', value: 1 }, steps: [{ who: 'manager', looksAt: ['amount'] }] }))).toMatchObject({ code: 'input_wrong' });
  });
});

describe('cards of the agent', () => {
  it('does nothing without the yes, and exactly the agreed act after it', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), a = await c.make('account.create', { name: 'Acme' }, 'rina'), agent = await agentFor(c, 'rina', { 'accounts-contacts-leads': 2 }), input = { accountId: a, version: 1, change: { name: 'Acme AG' } }, key = randomUUID();
    const asked = await w.rt.act('account.update', { tenantId: c.id, actor: agent, input, retryKey: key, reason: 'The register says so', evidence: [{ type: 'activity', id: a, name: 'Mail of 3 March' }] }); expect(asked).toMatchObject({ status: 'needs a yes', from: 'person' });
    const [card] = await waiting(c, 'rina'); expect(card).toMatchObject({ title: 'Change fields of a company: Acme', askedBy: { type: 'agent', name: 'Assistant' }, canUndo: true, changes: [{ label: 'Name', from: 'Acme', to: 'Acme AG' }], evidence: [{ name: 'Mail of 3 March' }], why: expect.stringContaining('The register says so') });
    expect(await waiting(c, 'sam')).toEqual([]); expect(await refused(c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'sam'))).toMatchObject({ code: 'not_found' }); expect(await refused(c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, agent))).toMatchObject({ code: 'not_allowed' });
    await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'rina');
    expect(await refused(w.rt.act('account.update', { tenantId: c.id, actor: agent, input: { ...input, change: { name: 'Something else' } }, retryKey: randomUUID(), approvalId: card.approvalId }))).toMatchObject({ code: 'not_allowed' });
    expect(await w.rt.act('account.update', { tenantId: c.id, actor: agent, input, retryKey: key })).toMatchObject({ status: 'done', result: { name: 'Acme AG' } });
    expect(await refused(w.rt.act('account.update', { tenantId: c.id, actor: agent, input: { ...input, version: 2 }, retryKey: randomUUID(), approvalId: card.approvalId }))).toMatchObject({ code: 'not_allowed' });   // one yes, one act
  });
  it('lets a card run out when its record changes first, and when nobody answers for two weeks', async () => {
    const c = await customer(w, { rina: 'Sales' }), a = await c.make('account.create', { name: 'Acme' }, 'rina'), agent = await agentFor(c, 'rina', { 'accounts-contacts-leads': 2 }), ask = (version: number) => w.rt.act('account.update', { tenantId: c.id, actor: agent, input: { accountId: a, version, change: { name: 'X' } }, retryKey: randomUUID() });
    const first = await ask(1) as { approvalId: string }; await c.act('account.update', { accountId: a, version: 1, change: { country: 'DE' } }, 'rina');
    expect(await refused(c.act('approval.decide', { approvalId: first.approvalId, answer: 'yes' }, 'rina'))).toMatchObject({ code: 'changed_meanwhile' }); await c.settle();
    expect((await c.sql('select status from app.approval'))[0].status).toBe('expired'); expect(await waiting(c, 'rina')).toEqual([]);
    await ask(2); await c.sql(`update app.approval set expires_at = now() - interval '1 second' where status = 'waiting'`); await duties(w.rt, c.id, new Set(['approvals: remind, ask the next level and let old cards run out'])); expect((await c.sql(`select count(*)::int as n from app.approval where status = 'expired'`))[0].n).toBe(2);
  });
  it('asks an admin for a restricted act every time, whatever the level', async () => {
    const c = await customer(w, { rina: 'Sales manager' }), a = await c.make('account.create', { name: 'A' }, 'rina'), b = await c.make('account.create', { name: 'B' }, 'rina'), agent = await agentFor(c, 'rina', { 'duplicates-merges': 5 });
    const r = await w.rt.act('record.merge', { tenantId: c.id, actor: agent, input: { type: 'account', keepId: a, otherId: b }, retryKey: randomUUID() }) as { status: string; from: string; approvalId: string }; expect(r).toMatchObject({ status: 'needs a yes', from: 'admin' });
    expect(await waiting(c, 'rina')).toEqual([]); expect(await refused(c.act('approval.decide', { approvalId: r.approvalId, answer: 'yes' }, 'rina'))).toMatchObject({ code: 'not_found' }); expect((await waiting(c, 'admin')).length).toBe(1); await c.act('approval.decide', { approvalId: r.approvalId, answer: 'yes' });
    expect(await w.rt.act('record.merge', { tenantId: c.id, actor: agent, input: { type: 'account', keepId: a, otherId: b }, retryKey: randomUUID(), approvalId: r.approvalId })).toMatchObject({ status: 'done' });
  });
});

describe('batches', () => {
  it('runs many changes after one yes to a sample, lists what failed, and takes all of it back', async () => {
    const c = await customer(w, { rina: 'Sales' }), agent = await agentFor(c, 'rina', { 'duplicates-merges': 4 }), ids: string[] = []; for (let i = 0; i < 45; i += 1) ids.push(await c.make('account.create', { name: `C${i}`, country: 'DE' }, 'rina'));
    const inputs = ids.map((accountId) => ({ accountId, version: 1, change: { country: 'AT' } }));
    expect(await refused(c.act('batch.prepare', { action: 'account.update', inputs: [...inputs.slice(0, 2), { accountId: 'x' }] }, 'rina'))).toMatchObject({ code: 'input_wrong', details: { fields: expect.arrayContaining([expect.objectContaining({ field: 'inputs.2.accountId' })]) } });
    for (const action of ['mail.send', 'approval.decide', 'export.start', 'batch.run']) expect(await refused(c.act('batch.prepare', { action, inputs: [{}] }, 'rina')), action).toMatchObject({ code: 'input_wrong' });
    const made = await c.act('batch.prepare', { action: 'account.update', inputs }, agent), [card] = await waiting(c, 'rina'); expect(card).toMatchObject({ approvalId: made.record.id, kind: 'batch', title: '45 × Change fields of a company', batch: { calls: 45 } }); expect(card.changes.length).toBe(45);
    expect((await c.sql(`select count(*)::int as n from app.account where country = 'AT'`))[0].n).toBe(0); expect(await refused(c.act('batch.run', { batchId: card.batch.batchId, approvalId: card.approvalId }))).toMatchObject({ code: 'rule_broken' });
    await c.act('account.update', { accountId: ids[3]!, version: 1, change: { country: 'CH' } }, 'rina');
    await c.act('approval.decide', { approvalId: card.approvalId, answer: 'yes' }, 'rina'); await c.settle();
    const job = (await c.sql('select state, done::int, problems, result from app.job where id = $1', [card.batch.batchId]))[0]; expect(job).toMatchObject({ state: 'done', done: 45, result: { done: 44, failed: 1 }, problems: [{ row: 4 }] }); expect((await c.sql(`select count(*)::int as n from app.account where country = 'AT'`))[0].n).toBe(44);
    const run = (await c.sql(`select id from app.action_run where action = 'batch.run' and status = 'done'`))[0].id; await c.act('account.update', { accountId: ids[7]!, version: 2, change: { country: 'FR' } }, 'rina'); await c.undo(run); await c.settle();
    expect(await c.sql(`select country, count(*)::int as n from app.account group by 1 order by 1`)).toEqual([{ country: 'CH', n: 1 }, { country: 'DE', n: 43 }, { country: 'FR', n: 1 }]);
    expect((await c.sql(`select problems from app.job where kind = 'runs.undo'`))[0].problems).toEqual([{ record: ids[7], why: expect.stringContaining('since') }]);
  });
});
