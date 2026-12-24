// SPEC.md 8: "People work in this product all day, so screens are fast and show a lot without scrolling. Use one component library and one set of design tokens, with light and dark themes."
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { base, person } from '../screens/browser.ts';

const files = (dir: string): string[] => fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, String(f))).filter((f) => fs.statSync(f).isFile());
describe('fast and dense', () => {
  it('shows a list within the time of SPEC.md 10, and at least 18 rows without scrolling', async () => {
    const p = await person('vera'); await p.goto(`${base()}/list/deal`); await p.locator('tbody tr').first().waitFor();
    const lcp = await p.evaluate(() => new Promise<number>((ok) => { new PerformanceObserver((l) => ok(l.getEntries().at(-1)!.startTime)).observe({ type: 'largest-contentful-paint', buffered: true }); }));
    expect(lcp).toBeLessThan(2500);
    expect(await p.locator('tbody tr').evaluateAll((rows) => rows.filter((r) => r.getBoundingClientRect().bottom <= innerHeight).length)).toBeGreaterThanOrEqual(18);
  });
  it('shows a whole record without scrolling: its head, its form, what happened and what belongs to it', async () => {
    const p = await person('vera'); await p.getByRole('gridcell', { name: 'Tulip: renewal' }).getByRole('link').click(); await p.getByRole('heading', { level: 1, name: 'Tulip: renewal' }).waitFor();
    for (const part of [p.locator('.facts'), p.locator('.track'), p.getByRole('heading', { name: 'Details' }), p.getByRole('heading', { name: 'What happened' }), p.getByRole('heading', { name: 'Quotes' })]) { const b = (await part.boundingBox())!; expect(b.y + b.height).toBeLessThan(900); }
  });
  it('sends at most 250 KB of packed code for the first screen', () => {
    const js = files('web/dist/assets').filter((f) => f.endsWith('.js')), html = fs.readFileSync('web/dist/index.html', 'utf8'), size = (f: string) => gzipSync(fs.readFileSync(f)).length, first = js.filter((f) => html.includes(path.basename(f)) || /\/(list|grid|filter|value|board|dialog)-/.test(f));
    expect(first.length).toBeGreaterThan(2); expect(first.reduce((n, f) => n + size(f), 0)).toBeLessThan(250_000);
  });
});
describe('one look', () => {
  it('names every colour once, among the design tokens', () => {
    for (const f of files('web/src').filter((x) => /\.(css|tsx?)$/.test(x) && !x.endsWith('tokens.css'))) expect(/#[0-9a-f]{3,8}\b(?![^'"`]*['"`]\s*\))|rgba?\(|hsla?\(|oklch\(/i.exec(fs.readFileSync(f, 'utf8').replace(/&#\d+;/g, '')), f).toBeNull();
  });
  it('has a light and a dark look, and keeps what somebody chose', async () => {
    const ground = (x: import('playwright-core').Page) => x.evaluate(() => getComputedStyle(document.body).backgroundColor), light = await person('rina'), dark = await person('rina', { dark: true }), a = await ground(light), b = await ground(dark);
    expect(a).not.toBe(b);
    await light.getByRole('button', { name: 'You and your settings' }).click(); await light.getByRole('menuitemradio', { name: 'Dark' }).click(); expect(await ground(light)).toBe(b);
    await light.reload(); await light.waitForSelector('.shell'); expect(await ground(light)).toBe(b);
  });
});
