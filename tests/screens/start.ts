// Starts the whole product once for all browser tests, with the same command that everybody uses: npm start.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestProject } from 'vitest/node';
import { freePort } from '../product/server.ts';

declare module 'vitest' { interface ProvidedContext { base: string } }
export default async function start(project: TestProject): Promise<() => Promise<void>> {
  const ready = process.env.CRM_TEST_BASE; if (ready) { project.provide('base', ready); return async () => undefined; }   // a server that is already there, for quick rounds while working on a screen
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-screens-')), port = await freePort(), child = spawn(process.execPath, ['tools/dev/start.ts'], { env: { ...process.env, CRM_DATA: data, CRM_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = ''; const until = new Promise<void>((ok, no) => { child.stdout.on('data', (d) => { said += String(d); if (said.includes('is ready')) ok(); }); child.stderr.on('data', (d) => { said += String(d); }); child.on('exit', (code) => no(new Error(`the product stopped with ${code}: ${said.slice(-2000)}`))); });
  await until; project.provide('base', `http://localhost:${port}`);
  return async () => { child.removeAllListeners('exit'); const gone = new Promise((ok) => child.once('exit', ok)); child.kill('SIGTERM'); await gone; fs.rmSync(data, { recursive: true, force: true }); };
}
