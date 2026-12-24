// The product as a program: node src/main.ts api | worker | all | migrate
import { config } from './config.ts';
import { migratePostgres, openPostgres } from './database.ts';
import { toLines, trouble } from './log.ts';
import { start, type Role } from './start.ts';

const log = toLines(), what = process.argv[2] ?? 'all', ROLES: Record<string, Role[]> = { api: ['api'], worker: ['worker'], all: ['api', 'worker'] };
try {
  const c = config();
  if (what === 'migrate') {
    if (!c.databaseOwner) throw new Error('CRM_DATABASE_OWNER_URL is missing. Only this step uses it');
    const done = await migratePostgres(c.databaseOwner, new URL('../db', import.meta.url).pathname); log('info', 'database', { steps: done.length }); process.exit(0);
  }
  const roles = ROLES[what]; if (!roles) throw new Error('say what to start: api, worker, all or migrate');
  const running = await start({ config: c, roles, database: await openPostgres(c.database, { most: c.mostConnections }), log, web: new URL('../web/dist', import.meta.url).pathname });
  let ending = false; const end = () => { if (ending) return; ending = true; setTimeout(() => process.exit(1), 25_000).unref(); running.stop().then(() => process.exit(0), () => process.exit(1)); };
  process.on('SIGTERM', end); process.on('SIGINT', end);
  process.on('unhandledRejection', (e) => log('error', 'nobody caught this', trouble(e)));
} catch (e) { process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`); process.exit(1); }
