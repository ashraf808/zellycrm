// Personal values in the audit log are locked with a key for each person. Destroying the key deletes them for good.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Tx } from './action.ts';

const lock = (key: Buffer, text: Buffer): Buffer => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), body = Buffer.concat([c.update(text), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]); };
const open = (key: Buffer, box: Uint8Array): Buffer => { const b = Buffer.from(box), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };

/** `tenantKey` comes from the key service of the cloud. It never touches the database. */
export async function sealFor(tx: Tx, tenantKey: Buffer, person: string, value: unknown): Promise<Buffer> {
  const made = lock(tenantKey, randomBytes(32));
  await tx.query('insert into app.person_key (tenant_id, person_id, wrapped_key) values (app.tenant(), $1, $2) on conflict do nothing', [person, made]);
  const key = await keyOf(tx, tenantKey, person);
  if (!key) throw new Error('this person was deleted');
  return lock(key, Buffer.from(JSON.stringify(value)));
}
export async function openFor(tx: Tx, tenantKey: Buffer, person: string, box: Uint8Array): Promise<unknown> {
  const key = await keyOf(tx, tenantKey, person);
  return key ? JSON.parse(open(key, box).toString()) : null;
}
export const destroyKey = (tx: Tx, person: string) =>
  tx.query('update app.person_key set wrapped_key = null, destroyed_at = now() where person_id = $1 and destroyed_at is null', [person]);

async function keyOf(tx: Tx, tenantKey: Buffer, person: string): Promise<Buffer | null> {
  const r = await tx.query<{ wrapped_key: Uint8Array | null }>('select wrapped_key from app.person_key where person_id = $1', [person]);
  const w = r.rows[0]?.wrapped_key;
  return w ? open(tenantKey, w) : null;
}

/** Links new audit entries to the chain. One worker for each tenant runs this every second. */
export async function sealChain(tx: Tx): Promise<number> {
  const last = (await tx.query<{ seq: string; hash: string }>('select seq::text, hash from app.audit_seal order by audit_seal.seq desc limit 1')).rows[0];
  const news = (await tx.query<Row>(`${ENTRY} where not exists (select 1 from app.audit_seal s where s.entry_id = e.id) order by e.at, e.id`)).rows;
  let seq = Number(last?.seq ?? 0), previous = last?.hash ?? 'start';
  for (const e of news) {
    const hash = hashOf(previous, e);
    seq += 1;
    await tx.query('insert into app.audit_seal (tenant_id, seq, entry_id, previous, hash) values (app.tenant(), $1, $2, $3, $4)', [seq, e.id, previous, hash]);
    previous = hash;
  }
  return news.length;
}
/** Returns the first broken link, or null when the whole chain is intact. */
export async function brokenLink(tx: Tx): Promise<number | null> {
  const rows = (await tx.query<Row & { seq: string; previous: string; hash: string }>(`${ENTRY.replace('select ', 'select s.seq::text, s.previous, s.hash, ')} join app.audit_seal s on s.entry_id = e.id order by s.seq`)).rows;
  let previous = 'start', seq = 0;
  for (const r of rows) {
    seq += 1;
    if (Number(r.seq) !== seq || r.previous !== previous || r.hash !== hashOf(previous, r)) return seq;
    previous = r.hash;
  }
  const n = Number((await tx.query<{ n: string }>('select count(*)::text as n from app.audit_seal')).rows[0]!.n);
  return n === rows.length ? null : rows.length + 1;
}
interface Row { id: string; body: string }
const ENTRY = `select e.id::text, concat_ws('|', extract(epoch from e.at), e.actor_kind, e.actor_id, e.action, e.outcome, e.record_type, e.record_id, e.action_run_id, e.details::text, e.person_id, encode(e.sealed, 'hex')) as body from app.audit_entry e`;
const hashOf = (previous: string, e: Row) => createHash('sha256').update(`${previous}|${e.id}|${e.body}`).digest('hex');
