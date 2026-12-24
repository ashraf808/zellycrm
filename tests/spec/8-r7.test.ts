// SPEC.md 8: "Meet WCAG 2.2 AA, and test with a screen reader." A machine finds about half of what people find, so docs/PROGRESS.md names the test with a real screen reader as open.
import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { api, base, calm, person } from '../screens/browser.ts';

const AXE = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
/** Looks at one screen, and keeps what it finds, so one run shows every problem. */
async function look(p: Page, where: string, all: string[]): Promise<void> {
  if (!await p.evaluate(() => 'axe' in window)) await p.evaluate(AXE);
  const found = await p.evaluate(async () => { const r = await (window as unknown as { axe: { run(o: object): Promise<{ violations: { id: string; help: string; nodes: { html: string; failureSummary?: string }[] }[] }> } }).axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }); return r.violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => `${n.html.slice(0, 160)} (${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 220)})`).join(' | ')}`); });
  all.push(...found.map((f) => `${where}: ${f}`));
}
describe('for everybody', () => {
  for (const dark of [false, true]) it(`breaks no rule on any screen in the ${dark ? 'dark' : 'light'} look`, async () => {
    const p = await person('ada', { dark }), deal = (await api(p, 'record.find', { type: 'deal', limit: 1 })).rows[0].id, quote = (await api(p, 'record.find', { type: 'quote', limit: 1 })).rows[0].id, all: string[] = [];
    for (const at of ['/list/deal', '/list/deal?as=board', '/list/activity', `/record/deal/${deal}`, `/record/quote/${quote}`, '/approvals', '/audit', '/admin/people', '/admin/roles', '/admin/policies', '/admin/usage']) { await p.goto(base() + at); await p.waitForSelector('.shell'); await calm(p); await look(p, at, all); }
    await p.keyboard.press('Control+k'); await p.getByRole('combobox', { name: 'Find or do something' }).waitFor(); await look(p, 'the command menu', all);
    for (const a of ['quote.create', 'approval_policy.save', 'role.create', 'field.create', 'mail.draft']) { await p.goto(`${base()}/do/${a.replace('.', '/')}`); await p.getByRole('dialog').waitFor(); await calm(p); await look(p, a, all); }
    expect(all).toEqual([]);
  });
  it('breaks no rule on a phone', async () => { const p = await person('vera', { phone: true }), all: string[] = [], deal = (await api(p, 'record.find', { type: 'deal', limit: 1 })).rows[0].id; for (const at of ['/list/deal', '/list/account', `/record/deal/${deal}`, '/approvals']) { await p.goto(base() + at); await p.waitForSelector('.shell'); await calm(p); await look(p, at, all); } expect(all).toEqual([]); });
  it('runs from right to left without anything sticking out', async () => {
    const p = await person('vera', { right: true }), deal = (await api(p, 'record.find', { type: 'deal', limit: 1 })).rows[0].id;
    for (const at of ['/list/deal', `/record/deal/${deal}`, '/approvals']) { await p.goto(`${base()}${at}?right=1`); await p.waitForSelector('.shell'); await calm(p); expect(await p.evaluate(() => [document.documentElement.dir, document.documentElement.scrollWidth <= innerWidth, document.querySelector('.side')!.getBoundingClientRect().right > innerWidth - 4])).toEqual(['rtl', true, true]); }
  });
  it('lets somebody skip to the screen, and says where they are', async () => {
    const p = await person('vera'); await p.keyboard.press('Tab'); expect(await p.evaluate(() => document.activeElement?.textContent)).toMatch(/Skip/i); await p.keyboard.press('Enter'); expect(await p.evaluate(() => document.activeElement?.id)).toBe('main');
    expect(await p.locator('[aria-current="page"]').first().textContent()).toContain('Deals');
  });
});
