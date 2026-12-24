// The real server on a real port, with the stand-in identity server beside it, and a small browser that keeps cookies.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApi, type Door, type Parts } from '../../src/api.ts';
import { config, type Config } from '../../src/config.ts';
import { signIn } from '../../src/identity.ts';
import { inMemory } from '../../src/limits.ts';
import { live, type Live } from '../../src/live.ts';
import { identityServer, type MadeUp, type StandIn } from '../../tools/dev/identity.ts';
import type { World } from './world.ts';

const KEY = Buffer.alloc(32, 7).toString('base64');
export const freePort = async (): Promise<number> => { const s = http.createServer(); await new Promise<void>((ok) => { s.listen(0, '127.0.0.1', ok); }); const { port } = s.address() as AddressInfo; await new Promise<void>((ok) => { s.close(() => ok()); }); return port; };
export interface Answer { status: number; body: any; headers: Headers }
export interface Site { base: string; config: Config; door: Door; live: Live; identity: StandIn; lines: any[]; call(name: string, input: unknown, auth: Auth, headers?: Record<string, string>): Promise<Answer>; browser(): Browser; close(): Promise<void> }
export type Auth = { key: string } | { browser: Browser } | undefined;

/** A browser as far as sign-in needs one: it keeps cookies for each host and says where its requests began. */
export class Browser {
  readonly base: string; readonly jar = new Map<string, Map<string, string>>(); last: { url: string; status: number; text: string } = { url: '', status: 0, text: '' };
  constructor(base: string) { this.base = base; }
  async raw(address: string, more: RequestInit & { from?: string } = {}): Promise<Response> {
    const u = new URL(address, this.base), jar = this.jar.get(u.host) ?? new Map<string, string>(); this.jar.set(u.host, jar);
    const r = await fetch(u, { redirect: 'manual', ...more, headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(more.method === 'POST' ? { origin: more.from ?? u.origin } : {}), ...(more.headers as Record<string, string>) } });
    for (const c of r.headers.getSetCookie()) { const [pair, ...rest] = c.split(';'), i = pair!.indexOf('='), k = pair!.slice(0, i), v = pair!.slice(i + 1); if (!v || rest.some((x) => /max-age=0\b/i.test(x) || /expires=Thu, 01 Jan 1970/i.test(x))) jar.delete(k); else jar.set(k, v); }
    return r;
  }
  /** Goes to an address and follows every redirect, as a browser does. */
  async open(address: string, more: RequestInit = {}): Promise<this> {
    let at = new URL(address, this.base).href, r = await this.raw(at, more);
    for (let i = 0; i < 12 && r.status >= 300 && r.status < 400; i += 1) { at = new URL(r.headers.get('location')!, at).href; r = await this.raw(at); }
    this.last = { url: at, status: r.status, text: await r.text() }; return this;
  }
  /** Picks a person on the page of the stand-in identity server. */
  async pick(email: string): Promise<this> { const m = new RegExp(`action="([^"]*as=${encodeURIComponent(email).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})"`).exec(this.last.text); if (!m) throw new Error(`nobody called ${email} on ${this.last.url}: ${this.last.text.slice(0, 300)}`); return this.open(new URL(m[1]!, this.last.url).href, { method: 'POST' }); }
  async enter(email: string, to = '/'): Promise<this> { await this.open(`/sign-in?to=${encodeURIComponent(to)}`); return this.pick(email); }
  get session(): string | undefined { return this.jar.get(new URL(this.base).host)?.get('crm'); }
}
export async function site(w: World, people: MadeUp[], more: Partial<Parts> & { programs?: { client: string; redirects: string[] }[]; env?: Record<string, string> } = {}): Promise<Site> {
  const { programs, env, ...parts } = more, port = await freePort(), base = `http://127.0.0.1:${port}`, identity = await identityServer({ people, redirects: [`${base}/sign-in/back`], ends: [`${base}/signed-out`], audience: base, secret: 'only-for-tests', ...(programs ? { programs } : {}) });
  const c = config({ CRM_ADDRESS: base, CRM_DATABASE_URL: 'none', CRM_MAIN_KEY: KEY, CRM_ID_ISSUER: identity.issuer, CRM_ID_SECRET: 'only-for-tests', CRM_FILES: 'none', ...env }), line = live(w.rt), lines: any[] = [];
  const { app, door } = await createApi({ rt: w.rt, config: c, plain: w.plain, identity: signIn(c.identity, c.address), buckets: inMemory(), live: line, log: (level, what, x) => { lines.push({ level, what, ...x }); }, description: fs.readFileSync('docs/api/openapi.json', 'utf8'), ...parts });
  await app.listen(port, '127.0.0.1');
  return {
    base, config: c, door, live: line, identity, lines, browser: () => new Browser(base),
    async call(name, input, auth, headers = {}) {
      const at = `/v1/${name.replace('.', '/')}`, h = { 'content-type': 'application/json', 'idempotency-key': randomUUID(), ...(auth && 'key' in auth ? { authorization: `Bearer ${auth.key}` } : {}), ...headers }, body = JSON.stringify(input);
      const r = auth && 'browser' in auth ? await auth.browser.raw(at, { method: 'POST', headers: h, body }) : await fetch(`${base}${at}`, { method: 'POST', headers: h, body }), t = await r.text();
      let out: unknown = t; try { out = JSON.parse(t); } catch { /* not every answer is JSON */ }
      return { status: r.status, body: out, headers: r.headers };
    },
    async close() { await door.close(); await app.close(); await identity.close(); },
  };
}
