// An update of the product may bring a new part. Customers who were here before get what a new customer starts with, once, and nothing else changes for them.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { system } from '../../src/core/action.ts';
import { duties, settle } from '../../src/core/jobs.ts';
import { Runtime } from '../../src/core/runtime.ts';
import { modules, permissions } from '../../src/registry.ts';
import { world, type World } from './world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(() => w.close());

it('sets up a new part for a customer who is here already, once', async () => {
  const id = randomUUID(), before = new Runtime(w.db, permissions, modules.filter((m) => m.id !== 'service'), w.rt.ports);
  await before.act('tenant.create', { tenantId: id, actor: system(), retryKey: randomUUID(), input: { name: 'Here Before', homeRegion: 'eu-central', plan: 'standard', seats: 5, adminEmail: 'ada@before.example', country: 'DE', currency: 'EUR' } }); await settle(before, id);
  const count = (table: string) => w.rt.for(id, async (tx) => (await tx.query<{ n: number }>(`select count(*)::int as n from app."${table}"`)).rows[0]!.n), all = async () => [await count('queue'), await count('service_target'), await count('help_site'), await count('role'), await count('pipeline')];
  const [, , , roles, pipelines] = await all(); expect(await all()).toEqual([0, 0, 0, roles, pipelines]);
  // The update is here. The duty looks once an hour, and the second look finds nothing to do.
  const look = async () => { await w.rt.for(id, (tx) => tx.query(`delete from app.duty where name = 'tenants: set up what is new'`)); await duties(w.rt, id, new Set(['tenants: set up what is new'])); await settle(w.rt, id); };
  await look(); expect(await all()).toEqual([1, 8, 1, roles, pipelines]); expect((await w.rt.for(id, (tx) => tx.query<{ error: string | null }>(`select error from app.duty where name = 'tenants: set up what is new'`))).rows).toEqual([{ error: null }]);
  await look(); expect(await all()).toEqual([1, 8, 1, roles, pipelines]);
});
