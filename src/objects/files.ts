// Files. The bytes lie in the file store of the tenant's region, and the table holds the rest. Nobody can open a file before the scanner has looked at it.
import { createHash, randomBytes } from 'node:crypto';
import { Refused, wrong, type Tx } from '../core/action.ts';
import type { Runtime } from '../core/runtime.ts';

/** The file store. It speaks S3, and every key begins with the number of the customer. */
export interface Files {
  put(key: string, bytes: Uint8Array, mediaType: string): Promise<void>;
  /** The bytes from one place to another, without the last one. A place behind the end counts as the end. */
  get(key: string, from?: number, to?: number): Promise<Uint8Array>;
  /** An address that works for a few minutes. The browser saves the file and never shows it as a page. */
  link(key: string, name: string, mediaType: string, seconds: number): Promise<string>;
  remove(key: string): Promise<void>;
}
export interface Scanner { scan(bytes: Uint8Array): Promise<{ clean: boolean; found?: string }> }
declare module '../core/action.ts' { interface Ports { files: Files; scanner: Scanner } }

export const MOST_BYTES = 50 * 1024 * 1024, LINK_SECONDS = 300;
/** Programs and scripts are not taken in at all. */
const NEVER = /\.(exe|dll|com|bat|cmd|scr|msi|ps1|vbs|vbe|js|jse|wsf|hta|jar|apk|app|dmg|lnk|reg|iso)$/i;
export const cleanName = (name: string): string => name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_').replace(/^\.+/, '_').trim().slice(0, 200) || 'file';

/** Takes a file in. It hangs on nothing yet: file.attach puts it on a record. What nobody attaches is thrown away after a day. */
export async function receiveFile(rt: Runtime, tenantId: string, userId: string | null, f: { name: string; mediaType: string; bytes: Uint8Array }): Promise<{ uploadId: string; name: string; bytes: number }> {
  const store = rt.ports.files;
  if (!store) throw new Refused('there is no file store here', 'outside_down');
  if (!f.bytes.length) throw wrong('file', 'is empty');
  if (f.bytes.length > MOST_BYTES) throw new Refused(`a file has at most ${MOST_BYTES / 1024 / 1024} MB`, 'too_large');
  const name = cleanName(f.name);
  if (NEVER.test(name)) throw wrong('file', 'programs can\'t be uploaded');
  const key = `${tenantId}/${new Date().toISOString().slice(0, 7)}/${randomBytes(16).toString('hex')}`;
  await store.put(key, f.bytes, 'application/octet-stream');
  const id = await rt.for(tenantId, (tx) => addFile(tx, { name, mediaType: /^[\w.+-]+\/[\w.+-]+$/.test(f.mediaType) ? f.mediaType : 'application/octet-stream', bytes: f.bytes, key, userId }));
  return { uploadId: id, name, bytes: f.bytes.length };
}
/** The row for bytes that are in the store already, such as an export that the product wrote itself. */
export async function addFile(tx: Tx, f: { name: string; mediaType: string; bytes: Uint8Array; key: string; userId: string | null; scan?: 'waiting' | 'clean' }): Promise<string> {
  return (await tx.query<{ id: string }>('insert into app.file (tenant_id, name, media_type, bytes, sha256, store_key, scan, made_by) values (app.tenant(), $1, $2, $3, $4, $5, $6, $7) returning id',
    [f.name, f.mediaType, f.bytes.length, createHash('sha256').update(f.bytes).digest('hex'), f.key, f.scan ?? 'waiting', f.userId])).rows[0]!.id;
}
/** Looks at a file for harmful code. An infected one loses its bytes at once. */
export async function scanFile(rt: Runtime, tenantId: string, fileId: string): Promise<'clean' | 'infected' | 'gone'> {
  const { files, scanner } = rt.ports;
  if (!files || !scanner) throw new Error('no file store or no scanner is connected');
  const f = await rt.for(tenantId, async (tx) => (await tx.query<{ store_key: string; scan: string }>('select store_key, scan from app.file where id = $1 and deleted_at is null', [fileId])).rows[0]);
  if (!f) return 'gone';
  if (f.scan !== 'waiting') return f.scan as 'clean';
  const { clean } = await scanner.scan(await files.get(f.store_key));
  await rt.for(tenantId, (tx) => tx.query(`update app.file set scan = $2 where id = $1 and scan = 'waiting'`, [fileId, clean ? 'clean' : 'infected']));
  if (!clean) await files.remove(f.store_key);
  return clean ? 'clean' : 'infected';
}
/** Bytes that nobody needs any more: files in the recycle bin after 30 days, and uploads that were never attached after a day. */
export async function throwAway(rt: Runtime, tenantId: string, most = 200): Promise<number> {
  if (!rt.ports.files) return 0;
  const old = await rt.for(tenantId, async (tx) => (await tx.query<{ id: string; store_key: string }>(`select f.id, f.store_key from app.file f where f.store_key <> '' and (f.deleted_at < now() - interval '30 days'
      or (f.made_at < now() - interval '1 day' and f.deleted_at is null and f.made_by is not null and f.scan = 'waiting' and not exists (select 1 from app.file_link l where l.file_id = f.id))) limit $1`, [most])).rows);
  for (const f of old) {
    await rt.ports.files.remove(f.store_key);
    await rt.for(tenantId, async (tx) => {
      await tx.query('delete from app.file_link where file_id = $1', [f.id]);
      // Where proof still points at the file, such as a finished import, the row stays without its name and its content.
      await tx.query('savepoint gone');
      try { await tx.query('delete from app.file where id = $1', [f.id]); } catch { await tx.query('rollback to savepoint gone'); await tx.query(`update app.file set name = 'deleted file', bytes = 0, sha256 = '', store_key = '' where id = $1`, [f.id]); }
    });
  }
  return old.length;
}
