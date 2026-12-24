// A vault for places that have none of their own. Every key is locked with AES-256-GCM, under a key that belongs to one customer and is worked out from the main key of the region.
// The main key comes from the environment and never stands in the database. In a cloud, its own vault takes this place.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { Tx } from './core/action.ts';
import type { Vault } from './core/vault.ts';

type Plain = <R>(sql: string, params?: unknown[]) => Promise<R[]>;
export function sealedVault(plain: Plain, mainKey: string): Vault {
  const main = Buffer.from(mainKey, 'base64');
  if (main.length !== 32) throw new Error('CRM_MAIN_KEY has to be 32 random bytes in base64. Make one with: openssl rand -base64 32');
  const keyOf = (tenantId: string) => Buffer.from(hkdfSync('sha256', main, tenantId, 'crm vault', 32)), full = (tenantId: string, name: string) => `${tenantId}/${name}`;
  const run = <R>(tx: Tx | undefined, sql: string, params: unknown[]): Promise<R[]> => (tx ? tx.query<R>(sql, params).then((r) => r.rows) : plain<R>(sql, params));
  return {
    async put(tenantId, name, value, tx) {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keyOf(tenantId), iv).setAAD(Buffer.from(full(tenantId, name))), box = Buffer.concat([iv, c.update(value, 'utf8'), c.final(), c.getAuthTag()]);
      await run(tx, `insert into ops.sealed (name, box) values ($1, decode($2, 'hex')) on conflict (name) do update set box = excluded.box, changed_at = now()`, [full(tenantId, name), box.toString('hex')]);
    },
    async get(tenantId, name, tx) {
      const r = (await run<{ box: string }>(tx, `select encode(box, 'hex') as box from ops.sealed where name = $1`, [full(tenantId, name)]))[0];
      if (!r) return undefined;
      const b = Buffer.from(r.box, 'hex'), d = createDecipheriv('aes-256-gcm', keyOf(tenantId), b.subarray(0, 12)).setAAD(Buffer.from(full(tenantId, name))).setAuthTag(b.subarray(-16));
      return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
    },
    async drop(tenantId, name, tx) { await run(tx, 'delete from ops.sealed where name = $1', [full(tenantId, name)]); },
  };
}
