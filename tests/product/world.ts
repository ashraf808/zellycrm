// The whole product inside the test process: the real database, every module, and a customer of its own for each test.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import pg from 'pg';
import { system, type Actor, type Change, type Db, type Outcome, type Ports, type Tx } from '../../src/core/action.ts';
import { changes } from '../../src/core/plan.ts';
import { Runtime } from '../../src/core/runtime.ts';
import { settle } from '../../src/core/jobs.ts';
import { PARSERS } from '../../src/core/values.ts';
import { migratePostgres, openPostgres } from '../../src/database.ts';
import { links } from '../../src/links.ts';
import { modules, permissions } from '../../src/registry.ts';
import { sealedVault } from '../../src/vault.ts';

const files = fs.readdirSync('db').filter((f) => /^\d{3}_.*\.sql$/.test(f) && f !== '000_global.sql').sort();
/** Building the database takes three seconds, and loading a finished copy takes less than one. The copy counts only for exactly these files. */
async function open(): Promise<PGlite> {
  const texts = files.map((f) => fs.readFileSync(`db/${f}`, 'utf8')), key = createHash('sha256').update(texts.join('\n--\n')).digest('hex').slice(0, 16), dir = 'node_modules/.cache/crm', file = path.join(dir, `db-${key}.tar`);
  const options = { extensions: { pg_trgm }, parsers: { ...PARSERS } };
  if (fs.existsSync(file)) return new PGlite({ ...options, loadDataDir: new Blob([fs.readFileSync(file)]) });
  const pg = new PGlite(options);
  for (const t of texts) await pg.exec(t);
  fs.mkdirSync(dir, { recursive: true });
  const part = `${file}.${process.pid}`;
  fs.writeFileSync(part, Buffer.from(await (await pg.dumpDataDir('none')).arrayBuffer()));
  fs.renameSync(part, file);
  return pg;
}

export interface Who { userId: string; actor: Actor }
/** The door of the tests to the database itself, past the action layer. */
export interface Back { exec(sql: string): Promise<unknown>; query<R = any>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> }
export interface World { pg: Back; db: Db; rt: Runtime; /** Questions outside of every customer, as the sign-in asks them. */ plain<R>(sql: string, params?: unknown[]): Promise<R[]>; close(): Promise<void> }
/** The main key of the tests. */
const KEY = Buffer.alloc(32, 7).toString('base64');
/** The same text with one letter changed, for keys and links that have to be refused. It never stays the same by chance: the last letter of such a text may carry bits that nobody reads, so it is one further inside. */
export const spoiled = (text: string): string => `${text.slice(0, -4)}${text.at(-4) === 'x' ? 'y' : 'x'}${text.slice(-3)}`;
export const pages = links('https://pages.example.test', 'https://crm.example.test', KEY);

/** The same tests against a real server: CRM_TEST_DATABASE_URL names its owner. Each test file gets a database of its own. */
const SERVER = process.env.CRM_TEST_DATABASE_URL;
async function onServer(url: string, ports: Partial<Ports>): Promise<World> {
  const key = createHash('sha256').update(files.map((f) => fs.readFileSync(`db/${f}`, 'utf8')).join('\n--\n')).digest('hex').slice(0, 16), pattern = `crm_icu_${key}`, name = `crm_test_${randomUUID().slice(0, 8)}`, at = (db: string) => Object.assign(new URL(url), { pathname: `/${db}` }).toString();
  const owner = new pg.Client({ connectionString: url }); await owner.connect();
  await owner.query('select pg_advisory_lock(724050)');
  if (!(await owner.query('select 1 from pg_database where datname = $1', [pattern])).rows.length) { await owner.query(`create database ${pattern} template template0 encoding 'UTF8' locale_provider icu icu_locale 'und' locale 'C.UTF-8'`); await migratePostgres(at(pattern), 'db'); }
  await owner.query(`create database ${name} template ${pattern}`); await owner.query('select pg_advisory_unlock(724050)');
  const back = new pg.Client({ connectionString: at(name), options: '-c timezone=UTC', types: { getTypeParser: (oid: number, format?: 'text' | 'binary') => PARSERS[oid] ?? pg.types.getTypeParser(oid, format as 'text') } as never }); await back.connect(); await back.query('set role crm_app');
  const base = await openPostgres(at(name), { most: 6 });
  return { pg: { exec: (sql) => back.query(sql), query: (sql, params) => back.query(sql, params) as never }, db: base.db, plain: base.plain, rt: new Runtime(base.db, permissions, modules, { sanctions: LISTS, vault: sealedVault(base.plain, KEY), pages, ...ports }),
    async close() { await known(back as never); await base.close(); await back.end(); await owner.query(`drop database ${name} with (force)`); await owner.end(); } };
}
export async function world(ports: Partial<Ports> = {}): Promise<World> {
  if (SERVER) return onServer(SERVER, ports);
  const pg = await open();
  await pg.exec(`set timezone to 'UTC'; set role crm_app`);
  const db: Db = { transaction: (work) => pg.transaction((tx) => work({ query: (sql, params) => tx.query(sql, params) as never })) };
  const plain = async <R>(sql: string, params: unknown[] = []): Promise<R[]> => (await pg.query<R>(sql, params)).rows;
  return { pg, db, plain, rt: new Runtime(db, permissions, modules, { sanctions: LISTS, vault: sealedVault(plain, KEY), pages, ...ports }), async close() { await known({ query: (sql) => pg.exec(sql).then((r) => ({ rows: r.at(-1)?.rows ?? [] })) }); await pg.close(); } };
}
/** Every event that was sent has to be on the list that automations and other programs choose from. */
async function known(back: { query(sql: string): Promise<{ rows: any[] }> }): Promise<void> {
  await back.query('reset role');
  const sent = (await back.query('select distinct topic from app.outbox')).rows.map((r: { topic: string }) => r.topic), listed = new Set([...Object.values(changes).map((c) => (c as { event: string }).event), ...modules.flatMap((m) => m.topics ?? [])]), not = sent.filter((t) => !listed.has(t) && !t.startsWith('test.'));
  if (not.length) throw new Error(`these events stand on no list: ${not.join(', ')}`);
}
/** A country where it is daytime while the test runs, so that no message waits for the morning. */
export const awake = (): string => { const h = new Date().getUTCHours(); return h >= 8 && h < 20 ? 'GB' : h < 8 ? 'JP' : 'NZ'; };
export const personOf = (userId: string): Actor => ({ kind: 'person', id: userId, userId, via: 'web' });

/** One customer with its admin, made the way a real one is made. */
export class Customer {
  readonly w: World; readonly id: string; readonly admin: string;
  readonly people: Record<string, string> = {};
  constructor(w: World, id: string, admin: string) { this.w = w; this.id = id; this.admin = admin; this.people.admin = admin; }
  as(who: string): Actor { return personOf(this.people[who] ?? who); }
  /** Runs an action and expects it to be done. */
  async act(name: string, input: unknown, who: string | Actor = 'admin', key: string = randomUUID()): Promise<Extract<Outcome<any>, { status: 'done' }>> {
    const r = await this.try(name, input, who, key);
    if (r.status !== 'done') throw new Error(`${name} wasn't done: ${r.status}${'why' in r ? ` (${r.why})` : ''}`);
    return r;
  }
  try(name: string, input: unknown, who: string | Actor = 'admin', key: string = randomUUID(), more: { dryRun?: boolean; approvalId?: string } = {}): Promise<Outcome<any>> {
    return this.w.rt.act(name, { tenantId: this.id, actor: typeof who === 'string' ? this.as(who) : who, input, retryKey: key, ...more });
  }
  async dry(name: string, input: unknown, who: string | Actor = 'admin'): Promise<Change[]> { const r = await this.try(name, input, who, randomUUID(), { dryRun: true }); if (r.status !== 'preview') throw new Error('no preview'); return r.changes; }
  /** Adds a record and gives back its number. */
  async make(name: string, input: unknown, who: string | Actor = 'admin'): Promise<string> { return (await this.act(name, input, who)).record.id; }
  ask(name: string, input: unknown = {}, who: string | Actor = 'admin'): Promise<any> { return this.w.rt.ask(name, { tenantId: this.id, actor: typeof who === 'string' ? this.as(who) : who, input }); }
  undo(runId: string, who: string | Actor = 'admin') { return this.act('run.undo', { runId }, who); }
  /** Lets events and jobs run until nothing is left. */
  settle(): Promise<void> { return settle(this.w.rt, this.id); }
  sql<R = any>(sql: string, params: unknown[] = []): Promise<R[]> { return this.w.rt.for(this.id, async (tx: Tx) => (await tx.query<R>(sql, params)).rows); }
  tx<T>(work: (tx: Tx) => Promise<T>): Promise<T> { return this.w.rt.for(this.id, work); }
}
/** A file store and a scanner inside the test process. A file that holds the word EICAR counts as infected. */
export function store() {
  const all = new Map<string, Uint8Array>();
  return { all, files: {
    async put(key: string, bytes: Uint8Array) { all.set(key, Uint8Array.from(bytes)); },
    async get(key: string, from = 0, to = Infinity) { const b = all.get(key); if (!b) throw new Error(`no file ${key}`); return b.subarray(from, Math.min(to, b.length)); },
    async link(key: string, name: string) { return `https://files.example.test/${key}?as=${encodeURIComponent(name)}`; },
    async remove(key: string) { all.delete(key); },
  }, scanner: { async scan(bytes: Uint8Array) { return { clean: !Buffer.from(bytes).toString('latin1').includes('EICAR') }; } } };
}
/** Lists that the tests bring themselves. No real name stands in them. */
export const LISTS = { lists: async () => [{ list: 'Test list', day: new Date().toISOString().slice(0, 10), names: ['Shadow Trading OOO', 'Nordwind Export GmbH'] }] };
let count = 0;
/** A new customer with its admin. more: roles for more people, by the name that the test uses for them. */
export async function customer(w: World, people: Record<string, string | { role: string; manager?: string }> = {}, more: { seats?: number; plan?: string; name?: string } = {}): Promise<Customer> {
  const id = randomUUID(), n = (count += 1);
  const made = await w.rt.act('tenant.create', { tenantId: id, actor: system(), input: { name: more.name ?? `Brightwell Software ${n}`, homeRegion: 'eu-central', plan: more.plan ?? 'standard', seats: more.seats ?? 25, adminEmail: 'ada@example.test', adminName: 'Ada' }, retryKey: `create-${id}` });
  if (made.status !== 'done') throw new Error(made.status);
  const admin = (await w.rt.for(id, async (tx) => (await tx.query<{ id: string }>('select id from app.app_user')).rows))[0]!.id, c = new Customer(w, id, admin);
  const roles = new Map((await c.sql<{ id: string; name: string }>('select id, name from app.role')).map((r) => [r.name, r.id]));
  for (const [who, x] of Object.entries(people)) {
    const { role, manager } = typeof x === 'string' ? { role: x, manager: undefined } : x;
    c.people[who] = await c.make('user.invite', { email: `${who}@example.test`, name: who[0]!.toUpperCase() + who.slice(1), roleIds: [roles.get(role) ?? role], ...(manager ? { managerId: c.people[manager] } : {}) });
  }
  await c.settle();
  return c;
}
/** The words and the code of a refusal. */
export async function refused(work: Promise<unknown>): Promise<{ code: string; message: string; details: any }> {
  try { await work; } catch (e) { return { code: (e as { code?: string }).code ?? 'error', message: (e as Error).message, details: (e as { details?: unknown }).details }; }
  throw new Error('nobody refused this');
}
/** An agent with a running job for one person. levels: the kinds of work of agent/autonomy.json, and how free it is in each. */
export async function agentFor(c: Customer, who: string, levels: Record<string, number> = {}): Promise<Actor> {
  const role = (await c.sql<{ id: string }>(`select id from app.role where name = 'Agent'`))[0]!.id, have = (await c.sql<{ id: string }>('select id from app.agent order by id limit 1'))[0]?.id;
  const id = have ?? (await c.sql<{ id: string }>(`insert into app.agent (tenant_id, name, owner_id, role_id) values (app.tenant(), 'Assistant', $1, $2) returning id`, [c.admin, role]))[0]!.id;
  for (const [work, level] of Object.entries(levels)) await c.sql(`insert into app.agent_level (tenant_id, agent_id, work, level, reason) values (app.tenant(), $1, $2, $3, 'test') on conflict (tenant_id, agent_id, work) do update set level = excluded.level`, [id, work, level]);
  const run = (await c.sql<{ id: string }>(`insert into app.agent_run (tenant_id, agent_id, for_user_id, goal, status) values (app.tenant(), $1, $2, 'a test', 'running') returning id`, [id, c.people[who]]))[0]!.id;
  return { kind: 'agent', id, userId: c.people[who]!, runId: run };
}
