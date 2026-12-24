// The way to PostgreSQL while the product runs, and the steps that bring a database up to date.
// The app signs in as somebody who may only become crm_app. That role owns nothing, so the locks of every table hold for it too.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import type { Db, Tx } from './core/action.ts';
import { PARSERS } from './core/values.ts';

export interface Database {
  db: Db;
  /** Calls back with the number of a customer as soon as something was saved for them. */
  listen(heard: (tenantId: string) => void): Promise<void>;
  /** Asks one plain question outside of any customer, such as which customers live here. */
  plain<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R[]>;
  close(): Promise<void>;
}
const parsers = { getTypeParser: (oid: number, format?: 'text' | 'binary') => PARSERS[oid] ?? pg.types.getTypeParser(oid, format as 'text') };

export async function openPostgres(url: string, more: { role?: string; most?: number } = {}): Promise<Database> {
  const role = more.role ?? 'crm_app', options = `-c role=${role} -c timezone=UTC -c idle_in_transaction_session_timeout=60000`;
  const pool = new pg.Pool({ connectionString: url, max: more.most ?? 20, options, types: parsers as never, application_name: 'crm', connectionTimeoutMillis: 10_000 });
  pool.on('error', () => undefined);                                           // a line that breaks while nobody uses it is simply replaced
  const db: Db = { async transaction(work) {
    const c = await pool.connect(); let broken: Error | undefined;
    try {
      await c.query('begin');
      const r = await work({ query: (sql: string, params?: unknown[]) => c.query(sql, params) as never } as Tx);
      await c.query('commit');
      return r;
    } catch (e) {
      await c.query('rollback').catch((x: Error) => { broken = x; });
      throw e;
    } finally { c.release(broken); }
  } };
  let ear: pg.Client | undefined, closed = false;
  return {
    db, plain: async (sql, params) => (await pool.query(sql, params)).rows as never,
    async listen(heard) {
      const start = async (): Promise<void> => {
        const c = new pg.Client({ connectionString: url, options, application_name: 'crm ear', keepAlive: true });
        const again = () => { if (closed || ear !== c) return; ear = undefined; setTimeout(() => { void start().catch(again); }, 1000).unref(); };
        ear = c; c.on('error', again); c.on('end', again); c.on('notification', (m) => { if (m.payload) heard(m.payload); });
        await c.connect(); await c.query('listen crm_work');
      };
      await start();
    },
    async close() { closed = true; const e = ear; ear = undefined; await e?.end().catch(() => undefined); await pool.end(); },
  };
}

/** The files of db/ in their order. The list for the whole world lives in a database of its own. */
export const migrationFiles = (dir: string): { name: string; sql: string; hash: string }[] => fs.readdirSync(dir).filter((f) => /^\d{3}_.*\.sql$/.test(f) && f !== '000_global.sql').sort().map((name) => { const sql = fs.readFileSync(path.join(dir, name), 'utf8'); return { name, sql, hash: createHash('sha256').update(sql).digest('hex') }; });

/** Runs each file that this database doesn't have yet, one transaction for each. It stops when a file that ran before looks different now. */
export async function migrate(owner: { exec(sql: string): Promise<unknown>; rows<R>(sql: string, params?: unknown[]): Promise<R[]> }, dir: string): Promise<string[]> {
  await owner.exec(`select pg_advisory_lock(724051); create schema if not exists ops; create table if not exists ops.migration (name text primary key, hash text not null, at timestamptz not null default now())`);
  try {
    const have = new Map((await owner.rows<{ name: string; hash: string }>('select name, hash from ops.migration')).map((r) => [r.name, r.hash])), done: string[] = [];
    for (const f of migrationFiles(dir)) {
      const old = have.get(f.name);
      if (old === f.hash) continue;
      if (old) throw new Error(`${f.name} ran here before and looks different now. Never change a file that ran. Add a new one`);
      await owner.exec(`begin;\n${f.sql}\n;insert into ops.migration (name, hash) values ('${f.name}', '${f.hash}'); commit;`).catch(async (e: unknown) => { await owner.exec('rollback').catch(() => undefined); throw e; });
      done.push(f.name);
    }
    const open = await owner.rows<{ table_name: string }>('select * from app.unsafe_tables()');
    if (open.length) throw new Error(`these tables are not locked: ${JSON.stringify(open)}`);
    return done;
  } finally { await owner.exec('select pg_advisory_unlock(724051)').catch(() => undefined); }
}
/** The same for a server that is reached by its address. The owner of the database does it, never the app. */
export async function migratePostgres(url: string, dir: string): Promise<string[]> {
  const c = new pg.Client({ connectionString: url, application_name: 'crm migrations' });
  await c.connect();
  // Names in every script are sorted the same way everywhere. A database that sorts by the rules of one machine changes its order with the next update of that machine.
  const sorts = (await c.query<{ p: string }>('select datlocprovider as p from pg_database where datname = current_database()')).rows[0]?.p;
  if (sorts !== 'i') { await c.end(); throw new Error(`make this database with: create database … template template0 encoding 'UTF8' locale_provider icu icu_locale 'und' locale 'C.UTF-8'`); }
  try { return await migrate({ exec: (sql) => c.query(sql), rows: async (sql, params) => (await c.query(sql, params)).rows as never }, dir); } finally { await c.end(); }
}
