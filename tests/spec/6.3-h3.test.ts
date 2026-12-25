// SPEC.md 6.3: "An automation is edited while 400 runs are waiting. Those runs finish on the version they started with."
import { afterAll, beforeAll, expect, it } from 'vitest';
import { duties } from '../../src/core/jobs.ts';
import { customer, world, type World } from '../product/world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(async () => { await w.close(); });

it('lets 400 waiting runs finish on their own version', async () => {
  const c = await customer(w), words = (v: number) => ({ do: 'act', action: 'task.create', input: { subject: `Version ${v}: {{record.name}}`, records: ['{{record}}'] } });
  await c.sql(`insert into app.lead (tenant_id, name, owner_id) select app.tenant(), 'Lead ' || n, $1 from generate_series(1, 400) n`, [c.admin]);
  const id = await c.make('automation.propose', { words: 'Ask again after a day', starts: { on: 'clock', every: 'day', at: '08:00', type: 'lead' }, steps: [{ do: 'wait', days: 1 }, words(1)] });
  const live = async (v: number) => { await c.sql('update app.automation_version set tested_at = now() where version_no = $1', [v]); await c.act('automation.publish', { automationId: id, version: v }); };
  await live(1); await c.sql(`update app.automation set next_at = now() where id = $1`, [id]); await duties(w.rt, c.id, new Set(['automation: start by the clock'])); await c.settle();
  const count = async () => (await c.sql<{ version_no: number; status: string; n: number }>('select version_no, status, count(*)::int as n from app.automation_run group by 1, 2 order by 1, 2'));
  expect(await count()).toEqual([{ version_no: 1, status: 'waiting', n: 400 }]);

  // Somebody edits it: without the wait, and with other words.
  await c.act('automation.propose', { words: 'At once', automationId: id, starts: { on: 'event', topic: 'lead.created', type: 'lead' }, steps: [words(2)] }); await live(2); await c.make('lead.create', { name: 'New one' }); await c.settle();
  expect(await count()).toEqual([{ version_no: 1, status: 'waiting', n: 400 }, { version_no: 2, status: 'done', n: 1 }]);
  await c.sql(`update app.automation_step set output = jsonb_set(output, '{until}', to_jsonb(to_char(now() - interval '1 second', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) where status = 'running'`); await c.sql(`update app.job set next_at = now() where kind = 'automation.run'`); await c.settle();
  expect(await count()).toEqual([{ version_no: 1, status: 'done', n: 400 }, { version_no: 2, status: 'done', n: 1 }]);
  expect(await c.sql<{ v: string; n: number }>(`select split_part(subject, ':', 1) as v, count(distinct subject)::int as n from app.activity where kind = 'task' group by 1 order by 1`)).toEqual([{ v: 'Version 1', n: 400 }, { v: 'Version 2', n: 1 }]);
}, 60_000);
