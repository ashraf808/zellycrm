// PostgreSQL inside this program, for a computer without a database server. It keeps its files in a folder. The product itself uses a real server.
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { PARSERS } from '../../src/core/values.ts';
import { migrate, type Database } from '../../src/database.ts';

export async function openPglite(dir: string | undefined, sql: string): Promise<Database & { steps: string[]; asOwner<T>(work: (pg: PGlite) => Promise<T>): Promise<T> }> {
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite({ ...(dir ? { dataDir: dir } : {}), extensions: { pg_trgm }, parsers: { ...PARSERS } });
  await pg.exec(`set timezone to 'UTC'`);
  const steps = await migrate({ exec: (s) => pg.exec(s), rows: async (s, p) => (await pg.query(s, p)).rows as never }, sql);
  await pg.exec('set role crm_app');
  return {
    steps, plain: async (s, p) => (await pg.query(s, p)).rows as never,
    db: { transaction: (work) => pg.transaction((tx) => work({ query: (s, p) => tx.query(s, p) as never })) as never },
    async listen(heard) { await pg.listen('crm_work', heard); },
    async asOwner(work) { await pg.exec('reset role'); try { return await work(pg); } finally { await pg.exec('set role crm_app'); } },
    async close() { await pg.close(); },
  };
}
