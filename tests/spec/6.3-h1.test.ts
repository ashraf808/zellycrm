// SPEC.md 6.3: "A worker dies at step 5 of 8. The run resumes at step 5, and no email goes out twice."
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Db } from '../../src/core/action.ts';
import { settle } from '../../src/core/jobs.ts';
import { Runtime } from '../../src/core/runtime.ts';
import { signedIn } from '../../src/messages/module.ts';
import { modules, permissions } from '../../src/registry.ts';
import { postOffice } from '../product/stand-ins.ts';
import { awake, customer, world, type World } from '../product/world.ts';

const post = postOffice(); let w: World;
beforeAll(async () => { w = await world({ mailboxes: post.mailboxes }); });
afterAll(async () => { await w.close(); });

class Killed extends Error {}
/** A worker that is killed at its n-th piece of work, or while it does the fifth step of a run: before that is saved, or after it was saved and before the worker could note it down. */
function worker(at: number | 'step 5', saved: boolean): { rt: Runtime; dead: () => boolean } {
  let n = 0, dead = false;
  const db: Db = { async transaction(work) {
    if (dead) throw new Killed();
    n += 1; let mine = n === at;
    const r = await w.db.transaction(async (tx) => { const x = await work({ query: (sql, params) => { if (at === 'step 5' && sql.startsWith('insert into app.automation_step') && params?.[1] === 5) mine = true; return tx.query(sql, params); } }); if (mine && !saved) { dead = true; throw new Killed(); } return x; });
    if (mine) { dead = true; throw new Killed(); } return r;
  } };
  return { rt: new Runtime(db, permissions, modules, w.rt.ports), dead: () => dead };
}

it('goes on where the worker died, wherever that is, and sends each email once', async () => {
  const c = await customer(w), country = awake(), box = await c.make('mailbox.connect', { kind: 'gmail', address: 'ada@ours.example' }); await signedIn(w.rt, c.id, box);
  const task = (n: number) => ({ do: 'act', action: 'task.create', input: { subject: `Step ${n} for {{record.name}}`, records: ['{{record}}'] } }), id = await c.make('automation.propose', { words: 'Eight steps', starts: { on: 'event', topic: 'contact.created', type: 'contact' }, steps: [
    task(1), task(2), { do: 'act', action: 'contact.update', input: { contactId: '{{record.id}}', change: { phone: '+15550100200' } } }, { do: 'act', action: 'mail.draft', input: { to: ['{{record.email}}'], subject: 'Welcome {{record.name}}', body: 'Hello' }, name: 'mail' },
    { do: 'act', action: 'mail.send', input: { draftId: '{{mail.id}}' } }, task(6), task(7), task(8)] });
  await c.sql('update app.automation_version set tested_at = now()'); await c.act('automation.publish', { automationId: id, version: 1 }); await c.settle();

  // One worker after the other dies, each at another moment. As soon as the locks of the dead one have run out, the next one takes over.
  const names: string[] = [], stood = new Set<string>(); let deaths = 0;
  for (let i = 1; i <= 100; i += 1) {
    if (i % 6 === 1 || i > 98) { const name = `Person ${names.length + 1}`; names.push(name); const x = await c.make('contact.create', { name, email: `p${names.length}@there.example`, country }); await c.act('consent.record', { personId: x, channel: 'email', purpose: 'sales', given: true, wording: 'Yes, write to me', place: 'fair' }); }
    const saved = i % 2 === 0, one = worker(i > 98 ? 'step 5' : i <= 40 ? i : 9 + (i % 13), saved); await settle(one.rt, c.id).catch((e: unknown) => { if (!one.dead()) throw e; });
    if (one.dead()) deaths += 1; for (const r of await c.sql<{ n: number }>(`select count(s.*)::int as n from app.automation_run r join app.automation_step s on s.run_id = r.id and s.n > 0 where r.status = 'running' group by r.id`)) stood.add(`${r.n} ${saved ? 'saved' : 'lost'}`);
    await c.sql(`update app.job set locked_until = null, next_at = now() where state in ('waiting', 'running')`); await c.sql('update app.duty set locked_until = null');
  }
  await c.settle(); expect(deaths).toBeGreaterThan(60); expect([...stood], 'it died at the fifth step, before and after that was saved').toEqual(expect.arrayContaining(['4 lost', '5 saved']));

  // Every step of every run was done once, whatever happened in between.
  const runs = await c.sql<{ name: string; status: string; steps: string }>(`select x.name, r.status, string_agg(s.n || ' ' || s.status, ', ' order by s.n) as steps from app.automation_run r join app.contact x on x.id = r.record_id join app.automation_step s on s.run_id = r.id group by x.name, r.id, r.status`);
  expect(runs).toHaveLength(names.length); for (const r of runs) expect(r).toEqual({ name: r.name, status: 'done', steps: '0 done, 1 done, 2 done, 3 done, 4 done, 5 done, 6 done, 7 done, 8 done' });
  expect((await c.sql<{ subject: string }>(`select subject from app.activity where kind = 'task' order by subject`)).map((r) => r.subject)).toEqual(names.flatMap((n) => [1, 2, 6, 7, 8].map((k) => `Step ${k} for ${n}`)).sort());
  expect(post.of('ada@ours.example').sent.map((l) => l.subject).sort()).toEqual(names.map((n) => `Welcome ${n}`).sort());
}, 60_000);
