// Who is signed in, for how long, from where, and by which system.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { proofAt } from '../../src/access/identity.ts';
import { placesOf, proveAgain, sessionOf, startSession, type Shown } from '../../src/access/sessions.ts';
import { identityServer } from './stand-ins.ts';
import { customer, refused, world, type Customer, type World } from './world.ts';

let w: World; const id = identityServer();
beforeAll(async () => { w = await world({ identity: id.identity, names: id.names }); });
afterAll(() => w.close());
const shown = (email: string, more: Partial<Shown> = {}): Shown => ({ email, hasPasskey: true, ...more });
const device = { device: 'Firefox on Linux', network: '203.0.113.7' };
const enter = (c: Customer, who: string, more: Partial<Shown> = {}, at: { device: string; network?: string } = device) => startSession(w.rt, { tenantId: c.id, userId: c.people[who]! }, shown(`${who}@example.test`, more), at);

describe('sessions', () => {
  it('finds everybody by the address that the identity server checked, in every customer that they work for', async () => {
    const a = await customer(w, { nora: 'Sales' }), b = await customer(w, { nora: 'Reader' }), at = await placesOf(w.plain, shown('NORA@example.test '));
    expect(at.filter((p) => [a.id, b.id].includes(p.tenantId))).toHaveLength(2); expect(await placesOf(w.plain, shown('nobody-knows@example.test'))).toEqual([]);
    await b.act('user.deactivate', { userId: b.people.nora, newOwnerId: b.admin }); expect((await placesOf(w.plain, shown('nora@example.test'))).map((p) => p.tenantId)).not.toContain(b.id);
    // The app may ask about one address, and never read the list.
    await expect(w.plain('select * from ops.person_here')).rejects.toThrow(/permission denied/);
  });
  it('opens a session, keeps only the fingerprint of its secret, and writes it into the log', async () => {
    const c = await customer(w, { rina: 'Sales' }), s = await enter(c, 'rina'), now = await sessionOf(w.rt, s.token, '203.0.113.7');
    expect(now).toMatchObject({ tenantId: c.id, userId: c.people.rina, sessionId: s.sessionId, hasPasskey: true, needsPasskey: false, via: 'web' }); expect(now!.proof).toBeLessThan(5);
    const secret = s.token.split('.').at(-1)!, row = (await c.sql('select to_jsonb(s)::text as t from app.user_session s where id = $1', [s.sessionId]))[0].t; expect(row).not.toContain(secret);
    expect((await c.sql(`select actor_id, outcome from app.audit_entry where action = 'session.start' order by id desc limit 1`))[0]).toEqual({ actor_id: c.people.rina, outcome: 'done' });
    for (const bad of ['', 'x', `${s.token.slice(0, -1)}${s.token.endsWith('A') ? 'B' : 'A'}`, s.token.split('.').slice(1).join('.'), `${s.token}.x`]) expect(await sessionOf(w.rt, bad), bad).toBeUndefined();
    const other = await customer(w), [, session, key] = s.token.split('.'), there = (await startSession(w.rt, { tenantId: other.id, userId: other.admin }, shown('ada@example.test'), device)).token.split('.')[0];
    expect(await sessionOf(w.rt, [there, session, key].join('.')), 'the same number in another customer').toBeUndefined();
  });
  it('ends when somebody was quiet for too long, at the latest after the day that the company chose, and when the person ends it', async () => {
    const c = await customer(w, { rina: 'Sales' }); await c.act('sign_in.set_rules', { sessionMinutes: 300, idleMinutes: 20 });
    const quiet = await enter(c, 'rina'); await c.sql(`update app.user_session set last_seen_at = now() - interval '19 minutes'`); expect(await sessionOf(w.rt, quiet.token)).toBeDefined(); expect((await c.sql(`select last_seen_at > now() - interval '1 minute' as seen from app.user_session`))[0].seen).toBe(true);
    await c.sql(`update app.user_session set last_seen_at = now() - interval '21 minutes'`); expect(await sessionOf(w.rt, quiet.token)).toBeUndefined(); await c.sql('update app.user_session set last_seen_at = now()'); expect(await sessionOf(w.rt, quiet.token), 'what ended stays ended').toBeUndefined();
    const long = await enter(c, 'rina'); expect(Math.round((new Date(long.endsAt).getTime() - Date.now()) / 60_000)).toBe(300); await c.sql(`update app.user_session set ends_at = now() - interval '1 second' where id = $1`, [long.sessionId]); expect(await sessionOf(w.rt, long.token)).toBeUndefined();
    const own = await enter(c, 'rina'); await c.act('session.end', { sessionId: own.sessionId }, 'rina'); expect(await sessionOf(w.rt, own.token)).toBeUndefined();
  });
  it('ends every session of somebody who was switched off', async () => {
    const c = await customer(w, { rina: 'Sales' }), s = await enter(c, 'rina'); await c.act('user.deactivate', { userId: c.people.rina, newOwnerId: c.admin });
    expect(await sessionOf(w.rt, s.token), 'at once, before any listener ran').toBeUndefined(); expect(await refused(enter(c, 'rina'))).toMatchObject({ code: 'not_allowed', details: { rule: 'switched off' } });
  });
  it('lets people in only from the networks and with the passkey that the company asks for, and writes a no into the log', async () => {
    const c = await customer(w, { rina: 'Sales' }), before = await enter(c, 'rina', { hasPasskey: false }); await c.act('sign_in.set_rules', { networks: ['203.0.113.0/24'], needsPasskey: true });
    expect(await refused(enter(c, 'rina', {}, { device: 'x', network: '198.51.100.4' }))).toMatchObject({ details: { rule: 'networks' } }); expect(await refused(enter(c, 'rina', {}, { device: 'x' }))).toMatchObject({ details: { rule: 'networks' } });
    expect(await refused(enter(c, 'rina', { hasPasskey: false }))).toMatchObject({ details: { rule: 'passkey' } }); expect((await c.sql(`select count(*)::int as n from app.audit_entry where action = 'session.start' and outcome = 'refused'`))[0].n).toBe(3);
    const s = await enter(c, 'rina'); expect(await sessionOf(w.rt, s.token, '203.0.113.9')).toMatchObject({ needsPasskey: true }); expect(await sessionOf(w.rt, before.token, '198.51.100.4'), 'an open session from a wrong network').toBeUndefined();
  });
  it('asks who somebody is again, and takes only the same person', async () => {
    const c = await customer(w, { rina: 'Sales' }), s = await enter(c, 'rina', { hasPasskey: false }); await c.sql(`update app.user_session set proved_at = now() - interval '1 hour'`); const old = (await sessionOf(w.rt, s.token))!; expect(old.proof).toBeGreaterThan(3500);
    expect(await refused(proveAgain(w.rt, old, shown('vera@example.test')))).toMatchObject({ details: { rule: 'other person' } }); await proveAgain(w.rt, old, shown('rina@example.test')); const now = (await sessionOf(w.rt, s.token))!; expect(now.proof).toBeLessThan(5); expect(now.hasPasskey).toBe(true);
  });
});

describe('the sign-in system of a company', () => {
  const connect = (c: Customer, domain: string, more: object = {}) => c.act('sign_in.set_provider', { kind: 'oidc', name: 'Company', domains: [domain], settings: { issuer: 'https://id.example/realms/a', clientId: 'crm', secretName: 'sign-in/company' }, ...more });
  const proof = async (c: Customer) => (await c.sql<{ proof: string; is_on: boolean; id: string }>('select id, proof, is_on from app.sign_in_provider'))[0]!;
  const soon = async (c: Customer) => { await c.sql(`update app.job set next_at = now() where state in ('waiting', 'running')`); await c.settle(); };
  it('counts only once the DNS of every domain shows the proof', async () => {
    const c = await customer(w, { rina: 'Sales' }), domain = `a${c.id.slice(0, 8)}.example`; await w.rt.ports.vault!.put(c.id, 'sign-in/company', 'their secret');
    const made = await connect(c, domain); expect(made.result).toMatchObject({ is_on: false, proof: expect.stringMatching(/^crm-proof=/) }); await c.settle(); expect((await proof(c)).is_on).toBe(false); expect(id.connected.size).toBe(0);
    id.entries.set(proofAt(domain), ['crm-proof=something-else', 'v=spf1 -all']); await soon(c); expect((await proof(c)).is_on).toBe(false);
    const p = await proof(c); id.entries.set(proofAt(domain), ['v=spf1 -all', p.proof]); await soon(c); expect((await proof(c)).is_on).toBe(true);
    expect(id.connected.get(p.id)).toMatchObject({ tenantId: c.id, kind: 'oidc', domains: [domain], secret: 'their secret', settings: { clientId: 'crm' } });
  });
  it('gives one domain to one customer, and lets their system speak for nobody else', async () => {
    const a = await customer(w), b = await customer(w), domain = `b${a.id.slice(0, 8)}.example`, prove = async (c: Customer) => { await connect(c, domain); id.entries.set(proofAt(domain), [...(id.entries.get(proofAt(domain)) ?? []), (await proof(c)).proof]); await soon(c); return proof(c); };
    const first = await prove(a), second = await prove(b); expect([first.is_on, second.is_on]).toEqual([true, false]); expect((await b.sql(`select problems from app.job where kind = 'sign_in.prove'`))[0].problems).toEqual([{ why: `${domain} belongs to another customer already` }]);
    const roles = await a.sql(`select id from app.role where name = 'Sales'`), inB = await b.sql(`select id from app.role where name = 'Sales'`), email = `nora@${domain}`;
    await a.act('user.invite', { email, name: 'Nora', roleIds: [roles[0].id] }); await b.act('user.invite', { email, name: 'Nora', roleIds: [inB[0].id] }); await b.act('user.invite', { email: 'boss@elsewhere.example', name: 'Boss', roleIds: [inB[0].id] });
    const from = { tenantId: a.id, providerId: first.id };
    expect((await placesOf(w.plain, shown(email, { provider: from }))).map((p) => p.tenantId), 'only the customer that owns the system').toEqual([a.id]);
    expect(await placesOf(w.plain, shown('boss@elsewhere.example', { provider: from })), 'an address outside of its domains').toEqual([]); expect(await placesOf(w.plain, shown(email, { provider: { tenantId: b.id, providerId: second.id } }))).toEqual([]);
    expect((await placesOf(w.plain, shown(email))).map((p) => p.tenantId).sort()).toEqual([a.id, b.id].sort());
  });
  it('can be the only way in for its people', async () => {
    const c = await customer(w), domain = `c${c.id.slice(0, 8)}.example`, role = (await c.sql(`select id from app.role where name = 'Sales'`))[0].id, email = `nora@${domain}`, userId = await c.make('user.invite', { email, name: 'Nora', roleIds: [role] });
    await connect(c, domain, { isTheOnlyWay: true }); expect(await startSession(w.rt, { tenantId: c.id, userId }, shown(email), device), 'not before it is proven').toBeDefined();
    const p = await proof(c); id.entries.set(proofAt(domain), [p.proof]); await soon(c); expect(await refused(startSession(w.rt, { tenantId: c.id, userId }, shown(email), device))).toMatchObject({ details: { rule: 'provider' } });
    expect(await startSession(w.rt, { tenantId: c.id, userId }, shown(email, { provider: { tenantId: c.id, providerId: p.id } }), device)).toBeDefined(); expect(await startSession(w.rt, { tenantId: c.id, userId: c.admin }, shown('ada@example.test'), device), 'somebody of another domain').toBeDefined();
  });
  it('starts the proof again for a new domain', async () => {
    const c = await customer(w), one = `d${c.id.slice(0, 8)}.example`, two = `e${c.id.slice(0, 8)}.example`; await connect(c, one); const p = await proof(c); id.entries.set(proofAt(one), [p.proof]); await soon(c); expect((await proof(c)).is_on).toBe(true);
    await connect(c, one, { domains: [one, two] }); expect((await proof(c)).is_on).toBe(false); id.entries.set(proofAt(two), [p.proof]); await soon(c); expect((await proof(c)).is_on).toBe(true);
  });
});

it('tells the identity server about somebody new, once', async () => {
  const c = await customer(w), role = (await c.sql(`select id from app.role where name = 'Sales'`))[0].id, email = `new-${c.id.slice(0, 8)}@example.test`; await c.act('user.invite', { email, name: 'New Person', roleIds: [role] }); await c.settle();
  expect(id.invited.filter((x) => x.email === email)).toEqual([{ email, name: 'New Person' }]);
});
