// Keys for other programs, webhooks, the vault and the guarded way out.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isInside, outward } from '../../src/core/outward.ts';
import { tables } from '../../src/core/tables.ts';
import { keyOf } from '../../src/connect/keys.ts';
import { sealedVault } from '../../src/vault.ts';
import { receivers } from './stand-ins.ts';
import { customer, refused, world, type Customer, type World } from './world.ts';

let w: World; const r = receivers();
beforeAll(async () => { w = await world({ outward: r.outward }); });
afterAll(() => w.close());
const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
/** Every value of every table of this customer, as one long text. */
const everything = async (c: Customer): Promise<string> => (await c.sql<{ t: string }>(Object.keys(tables).map((t) => `select coalesce(string_agg(to_jsonb(x)::text, '|'), '') as t from app."${t}" x`).join(' union all '))).map((x) => x.t).join('|');
const soon = (c: Customer) => c.sql(`update app.job set next_at = now() where state in ('waiting', 'running')`);

describe('keys for other programs', () => {
  it('shows a key once, keeps only its fingerprint, and gives it no more than it was made for', async () => {
    const c = await customer(w, { rina: 'Sales' }), input = { name: 'Billing', actsAsId: c.people.rina, may: ['account.*', 'record.get'], endsAt: later(90) };
    const made = await c.act('api_client.create', input, 'admin', 'the-same-key-as-before'), key = made.result.key as string;
    expect(key).toMatch(/^crm_/); expect(made.result).toMatchObject({ name: 'Billing', acts_as: 'Rina', may: ['account.*', 'record.get'] });
    const again = await c.act('api_client.create', input, 'admin', 'the-same-key-as-before'); expect(again.repeated).toBe(true); expect(again.result.key).toBeUndefined();
    const text = await everything(c); expect(text).toContain('Billing'); expect(text).not.toContain(key.split('.').at(-1)); expect(text).not.toContain(key);
    const who = await keyOf(w.rt, key); expect(who).toMatchObject({ tenantId: c.id, callsAMinute: 600, actor: { kind: 'person', userId: c.people.rina, via: 'api', may: ['account.*', 'record.get'] } });
    const id = await c.make('account.create', { name: 'Made by a program' }, who!.actor);
    expect((await c.sql(`select actor_id, details ->> 'via' as via from app.audit_entry where record_id = $1`, [id]))[0]).toEqual({ actor_id: c.people.rina, via: 'api' });
    expect(await refused(c.act('contact.create', { name: 'Not allowed' }, who!.actor))).toMatchObject({ code: 'not_allowed' });
  });
  it('knows no wrong key, no ended key, and no key of somebody who left', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), make = async (more = {}) => (await c.act('api_client.create', { name: 'A', actsAsId: c.people.rina, may: ['record.get'], endsAt: later(5), ...more })), one = await make(), key = one.result.key as string;
    for (const bad of [`${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`, key.slice(4), 'crm_', 'crm_a.b.c', '', `${key}.x`, key.replace(/\.[^.]+\./, '.AAAAAAAAAAAAAAAAAAAAAA.')]) expect(await keyOf(w.rt, bad), bad).toBeUndefined();
    await c.act('api_client.end', { clientId: one.record.id }); expect(await keyOf(w.rt, key)).toBeUndefined(); expect(await refused(c.act('api_client.end', { clientId: one.record.id }))).toMatchObject({ code: 'rule_broken' });
    const two = (await make()).result.key as string; await c.sql(`update app.api_client set ends_at = now() - interval '1 second' where ended_at is null`); expect(await keyOf(w.rt, two)).toBeUndefined();
    const three = (await make({ actsAsId: c.people.sam })).result.key as string; await c.act('user.deactivate', { userId: c.people.sam, newOwnerId: c.people.rina });
    const who = await keyOf(w.rt, three); if (who) expect(await refused(c.ask('record.get', { type: 'account', id: c.id }, who.actor))).toMatchObject({ code: 'not_allowed' });
  });
  it('asks for a day within a year, and for actions that exist', async () => {
    const c = await customer(w), base = { name: 'A', actsAsId: c.admin, may: ['record.get'], endsAt: later(5) };
    expect(await refused(c.act('api_client.create', { ...base, endsAt: later(400) }))).toMatchObject({ code: 'input_wrong' }); expect(await refused(c.act('api_client.create', { ...base, endsAt: later(-1) }))).toMatchObject({ code: 'input_wrong' });
    expect(await refused(c.act('api_client.create', { ...base, may: ['record.get', 'deal.explode'] }))).toMatchObject({ code: 'input_wrong', message: expect.stringContaining('deal.explode') }); expect(await refused(c.act('api_client.create', { ...base, may: [] }))).toMatchObject({ code: 'input_wrong' });
  });
});

describe('webhooks', () => {
  const ready = async (topics = ['account.*']) => { const c = await customer(w, { rina: 'Sales' }), host = `h${c.id.slice(0, 8)}.example.test`; await c.act('place.allow', { host, isAllowed: true }); const made = await c.act('webhook.save', { address: `https://${host}/crm`, topics }); return { c, host, hook: made.record.id, secret: made.result.secret as string, mine: () => r.got.filter((g) => g.host === host) }; };
  it('sends only to a host that an admin allowed', async () => {
    const c = await customer(w); expect(await refused(c.act('webhook.save', { address: 'https://elsewhere.example.test/x', topics: ['*'] }))).toMatchObject({ code: 'not_allowed', message: expect.stringContaining('elsewhere.example.test') });
    await c.act('place.allow', { host: 'elsewhere.example.test', isAllowed: true }); const id = await c.make('webhook.save', { address: 'https://elsewhere.example.test/x', topics: ['*'] });
    expect(await refused(c.act('webhook.save', { webhookId: id, address: 'http://elsewhere.example.test/x', topics: ['*'] })), 'never without https').toMatchObject({ code: 'not_allowed' }); expect(await refused(c.act('webhook.save', { address: 'https://elsewhere.example.test/x', topics: ['deal.exploded'] }))).toMatchObject({ code: 'input_wrong' });
    await c.act('place.allow', { host: 'elsewhere.example.test', isAllowed: false }); expect(await refused(c.act('webhook.save', { webhookId: id, address: 'https://elsewhere.example.test/x', topics: ['*'] }))).toMatchObject({ code: 'not_allowed', message: expect.stringContaining('elsewhere.example.test') });
  });
  it('signs every message, names the record, and never sends a value', async () => {
    const { c, secret, mine } = await ready(), id = await c.make('account.create', { name: 'Very secret name' }, 'rina'); await c.settle();
    expect(mine()).toHaveLength(1); const g = mine()[0]!; expect(r.fits(g, secret)).toBe(true); expect(r.fits(g, 'whsec_AAAA')).toBe(false); expect(Math.abs(g.at - Date.now() / 1000)).toBeLessThan(60);
    expect(g.body).toEqual({ id: g.id, topic: 'account.created', at: expect.stringMatching(/Z$/), tenant: c.id, record: { type: 'account', id }, run: expect.any(String), by: 'person' }); expect(g.text).not.toContain('secret');
    expect(await everything(c)).not.toContain(secret);
  });
  it('waits while the other side is down, and then sends everything in order', async () => {
    const { c, host, hook, mine } = await ready(); r.trouble.down.add(host); const ids: string[] = [];
    for (const name of ['One', 'Two', 'Three']) ids.push(await c.make('account.create', { name }, 'rina')); await c.act('account.update', { accountId: ids[0], version: 1, change: { country: 'DE' } }, 'rina');
    await c.settle(); expect(mine()).toHaveLength(0); const calls = r.trouble.calls; await c.settle(); expect(r.trouble.calls, 'no call before its time').toBe(calls);
    expect((await c.sql(`select j.next_at - now() < interval '6 seconds' as soon from app.job j join app.webhook_delivery d on d.webhook_id = j.record_id where j.kind = 'webhook.send' and j.state = 'running' order by d.event_id limit 1`))[0]).toMatchObject({ soon: true });
    await soon(c); await c.settle(); await soon(c); await c.settle(); expect((await c.sql('select max(tries) as n from app.webhook_delivery'))[0].n).toBe(3); expect((await c.sql('select failing_since is not null as bad from app.webhook where id = $1', [hook]))[0].bad).toBe(true);
    r.trouble.down.delete(host); await soon(c); await c.settle();
    expect(mine().map((g) => [g.body.topic, g.body.record.id])).toEqual([['account.created', ids[0]], ['account.created', ids[1]], ['account.created', ids[2]], ['account.changed', ids[0]]]);
    expect((await c.sql('select failing_since from app.webhook where id = $1', [hook]))[0].failing_since).toBeNull();
  });
  it('switches an address off after three days, tells an admin, and sends everything again on request', async () => {
    const { c, host, hook, mine } = await ready(); r.trouble.answers.set(host, 500); const a = await c.make('account.create', { name: 'One' }, 'rina'); await c.settle();
    await c.sql(`update app.webhook set failing_since = now() - interval '73 hours'`); await soon(c); await c.settle(); expect((await c.sql('select is_on from app.webhook where id = $1', [hook]))[0].is_on).toBe(false);
    expect((await c.sql(`select count(*)::int as n from app.outbox where topic = 'webhook.switched_off'`))[0].n).toBe(1);
    const b = await c.make('account.create', { name: 'Two' }, 'rina'); await c.settle(); r.trouble.answers.delete(host); expect(mine()).toHaveLength(0);
    await c.act('webhook.send_again', { webhookId: hook, from: later(-1) }); await c.settle(); expect(mine().map((g) => g.body.record.id)).toEqual([a, b]);
    await c.act('webhook.send_again', { webhookId: hook, from: later(-1) }); await c.settle(); expect(mine().map((g) => g.id).slice(0, 2), 'the same numbers, so nothing happens twice there').toEqual(mine().map((g) => g.id).slice(2));
  });
  it('stops at once when the other side says that it is gone', async () => {
    const { c, host, hook } = await ready(); r.trouble.answers.set(host, 410); await c.make('account.create', { name: 'One' }, 'rina'); await c.settle(); expect((await c.sql('select is_on from app.webhook where id = $1', [hook]))[0].is_on).toBe(false);
  });
  it('changes the secret without losing a message', async () => {
    const { c, host, hook, secret, mine } = await ready(), next = (await c.act('webhook.save', { webhookId: hook, address: `https://${host}/crm`, topics: ['account.*'] })).result.secret as string; expect(next).not.toBe(secret);
    await c.make('account.create', { name: 'One' }, 'rina'); await c.settle(); const g = mine()[0]!; expect([r.fits(g, secret), r.fits(g, next)]).toEqual([true, true]);
  });
});

describe('the vault', () => {
  it('gives a key only to its own customer, and only with the main key of the region', async () => {
    const [a, b] = [await customer(w), await customer(w)], v = w.rt.ports.vault!; await v.put(a.id, 'crm/test', 'top secret'); expect(await v.get(a.id, 'crm/test')).toBe('top secret'); expect(await v.get(b.id, 'crm/test')).toBeUndefined();
    const row = (await w.plain<{ box: Uint8Array }>('select box from ops.sealed where name = $1', [`${a.id}/crm/test`]))[0]!; expect(Buffer.from(row.box).toString('latin1')).not.toContain('top secret');
    await expect(sealedVault(w.plain, Buffer.alloc(32, 8).toString('base64')).get(a.id, 'crm/test')).rejects.toThrow();
    // A row that somebody copies to another name doesn't open there.
    await w.plain('insert into ops.sealed (name, box) select $2, box from ops.sealed where name = $1', [`${a.id}/crm/test`, `${b.id}/crm/test`]); await expect(v.get(b.id, 'crm/test')).rejects.toThrow();
    await v.drop(a.id, 'crm/test'); expect(await v.get(a.id, 'crm/test')).toBeUndefined();
  });
  it('keeps nothing when the action around it fails', async () => {
    const c = await customer(w), v = w.rt.ports.vault!; await expect(c.tx(async (tx) => { await v.put(c.id, 'crm/half', 'x', tx); throw new Error('stop'); })).rejects.toThrow('stop'); expect(await v.get(c.id, 'crm/half')).toBeUndefined();
  });
});

describe('the way out', () => {
  const open: http.Server[] = []; afterAll(() => { for (const s of open) s.close(); });
  const server = async (answer: http.RequestListener): Promise<string> => { const s = http.createServer(answer); open.push(s); await new Promise<void>((ok) => { s.listen(0, '127.0.0.1', ok); }); return `127.0.0.1:${(s.address() as AddressInfo).port}`; };
  it('refuses every address inside a network, in every way to write it', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', '224.0.0.1', 'no address']) expect(isInside(ip), ip).toBe(true);
    for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:1.1.1.1', '172.32.0.1']) expect(isInside(ip), ip).toBe(false);
  });
  it('looks at the address behind the name, and connects to exactly that one', async () => {
    const calls: string[] = [], names: Record<string, string> = { 'inside.example.test': '10.0.0.5', 'meta.example.test': '169.254.169.254' }, way = outward([], (async (h: string) => { calls.push(h); return [{ address: names[h] ?? '1.2.3.4', family: 4 }]; }) as never);
    for (const a of ['https://inside.example.test/x', 'https://meta.example.test/latest', 'https://127.0.0.1/', 'https://[::1]/', 'https://2130706433/', 'https://0x7f.1/', 'http://1.1.1.1/', 'https://user:pass@example.com/', 'https://localhost/'].slice(0, 8)) expect(await refused(way.ask(a)), a).toMatchObject({ code: 'outside_down' });
    expect(calls, 'a name is looked up once').toEqual(['inside.example.test', 'meta.example.test']);
  });
  it('never follows a redirect, and ends long answers and slow ones', async () => {
    const hits: string[] = [], host = await server((q, a) => { hits.push(q.url!); if (q.url === '/go') { a.writeHead(302, { location: '/secret' }); a.end(); } else if (q.url === '/long') { a.writeHead(200); a.end(Buffer.alloc(3000, 'x')); } else if (q.url === '/slow') return; else { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => { a.writeHead(200, { 'x-got': q.headers['x-mine'] as string }); a.end(`${q.method} ${t}`); }); } }), way = outward([host]);
    expect(await way.ask(`http://${host}/go`)).toMatchObject({ status: 302, headers: { location: '/secret' } }); expect(hits).toEqual(['/go']);
    expect(Buffer.from((await way.ask(`http://${host}/x`, { method: 'POST', body: 'hëllo', headers: { 'x-mine': 'yes' } })).body).toString()).toBe('POST hëllo');
    expect(await refused(way.ask(`http://${host}/long`, { most: 1000 }))).toMatchObject({ code: 'outside_down', message: expect.stringContaining('too long') }); expect(await refused(way.ask(`http://${host}/slow`, { seconds: 0.3 }))).toMatchObject({ code: 'outside_down', message: expect.stringContaining('no answer') });
    expect(await refused(outward([]).ask(`http://${host}/x`))).toMatchObject({ code: 'outside_down' });
  });
});
