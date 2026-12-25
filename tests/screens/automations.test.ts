// SPEC.md 6.3 at the screen: words become steps, somebody tries them, and only then they run. Every run can be opened.
import { expect, it } from 'vitest';
import { api, calm, person } from './browser.ts';

it('builds an automation from words, tries it, puts it live and shows its run', async () => {
  const p = await person('ada', { at: '/admin/automations', expected: /^400 \/v1\/automation\/propose$/ }), mark = `Probe ${Date.now().toString(36)}`;
  await p.getByRole('button', { name: 'Build an automation' }).first().click();
  const box = p.getByRole('dialog');
  // Words that nobody understands are named, and nothing is saved.
  await box.getByRole('textbox').fill('When the moon is full, sing.'); await box.getByRole('button', { name: 'Build an automation' }).click();
  await expect.poll(() => box.getByRole('textbox').getAttribute('aria-invalid')).toBe('true');
  await box.getByRole('textbox').fill(`When a lead whose name starts with "${mark}" arrives, create a task "Call ${mark}" for tomorrow.`); await box.getByRole('button', { name: 'Build an automation' }).click();
  await p.waitForURL(/\/admin\/automations\/[0-9a-f-]{36}$/); await calm(p);
  const id = p.url().split('/').at(-1)!;
  // It can't go live before somebody tried it.
  expect(await p.getByRole('button', { name: 'Put it live' }).isDisabled()).toBe(true);
  const lead = (await api(p, 'lead.create', { name: `${mark} Vogel`, company: 'Vogel GmbH', country: 'DE' })).record.id as string;
  await p.getByRole('button', { name: 'Try it' }).click(); await p.getByRole('status').filter({ hasText: mark }).waitFor();
  expect((await api(p, 'record.find', { type: 'activity', filter: { field: 'subject', is: 'starts', value: `Call ${mark}` } })).rows).toEqual([]);   // trying left nothing behind
  await p.getByRole('button', { name: 'Put it live' }).click(); await p.getByRole('button', { name: 'Pause' }).waitFor();
  await api(p, 'lead.create', { name: `${mark} Amsel`, company: 'Amsel AG', country: 'DE' });
  await p.getByText(`${mark} Amsel`).waitFor({ timeout: 25_000 });
  await p.getByRole('listitem').filter({ hasText: `${mark} Amsel` }).getByRole('button', { name: 'Open' }).click();
  await p.getByRole('dialog').getByText('Done').first().waitFor();
  await expect.poll(async () => (await api(p, 'record.find', { type: 'activity', filter: { field: 'subject', is: 'starts', value: `Call ${mark}` } })).rows.length, { timeout: 10_000 }).toBe(1);
  // Only the lead that came after it went live has a run.
  expect((await api(p, 'automation.list_runs', { automationId: id })).runs.map((r: { record?: { id: string } }) => r.record?.id)).not.toContain(lead);
}, 60_000);
