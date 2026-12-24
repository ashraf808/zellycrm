// SPEC.md 8: "Every screen has a loading, empty, error and no-permission state. Bulk edits preview the change and offer undo."
import { describe, expect, it } from 'vitest';
import { api, base, calm, person } from '../screens/browser.ts';

describe('states', () => {
  for (const [name, at, call] of [['a list', '/list/deal', '**/v1/record/find'], ['approvals', '/approvals', '**/v1/approval/list'], ['the audit log', '/audit', '**/v1/audit/search']] as const) it(`says that ${name} is loading, that it broke, and lets somebody try again`, async () => {
    const p = await person('ada', { at: '/list/product', expected: /^500 / }); let how: 'slow' | 'broken' | 'fine' = 'slow'; let go = () => undefined as void; const slow = new Promise<void>((ok) => { go = ok; });
    await p.route(call, async (r) => { if (name === 'a list' && !r.request().postData()!.includes('"type":"deal"')) { await r.continue(); return; } if (how === 'slow') { await slow; how = 'broken'; } if (how === 'broken') { await r.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ title: 'Something broke', status: 500, code: 'broken', instance: 'abc' }) }); return; } await r.continue(); });
    await p.goto(base() + at);
    await p.locator('[data-loading]').first().waitFor({ state: 'attached' }); go();
    const again = p.getByRole('button', { name: 'Try again' }).first(); await again.waitFor(); how = 'fine'; await again.click(); await calm(p); await again.waitFor({ state: 'detached' });
  });
  it('says what an empty list means and what to do next', async () => {
    const p = await person('vera', { at: '/list/contract' }); await p.getByText('Nothing here yet').waitFor();
    await p.goto(`${base()}/list/deal`); await p.getByRole('searchbox', { name: 'Find in this list' }).fill('zzzz nobody'); await p.getByText('Nothing fits').waitFor(); await p.getByRole('button', { name: 'Clear the filter' }).click(); await p.locator('tbody tr').first().waitFor();
  });
  it('shows no way in to what a role never reaches, and doesn\'t say whether it exists', async () => {
    const p = await person('rina', { expected: /^404 / }), hers = (await api(p, 'record.find', { type: 'deal', limit: 50 })).rows.map((r: { id: string }) => r.id) as string[], boss = await person('vera'), foreign = (await api(boss, 'record.find', { type: 'deal', limit: 100 })).rows.find((r: { id: string }) => !hers.includes(r.id)).id;
    const text = async (id: string) => { await p.goto(`${base()}/record/deal/${id}`); await p.getByText('You can\'t see this').waitFor(); return (await p.locator('main').innerText()).replace(/Number of this call.*/s, ''); };
    expect(await text(foreign)).toBe(await text('01900000-0000-7000-8000-000000000000'));
    await p.goto(`${base()}/audit`); await p.getByText('You can\'t see this').waitFor();
  });
});
describe('changing many at once', () => {
  it('shows what would change before it changes anything, and takes all of it back', async () => {
    const p = await person('vera'), tag = `Bulk ${Date.now()}`, ids: string[] = []; for (let i = 0; i < 3; i += 1) ids.push((await api(p, 'account.create', { name: `${tag} ${i}`, country: 'NL' })).record.id);
    const countries = async () => (await api(p, 'record.find', { type: 'account', words: tag })).rows.map((r: { country: string }) => r.country).sort();
    await p.goto(`${base()}/list/account?view=all`); await p.getByRole('searchbox', { name: 'Find in this list' }).fill(tag); await p.getByRole('row').filter({ hasText: `${tag} 2` }).waitFor(); await expect.poll(() => p.locator('tbody tr').count()).toBe(3);
    await p.getByRole('checkbox', { name: 'Select every row on this page' }).check(); await p.getByRole('button', { name: 'Change a field' }).click();
    await p.getByLabel('Field', { exact: true }).selectOption({ label: 'Country' }); await p.getByLabel(/^Value/).selectOption('BE'); await p.getByRole('button', { name: 'Show what would change' }).click();
    const form = p.getByRole('dialog', { name: 'Change 3 records' }); await form.getByText('This is what will change. Nothing is saved yet.').waitFor(); expect(await countries()).toEqual(['NL', 'NL', 'NL']);
    await form.getByRole('button', { name: 'Change 3 records' }).click(); await expect.poll(countries, { timeout: 15_000 }).toEqual(['BE', 'BE', 'BE']);
    await form.getByRole('button', { name: 'Undo' }).click(); await expect.poll(countries, { timeout: 15_000 }).toEqual(['NL', 'NL', 'NL']);
  });
});
