// SPEC.md 8: "On a phone, people can look up a record, log a call, update a deal and approve a request."
import { describe, expect, it } from 'vitest';
import { api, base, calm, person } from '../screens/browser.ts';

describe('on a phone', () => {
  it('looks up a record and logs a call', async () => {
    const p = await person('rina', { phone: true }), words = `They call back ${Date.now()}`; await p.getByRole('button', { name: /Find or do something/ }).tap(); await p.getByRole('combobox', { name: 'Find or do something' }).fill('Tulip Foods'); await p.getByRole('option', { name: /Tulip Foods/ }).first().tap();
    await p.getByRole('heading', { level: 1, name: 'Tulip Foods' }).waitFor(); await p.getByRole('tab', { name: 'Call' }).tap(); await p.getByRole('textbox', { name: 'What was said?' }).fill(words); await p.getByRole('button', { name: 'Log it' }).tap(); await p.locator('.story').getByText(words).waitFor();
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
  it('updates a deal', async () => {
    const p = await person('rina', { phone: true }), account = (await api(p, 'record.find', { type: 'account', limit: 1 })).rows[0].id, stage = (await api(p, 'record.find', { type: 'stage', sort: { field: 'position' } })).rows[0].id, id = (await api(p, 'deal.create', { name: `Phone ${Date.now()}`, accountId: account, stageId: stage })).record.id as string;
    await p.goto(`${base()}/record/deal/${id}`); await calm(p); await p.locator('.facts').getByRole('button', { name: 'Change Next step' }).tap(); await p.locator('.facts input, .facts textarea').first().fill('Send the plan'); await p.keyboard.press('Enter'); await p.locator('.facts').getByText('Send the plan').waitFor(); await calm(p);
    expect((await api(p, 'record.get', { type: 'deal', id })).record.next_step).toBe('Send the plan');
    await p.locator('.track').getByRole('button', { name: 'Qualified' }).tap(); await p.locator('.track .now').getByText('Qualified').waitFor();
  });
  it('approves a request', async () => {
    const rina = await person('rina'), account = (await api(rina, 'record.find', { type: 'account', limit: 1 })).rows[0].id, stage = (await api(rina, 'record.find', { type: 'stage', sort: { field: 'position' } })).rows[0].id, deal = (await api(rina, 'deal.create', { name: `Agree ${Date.now()}`, accountId: account, stageId: stage })).record.id as string, ada = await person('ada');
    await api(ada, 'approval_policy.save', { type: 'deal', name: 'A test on the phone', when: { field: 'next_step', is: '=', value: 'needs the phone' }, steps: [{ who: 'manager', looksAt: ['next_step'] }] });
    await api(rina, 'deal.set_next_step', { dealId: deal, nextStep: 'needs the phone' }); const note = `From the phone ${Date.now()}`; await api(rina, 'approval.request', { record: { type: 'deal', id: deal }, note });
    const p = await person('vera', { phone: true, at: '/approvals' }); await p.goto(`${base()}/approvals?card=${(await api(rina, 'record.get', { type: 'deal', id: deal })).panels.approval.requestId}`); await calm(p); await p.getByText(note).waitFor(); await p.getByRole('button', { name: 'Yes, do it' }).tap(); await p.getByText('You said yes').waitFor();
    expect((await api(rina, 'record.get', { type: 'deal', id: deal })).panels.approval.status).toBe('approved');
  });
});
