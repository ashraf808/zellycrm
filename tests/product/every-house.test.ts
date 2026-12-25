import { randomUUID } from 'node:crypto';
import { system } from '../../src/core/action.ts';
import { queue } from '../../src/core/jobs.ts';
import { everyAction, type Case } from './every.ts';

const CASES: Record<string, Case> = {
  // core
  'run.undo': async (s) => ({ input: { runId: (await s.c.act('account.update', { accountId: await s.account(), version: 1, change: { country: 'DE' } }, 'rina')).runId }, who: 'rina' }),
  'job.pause': async (s) => ({ input: { jobId: await s.c.tx((tx) => queue(tx, 'nothing.at.all', {}, { forUser: s.id('rina'), at: '2099-01-01T00:00:00Z' })), isPaused: true }, who: 'rina' }),
  // tenants
  'tenant.create': () => ({ tenantId: randomUUID(), who: system(), input: { name: 'New customer', homeRegion: 'eu-central', plan: 'standard', seats: 5, adminEmail: 'new@example.test' } }),
  'tenant.update': (s) => ({ input: { name: `Brighter Software ${s.n}`, country: 'DE', timeZone: 'Europe/Berlin', repliesAlone: true } }),
  'tenant.set_plan': () => ({ input: { seats: 210 } }), 'tenant.suspend': () => ({ input: { isSuspended: true, why: 'A test' }, who: system() }), 'tenant.set_flag': (s) => ({ input: { flag: `new_thing_${s.n}`, isOn: true }, who: system() }),
  'tenant.close': () => ({ input: { why: 'A test', lastDay: '2027-12-31' } }), 'place.allow': (s) => ({ input: { host: `hooks${s.n}.example.test`, isAllowed: true } }),
  'bill.prepare': () => ({ input: { period: { from: '2026-11-01', to: '2026-11-30' } }, who: system() }),
  'bill.send': async (s) => ({ input: { billId: await s.one(`insert into app.bill (tenant_id, number, from_day, to_day, currency, net) values (app.tenant(), $1, '2026-10-01', '2026-10-31', 'EUR', 100) returning id`, [`T-${s.n}`]) }, who: system() }),
  // access
  'user.invite': async (s) => ({ input: { email: `p${s.n}@example.test`, name: 'New colleague', roleIds: [await s.role('Sales')], managerId: s.id('vera') } }),
  'user.update': async (s) => ({ input: { userId: s.id('sam'), managerId: s.id('admin'), roleIds: [await s.role('Service')] } }),
  'user.deactivate': async (s) => ({ input: { userId: await s.c.make('user.invite', { email: `q${s.n}@example.test`, name: 'Leaves', roleIds: [await s.role('Sales')] }), newOwnerId: s.id('vera') } }),
  'role.create': (s) => ({ input: { name: `Role ${s.n}`, actions: ['account.*'], hiddenFields: ['account.domain'], reach: 'own' } }),
  'role.update': async (s) => ({ input: { roleId: await s.role('Marketing'), actions: ['account.*', 'lead.*'], reach: 'team' } }),
  'record.share': async (s) => ({ input: { record: { type: 'account', id: await s.account() }, userId: s.id('sam'), access: 'read' }, who: 'rina' }),
  'record.unshare': async (s) => { const record = { type: 'account', id: await s.account() }; await s.c.act('record.share', { record, userId: s.id('sam'), access: 'read' }, 'rina'); return { input: { record, userId: s.id('sam') }, who: 'rina' }; },
  'sharing_rule.save': async (s) => ({ input: { type: 'account', name: `Rule ${s.n}`, when: { field: 'country', is: '=', value: 'DE' }, shareWith: { type: 'role', id: await s.role('Service') }, access: 'read' } }),
  'sharing_rule.delete': async (s) => ({ input: { ruleId: await s.c.make('sharing_rule.save', { type: 'account', name: `Rule ${s.n}`, when: { field: 'country', is: '=', value: 'DE' }, shareWith: { type: 'role', id: await s.role('Service') }, access: 'read' }) } }),
  'team.save': (s) => ({ input: { name: `Team ${s.n}`, memberIds: [s.id('sam')] } }),
  'directory.map_group': async (s) => { const provider = await s.c.make('sign_in.set_provider', { kind: 'oidc', name: `D${s.n}`, domains: [`d${s.n}.example`], settings: { issuer: 'https://id.example/realms/a', clientId: 'crm' } }); return { input: { groupId: await s.one(`insert into app.directory_group (tenant_id, provider_id, outside_id, name) values (app.tenant(), $1, 'g1', 'Sales EU') returning id`, [provider]), roleId: await s.role('Sales') } }; },
  'sign_in.set_provider': (s) => ({ input: { kind: 'oidc', name: `Directory ${s.n}`, domains: [`x${s.n}.example`], settings: { issuer: 'https://id.example/realms/a', clientId: 'crm' } } }),
  'sign_in.set_rules': () => ({ input: { sessionMinutes: 300, needsPasskey: true } }),
  'session.end': async (s) => ({ input: { sessionId: await s.one(`insert into app.user_session (tenant_id, user_id, device, ends_at, secret_hash) values (app.tenant(), $1, 'Firefox', now() + interval '1 hour', 'x') returning id`, [s.id('rina')]) }, who: 'rina' }),
  'support.ask': () => ({ input: { askedBy: 'Support person', why: 'A question about a list' } }),
  'support.allow': async (s) => ({ input: { grantId: await s.c.make('support.ask', { askedBy: 'Support person', why: 'A question' }, system()), hours: 2 } }),
  'support.end': async (s) => { const grantId = await s.c.make('support.ask', { askedBy: 'Support person', why: 'A question' }, system()); await s.c.act('support.allow', { grantId, hours: 2 }); return { input: { grantId } }; },
  // approvals
  'approval_policy.save': () => ({ input: { type: 'account', name: 'Big ones', when: { field: 'country', is: '=', value: 'XX' }, steps: [{ who: 'manager', looksAt: ['name'] }] } }),
  'approval.request': async (s) => { await s.c.act('approval_policy.save', { type: 'account', name: 'Asked', when: { field: 'country', is: '=', value: 'FR' }, steps: [{ who: 'manager', looksAt: ['name'] }] }); return { input: { record: { type: 'account', id: await s.account({ country: 'FR' }) } }, who: 'rina' }; },
  'approval.withdraw': async (s) => ({ input: { requestId: await s.c.make('approval.request', { record: { type: 'account', id: await s.account({ country: 'FR' }) } }, 'rina') }, who: 'rina' }),
  'approval.decide': async (s) => ({ input: { approvalId: await s.c.make('approval.request', { record: { type: 'account', id: await s.account({ country: 'FR' }) } }, 'rina'), answer: 'yes', note: 'Fine' }, who: 'vera' }),
  'approval.delegate': (s) => ({ input: { standInId: s.id('sam'), fromDay: '2099-01-01', toDay: '2099-01-14' }, who: 'vera' }),
  'batch.prepare': async (s) => ({ input: { action: 'account.update', inputs: [{ accountId: await s.account(), version: 1, change: { country: 'DE' } }] }, who: 'rina' }),
  'batch.run': async (s) => { const approvalId = await s.c.make('batch.prepare', { action: 'account.update', inputs: [{ accountId: await s.account({}, 'vera'), version: 1, change: { country: 'DE' } }] }, 'vera'); await s.c.sql(`update app.approval set status = 'approved', decided_by = $2, decided_at = now() where id = $1`, [approvalId, s.id('vera')]); return { input: { batchId: (await s.c.sql(`select input ->> 'batchId' as id from app.approval where id = $1`, [approvalId]))[0].id, approvalId } }; },
};
everyAction(['core', 'tenants', 'access', 'approvals'], CASES, { ports: { billing: { send: async () => ({ id: 'outside-1' }) } } });
