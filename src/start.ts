// Puts the parts together and starts them. One process can be the API, a worker or both, so the same program runs on one computer and in a big cluster.
import fs from 'node:fs';
import http from 'node:http';
import { adapters } from './adapters.ts';
import { createApi } from './api.ts';
import type { Config } from './config.ts';
import type { Ports } from './core/action.ts';
import { Runtime } from './core/runtime.ts';
import type { Database } from './database.ts';
import { described } from './describe.ts';
import { signIn } from './identity.ts';
import { inMemory, inValkey } from './limits.ts';
import { live } from './live.ts';
import { trouble, type Log } from './log.ts';
import { modules, permissions } from './registry.ts';
import { webFiles } from './web.ts';
import { worker } from './worker.ts';

export type Role = 'api' | 'worker';
export interface Running { rt: Runtime; stop(): Promise<void> }
/** more: ports that take the place of the real ones, on a computer where the product is tried out. */
export async function start(o: { config: Config; roles: readonly Role[]; database: Database; log: Log; more?: Partial<Ports>; web?: string; env?: Readonly<Record<string, string | undefined>> }): Promise<Running> {
  const { config, database, log } = o, made = await adapters(config, database.plain, o.env), rt = new Runtime(database.db, permissions, modules, { ...made.ports, ...o.more }), ends: (() => Promise<void> | void)[] = [], heard: ((tenantId: string) => void)[] = [];
  if (o.roles.includes('worker')) { const w = worker({ rt, plain: database.plain, log }); heard.push(w.heard); ends.push(w.stop); }
  if (o.roles.includes('api')) {
    const line = live(rt, (e) => log('error', 'live line', trouble(e))), buckets = config.valkey ? inValkey(config.valkey, (why) => log('warn', 'the shared counters are away', { why })) : inMemory();
    const { app, door } = await createApi({
      rt, config, plain: database.plain, identity: signIn(config.identity, config.address), buckets, live: line, log, web: o.web ? webFiles(o.web, config.filesAddress) : undefined, description: described(fs.readFileSync(new URL('../docs/api/openapi.json', import.meta.url), 'utf8'), modules).replace('https://{region}.api.example.com', config.address.origin), trustProxy: config.proxies,
      async ready() { const database_ = await database.plain('select 1').then(() => true, () => false); return { database: database_ }; },
    });
    await app.listen(config.port, config.host); heard.push(line.heard); ends.push(async () => { await door.close(); await app.close(); await buckets.close(); });
    // Screens hear about every change within a second, also when a word from the database got lost.
    const t = setInterval(() => line.all(), 15_000); t.unref(); ends.push(() => clearInterval(t));
    if (made.files) { const s = http.createServer(made.files); await new Promise<void>((ok, no) => { s.once('error', no); s.listen(Number(config.filesAddress.port), config.host, ok); }); ends.push(() => new Promise<void>((ok) => { s.closeAllConnections(); s.close(() => ok()); })); }
  }
  await database.listen((tenantId) => { for (const h of heard) h(tenantId); });
  log('info', 'started', { roles: o.roles, release: config.release });
  return { rt, async stop() { for (const end of ends) await end(); await database.close(); log('info', 'stopped'); } };
}
