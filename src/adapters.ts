// The real systems behind each port. A port that nobody has set up stays empty, and an action that needs it says so in plain words.
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import type { Ports } from './core/action.ts';
import { outward } from './core/outward.ts';
import { clamav, folderStore } from './files.ts';
import { keycloak } from './keycloak.ts';
import { links } from './links.ts';
import type { Rates } from './sales/module.ts';
import type { NameList } from './tenants/sanctions.ts';
import { sealedVault } from './vault.ts';

type Plain = <R>(sql: string, params?: unknown[]) => Promise<R[]>;
/** The rates of the European Central Bank. It names the euro first, and each rate is an amount of the other currency for one euro. */
export function ecbRates(ask: (address: string) => Promise<string> = async (a) => { const r = await fetch(a, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`the bank answered ${r.status}`); return r.text(); }): Rates {
  return { async latest() {
    const text = await ask('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'), day = /<Cube time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(text)?.[1];
    const rates = [...text.matchAll(/<Cube currency=['"]([A-Z]{3})['"] rate=['"]([\d.]+)['"]/g)].map((m) => ({ from: 'EUR', to: m[1]!, rate: Number(m[2]) })).filter((r) => r.rate > 0);
    if (!day || rates.length < 10) throw new Error('the list of the bank can\'t be read');
    return { day, rates };
  } };
}
/** Sanctions lists as text files in a folder: one name in each line, and the day of the list in the first one, such as "# EU 2026-12-23". A job outside of the product fetches the official files. */
export function sanctionsIn(dir: string) {
  let known: { at: number; lists: NameList[] } | undefined;
  return { async lists(): Promise<NameList[]> {
    if (known && Date.now() - known.at < 600_000) return known.lists;
    const lists: NameList[] = [];
    for (const f of fs.existsSync(dir) ? (await fs.promises.readdir(dir)).filter((x) => x.endsWith('.txt')) : []) {
      const [first = '', ...names] = (await fs.promises.readFile(path.join(dir, f), 'utf8')).split(/\r?\n/), m = /^#\s*(.+?)\s+(\d{4}-\d{2}-\d{2})\s*$/.exec(first);
      if (m) lists.push({ list: m[1]!, day: m[2]!, names: names.map((n) => n.trim()).filter(Boolean) });
    }
    known = { at: Date.now(), lists }; return lists;
  } };
}
export const names = { async txt(name: string): Promise<string[]> { try { return (await dns.promises.resolveTxt(name)).map((p) => p.join('')); } catch (e) { if (['ENOTFOUND', 'ENODATA'].includes((e as { code?: string }).code ?? '')) return []; throw e; } } };

export interface Adapters { ports: Partial<Ports>; /** The server for files in a folder, when there is one. */ files?: ReturnType<typeof folderStore>['answer'] }
export async function adapters(c: Config, plain: Plain, env: Readonly<Record<string, string | undefined>> = process.env): Promise<Adapters> {
  const ports: Partial<Ports> = { vault: sealedVault(plain, c.mainKey), outward: outward(c.openHosts), names, rates: ecbRates(), pages: links(c.publicAddress.href, c.address.href, c.mainKey) };
  let files: Adapters['files'];
  if (c.files.startsWith('folder:')) { const f = folderStore(c.files.slice(7), c.filesAddress, c.mainKey); ports.files = f.store; files = f.answer; }
  else if (c.files.startsWith('s3:')) ports.files = await (await import('./s3.ts')).s3Store(c.files, env);
  else throw new Error('CRM_FILES has to begin with folder: or s3://');
  if (c.scanner) ports.scanner = clamav(c.scanner);
  if (c.identity.admin) ports.identity = keycloak(c.identity.admin, c.address);
  if (env.CRM_SANCTIONS) ports.sanctions = sanctionsIn(env.CRM_SANCTIONS);
  return { ports, ...(files ? { files } : {}) };
}
