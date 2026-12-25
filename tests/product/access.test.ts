// Customers, people, roles and reach: SPEC.md 6.1.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { system } from '../../src/core/action.ts';
import { duties } from '../../src/core/jobs.ts';
import { customer, refused, world, type World } from './world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(() => w.close());

describe('customers', () => {
  it('starts a customer with roles and an admin who can do everything', async () => {
    const c = await customer(w);
    expect((await c.ask('me.get')).roles.map((r: { name: string }) => r.name)).toEqual(['Admin']);
    expect((await c.sql('select name from app.role order by name')).length).toBeGreaterThan(6);
  });
  it('gives a customer on a sanctions list no access, and stops at a near hit until a person looked', async () => {
    const make = (name: string) => { const id = randomUUID(); return { id, run: w.rt.act('tenant.create', { tenantId: id, actor: system(), input: { name, homeRegion: 'eu-central', plan: 'pilot', seats: 5, adminEmail: 'x@example.test' }, retryKey: id }) }; };
    expect(await refused(make('Shadow Trading Ltd').run)).toMatchObject({ code: 'rule_broken' });
    const near = make('Nordwynd Exports'); await near.run;
    const status = async () => (await w.rt.for(near.id, async (tx) => (await tx.query<{ status: string }>('select status from app.tenant')).rows[0]!)).status;
    expect(await status()).toBe('suspended');
    await w.rt.act('tenant.suspend', { tenantId: near.id, actor: system(), input: { isSuspended: false, why: 'Another company, checked with the register' }, retryKey: 'look' });
    await duties(w.rt, near.id, new Set(['check the sanctions lists']));
    expect(await status()).toBe('active');
  });
  it('lets a manager switch off only the people below them', async () => {
    const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, noor: 'Service manager', eli: 'Admin' }), off = (who: string, by: string) => c.act('user.deactivate', { userId: c.people[who], newOwnerId: c.people.vera }, by);
    for (const who of ['noor', 'eli']) expect(await refused(off(who, 'vera'))).toMatchObject({ code: 'not_allowed' });
    await off('rina', 'vera');
    expect((await c.sql(`select status from app.app_user where id = '${c.people.rina}'`))[0]).toEqual({ status: 'deactivated' });
    await off('eli', 'admin');
  });
  it('refuses more people than seats, and fewer seats than people', async () => {
    const c = await customer(w, { rina: 'Sales' }, { seats: 2 });
    const role = (await c.sql<{ id: string }>(`select id from app.role where name = 'Sales'`))[0]!.id;
    expect(await refused(c.act('user.invite', { email: 'third@example.test', name: 'Third', roleIds: [role] }))).toMatchObject({ code: 'limit_reached' });
    expect(await refused(c.act('tenant.set_plan', { seats: 1 }))).toMatchObject({ code: 'rule_broken' });
    await c.act('tenant.set_plan', { seats: 3, limits: { emails: 50 } });
    expect((await c.ask('usage.get')).meters.find((m: { meter: string }) => m.meter === 'seats')).toMatchObject({ used: 2, limit: 3 });
  });
  it('blocks a customer at once, who can still take its data away', async () => {
    const c = await customer(w, { rina: 'Sales' });
    const run = await w.rt.act('tenant.suspend', { tenantId: c.id, actor: system(), input: { isSuspended: true, why: 'unpaid' }, retryKey: 'b' });
    expect(await refused(c.ask('me.get', {}, 'rina'))).toMatchObject({ code: 'tenant_blocked' });
    expect(await refused(c.act('team.save', { name: 'North' }))).toMatchObject({ code: 'tenant_blocked' });
    expect((await c.ask('usage.get')).meters.length).toBe(6);
    await w.rt.act('run.undo', { tenantId: c.id, actor: system(), input: { runId: run.status === 'done' ? run.runId : '' }, retryKey: 'u' });
    await c.act('team.save', { name: 'North' });
  });
  it('lets nobody at a customer open a blocked customer again, or lift the limits that were agreed', async () => {
    const c = await customer(w), blocked = await w.rt.act('tenant.suspend', { tenantId: c.id, actor: system(), input: { isSuspended: true, why: 'a sanctions list' }, retryKey: 'b' }) as { runId: string };
    // An automation works for a person of the customer, so it can't do it either.
    for (const by of [c.as('admin'), { ...system(), userId: c.admin }]) {
      expect(await refused(c.act('tenant.suspend', { isSuspended: false, why: 'please' }, by))).toMatchObject({ code: 'not_allowed' });
      expect(await refused(c.undo(blocked.runId, by))).toMatchObject({ code: 'not_allowed' });
      for (const [name, input] of [['tenant.set_flag', { flag: 'new_thing', isOn: true }], ['bill.prepare', { period: { from: '2027-03-01', to: '2027-03-31' } }]] as const) expect(await refused(c.act(name, input, by)), name).toMatchObject({ code: 'not_allowed' });
    }
    await c.undo(blocked.runId, system());
    const emails = (await c.ask('usage.get')).meters.find((m: { meter: string }) => m.meter === 'emails').limit as number;
    await c.act('tenant.set_plan', { limits: { emails: 0 } }); await c.act('tenant.set_plan', { limits: { emails } });
    for (const most of [emails + 1, null]) expect(await refused(c.act('tenant.set_plan', { limits: { emails: most } })), String(most)).toMatchObject({ code: 'input_wrong' });
    await c.act('tenant.set_plan', { limits: { emails: emails * 10 } }, system()); await c.act('tenant.set_plan', { limits: { emails: emails * 5 } });
  });
  it('works out a bill from seats and tasks, once for each day', async () => {
    const c = await customer(w, {}, { seats: 20 });
    await c.sql(`insert into app.usage_day (tenant_id, day, meter, amount) values (app.tenant(), '2027-03-10', 'agent tasks', 12500)`);
    const id = await c.make('bill.prepare', { period: { from: '2027-03-01', to: '2027-03-31' } }, system());
    expect((await c.sql('select net from app.bill'))[0]).toMatchObject({ net: '1250.0000' });          // 20 × 60, and 500 tasks at 10 cents
    expect(await refused(c.act('bill.prepare', { period: { from: '2027-03-31', to: '2027-04-30' } }, system()))).toMatchObject({ code: 'rule_broken' });
    expect(await refused(c.act('bill.send', { billId: id }, system()))).toMatchObject({ code: 'outside_down' });
  });
  it('books the deletion 30 days after the last day, and takes the end back', async () => {
    const c = await customer(w);
    const run = await c.act('tenant.close', { why: 'moved to another product', lastDay: '2027-06-30' }); await c.settle();
    expect(await c.sql(`select kind, next_at from app.job where kind = 'tenant.delete'`)).toEqual([{ kind: 'tenant.delete', next_at: '2027-07-30T03:00:00.000Z' }]);
    expect(await refused(c.act('team.save', { name: 'x' }))).toMatchObject({ code: 'tenant_blocked' });
    await c.undo(run.runId); await c.act('team.save', { name: 'x' });                                  // the customer takes it back by itself
    expect((await c.sql('select status from app.tenant'))[0]).toEqual({ status: 'active' });
  });
});

describe('people and roles', () => {
  it('keeps at least one admin', async () => {
    const c = await customer(w, { rina: 'Sales' });
    const sales = (await c.sql<{ id: string }>(`select id from app.role where name = 'Sales'`))[0]!.id;
    expect(await refused(c.act('user.update', { userId: c.admin, roleIds: [sales] }))).toMatchObject({ code: 'rule_broken' });
  });
  it('lets nobody work below themselves', async () => {
    const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' } });
    expect(await refused(c.act('user.update', { userId: c.people.vera, managerId: c.people.rina }))).toMatchObject({ code: 'input_wrong' });
  });
  it('refuses a role with an action or a field that doesn\'t exist', async () => {
    const c = await customer(w);
    expect(await refused(c.act('role.create', { name: 'Odd', actions: ['deal.destroy'], reach: 'own' }))).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('role.create', { name: 'Odd', actions: ['deal.*'], hiddenFields: ['deal.secret'], reach: 'own' }))).toMatchObject({ code: 'input_wrong' });
    await c.act('role.create', { name: 'Fine', actions: ['deal.*'], hiddenFields: ['deal.amount'], reach: 'own' });
  });
  it('refuses somebody without the right, and writes it down', async () => {
    const c = await customer(w, { rina: 'Sales' });
    expect(await refused(c.act('team.save', { name: 'North' }, 'rina'))).toMatchObject({ code: 'not_allowed' });
    const log = await c.ask('audit.search', { from: '2020-01-01T00:00:00Z', to: '2100-01-01T00:00:00Z', action: 'team.save' });
    expect(log.entries[0]).toMatchObject({ outcome: 'refused', by: { id: c.people.rina, name: 'Rina' } });
  });
  it('lets a rule about companies reach their people as well, and takes both away again', async () => {
    const c = await customer(w, { ben: 'Service' }), firm = await c.make('account.create', { name: 'Berlin Boats', country: 'DE' }), eva = await c.make('contact.create', { name: 'Eva', email: 'eva@boats.example', accountIds: [firm] }), service = (await c.sql<{ id: string }>(`select id from app.role where name = 'Service'`))[0]!.id; await c.settle();
    const sees = () => Promise.all(([['account', firm], ['contact', eva]] as const).map(async ([type, id]) => { try { return Boolean((await c.ask('record.get', { type, id }, 'ben')).record.id); } catch { return false; } })); expect(await sees()).toEqual([false, false]);
    const rule = await c.make('sharing_rule.save', { type: 'account', name: 'Germany', when: { field: 'country', is: '=', value: 'DE' }, shareWith: { type: 'role', id: service }, access: 'read' }); await c.settle(); expect(await sees()).toEqual([true, true]);
    await c.act('sharing_rule.delete', { ruleId: rule }); await c.settle(); expect(await sees()).toEqual([false, false]);
  });
  it('never puts a secret into the sign-in settings', async () => {
    const c = await customer(w);
    expect(await refused(c.act('sign_in.set_provider', { kind: 'oidc', name: 'Company', domains: ['example.test'], settings: { issuer: 'https://id.example.test', clientId: 'crm', clientSecret: 'abc' } }))).toMatchObject({ code: 'input_wrong' });
    await c.act('sign_in.set_provider', { kind: 'oidc', name: 'Company', domains: ['example.test'], settings: { issuer: 'https://id.example.test', clientId: 'crm', secretName: 'tenant/sso' } });
  });
});

describe('support', () => {
  it('lets our team in only after a yes, for 24 hours at most, and ends it by itself', async () => {
    const c = await customer(w, { rina: 'Sales' }), id = await c.make('support.ask', { askedBy: 'support@example.test', why: 'The import stopped' }, system());
    expect(await refused(c.act('support.allow', { grantId: id, hours: 48 }))).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('support.allow', { grantId: id, hours: 2 }, 'rina'))).toMatchObject({ code: 'not_allowed' });
    await c.act('support.allow', { grantId: id, hours: 2 }); await c.settle();
    expect((await c.sql('select ended_at from app.support_grant'))[0]).toEqual({ ended_at: null });
    await c.sql(`update app.support_grant set approved_at = now() - interval '3 hours', ends_at = now() - interval '1 hour'`);
    await c.sql(`update app.job set next_at = now() where kind = 'support.end'`); await c.settle();
    expect((await c.sql<{ ended_at: string | null }>('select ended_at from app.support_grant'))[0]!.ended_at).not.toBeNull();
  });
});
