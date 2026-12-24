import { randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Tx } from '../src/core/action.ts';
import { brokenLink, destroyKey, openFor, sealChain, sealFor } from '../src/core/seal.ts';
import { freshDb } from './helpers.ts';

test('personal values open with the key, and never again once it is destroyed', async () => {
  const t = await freshDb(), key = randomBytes(32);
  const inTenant = <T>(work: (tx: Tx) => Promise<T>) => t.db.transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [t.a.tenant]); return work(tx); });
  const box = await inTenant((tx) => sealFor(tx, key, t.a.contact, { phone: '+81312345678' }));
  expect(box.toString('latin1')).not.toContain('8131234');
  expect(await inTenant((tx) => openFor(tx, key, t.a.contact, box))).toEqual({ phone: '+81312345678' });
  await inTenant((tx) => destroyKey(tx, t.a.contact));
  expect(await inTenant((tx) => openFor(tx, key, t.a.contact, box))).toBeNull();
  await expect(inTenant((tx) => sealFor(tx, key, t.a.contact, 'again'))).rejects.toThrow(/was deleted/);
});

test('the audit log can only grow, and a changed or missing entry shows', async () => {
  const t = await freshDb();
  const inTenant = <T>(work: (tx: Tx) => Promise<T>) => t.db.transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [t.a.tenant]); return work(tx); });
  await t.asOwner(() => t.pg.exec('alter table app.audit_seal disable trigger all; delete from app.audit_seal; alter table app.audit_seal enable trigger all'));
  await inTenant((tx) => tx.query(`insert into app.audit_entry (tenant_id, actor_kind, action, outcome) select app.tenant(), 'system', 'test ' || i, 'done' from generate_series(1, 5) i`));
  expect(await inTenant(sealChain)).toBe(6); // 5 new ones and the one from the test data
  expect(await inTenant(sealChain)).toBe(0);
  expect(await inTenant(brokenLink)).toBeNull();
  for (const sql of [`update app.audit_entry set action = 'x'`, 'delete from app.audit_entry', 'delete from app.audit_seal']) await expect(inTenant((tx) => tx.query(sql))).rejects.toThrow(/permission denied/);
  await t.asOwner(async () => {
    await expect(t.pg.exec(`update app.audit_entry set action = 'x'`)).rejects.toThrow(/only be added to/);
    await t.pg.exec(`alter table app.audit_entry disable trigger all; update app.audit_entry set action = 'changed' where action = 'test 3'`);
  });
  expect(await inTenant(brokenLink)).toBe(4);
});
