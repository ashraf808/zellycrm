// npm start: the whole product on one computer, with nothing to install but Node.
// It brings its own database, a made-up company and a page to pick who you are. Everything lies in the folder .data. Delete that folder to begin again.
// CRM_DATABASE_URL and CRM_DATABASE_OWNER_URL use a real PostgreSQL server instead of the one inside this program.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../src/config.ts';
import type { Ports } from '../../src/core/action.ts';
import { Runtime } from '../../src/core/runtime.ts';
import { migratePostgres, openPostgres, type Database } from '../../src/database.ts';
import { toLines, trouble } from '../../src/log.ts';
import { links } from '../../src/links.ts';
import { modules, permissions } from '../../src/registry.ts';
import { start } from '../../src/start.ts';
import { sealedVault } from '../../src/vault.ts';
import { madeUp, madeUpCompany } from './company.ts';
import { identityServer } from './identity.ts';
import { openPglite } from './pglite.ts';
import { folderPost } from './post.ts';
import { buildWeb } from './web.ts';

const root = path.resolve(import.meta.dirname, '../..'), data = path.resolve(process.env.CRM_DATA ?? path.join(root, '.data')), port = Number(process.env.CRM_PORT ?? 4180), say = (words: string): void => { process.stdout.write(`${words}\n`); };
const EICAR = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';
/** What stands in for the outside on this computer. Nothing here reaches anybody. */
const STAND_INS: Partial<Ports> = {
  sanctions: { async lists() { return [{ list: 'A made-up list', day: new Date().toISOString().slice(0, 10), names: ['Vostok Arms Trading'] }]; } },
  scanner: { async scan(bytes) { return { clean: !Buffer.from(bytes.subarray(0, 5000)).toString('latin1').includes(EICAR) }; } },
  mailboxes: folderPost(path.join(data, 'letters')),
};

async function main(): Promise<void> {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error(`this needs Node 22 or newer, and here runs ${process.versions.node}`);
  fs.mkdirSync(data, { recursive: true });
  const keyFile = path.join(data, 'main.key'); if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, randomBytes(32).toString('base64'), { mode: 0o600 });
  const mainKey = fs.readFileSync(keyFile, 'utf8').trim(), secret = randomBytes(18).toString('hex'), base = `http://localhost:${port}`;
  say('Building the screens …'); await buildWeb(root);
  say('Opening the database …');
  const server = process.env.CRM_DATABASE_URL, sql = path.join(root, 'db'); let database: Database;
  if (server) { if (process.env.CRM_DATABASE_OWNER_URL) await migratePostgres(process.env.CRM_DATABASE_OWNER_URL, sql); database = await openPostgres(server); }
  else database = await openPglite(path.join(data, 'db'), sql);
  const done = path.join(data, 'company.json'), isThere = (await database.plain('select 1 from ops.tenant_here limit 1')).length > 0;
  if (isThere && !fs.existsSync(done)) throw new Error(`the last start stopped while it made up the company, so only half of it is there. Delete the folder ${data} and start again`);
  if (!isThere) {
    say('Making up a company to look at. This takes a moment, once …');
    const made = await madeUpCompany(new Runtime(database.db, permissions, modules, { ...STAND_INS, vault: sealedVault(database.plain, mainKey), pages: links(base, base, mainKey) }));
    fs.writeFileSync(done, `${JSON.stringify(made)}\n`);
  }
  const identity = await identityServer({ host: 'localhost', port: port + 2, people: madeUp(), redirects: [`${base}/sign-in/back`], ends: [`${base}/signed-out`], audience: base, secret, programs: [{ client: 'crm-programs', redirects: ['http://127.0.0.1/back'] }] });
  const c = config({ ...process.env, CRM_ADDRESS: base, CRM_HOST: '127.0.0.1', CRM_PORT: String(port), CRM_DATABASE_URL: server ?? 'inside this program', CRM_MAIN_KEY: mainKey, CRM_ID_ISSUER: identity.issuer, CRM_ID_SECRET: secret, CRM_FILES: `folder:${path.join(data, 'files')}`, CRM_FILES_ADDRESS: `http://localhost:${port + 1}`, CRM_RELEASE: 'here' });
  const log = toLines((line) => { fs.appendFileSync(path.join(data, 'log.jsonl'), `${line}\n`); });
  const running = await start({ config: c, roles: ['api', 'worker'], database, log, more: STAND_INS, web: path.join(root, 'web/dist') });
  say(`\nThe CRM is ready:  ${base}\n\nPick one of the made-up people to sign in. Vera leads the sales team, and Ada is the admin.\nNothing here reaches the outside. Emails that would leave lie as files in ${path.join(data, 'letters')}.\nPress Ctrl and C to stop.\n`);
  let ending = false; const end = () => { if (ending) return; ending = true; running.stop().then(() => identity.close()).then(() => process.exit(0), () => process.exit(1)); };
  process.on('SIGINT', end); process.on('SIGTERM', end); process.on('unhandledRejection', (e) => log('error', 'nobody caught this', trouble(e)));
}
main().catch((e: unknown) => { process.stderr.write(`${e instanceof Error ? e.stack ?? e.message : String(e)}\n`); process.exit(1); });
