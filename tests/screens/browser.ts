// A signed-in person at a real browser. Every mistake that the page reports fails the test, even when the screen looks fine.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, afterEach, expect, inject } from 'vitest';

export type Who = 'ada' | 'vera' | 'rina' | 'sam' | 'noor' | 'ben' | 'mia' | 'leo';
let browser: Browser | undefined; const open = new Set<BrowserContext>(), wrong: string[] = [];
export const base = (): string => inject('base');
const FIRST: Record<Who, RegExp> = { ada: /^Ada/, vera: /^Vera/, rina: /^Rina/, sam: /^Sam/, noor: /^Noor/, ben: /^Ben/, mia: /^Mia/, leo: /^Leo/ };
export interface Look { size?: [number, number]; dark?: boolean; phone?: boolean; right?: boolean; at?: string; /** Answers that this test expects to be refusals. */ expected?: RegExp }
export async function person(who: Who, o: Look = {}): Promise<Page> {
  browser ??= await chromium.launch(process.env.CRM_BROWSER ? { executablePath: process.env.CRM_BROWSER } : {});
  // Signing in takes a second, so the session of each person is kept for the whole run.
  const kept = path.join(os.tmpdir(), `crm-session-${createHash('sha256').update(base() + who).digest('hex').slice(0, 12)}.json`), size = o.phone ? [390, 844] as const : o.size ?? [1440, 900] as const;
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: o.dark ? 'dark' : 'light', locale: 'en-US', timezoneId: 'Europe/Berlin', ...(o.phone ? { isMobile: true, hasTouch: true } : {}), ...(fs.existsSync(kept) ? { storageState: kept } : {}) }); open.add(c);
  const p = await c.newPage(), at = `${o.at ?? '/list/deal'}${o.right ? `${o.at?.includes('?') ? '&' : '?'}right=1` : ''}`; p.setDefaultTimeout(8000);
  await p.goto(base() + at); await p.waitForFunction(() => document.querySelector('.shell, form[action^="/who/"]'));
  if (await p.locator('form[action^="/who/"]').count()) { await p.getByRole('button', { name: FIRST[who] }).click(); await p.waitForSelector('.shell'); await c.storageState({ path: kept }); if (!p.url().includes(at)) await p.goto(base() + at); await p.waitForSelector('.shell'); }
  p.on('pageerror', (e) => wrong.push(`mistake in the page: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !(o.expected && /status of \d{3}/.test(m.text()))) wrong.push(`the page complains: ${m.text()}`); });
  p.on('response', (r) => { if (r.status() >= 400 && !(o.expected?.test(`${r.status()} ${new URL(r.url()).pathname}`))) wrong.push(`${r.status()} for ${new URL(r.url()).pathname} ${(r.request().postData() ?? '').slice(0, 300)}`); });
  await calm(p); return p;
}
/** Waits until nothing loads any more. */
export async function calm(p: Page): Promise<void> { await p.waitForFunction(() => !document.querySelector('[data-loading], [aria-busy="true"]'), undefined, { timeout: 10_000 }); }
/** Asks or does something through the same address as the screens, as the person who is signed in. */
export async function api<T = any>(p: Page, name: string, input: unknown): Promise<T> {
  return p.evaluate(async ([n, i]) => { const r = await fetch(`/v1/${n!.replace('.', '/')}`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: i! }), b = await r.json(); if (!r.ok) throw new Error(JSON.stringify(b)); return b; }, [name, JSON.stringify(input)] as const) as Promise<T>;
}
afterEach(async () => { const said = wrong.splice(0); for (const c of open) await c.close(); open.clear(); expect(said).toEqual([]); });
afterAll(async () => { await browser?.close(); browser = undefined; });
