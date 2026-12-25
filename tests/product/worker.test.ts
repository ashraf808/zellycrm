// The worker: events reach their listeners, jobs go on by themselves, and nothing is lost when a worker ends in the middle.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { folderStore } from '../../src/files.ts';
import type { Ports } from '../../src/core/action.ts';
import { worker, type Worker } from '../../src/worker.ts';
import { customer, spoiled, world, type World } from './world.ts';

const invited: Parameters<Ports['identity']['invite']>[0][] = []; let down = false, slow = 0;
let w: World; const running: Worker[] = [], lines: string[] = [];
beforeAll(async () => { w = await world({ identity: { async invite(p) { if (down) throw new Error('away'); if (slow) await new Promise((ok) => setTimeout(ok, slow)); invited.push(p); }, async forget() {}, async connect() {}, async disconnect() {} } }); });
afterEach(async () => { await Promise.all(running.splice(0).map((x) => x.stop())); invited.length = 0; down = false; slow = 0; lines.length = 0; });
afterAll(() => w.close());
const begin = (sweepSeconds = 0.2): Worker => { const x = worker({ rt: w.rt, plain: w.plain, sweepSeconds, log: (level, what, more) => { if (level !== 'info') lines.push(`${what} ${JSON.stringify(more)}`); } }); running.push(x); return x; };
const until = async (what: () => boolean | Promise<boolean>, ms = 15_000): Promise<void> => { const end = Date.now() + ms; while (!(await what())) { if (Date.now() > end) throw new Error('it never happened'); await new Promise((ok) => setTimeout(ok, 30)); } };
const role = async (c: Awaited<ReturnType<typeof customer>>) => (await c.sql<{ id: string }>(`select id from app.role where name = 'Reader'`))[0]!.id;

describe('the worker', () => {
  it('hands on an event and does the job behind it as soon as it hears', async () => {
    const c = await customer(w), x = begin(60); await c.act('user.invite', { email: 'new@example.test', name: 'Somebody New', roleIds: [await role(c)] });
    x.heard(c.id); await until(() => invited.some((p) => p.email === 'new@example.test'));
    expect(await c.sql(`select 1 from app.outbox where published_at is null`)).toEqual([]); expect(lines).toEqual([]);
  });
  it('finds work by itself when nobody told it', async () => {
    const c = await customer(w); await c.act('user.invite', { email: 'quiet@example.test', name: 'Quiet', roleIds: [await role(c)] });
    begin(); await until(() => invited.some((p) => p.email === 'quiet@example.test')); expect(lines).toEqual([]);
  });
  it('tries again when the other side was away', async () => {
    const c = await customer(w); down = true; await c.act('user.invite', { email: 'later@example.test', name: 'Later', roleIds: [await role(c)] });
    begin(); await until(async () => (await c.sql<{ tries: number }>(`select tries from app.job where kind = 'identity.invite' and input ->> 'userId' in (select id::text from app.app_user where email = 'later@example.test')`))[0]?.tries === 1);
    down = false; await c.sql(`update app.job set next_at = now() where kind = 'identity.invite' and state <> 'done'`); await until(() => invited.some((p) => p.email === 'later@example.test'));
    expect(await c.sql(`select kind from app.job where state not in ('done')`)).toEqual([]);
  });
  it('runs side by side with others, and each piece of work is done once', async () => {
    const c = await customer(w), id = await role(c); slow = 20;
    for (let i = 0; i < 6; i += 1) await c.act('user.invite', { email: `n${i}@example.test`, name: `N ${i}`, roleIds: [id] });
    const all = [begin(), begin(), begin()]; for (const x of all) x.heard(c.id);
    await until(async () => !(await c.sql(`select 1 from app.job where kind = 'identity.invite' and state <> 'done' union all select 1 from app.outbox where published_at is null`)).length);
    expect(invited.map((p) => p.email).filter((e) => /^n\d/.test(e)).sort()).toEqual([0, 1, 2, 3, 4, 5].map((i) => `n${i}@example.test`)); expect(lines).toEqual([]);
  });
  it('does what comes back by the clock, for every customer', async () => {
    const [a, b] = [await customer(w), await customer(w)]; begin();
    await until(async () => { for (const c of [a, b]) { const [r] = await c.sql<{ n: number }>('select count(*)::int as n from app.duty'); if (r!.n < w.rt.duties.length) return false; } return true; }, 25_000);
    for (const c of [a, b]) expect(await c.sql('select name, error from app.duty where error is not null')).toEqual([]);
  });
  it('finishes the part it is in before it ends', async () => {
    const c = await customer(w); slow = 300; await c.act('user.invite', { email: 'last@example.test', name: 'Last', roleIds: [await role(c)] });
    const x = begin(60); x.heard(c.id); await until(async () => (await c.sql(`select 1 from app.job where kind = 'identity.invite' and locked_until > now() and state <> 'done'`)).length > 0); await x.stop();
    const [j] = await c.sql<{ state: string; locked: boolean }>(`select state, coalesce(locked_until > now(), false) as locked from app.job where kind = 'identity.invite' order by id desc limit 1`); expect(j).toEqual({ state: 'done', locked: false });
  });
});

describe('files in a folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-files-')), key = Buffer.alloc(32, 9).toString('base64'); let server: http.Server, address: URL, f: ReturnType<typeof folderStore>;
  beforeAll(async () => { server = http.createServer((q, a) => f.answer(q, a)); await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); }); address = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); f = folderStore(dir, address, key); });
  afterAll(async () => { await new Promise((ok) => { server.close(ok); }); fs.rmSync(dir, { recursive: true }); });
  it('keeps a file, reads a piece of it, and hands it out by a link that ends', async () => {
    const at = `${randomUUID()}/${randomUUID()}`, bytes = Buffer.from('a small file'); await f.store.put(at, bytes, 'text/plain');
    expect(Buffer.from(await f.store.get(at)).toString()).toBe('a small file'); expect(Buffer.from(await f.store.get(at, 2, 7)).toString()).toBe('small'); expect((await f.store.get(at, 100, 200)).length).toBe(0);
    const link = await f.store.link(at, 'Größe "1".txt', 'text/plain', 60), r = await fetch(link); expect(r.status).toBe(200); expect(await r.text()).toBe('a small file');
    expect(r.headers.get('content-disposition')).toBe(`inline; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20%221%22.txt`); expect(r.headers.get('x-content-type-options')).toBe('nosniff'); expect(r.headers.get('content-security-policy')).toContain('sandbox');
    expect((await fetch(await f.store.link(at, 'x.txt', 'text/plain', -1))).status).toBe(404); expect((await fetch(spoiled(link))).status).toBe(404); expect((await fetch(new URL('/file/', address))).status).toBe(404);
    await f.store.remove(at); expect((await fetch(link)).status).toBe(404); await f.store.remove(at);
  });
  it('never lets a page or a script run', async () => {
    const at = `${randomUUID()}/${randomUUID()}`; await f.store.put(at, Buffer.from('<script>alert(1)</script>'), 'text/html');
    for (const kind of ['text/html', 'image/svg+xml', 'application/javascript', 'text/xml']) { const r = await fetch(await f.store.link(at, 'page.html', kind, 60)); expect(r.headers.get('content-type')).toBe('application/octet-stream'); expect(r.headers.get('content-disposition')).toMatch(/^attachment;/); await r.arrayBuffer(); }
  });
  it('refuses a key that leaves the folder', async () => { for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'a', 'a/./..']) await expect(f.store.get(bad)).rejects.toThrow('not a key'); });
});
