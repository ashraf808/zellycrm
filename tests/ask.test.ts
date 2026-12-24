import { beforeEach, expect, test } from 'vitest';
import { z } from 'zod';
import { Refused, type Permissions } from '../src/core/action.ts';
import { ask, type Question } from '../src/core/ask.ts';
import { agent, freshDb, person } from './helpers.ts';

let t: Awaited<ReturnType<typeof freshDb>>;
beforeEach(async () => { t = await freshDb(); });
const all: Permissions = { mayDo: async () => null };
const names: Question<{ find: string }, { names: string[] }> = {
  name: 'record.find', title: 'Find records', description: 'Finds deals by a part of their name.', risk: 'read', work: 'search-lists-views',
  input: z.object({ find: z.string() }), output: z.object({ names: z.array(z.string()) }), touches: () => [],
  answer: async (tx, i) => ({ names: (await tx.query<{ name: string }>('select name from app.deal where name ilike $1 order by id', [`%${i.find}%`])).rows.map((r) => r.name) }),
};
const mail = { ...names, name: 'mail.read', outside: true };
const run = async () => (await t.as(t.a.tenant, (q) => q<{ read_outside: boolean }>('select read_outside from app.agent_run where id = $1', [t.a.run])))[0]!.read_outside;
const call = (over: object = {}) => ({ tenantId: t.a.tenant, actor: person(t.a), input: { find: 'acme' }, ...over });

test('a question sees one customer, and leaves no proof behind', async () => {
  const rows = () => t.as(t.a.tenant, (q) => q('select (select count(*) from app.action_run) + (select count(*) from app.outbox) + (select count(*) from app.audit_entry) as n'));
  const before = await rows();
  expect((await ask(t.db, all, names, call())).names).toEqual(['Acme renewal', 'Acme renewal']);   // both customers have two such deals
  expect(await rows()).toEqual(before);
});
test('a question can\'t change anything, even when its code tries to', async () => {
  const sly = { ...names, answer: async (tx: Parameters<typeof names.answer>[0]) => { await tx.query(`update app.deal set name = 'x'`); return { names: [] }; } };
  await expect(ask(t.db, all, sly, call())).rejects.toThrow(/read-only transaction/);
});
test('the permission service is asked, and an agent that is switched off reads nothing', async () => {
  await expect(ask(t.db, { mayDo: async () => 'this person\'s role doesn\'t allow it' }, names, call())).rejects.toThrow(Refused);
  await t.as(t.a.tenant, (q) => q('update app.agent set is_on = false'));
  await expect(ask(t.db, all, names, call({ actor: agent(t.a) }))).rejects.toThrow(/switched off/);
  await expect(ask(t.db, all, names, call({ input: { find: 3 } }))).rejects.toThrow();
});
test('a run is marked before its agent sees text from outside', async () => {
  expect(await run()).toBe(false);
  await ask(t.db, all, names, call({ actor: agent(t.a) })); expect(await run()).toBe(false);
  await ask(t.db, all, mail, call({ actor: agent(t.a) })); expect(await run()).toBe(true);
  await ask(t.db, all, mail, call());   // a person may read what they want
});
