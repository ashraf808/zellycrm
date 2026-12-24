// SPEC.md 8: "There are nine fixed screens: conversation, growth, list, record, approvals, reports, agent activity, audit log and admin. Every other form is a plain form generated from the object's definition."
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../../web/src/data/actions.gen.ts';
import { api, base, calm, person } from '../screens/browser.ts';

describe('the fixed screens', () => {
  it('opens every screen from the side of the page', async () => {
    const p = await person('ada'), side = p.getByRole('navigation', { name: 'Screens' }).first();
    for (const [link, title] of [['Deals', 'Deals'], ['Approvals', 'What needs your yes'], ['Tasks', 'Tasks'], ['Audit log', 'Who did what'], ['Admin', 'How is it set up?']] as const) {
      await side.getByRole('link', { name: link, exact: false }).first().click(); await p.getByRole('heading', { level: 1, name: title }).waitFor(); await calm(p);
      expect(await p.title()).toContain('Brightwell');
    }
    await side.getByRole('link', { name: 'Deals' }).click(); await p.getByRole('gridcell', { name: 'Tulip: renewal' }).getByRole('link').click();
    await p.getByRole('heading', { level: 1, name: 'Tulip: renewal' }).waitFor(); expect(p.url()).toContain('/record/deal/');
  });
  it('shows every part of the set-up', async () => {
    const p = await person('ada', { at: '/admin' }), links = await p.getByRole('navigation', { name: 'Admin' }).getByRole('link').all(); expect(links.length).toBeGreaterThan(28);
    for (const l of links) { const words = (await l.textContent())!; await l.click(); await p.getByRole('region', { name: words, exact: true }).getByRole('heading', { level: 2, name: words, exact: true }).waitFor(); await calm(p); }
  });
});
describe('every other form comes from a definition', () => {
  const all = ACTIONS.filter((a) => !a.notYet), parts = 4;
  for (let part = 0; part < parts; part += 1) it(`draws the form of every action (${part + 1} of ${parts})`, async () => {
    const p = await person('ada', { expected: /^4\d\d / }), may = new Set((await api<{ may: string[] }>(p, 'me.get', {})).may);
    for (const a of all.filter((_, i) => i % parts === part)) {
      expect(may.has(a.name), a.name).toBe(true);
      await p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, `/do/${a.name.replace('.', '/')}`);
      await p.getByRole('dialog', { name: a.title }).waitFor({ timeout: 5000 }).catch(() => { throw new Error(`no form for ${a.name}`); });
    }
  });
  it('puts a new field of the customer into the form of the record at once', async () => {
    const p = await person('ada', { at: '/admin/fields?of=account' }), label = `Colour ${Date.now() % 100000}`;
    await p.getByRole('button', { name: 'Add a field' }).click(); const form = p.getByRole('dialog', { name: 'Add a field' });
    await form.getByLabel('Name', { exact: false }).first().waitFor();
    await api(p, 'field.create', { type: 'account', name: `colour_${Date.now() % 100000}`, label, kind: 'choice', settings: { choices: ['Red', 'Green'] }, holdsPersonalData: false });
    const { rows } = await api<{ rows: { id: string }[] }>(p, 'record.find', { type: 'account', limit: 1 }); await p.goto(`${base()}/record/account/${rows[0]!.id}`); await calm(p);
    expect(await p.locator('.form dt', { hasText: label }).count()).toBe(1);
  });
});
