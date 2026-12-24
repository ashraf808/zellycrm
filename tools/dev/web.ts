// Builds the web app into web/dist, and only when something in it changed since the last time.
import fs from 'node:fs';
import path from 'node:path';

const newest = (at: string): number => { const s = fs.statSync(at, { throwIfNoEntry: false }); return !s ? 0 : s.isDirectory() ? Math.max(s.mtimeMs, ...fs.readdirSync(at).map((f) => newest(path.join(at, f)))) : s.mtimeMs; };
/** True when it had to be built. */
export async function buildWeb(root: string, force = false): Promise<boolean> {
  const web = path.join(root, 'web'), made = fs.statSync(path.join(web, 'dist/index.html'), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (!force && made && ['src', 'public', 'index.html', 'vite.config.ts', '../package-lock.json'].every((f) => newest(path.join(web, f)) <= made)) return false;
  const { build } = await import('vite'); await build({ configFile: path.join(web, 'vite.config.ts'), logLevel: 'warn' }); return true;
}
if (import.meta.main) { const root = path.resolve(import.meta.dirname, '../..'); console.log(await buildWeb(root, process.argv.includes('--again')) ? 'The web app is built.' : 'The web app is as new as its source.'); }
