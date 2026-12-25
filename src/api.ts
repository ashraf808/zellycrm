// The public API. Screens, programs and agents use the same addresses. docs/technical-plan/03-interfaces.md says how every call and answer looks.
// One controller serves every action, because each action already says itself what it takes, what it gives and who may do it.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Catch, Controller, Get, Inject, Module, Post, Req, Res, type ArgumentsHost, type DynamicModule, type ExceptionFilter } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { placesOf, proveAgain, startSession, type Shown } from './access/sessions.ts';
import type { Config } from './config.ts';
import { Refused } from './core/action.ts';
import type { Runtime } from './core/runtime.ts';
import type { SignIn, Trip } from './identity.ts';
import type { Buckets } from './limits.ts';
import type { Live } from './live.ts';
import { trouble, type Log } from './log.ts';
import { sealer } from './memory.ts';
import { MOST_BYTES, receiveFile } from './objects/files.ts';
import { escape, page, pagePolicy } from './pages.ts';
import { answerOf, problem } from './problem.ts';
import { isUsedUp, use } from './tenants/module.ts';
import type { WebFiles } from './web.ts';
import { callers, type Caller, type Callers } from './who.ts';

export interface Parts {
  rt: Runtime; config: Config; plain: <R>(sql: string, params?: unknown[]) => Promise<R[]>; identity: SignIn; buckets: Buckets; live: Live; log: Log;
  web?: WebFiles | undefined;
  /** docs/api/openapi.json, as text. */
  description?: string | undefined;
  /** Says whether everything that a call needs answers. */
  ready?: () => Promise<Record<string, boolean>>;
  trustProxy?: boolean | string | undefined;
}
const DOOR = Symbol('door'), JSON_LIMIT = 2_000_000;
/** Calls that a customer's programs may make together, for each second, and in one burst. */
const TENANT_RATE = 100, TENANT_BURST = 1000;
/** A person who doesn't use the passkey for so long shows it again before an action with a high risk. */
const PROOF_SECONDS = 600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text = (h: string | string[] | undefined): string | undefined => (Array.isArray(h) ? h[0] : h);

export class Door {
  readonly parts: Parts; readonly callers: Callers; readonly #trips; readonly #cookie: string; readonly #secure: boolean; readonly #calls = new Map<string, number>(); #timer: NodeJS.Timeout | undefined; readonly #full = new Set<string>();
  constructor(parts: Parts) {
    this.parts = parts; this.#secure = parts.config.address.protocol === 'https:'; this.#cookie = this.#secure ? '__Host-crm' : 'crm'; this.#trips = sealer(parts.config.mainKey, 'sign-in');
    this.callers = callers(parts.rt, parts.plain, parts.identity, () => [...parts.rt.questions.keys()]);
    this.#timer = setInterval(() => { void this.count(); }, 5000); this.#timer.unref();
  }
  async close(): Promise<void> { clearInterval(this.#timer); await this.count(); }
  /** Writes down how many calls each customer's programs made. They are added up here first, so that a call costs no extra write. */
  async count(): Promise<void> {
    const all = [...this.#calls]; this.#calls.clear();
    for (const [tenantId, n] of all) await this.parts.rt.for(tenantId, async (tx) => { await use(tx, 'api calls', n); if (await isUsedUp(tx, 'api calls')) this.#full.add(tenantId); else this.#full.delete(tenantId); }).catch((e: unknown) => this.parts.log('error', 'calls not counted', { tenant: tenantId, ...trouble(e) }));
  }

  cookies(req: FastifyRequest): Record<string, string> { return Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => { const i = c.indexOf('='); return [c.slice(0, i).trim(), c.slice(i + 1).trim()]; })); }
  setCookie(res: FastifyReply, name: string, value: string, seconds: number, path = '/'): void { const old = res.getHeader('set-cookie'), one = `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${this.#secure ? '; Secure' : ''}`; void res.header('set-cookie', [...(Array.isArray(old) ? old : old ? [String(old)] : []), one]); }
  /** A browser says where a request began. One that carries our cookie counts only when it began on our own pages. */
  ownPage(req: FastifyRequest): boolean {
    const site = text(req.headers['sec-fetch-site']), origin = text(req.headers.origin);
    return origin !== undefined ? origin === this.parts.config.address.origin : site === 'same-origin';
  }
  async who(req: FastifyRequest): Promise<Caller> {
    const a = text(req.headers.authorization), bearer = a && /^bearer /i.test(a) ? a.slice(7).trim() : undefined;
    if (a && bearer === undefined) throw new Refused('send the key as Authorization: Bearer', 'not_signed_in');
    const cookie = this.cookies(req)[this.#cookie];
    if (bearer === undefined && cookie && req.method !== 'GET' && !this.ownPage(req)) throw new Refused('this request began on another page', 'not_signed_in');
    return this.callers.who({ bearer, cookie, customer: text(req.headers.customer), network: req.ip, phone: text(req.headers['sec-ch-ua-mobile']) === '?1' });
  }
  /** Programs of one customer never take the place of its people: only programs share the bucket of the customer. */
  async limits(c: Caller): Promise<void> {
    const { buckets } = this.parts, one = await buckets.take(c.line, c.aMinute / 60, Math.max(20, c.aMinute / 6)), all = c.program && !one ? await buckets.take(`tenant ${c.tenantId}`, TENANT_RATE, TENANT_BURST) : 0, wait = Math.max(one, all);
    if (wait) throw new Refused(`too many calls. Wait ${wait} ${wait === 1 ? 'second' : 'seconds'}`, 'too_many', { retryAfter: wait });
    if (!c.program) return;
    this.#calls.set(c.tenantId, (this.#calls.get(c.tenantId) ?? 0) + 1);
    if (this.#full.has(c.tenantId)) throw new Refused('the API calls of this month are used up', 'limit_reached', { why: 'api calls of this month' });
  }

  async act(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const { rt } = this.parts, { object, verb } = req.params as { object: string; verb: string }, name = `${object}.${verb}`, c = await this.who(req); note(req, c, name);
    await this.limits(c);
    const input: unknown = req.body ?? {}, question = rt.questions.get(name), action = rt.actions.get(name);
    if (question) { await res.status(200).send(await rt.ask(name, { tenantId: c.tenantId, actor: c.actor, input })); return; }
    if (!action || action.connectionOnly) throw new Refused(`there is no action called ${name}`, 'not_found');
    const dryRun = text(req.headers['try-only'])?.toLowerCase() === 'true', retryKey = text(req.headers['idempotency-key']) || (dryRun ? randomUUID() : '');
    if (retryKey.length < 16 || retryKey.length > 200) throw new Refused('the header Idempotency-Key is missing, or not between 16 and 200 letters', 'input_wrong', { fields: [{ field: 'Idempotency-Key', why: 'has to be a new random text of 16 to 200 letters for each new request' }] });
    // An action with a high risk needs a fresh passkey, when the company asks for passkeys.
    if (c.session?.needsPasskey && action.risk === 'restricted' && !dryRun && (c.session.proof > PROOF_SECONDS || !c.session.hasPasskey)) throw new Refused('show your passkey again before this', 'not_allowed', { rule: 'passkey again' });
    const r = await rt.act(name, { tenantId: c.tenantId, actor: c.actor, input, retryKey, ...(dryRun ? { dryRun } : {}) }), out = answerOf(r);
    if (name === 'session.end' && r.status === 'done') this.callers.forget(r.record.id);
    if (name === 'user.deactivate' || name === 'user.update' || name === 'sign_in.set_rules') this.callers.forgetPerson(c.tenantId);
    if (name === 'api_client.end') this.callers.forgetPerson(c.tenantId);
    await res.status(out.status).send(out.body);
  }
  /** A file waits here until an action puts it on a record. It can be opened only after the virus scan. */
  async upload(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const c = await this.who(req); note(req, c, 'file upload'); await this.limits(c);
    const given = text(req.headers['file-name']), kind = text(req.headers['file-type']) ?? 'application/octet-stream';
    if (!Buffer.isBuffer(req.body) || !given) throw new Refused('send the file as application/octet-stream, with the headers File-Name and File-Type', 'input_wrong', { fields: [{ field: 'File-Name', why: 'is missing' }] });
    let name: string; try { name = decodeURIComponent(given); } catch { throw new Refused('File-Name has to be written like a part of an address', 'input_wrong', { fields: [{ field: 'File-Name', why: 'can\'t be read' }] }); }
    const no = await this.parts.rt.for(c.tenantId, (tx) => this.parts.rt.permissions.mayDo(tx, c.actor.userId, 'file.attach', [], c.actor)); if (no) throw no instanceof Refused ? no : new Refused(no);
    await res.status(200).send(await receiveFile(this.parts.rt, c.tenantId, c.actor.userId, { name, mediaType: kind, bytes: new Uint8Array(req.body) }));
  }
  async live(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const c = await this.who(req); note(req, c, 'live'); await this.limits(c);
    if (c.actor.may) throw new Refused('programs hear about changes by webhook', 'not_allowed', { rule: 'live line' });
    const raw = res.raw, write = (t: string) => { if (!raw.destroyed) raw.write(t); };
    res.hijack(); raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff' }); write('retry: 3000\n\n');
    const close = await this.parts.live.open(c.tenantId, c.actor.userId, (what) => write(`data: ${JSON.stringify(what)}\n\n`)); write('event: ready\ndata: {}\n\n');
    // Somebody who was switched off must not go on listening, so the line asks again who this is.
    const beat = setInterval(() => { this.who(req).then(() => write(': still here\n\n'), () => { write('event: over\ndata: {}\n\n'); raw.end(); }); }, 25_000);
    raw.on('close', () => { clearInterval(beat); close(); });
  }

  // ---------- sign-in ----------
  /** Only a place inside the app. Anything else would let a link send somebody to a stranger's page after a real sign-in. */
  #inside(to: unknown): string { return typeof to === 'string' && /^\/(?![/\\])[^\s\\]{0,1000}$/.test(to) && !to.startsWith('/sign-') ? to : '/'; }
  async signIn(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const q = req.query as { to?: string; again?: string }, to = this.#inside(q.to), now = await this.who(req).catch(() => undefined);
    if (now?.session && !q.again) { await res.redirect(to, 302); return; }
    let again: { email: string } | undefined;
    if (q.again && now?.session) again = { email: (await this.parts.rt.for(now.tenantId, async (tx) => (await tx.query<{ email: string }>('select email from app.app_user where id = $1', [now.actor.userId])).rows[0]))!.email };
    const s = await this.parts.identity.start({ to, ...(again ? { again } : {}) });
    this.setCookie(res, 'crm_trip', this.#trips.close(s.trip, 600), 600, '/sign-in'); await res.redirect(s.address, 302);
  }
  async signInBack(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const trip = this.#trips.open<Trip>(this.cookies(req).crm_trip); this.setCookie(res, 'crm_trip', '', 0, '/sign-in');
    if (!trip) throw new Refused('this sign-in took too long. Start again', 'not_allowed', { rule: 'sign-in' });
    const shown = await this.parts.identity.finish(new URL(req.url, this.parts.config.address), trip);
    if (trip.again) { const now = await this.who(req); if (!now.session) throw new Refused('sign in first', 'not_signed_in'); await proveAgain(this.parts.rt, now.session, shown); this.callers.forget(now.session.sessionId); await res.redirect(trip.to, 302); return; }
    const places = await placesOf(this.parts.plain, shown);
    if (!places.length) throw new Refused('nobody has invited this address yet. Ask an admin of your company', 'not_allowed', { rule: 'nobody' });
    if (places.length === 1) { await this.#enter(req, res, places[0]!, shown, trip.to); return; }
    this.setCookie(res, 'crm_choice', this.#trips.close({ shown, to: trip.to }, 300), 300, '/sign-in'); await this.#choose(res, shown);
  }
  async #choose(res: FastifyReply, shown: Shown): Promise<void> {
    const list: { id: string; name: string }[] = [];
    for (const p of await placesOf(this.parts.plain, shown)) list.push({ id: p.tenantId, name: (await this.parts.rt.for(p.tenantId, async (tx) => (await tx.query<{ name: string }>(`select settings ->> 'name' as name from app.tenant`)).rows[0]))?.name ?? 'Your company' });
    await html(res, 200, page('Where do you want to work?', `<p>Your address belongs to more than one company.</p><form method="post" action="/sign-in/choose">${list.map((t) => `<button name="customer" value="${escape(t.id)}">${escape(t.name)}</button>`).join('')}</form>`));
  }
  async choose(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const kept = this.#trips.open<{ shown: Shown; to: string }>(this.cookies(req).crm_choice), want = (req.body as { customer?: string } | undefined)?.customer;
    if (!kept || !this.ownPage(req)) throw new Refused('this sign-in took too long. Start again', 'not_allowed', { rule: 'sign-in' });
    const place = (await placesOf(this.parts.plain, kept.shown)).find((p) => p.tenantId === want);
    if (!place) { await this.#choose(res, kept.shown); return; }
    this.setCookie(res, 'crm_choice', '', 0, '/sign-in'); await this.#enter(req, res, place, kept.shown, kept.to);
  }
  async #enter(req: FastifyRequest, res: FastifyReply, place: { tenantId: string; userId: string }, shown: Shown, to: string): Promise<void> {
    const s = await startSession(this.parts.rt, place, shown, { device: deviceOf(text(req.headers['user-agent']) ?? ''), network: req.ip, via: text(req.headers['sec-ch-ua-mobile']) === '?1' ? 'phone' : 'web' });
    this.setCookie(res, this.#cookie, s.token, Math.max(60, Math.floor((new Date(s.endsAt).getTime() - Date.now()) / 1000))); await res.redirect(to, 303);
  }
  async signOut(req: FastifyRequest, res: FastifyReply): Promise<void> {
    if (!this.ownPage(req)) throw new Refused('this request began on another page', 'not_signed_in');
    const now = await this.who(req).catch(() => undefined);
    if (now?.session) { await this.parts.rt.act('session.end', { tenantId: now.tenantId, actor: now.actor, input: { sessionId: now.session.sessionId }, retryKey: `sign-out-${now.session.sessionId}` }); this.callers.forget(now.session.sessionId); }
    this.setCookie(res, this.#cookie, '', 0); await res.status(200).send({ to: (await this.parts.identity.end(new URL('/signed-out', this.parts.config.address).href).catch(() => undefined)) ?? '/signed-out' });
  }
  async signedOut(_req: FastifyRequest, res: FastifyReply): Promise<void> { await html(res, 200, page('You are signed out', '<a class="button" href="/sign-in">Sign in again</a>')); }
  /** Another program calls one of our addresses. Whoever it is, everything that is wrong gets the same answer. */
  async hook(req: FastifyRequest, res: FastifyReply): Promise<void> {
    const { rt, config, buckets } = this.parts, url = new URL(req.url, config.address), [, , name = '', tenantId = '', ...path] = url.pathname.split('/').map(decodeURIComponent), hook = rt.hooks.get(name);
    if (!hook || !UUID.test(tenantId)) throw new Refused('there is nothing at this address', 'not_found');
    const wait = await buckets.take(`hook ${req.ip} ${name} ${tenantId}`, 20, 200); if (wait) throw new Refused('too many calls to this address', 'too_many', { retryAfter: wait });
    const raw = (req as FastifyRequest & { rawBody?: Buffer }).rawBody, n = noted.get(req.raw); if (n) { n.tenant = tenantId; n.what = `hook ${name}`; }
    const r = await hook.take(rt, tenantId, { path, method: req.method === 'GET' ? 'GET' : 'POST', query: Object.fromEntries(url.searchParams), header: (h) => text(req.headers[h.toLowerCase()]), body: typeof req.body === 'string' ? req.body : raw?.toString('utf8') ?? '', address: new URL(req.url, config.address).href });
    void res.status(r.status).header('cache-control', 'no-store').header('content-type', r.type ?? 'application/json; charset=utf-8').send(r.body ?? '{}');
  }
  async file(req: FastifyRequest, res: FastifyReply): Promise<void> { const { web } = this.parts; if (!web?.answer(req, res)) throw new Refused('there is nothing at this address', 'not_found'); }
}
const html = async (res: FastifyReply, status: number, body: string): Promise<void> => { await res.status(status).header('content-type', 'text/html; charset=utf-8').header('content-security-policy', pagePolicy()).send(body); };
/** "Firefox on Windows", for the list of signed-in devices. */
export function deviceOf(agent: string): string {
  const find = (list: readonly [string, RegExp][]) => list.find(([, r]) => r.test(agent))?.[0];
  const browser = find([['Edge', /Edg\//], ['Opera', /OPR\//], ['Firefox', /Firefox\//], ['Chrome', /Chrome\//], ['Safari', /Safari\//]]), system = find([['iPhone', /iPhone/], ['iPad', /iPad/], ['Android', /Android/], ['Windows', /Windows/], ['Mac', /Mac OS X/], ['ChromeOS', /CrOS/], ['Linux', /Linux/]]);
  return `${browser ?? 'A browser'}${system ? ` on ${system}` : ''}`;
}
interface Noted { instance: string; began: number; tenant?: string; person?: string; what?: string }
const noted = new WeakMap<object, Noted>();
const note = (req: FastifyRequest, c: Caller, what: string): void => { const n = noted.get(req.raw); if (n) { n.tenant = c.tenantId; n.person = c.actor.userId; n.what = what; } };

class Problems implements ExceptionFilter {
  readonly door: Door; constructor(door: Door) { this.door = door; }
  catch(e: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp(), req = http.getRequest<FastifyRequest>(), res = http.getResponse<FastifyReply>(), n = noted.get(req.raw), instance = n?.instance ?? randomUUID(), asked = asRefusal(e), p = problem(asked, instance);
    if (p.ours) this.door.parts.log('error', 'call failed', { instance, call: n?.what ?? req.routeOptions?.url, tenant: n?.tenant, person: n?.person, ...trouble(asked) });
    if (res.sent) return;
    if (p.retryAfter !== undefined) void res.header('retry-after', String(p.retryAfter));
    if (/^\/sign-/.test(req.url) && req.method !== 'POST' || (/^\/sign-in\/choose/.test(req.url))) { void html(res, p.body.status, page('That didn\'t work', `<p>${escape(p.body.detail ?? p.body.title)}.</p><a class="button" href="/sign-in">Try again</a>`)); return; }
    void res.status(p.body.status).header('content-type', 'application/problem+json; charset=utf-8').header('cache-control', 'no-store').send(JSON.stringify(p.body));
  }
}
/** The web server has errors of its own, for example when a body is too long or isn't JSON. */
function asRefusal(e: unknown): unknown {
  const x = e as { statusCode?: number; status?: number; getStatus?: () => number; message?: string; code?: string }, status = x?.statusCode ?? x?.getStatus?.() ?? x?.status;
  if (e instanceof Refused || typeof status !== 'number' || status >= 500) return e;
  if (status === 413) return new Refused('the request is too large', 'too_large');
  if (status === 404 || status === 405) return new Refused('there is nothing at this address', 'not_found');
  return new Refused(status === 415 ? 'send JSON with the header Content-Type: application/json' : 'the request isn\'t valid JSON', 'input_wrong', { fields: [] });
}

// Node runs these files as they are, and it doesn't know the writing with @ yet. So each mark is put on by calling it.
type Handler = (req: FastifyRequest, res: FastifyReply) => Promise<void>;
function controller(prefix: string, name: string, routes: Record<string, [MethodDecorator, (door: Door) => Handler]>): new (door: Door) => object {
  const C = class { readonly door: Door; constructor(door: Door) { this.door = door; } };
  Object.defineProperty(C, 'name', { value: name }); Controller(prefix)(C); Inject(DOOR)(C, undefined, 0);
  for (const [key, [mark, make]] of Object.entries(routes)) {
    Object.defineProperty(C.prototype, key, { configurable: true, writable: true, value(this: { door: Door }, req: FastifyRequest, res: FastifyReply) { return make(this.door)(req, res); } });
    Req()(C.prototype, key, 0); Res()(C.prototype, key, 1); mark(C.prototype, key, Object.getOwnPropertyDescriptor(C.prototype, key)!);
  }
  return C;
}
const Actions = controller('v1', 'Actions', {
  description: [Get('openapi.json'), (d) => async (_req, res) => { await res.header('content-type', 'application/json; charset=utf-8').header('cache-control', 'public, max-age=300').send(d.parts.description ?? '{}'); }],
  live: [Get('live'), (d) => (req, res) => d.live(req, res)], upload: [Post('files'), (d) => (req, res) => d.upload(req, res)], act: [Post(':object/:verb'), (d) => (req, res) => d.act(req, res)],
});
const Hooks = controller('hooks', 'Hooks', { call: [Post(':name/:tenant/*'), (d) => (req, res) => d.hook(req, res)], ask: [Get(':name/:tenant/*'), (d) => (req, res) => d.hook(req, res)] });
const Doors = controller('', 'Doors', {
  signIn: [Get('sign-in'), (d) => (req, res) => d.signIn(req, res)], back: [Get('sign-in/back'), (d) => (req, res) => d.signInBack(req, res)], choose: [Post('sign-in/choose'), (d) => (req, res) => d.choose(req, res)], signOut: [Post('sign-out'), (d) => (req, res) => d.signOut(req, res)], signedOut: [Get('signed-out'), (d) => (req, res) => d.signedOut(req, res)],
  health: [Get('health'), (d) => async (_req, res) => { await res.header('cache-control', 'no-store').send({ ok: true, release: d.parts.config.release }); }],
  ready: [Get('ready'), (d) => async (_req, res) => { const r = await d.parts.ready?.() ?? {}, ok = Object.values(r).every(Boolean); await res.status(ok ? 200 : 503).header('cache-control', 'no-store').send({ ok, ...r }); }],
  file: [Get('*'), (d) => (req, res) => d.file(req, res)],
});
class Api { static with(door: Door): DynamicModule { return { module: Api, controllers: [Actions, Hooks, Doors], providers: [{ provide: DOOR, useValue: door }] }; } }
Module({})(Api); Catch()(Problems);

/** Builds the server. It listens only when somebody calls listen(). */
export async function createApi(parts: Parts): Promise<{ app: NestFastifyApplication; door: Door }> {
  const door = new Door(parts), adapter = new FastifyAdapter({ bodyLimit: JSON_LIMIT, trustProxy: parts.trustProxy ?? false, requestTimeout: 60_000, keepAliveTimeout: 72_000 });
  const app = await NestFactory.create<NestFastifyApplication>(Api.with(door), adapter, { logger: false, abortOnError: false, rawBody: true }), fastify = adapter.getInstance() as unknown as FastifyInstance;
  fastify.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: MOST_BYTES + 1 }, (_req, body, done) => done(null, body));
  // Other systems send forms, plain text and XML to our addresses for them. Everything else speaks JSON.
  fastify.addContentTypeParser('*', { parseAs: 'string' }, (req, body, done) => { if (req.url.startsWith('/hooks/')) done(null, body); else done(Object.assign(new Error('JSON is needed'), { statusCode: 415 })); });
  fastify.addHook('onRequest', async (req, res) => {
    const n: Noted = { instance: randomUUID(), began: performance.now() }; noted.set(req.raw, n);
    void res.header('crm-call', n.instance).header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer').header('cross-origin-resource-policy', 'same-origin').header('cross-origin-opener-policy', 'same-origin');
    if (parts.config.address.protocol === 'https:') void res.header('strict-transport-security', 'max-age=63072000; includeSubDomains');
    if (req.url.startsWith('/v1/')) void res.header('cache-control', 'no-store');
  });
  fastify.addHook('onResponse', async (req, res) => {
    const n = noted.get(req.raw); if (!n || (!n.what && res.statusCode < 400)) return;
    parts.log('info', 'call', { instance: n.instance, call: n.what ?? req.routeOptions?.url ?? '', status: res.statusCode, ms: Math.round(performance.now() - n.began), tenant: n.tenant, person: n.person });
  });
  app.useGlobalFilters(new Problems(door));
  await app.init(); await fastify.ready();
  return { app, door };
}
