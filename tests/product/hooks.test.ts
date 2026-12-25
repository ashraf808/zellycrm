// Addresses of ours that other programs call, over real HTTP.
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { site, type Site } from './server.ts';
import { customer, world, type Customer, type World } from './world.ts';

let w: World, s: Site, c: Customer, id: string, secret: string;
beforeAll(async () => {
  w = await world(); s = await site(w, [{ email: 'ada@example.test', name: 'Ada' }]); c = await customer(w);
  id = await c.make('automation.propose', { words: 'From the shop', starts: { on: 'webhook' }, steps: [{ do: 'act', action: 'account.create', input: { name: '{{input.company}}' } }] });
  await c.sql('update app.automation_version set tested_at = now()'); secret = ((await c.act('automation.publish', { automationId: id, version: 1 })).result as { secret: string }).secret;
});
afterAll(async () => { await s.close(); await w.close(); });
const send = async (path: string, body: string, headers: Record<string, string> = {}, method = 'POST') => { const r = await fetch(`${s.base}/hooks/${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'GET' ? {} : { body }) }); return { status: r.status, body: await r.json() as any, headers: r.headers }; };
const signed = (body: string, mid: string, at = Math.floor(Date.now() / 1000)) => ({ 'webhook-id': mid, 'webhook-timestamp': String(at), 'webhook-signature': `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${mid}.${at}.${body}`).digest('base64')}` });

it('starts an automation for a signed call, once, and answers at once', async () => {
  const at = (await c.ask('record.get', { type: 'automation', id })).panels.automation.path as string; expect(at).toBe(`/hooks/automation/${c.id}/${id}`); const body = '{ "company":  "Käse & Söhne" }';   // the spaces and letters count for the signature
  const a = await send(at.slice(7), body, signed(body, 'm1')); expect(a).toMatchObject({ status: 202, body: { state: 'started' } }); expect(a.headers.get('cache-control')).toBe('no-store'); expect(await send(at.slice(7), body, signed(body, 'm1'))).toMatchObject({ status: 200, body: { state: 'there already' } });
  await c.settle(); expect((await c.sql('select name from app.account')).map((r) => r.name)).toEqual(['Käse & Söhne']);
  expect(await send(at.slice(7), '{"company":"Two"}', { authorization: `Bearer ${secret}` })).toMatchObject({ status: 202 });
});
it('says the same to everybody who has no right to call, and shows nothing of ours', async () => {
  const body = '{"company":"X"}', none = '01900000-0000-7000-8000-000000000001', say = async (path: string, headers: Record<string, string> = {}) => { const r = await send(path, body, headers); return [r.status, r.body.code, r.body.detail]; };
  const no = [401, 'not_signed_in', 'there is no such address, or its secret is wrong']; for (const p of [`automation/${c.id}/${id}`, `automation/${c.id}/${none}`, `automation/${none}/${id}`]) { expect(await say(p), p).toEqual(no); expect(await say(p, { authorization: 'Bearer whsec_wrong' }), p).toEqual(no); }
  for (const p of ['nothing/x/y', `automation/not-a-number/${id}`, `automation/${c.id}`, `other/${c.id}/${id}`, `automation/${c.id}/${id}/more`]) expect((await say(p))[0], p).toBe(404); expect((await send(`automation/${c.id}/${id}`, '', {}, 'GET')).status).toBe(404);
  expect((await send(`automation/${c.id}/${id}`, 'no json', signed('no json', 'm9'))).body).toMatchObject({ status: 400, code: 'input_wrong' }); expect(await send(`automation/${c.id}/${id}`, `{"company":"${'x'.repeat(300_000)}"}`, { authorization: `Bearer ${secret}` })).toMatchObject({ status: 413, body: { code: 'too_large' } });
  expect(JSON.stringify(s.lines)).not.toContain(secret);
});
it('takes other kinds of content only at these addresses, and slows down whoever calls too often', async () => {
  const r = await fetch(`${s.base}/v1/account/create`, { method: 'POST', headers: { 'content-type': 'application/xml' }, body: '<a/>' }); expect(r.status).toBe(400); expect((await r.json() as any).detail).toContain('send JSON');
  expect((await send(`automation/${c.id}/${id}`, 'a=1', { 'content-type': 'text/plain', authorization: `Bearer ${secret}` })).body).toMatchObject({ code: 'input_wrong' });
  const all = await Promise.all(Array.from({ length: 260 }, () => send(`automation/${c.id}/${id}`, '{}', { authorization: 'Bearer x' }))); expect(all.filter((x) => x.status === 429).length).toBeGreaterThan(20); expect(Number(all.find((x) => x.status === 429)!.headers.get('retry-after'))).toBeGreaterThan(0);
});
