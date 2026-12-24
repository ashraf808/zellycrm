// SPEC.md 8: "A command menu reaches every action. Lists, boards and forms work without a mouse."
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../../web/src/data/actions.gen.ts';
import { api, base, calm, person } from '../screens/browser.ts';

describe('the command menu', () => {
  it('finds every action by its name, and opens its form with the Enter key', async () => {
    const p = await person('ada'); await p.keyboard.press('Control+k'); const box = p.getByRole('combobox', { name: 'Find or do something' });
    for (const a of ACTIONS.filter((x) => !x.notYet)) { await box.fill(a.title); if (!await p.getByRole('option', { name: a.name, exact: false }).count()) await p.getByRole('option').filter({ hasText: a.name }).first().waitFor({ timeout: 2000 }).catch(() => { throw new Error(`the menu doesn't find ${a.name}`); }); }
    await box.fill('add a company'); await p.keyboard.press('Enter'); await p.getByRole('dialog', { name: 'Add a company' }).waitFor();
  });
  it('finds a record and goes there, without a mouse', async () => {
    const p = await person('vera'); await p.keyboard.press('/'); await p.getByRole('combobox', { name: 'Find or do something' }).waitFor(); await p.keyboard.type('Atelier Dubois'); await p.getByRole('option', { name: /Atelier Dubois/ }).first().waitFor(); await p.keyboard.press('Enter');
    await p.getByRole('heading', { level: 1, name: /Atelier/ }).waitFor();
  });
});
describe('without a mouse', () => {
  it('walks through a list, changes a value in its place, and reads it back from the server', async () => {
    const p = await person('rina', { at: '/list/account' }), name = `AAA ${Date.now()}`, id = (await api(p, 'account.create', { name, country: 'NL' })).record.id as string; await p.goto(`${base()}/list/account?view=mine`); await calm(p);
    await p.getByRole('gridcell').nth(1).focus(); const on = () => p.evaluate(() => { const e = document.activeElement as HTMLElement; return [Number(e.dataset.r), Number(e.dataset.c)]; });
    expect(await on()).toEqual([0, 0]); await p.keyboard.press('ArrowDown'); expect(await on()).toEqual([1, 0]); await p.keyboard.press('ArrowRight'); expect(await on()).toEqual([1, 1]); await p.keyboard.press('Home'); await p.keyboard.press('ArrowUp'); expect(await on()).toEqual([0, 0]);
    const row = p.getByRole('row').filter({ hasText: name }), cell = row.getByRole('gridcell').filter({ hasText: 'Netherlands' }); await cell.focus(); await p.keyboard.press('Enter'); await p.keyboard.type('Belg'); await p.keyboard.press('Enter');
    await row.locator('span', { hasText: 'Belgium' }).first().waitFor(); await calm(p); expect((await api(p, 'record.get', { type: 'account', id })).record.country).toBe('BE');
  });
  it('moves a card of the board to another stage', async () => {
    const p = await person('rina', { at: '/list/deal?as=board' }), stages = (await api(p, 'record.find', { type: 'stage', sort: { field: 'position' } })).rows as { id: string; name: string }[], account = (await api(p, 'record.find', { type: 'account', limit: 1 })).rows[0].id, name = `Board ${Date.now()}`;
    const id = (await api(p, 'deal.create', { name, accountId: account, stageId: stages[0]!.id })).record.id as string; await p.reload(); await calm(p);
    const card = p.getByRole('listitem').filter({ hasText: name }); await card.getByRole('button', { name: /Move to/ }).focus(); await p.keyboard.press('Enter'); await p.getByRole('menuitem', { name: 'Qualified' }).focus(); await p.keyboard.press('Enter');
    await p.getByRole('region', { name: /^Qualified/ }).getByText(name).waitFor(); await calm(p); expect((await api(p, 'record.get', { type: 'deal', id })).record.stage_id).toBe(stages.find((s) => s.name === 'Qualified')!.id);
  });
  it('fills in and sends a form', async () => {
    const p = await person('rina'), name = `Keyboard ${Date.now()}`; await p.keyboard.press('Control+k'); await p.getByRole('combobox', { name: 'Find or do something' }).waitFor(); await p.keyboard.type('Add a company'); await p.getByRole('option', { name: /Add a company/ }).first().waitFor(); await p.keyboard.press('Enter');
    const form = p.getByRole('dialog', { name: 'Add a company' }); await form.waitFor(); await form.getByLabel('Name').first().focus(); await p.keyboard.type(name); await p.keyboard.press('Enter'); await form.waitFor({ state: 'detached' });
    expect((await api(p, 'record.find', { type: 'account', words: name })).rows).toHaveLength(1);
  });
});
