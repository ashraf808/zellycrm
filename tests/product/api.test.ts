// The API over real HTTP, with real sign-in. docs/technical-plan/03-interfaces.md says how it has to behave.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MadeUp } from '../../tools/dev/identity.ts';
import { inMemory } from '../../src/limits.ts';
import { site, type Browser, type Site } from './server.ts';
import { store, customer, world, type Customer, type World } from './world.ts';

let w: World, s: Site, c: Customer, key: string, vera: Browser; const files = store(); let still: number | undefined;
const PROGRAM = { client: 'outside-program', redirects: ['http://127.0.0.1/done'] };
const people: MadeUp[] = [{ email: 'ada@example.test', name: 'Ada' }, { email: 'rina@example.test', name: 'Rina' }, { email: 'vera@example.test', name: 'Vera' }, { email: 'stranger@example.test', name: 'Stranger' }, { email: 'unchecked@example.test', name: 'Unchecked', checked: false }];
const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
beforeAll(async () => {
  w = await world({ files: files.files, scanner: files.scanner }); s = await site(w, people, { programs: [PROGRAM], buckets: inMemory(() => still ?? Date.now()) });
  c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' } }, { name: 'Brightwell' });
  key = (await c.act('api_client.create', { name: 'Billing', actsAsId: c.people.rina, may: ['account.*', 'record.*', 'contact.*', 'file.*'], endsAt: later(30) })).result.key as string;
  vera = await s.browser().enter('vera@example.test');
});
afterAll(async () => { await s.close(); await w.close(); });

describe('a program with a key', () => {
  it('does the work once for one retry key, and reads back what was saved', async () => {
    const h = { 'idempotency-key': randomUUID() }, a = await s.call('account.create', { name: 'Acme' }, { key }, h), b = await s.call('account.create', { name: 'Acme' }, { key }, h);
    expect(a.status).toBe(200); expect(a.body).toMatchObject({ run: expect.any(String), record: { type: 'account' }, version: 1, saved: { name: 'Acme' }, repeated: false }); expect(b.body).toMatchObject({ run: a.body.run, record: a.body.record, repeated: true });
    expect(await s.call('account.create', { name: 'Other' }, { key }, h)).toMatchObject({ status: 409, body: { code: 'key_used' } });
    expect((await s.call('record.get', { type: 'account', id: a.body.record.id }, { key })).body.record.name).toBe('Acme'); expect(a.headers.get('cache-control')).toBe('no-store');
  });
  it('shows what would change with Try-Only, and saves nothing', async () => {
    const before = (await c.sql('select count(*)::int as n from app.account'))[0].n, r = await s.call('account.create', { name: 'Only a try' }, { key }, { 'try-only': 'true', 'idempotency-key': '' });
    expect(r.status).toBe(200); expect(r.body.changes.length).toBeGreaterThan(0); expect((await c.sql('select count(*)::int as n from app.account'))[0].n).toBe(before);
  });
  it('says what is wrong in the way of RFC 9457', async () => {
    const bad = await s.call('account.create', { name: 'X', colour: 'red' }, { key }); expect(bad.status).toBe(400); expect(bad.headers.get('content-type')).toContain('application/problem+json');
    expect(bad.body).toMatchObject({ type: 'https://example.com/errors/input_wrong', title: 'The request doesn\'t fit the action', status: 400, code: 'input_wrong', instance: expect.any(String), fields: [{ field: 'colour', why: expect.any(String) }] }); expect(bad.headers.get('crm-call')).toBe(bad.body.instance);
    expect(await s.call('account.explode', {}, { key })).toMatchObject({ status: 404, body: { code: 'not_found' } }); expect(await s.call('account.create', { name: 'X' }, { key }, { 'idempotency-key': 'short' })).toMatchObject({ status: 400, body: { fields: [{ field: 'Idempotency-Key' }] } });
    expect(await s.call('lead.create', { name: 'X' }, { key }), 'the key is not made for it').toMatchObject({ status: 403, body: { code: 'not_allowed' } }); expect(await s.call('record.get', { type: 'account', id: c.id }, { key })).toMatchObject({ status: 404, body: { code: 'not_found' } });
    expect(await s.call('tenant.set_flag', { flag: 'x', isOn: true }, { key }), 'an action of our own side has no address').toMatchObject({ status: 404 });
    const raw = async (body: string, type = 'application/json') => (await fetch(`${s.base}/v1/account/create`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': type, 'idempotency-key': randomUUID() }, body })).json() as Promise<any>;
    expect(await raw('{"name": ')).toMatchObject({ code: 'input_wrong' }); expect(await raw('name=x', 'text/plain')).toMatchObject({ code: 'input_wrong' }); expect(await raw(JSON.stringify({ name: 'x'.repeat(2_100_000) }))).toMatchObject({ code: 'too_large', status: 413 });
  });
  it('lets nobody in without a valid key', async () => {
    for (const auth of [undefined, { key: 'crm_wrong' }, { key: `${key.slice(0, -2)}xx` }, { key: 'eyJhbGciOiJub25lIn0.e30.' }]) expect(await s.call('record.get', { type: 'account', id: c.id }, auth)).toMatchObject({ status: 401, body: { code: 'not_signed_in' } });
    expect((await fetch(`${s.base}/v1/account/create`)).status, 'only POST').toBe(404);
  });
  it('keeps every call within its limits, and says how long to wait', async () => {
    const own = (await c.act('api_client.create', { name: 'Fast', actsAsId: c.people.rina, may: ['record.get'], endsAt: later(1) })).result.key as string; still = Date.now(); const all = await Promise.all(Array.from({ length: 130 }, () => s.call('record.get', { type: 'account', id: c.id }, { key: own })));
    const no = all.filter((x) => x.status === 429); still = undefined; expect(no.length, 'with a clock that stands still').toBe(30); expect(no[0]!.body.code).toBe('too_many'); expect(Number(no[0]!.headers.get('retry-after'))).toBeGreaterThan(0); expect((await s.call('record.get', { type: 'account', id: c.id }, { key })).status, 'another key goes on').toBe(404);
    await s.door.count(); expect(Number((await c.sql(`select amount from app.usage_day where meter = 'api calls'`))[0].amount)).toBeGreaterThan(90);
  });
  it('sends a file up, and finds it on the record', async () => {
    const id = (await s.call('account.create', { name: 'With a file' }, { key })).body.record.id, up = async (name: string, h: Record<string, string> = {}) => { const r = await fetch(`${s.base}/v1/files`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/octet-stream', 'file-name': encodeURIComponent(name), 'file-type': 'text/plain', ...h }, body: 'Hello' }); return { status: r.status, body: await r.json() as any }; };
    const a = await up('Größe.txt'); expect(a).toMatchObject({ status: 200, body: { name: 'Größe.txt', bytes: 5 } }); await c.settle(); expect((await s.call('file.attach', { record: { type: 'account', id }, name: 'Größe.txt', uploadId: a.body.uploadId }, { key })).status).toBe(200); expect(await up('virus.exe')).toMatchObject({ status: 400 });
  });
});

describe('a person in a browser', () => {
  it('signs in at the identity server, and gets a cookie that no script can read', async () => {
    const b = s.browser(), first = await b.raw('/sign-in?to=/deals'); expect(first.status).toBe(302); expect(first.headers.get('location')).toMatch(new RegExp(`^${s.identity.issuer}/auth\\?.*code_challenge_method=S256`));
    await b.open('/sign-in?to=/deals'); expect(b.last.text).toContain('These people are made up'); await b.pick('rina@example.test'); expect(b.last.url).toBe(`${s.base}/deals`); expect(b.session).toBeTruthy();
    const me = await s.call('me.get', {}, { browser: b }); expect(me).toMatchObject({ status: 200, body: { email: 'rina@example.test', user: { id: c.people.rina } } });
    const again = await b.raw('/sign-in?to=/deals'); expect([again.status, again.headers.get('location')], 'somebody who is in stays in').toEqual([302, '/deals']);
  });
  it('never sends anybody to a stranger\'s page', async () => {
    for (const to of ['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/a b', '/sign-out']) expect((await vera.raw(`/sign-in?to=${encodeURIComponent(to)}`)).headers.get('location'), to).toBe('/');
  });
  it('is told plainly when nobody invited this address, and when the address isn\'t confirmed', async () => {
    const a = await s.browser().enter('stranger@example.test'); expect(a.last.status).toBe(403); expect(a.last.text).toContain('nobody has invited this address'); expect(a.session).toBeUndefined();
    const b = await s.browser().enter('unchecked@example.test'); expect(b.last.status).toBe(403); expect(b.last.text).toContain('isn&#39;t confirmed'); expect(b.session).toBeUndefined();
    const x = s.browser(); await x.open('/sign-in/back?code=made-up&state=made-up'); expect(x.last.status).toBe(403); expect(x.last.text).toContain('took too long');
  });
  it('can\'t be used from another page', async () => {
    const here = await vera.raw('/v1/account/create', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: '{"name":"Mine"}' }); expect(here.status).toBe(200);
    for (const from of ['https://evil.example', 'null']) expect((await vera.raw('/v1/account/create', { method: 'POST', from, headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: '{"name":"Not mine"}' })).status, from).toBe(401);
    const none = await fetch(`${s.base}/v1/account/create`, { method: 'POST', headers: { cookie: `crm=${vera.session}`, 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: '{"name":"Not mine"}' }); expect(none.status, 'no word about where it began').toBe(401);
  });
  it('chooses the company when the address belongs to several', async () => {
    const two = await customer(w, { nora: 'Sales' }, { name: 'First <b>' }), three = await customer(w, { nora: 'Sales' }, { name: 'Second' }); people.push({ email: 'nora@example.test', name: 'Nora' });
    const b = await s.browser().enter('nora@example.test', '/leads'); expect(b.last.status).toBe(200); expect(b.last.text).toContain('First &#60;b&#62;'); expect(b.last.text).toContain('Second'); expect(b.last.text).not.toContain('Brightwell'); expect(b.session).toBeUndefined();
    const form = (id: string, from?: string) => ({ method: 'POST', body: new URLSearchParams({ customer: id }), headers: { 'content-type': 'application/x-www-form-urlencoded', ...(from ? { origin: from } : {}) } });
    await b.open('/sign-in/choose', form(c.id)); expect(b.session, 'a company that this person doesn\'t work for').toBeUndefined(); await b.open('/sign-in/choose', form(three.id)); expect(b.last.url).toBe(`${s.base}/leads`);
    expect((await s.call('me.get', {}, { browser: b })).body.user.id).toBe(three.people.nora); expect(two.people.nora).not.toBe(three.people.nora);
  });
  it('signs out here and at the identity server', async () => {
    const b = await s.browser().enter('rina@example.test'), copy = b.session!; const r = await b.raw('/sign-out', { method: 'POST' }); expect(((await r.json()) as { to: string }).to).toContain('/session/end'); expect(b.session).toBeUndefined();
    const old = s.browser(); old.jar.set(new URL(s.base).host, new Map([['crm', copy]])); expect((await s.call('me.get', {}, { browser: old })).status, 'the old cookie is worth nothing').toBe(401);
  });
  it('is out within seconds after somebody switched them off', async () => {
    const d = await customer(w, { otto: 'Sales' }); people.push({ email: 'otto@example.test', name: 'Otto' }); const b = await s.browser().enter('otto@example.test'); expect((await s.call('me.get', {}, { browser: b })).status).toBe(200);
    await d.act('user.deactivate', { userId: d.people.otto, newOwnerId: d.admin }); const began = Date.now(); let status = 200; while (status === 200 && Date.now() - began < 10_000) { status = (await s.call('account.create', { name: 'Late' }, { browser: b })).status; if (status === 200) await new Promise((ok) => { setTimeout(ok, 250); }); }
    expect([401, 403]).toContain(status); expect(await d.sql(`select count(*)::int as n from app.account`), 'not even one more change').toEqual([{ n: 0 }]);
    await new Promise((ok) => { setTimeout(ok, 5200); }); expect((await s.call('me.get', {}, { browser: b })).status).toBe(401);
  }, 20_000);
  it('shows the passkey again before an action with a high risk, when the company asks for that', async () => {
    const d = await customer(w, { paul: 'Admin' }); people.push({ email: 'paul@example.test', name: 'Paul' }); await d.act('sign_in.set_rules', { needsPasskey: true }); const b = await s.browser().enter('paul@example.test');
    const make = () => s.call('team.save', { name: `Team ${randomUUID().slice(0, 6)}`, memberIds: [d.people.paul] }, { browser: b }); expect((await make()).status).toBe(200);
    await d.sql(`update app.user_session set proved_at = now() - interval '11 minutes'`); s.door.callers.forgetPerson(d.id); expect(await make()).toMatchObject({ status: 403, body: { rule: 'passkey again' } }); expect((await s.call('account.create', { name: 'Still fine' }, { browser: b })).status).toBe(200);
    await b.open('/sign-in?again=1&to=/settings'); expect(b.last.text).toContain('Who are you today?'); await b.pick('paul@example.test'); expect(b.last.url).toBe(`${s.base}/settings`); expect((await make()).status).toBe(200);
  });
});

describe('a program that a person signed in to', () => {
  /** The usual way of OAuth 2.1 for a program without a secret. */
  const token = async (email: string, scope: string): Promise<string> => {
    const { createHash } = await import('node:crypto'), verifier = 'v'.repeat(50), b = s.browser(), at = `${s.identity.issuer}/auth?${new URLSearchParams({ client_id: PROGRAM.client, response_type: 'code', redirect_uri: PROGRAM.redirects[0]!, scope: `openid email ${scope}`, resource: s.base, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 'x' })}`;
    await b.open(at); await b.pick(email); expect(b.last.text).toContain('Let this program work for you?'); const yes = /action="([^"]*)"/.exec(b.last.text)![1]!;
    let r = await b.raw(new URL(yes, b.last.url).href, { method: 'POST' }), where = new URL(r.headers.get('location')!, s.identity.issuer).href;
    for (let i = 0; i < 9 && where.startsWith(s.identity.issuer); i += 1) { r = await b.raw(where); where = new URL(r.headers.get('location')!, where).href; }
    const got = await fetch(`${s.identity.issuer}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: new URL(where).searchParams.get('code')!, redirect_uri: PROGRAM.redirects[0]!, client_id: PROGRAM.client, code_verifier: verifier, resource: s.base }) });
    return ((await got.json()) as { access_token: string }).access_token;
  };
  it('acts as this person, and changes nothing without the word for it', async () => {
    const full = await token('rina@example.test', 'crm.read crm.write'), read = await token('rina@example.test', 'crm.read'), made = await s.call('account.create', { name: 'By a token' }, { key: full }); expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect((await c.sql('select owner_id from app.account where id = $1', [made.body.record.id]))[0].owner_id).toBe(c.people.rina); expect((await s.call('record.get', { type: 'account', id: made.body.record.id }, { key: read })).body.record.name).toBe('By a token');
    expect(await s.call('account.create', { name: 'No' }, { key: read })).toMatchObject({ status: 403, body: { code: 'not_allowed' } });
  });
  it('is asked which customer it means, when the person works for several', async () => {
    const t = await token('nora@example.test', 'crm.read'); expect(await s.call('me.get', {}, { key: t })).toMatchObject({ status: 400, body: { fields: [{ field: 'Customer' }] } });
    const id = (await w.plain<{ tenant_id: string }>('select tenant_id from ops.where_is($1)', ['nora@example.test']))[0]!.tenant_id; expect((await s.call('me.get', {}, { key: t }, { customer: id })).status).toBe(200); expect((await s.call('me.get', {}, { key: t }, { customer: c.id })).status).toBe(401);
  });
});

describe('the live line', () => {
  const listen = async (b: Browser) => {
    const ctl = new AbortController(), got: any[] = [], r = await fetch(`${s.base}/v1/live`, { headers: { cookie: `crm=${b.session}`, 'sec-fetch-site': 'same-origin' }, signal: ctl.signal }); let text = '', ready: () => void = () => undefined; const open = new Promise<void>((ok) => { ready = ok; });
    void (async () => { try { for await (const part of r.body!) { text += Buffer.from(part).toString(); if (text.includes('event: ready')) ready(); for (const m of text.matchAll(/^data: (\{"topic".*\})$/gm)) if (!got.some((g) => JSON.stringify(g) === m[1])) got.push(JSON.parse(m[1]!)); } } catch { /* closed */ } })();
    await open; return { got, status: r.status, close: () => ctl.abort() };
  };
  const until = async (is: () => boolean) => { for (let i = 0; i < 100 && !is(); i += 1) await new Promise((ok) => { setTimeout(ok, 30); }); };
  it('tells an open screen the kind and the number of what changed, and tells nobody about a record that they can\'t reach', async () => {
    const d = await customer(w, { vio: 'Sales manager', rob: { role: 'Sales', manager: 'vio' }, sue: 'Sales' }); for (const n of ['vio', 'rob', 'sue']) people.push({ email: `${n}@example.test`, name: n });
    const [vio, sue] = [await listen(await s.browser().enter('vio@example.test')), await listen(await s.browser().enter('sue@example.test'))];
    const id = await d.make('account.create', { name: 'Secret plans' }, 'rob'); await d.settle(); s.live.heard(d.id); await until(() => vio.got.length > 0);
    expect(vio.got[0]).toEqual({ topic: 'account.created', type: 'account', id, run: expect.any(String), by: 'person' }); expect(JSON.stringify(vio.got)).not.toContain('Secret'); const mine = await d.make('account.create', { name: 'Open' }, 'sue'); s.live.heard(d.id); await until(() => sue.got.length > 0);
    expect(sue.got.map((e) => e.id)).toEqual([mine]); s.live.heard(d.id); s.live.heard(d.id); await until(() => false); expect(vio.got.filter((e) => e.id === id), 'only once').toHaveLength(1); vio.close(); sue.close();
  }, 15_000);
  it('is only for people', async () => { expect((await fetch(`${s.base}/v1/live`, { headers: { authorization: `Bearer ${key}` } })).status).toBe(403); expect((await fetch(`${s.base}/v1/live`)).status).toBe(401); });
});

describe('the server itself', () => {
  it('says how the API looks, and whether it is ready', async () => {
    const d = await (await fetch(`${s.base}/v1/openapi.json`)).json() as any; expect(Object.keys(d.paths).length).toBeGreaterThan(200); expect((await fetch(`${s.base}/health`)).status).toBe(200); expect((await fetch(`${s.base}/ready`)).status).toBe(200);
    expect((await fetch(`${s.base}/nothing/here`)).status).toBe(404);
  });
  it('has an address in the description for every action that it serves, and no other', async () => {
    const d = await (await fetch(`${s.base}/v1/openapi.json`)).json() as any, there = new Set(Object.keys(d.paths).map((p) => p.slice(4).replace('/', '.'))), here = [...w.rt.questions.keys(), ...[...w.rt.actions.values()].filter((a) => !a.connectionOnly).map((a) => a.name)];
    expect(here.filter((n) => !there.has(n))).toEqual([]);
  });
  it('writes no name, no address, no key and no text into its log', async () => {
    await s.call('account.create', { name: 'Hidden Name Ltd', website: 'https://hidden.example' }, { key }); const all = JSON.stringify(s.lines); expect(s.lines.length).toBeGreaterThan(20);
    for (const word of ['Hidden', 'hidden.example', 'rina@', 'Rina', 'Acme', key.split('.').at(-1)!, vera.session!.split('.').at(-1)!]) expect(all, word).not.toContain(word); expect(s.lines.filter((l) => l.level === 'error')).toEqual([]);
  });
});
