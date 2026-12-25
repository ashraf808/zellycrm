// SPEC.md 6.7 at the screen: a case with its answer times, the answer with a help article, macros, and the articles themselves.
import { expect, it, describe } from 'vitest';
import type { Page } from 'playwright-core';
import { api, base, calm, person } from './browser.ts';

const mark = () => Math.random().toString(36).slice(2, 8);
/** A question that came in from somebody whom nobody knows yet. */
async function question(p: Page, subject: string, body: string): Promise<string> {
  const m = mark(); return (await api(p, 'case.create', { subject: `${subject} ${m}`, channel: 'web', body, fromEmail: `kim.${m}@there.test`, fromName: `Kim ${m}` })).record.id as string;
}
const openCase = async (p: Page, id: string) => { await p.goto(`${base()}/record/support_case/${id}`); await p.getByRole('heading', { name: 'Conversation' }).waitFor(); await calm(p); };

describe('a case', () => {
  it('shows what is left of the answer time, gets an answer with an article that fits, and is solved', async () => {
    const p = await person('ben'), id = await question(p, 'The import stops', 'We bring in a spreadsheet as CSV, and the import stops at a row with an empty date.'); await openCase(p, id);
    const clock = p.locator('.clock').filter({ hasText: 'First answer' }); expect(await clock.innerText()).toMatch(/due .*left/s); expect(await p.locator('.talks').innerText()).toContain('stops at a row with an empty date');
    // The article that fits is there without a search, and one click puts it into the answer.
    await p.getByRole('button', { name: 'Add "Bring your list in from a spreadsheet" to the answer' }).click(); const send = p.getByRole('button', { name: 'Send the answer' }); expect(await send.isDisabled()).toBe(true);
    await p.getByRole('textbox', { name: 'Your answer' }).fill('Please fill in the date in this row and start again.'); await send.click();
    await p.locator('.talks .out').getByText('Please fill in the date').waitFor(); await expect.poll(() => p.getByRole('textbox', { name: 'Your answer' }).inputValue()).toBe('');
    await p.locator('.rechead').getByText('waiting').waitFor(); await expect.poll(() => clock.innerText()).toContain('in time');
    const side = p.getByRole('complementary', { name: 'Panel' }).or(p.locator('.side2')); await side.getByText('Help articles used').waitFor(); await side.getByRole('link', { name: 'Bring your list in from a spreadsheet' }).waitFor();
    // Solved: the reason stands in the conversation, and the article helped.
    await p.getByRole('button', { name: 'Solve', exact: true }).click(); const box = p.getByRole('dialog'); await box.getByRole('textbox', { name: 'What solved it' }).fill('The empty date'); await box.getByRole('button', { name: 'Solve' }).click();
    await p.getByRole('button', { name: 'Open again' }).waitFor(); await p.locator('.talks .note').getByText('The empty date').waitFor(); await side.getByText('helped', { exact: true }).waitFor();
  });
  it('puts the words of a macro into the box, and never sends them by itself', async () => {
    const p = await person('ben'), id = await question(p, 'Something looks odd', 'The second board looks strange since yesterday.'); await openCase(p, id);
    await p.getByRole('button', { name: 'Macros' }).click(); await p.getByRole('menuitem', { name: 'Ask for a picture' }).click(); const box = p.getByRole('textbox', { name: 'Your answer' }); await expect.poll(() => box.inputValue()).toContain('Could you send us a picture');
    await p.getByText('This answer was prepared. Read it before you send it.').waitFor(); expect(await p.locator('.talks .out').count()).toBe(0); expect((await api(p, 'record.get', { type: 'support_case', id })).record).toMatchObject({ status: 'open', first_answer_at: null });
  });
  it('makes a person out of an unknown sender', async () => {
    const p = await person('ben'), id = await question(p, 'Which plan fits us', 'We are twelve people.'); await openCase(p, id); const name = (await api(p, 'record.get', { type: 'support_case', id })).record.from_name as string;
    await p.getByText(`${name} isn't in the CRM yet.`).waitFor(); await p.getByRole('button', { name: 'Add this person' }).click(); const box = p.getByRole('dialog'); expect(await box.getByRole('textbox', { name: 'Name' }).inputValue()).toBe(name); await box.getByRole('button', { name: 'Add', exact: true }).click(); await p.waitForURL(/\/record\/contact\//); await openCase(p, id); await expect.poll(() => p.getByText(`${name} isn't in the CRM yet.`).count(), { timeout: 10_000 }).toBe(0); await p.locator('.pane.form').getByRole('link', { name }).waitFor();
  });
  it('can be answered on a phone', async () => {
    const p = await person('ben', { phone: true }), id = await question(p, 'A short one', 'Do you have a phone number?'); await openCase(p, id); await p.getByRole('textbox', { name: 'Your answer' }).fill('Yes, it is on every invoice.'); await p.getByRole('button', { name: 'Send the answer' }).tap();
    await p.locator('.talks .out').getByText('it is on every invoice').waitFor(); expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

describe('help articles', () => {
  it('are written in two languages, read by a person, and only then live', async () => {
    const p = await person('noor', { at: '/articles' }), m = mark(); await p.getByRole('button', { name: 'Write an article' }).click(); let box = p.getByRole('dialog');
    await box.getByRole('textbox', { name: 'Title' }).fill(`Change the colour ${m}`); expect(await box.getByRole('textbox', { name: 'Short name in the address' }).inputValue()).toBe(`change-the-colour-${m}`);
    await box.getByRole('textbox', { name: 'Text' }).fill('Open **Look** in the menu.\n\n## Steps\n\n1. Pick a colour\n2. Save it\n\n[Read more](https://help.example.test/colours) and [never this](javascript:alert(1)) <img src=x onerror=alert(1)>');
    // The text is shown the way its readers see it, and nothing in it can act.
    await box.getByRole('checkbox', { name: 'How it will look' }).check(); await box.getByRole('heading', { name: 'Steps' }).waitFor(); expect(await box.locator('.article ol li').allInnerTexts()).toEqual(['Pick a colour', 'Save it']); expect(await box.locator('.article a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))).toEqual(['https://help.example.test/colours']); expect(await box.locator('.article img').count()).toBe(0);
    await box.getByRole('button', { name: 'Save' }).click(); await p.waitForURL(/\/article\/[0-9a-f-]{36}$/); await p.getByText('Not live').first().waitFor(); const id = p.url().split('/').at(-1)!;
    await p.getByRole('button', { name: 'Write a new version' }).click(); box = p.getByRole('dialog'); await box.getByRole('combobox', { name: 'Language' }).selectOption('de');
    await box.getByRole('textbox', { name: 'Title' }).fill(`Die Farbe ändern ${m}`); await box.getByRole('textbox', { name: 'Text' }).fill('Öffnen Sie **Aussehen** im Menü.'); await box.getByRole('button', { name: 'Save' }).click(); await p.getByText('Version 2').first().waitFor();
    // Both languages stand in the second version, and the version on the screen is the one that goes live.
    const languages = p.getByRole('group', { name: 'Language' }); await languages.getByRole('button', { name: 'German' }).click(); await p.getByRole('heading', { name: `Die Farbe ändern ${m}` }).waitFor(); await languages.getByRole('button', { name: 'English' }).click(); await p.getByRole('heading', { level: 2, name: `Change the colour ${m}` }).waitFor();
    await p.getByRole('button', { name: 'Put it live' }).click(); box = p.getByRole('dialog'); expect(await box.getByRole('combobox', { name: 'Who may read it' }).inputValue()).toBe('our people'); await box.getByRole('button', { name: 'Put it live' }).click(); await p.locator('.rechead').getByText('Live', { exact: true }).waitFor(); expect((await api(p, 'record.get', { type: 'article', id })).panels.article.liveVersion).toBe(2); expect((await api(p, 'article.find', { words: `change the colour ${m}` })).articles[0]).toMatchObject({ id, forWhom: 'our people' });
  });
});

describe('the set-up', () => {
  it('builds a macro from steps of different sorts', async () => {
    const p = await person('noor', { at: '/admin/macros' }), name = `Close politely ${mark()}`; await p.getByRole('button', { name: 'Save several steps as one click' }).first().click(); const box = p.getByRole('dialog'); await box.getByRole('textbox', { name: 'Name' }).fill(name);
    const add = async (n: number, words: string) => { await box.getByRole('button', { name: 'Add a row' }).click(); await box.getByRole('combobox', { name: 'What happens' }).nth(n).selectOption({ label: words }); };
    await add(0, 'Prepare an answer'); await box.getByRole('textbox', { name: 'Text' }).first().fill('Thank you, {{contact.first_name}}. We are glad that it works again.'); await add(1, 'Solve'); await box.getByRole('textbox', { name: 'What solved it' }).fill('It works again');
    await box.getByRole('button', { name: 'Save', exact: true }).click(); const row = p.getByRole('row').filter({ hasText: name }); await row.waitFor(); expect(await row.innerText()).toContain('Prepare an answer, Solve');
    expect((await api(p, 'record.find', { type: 'macro', filter: { field: 'name', is: '=', value: name } })).rows[0].steps).toEqual([{ do: 'answer', body: 'Thank you, {{contact.first_name}}. We are glad that it works again.' }, { do: 'solve', how: 'It works again' }]);
  });
  it('lets an admin decide whether the agent may answer from help articles without a yes', async () => {
    const p = await person('ada', { at: '/admin/companyOf' }), state = () => api(p, 'record.find', { type: 'tenant', limit: 1 }).then((r) => r.rows[0].settings.safe_replies ?? false); await p.getByText('Brightwell Software').last().waitFor(); const before = await state();
    const turn = async () => { await p.getByRole('button', { name: 'Change', exact: true }).click(); const box = p.getByRole('dialog'); await box.getByRole('checkbox', { name: /The agent may answer/ }).click(); await box.getByRole('button', { name: 'Save', exact: true }).click(); await box.waitFor({ state: 'detached' }); await calm(p); };
    await turn(); expect(await state()).toBe(!before); await turn(); expect(await state()).toBe(before);
  });
});
