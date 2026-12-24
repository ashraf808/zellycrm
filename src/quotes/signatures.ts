// The way to the signature: the offer goes to the signature service, and what comes back is read from the service itself. A message from outside is never believed.
import { randomBytes } from 'node:crypto';
import { broken, Refused, system, tell, type Ref, type Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import { queue } from '../core/jobs.ts';
import type { JobKind, Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { addFile } from '../objects/files.ts';
import { linesOf, versionOf } from './offer.ts';
import { offerPdf } from './pdf.ts';

export interface ToSign { /** Our own number. The service keeps it, so the same offer never arrives there twice. */ key: string; title: string; file: { name: string; bytes: Uint8Array }; signer: { name: string; email: string }; validUntil?: string | undefined }
export type SignState = { status: 'sent' | 'seen' | 'signed' | 'refused' | 'stopped'; why?: string };
/** A signature service. The product knows nothing else about it. */
export interface Signatures {
  name: string;
  /** Hands the file over and gives back the number that the service uses. With a key that it knows already, it gives back the number of that one. */
  send(tenantId: string, s: ToSign): Promise<string>;
  state(tenantId: string, outsideId: string): Promise<SignState>;
  /** The signed file, with the proof of the service. */
  file(tenantId: string, outsideId: string): Promise<Uint8Array>;
  /** After this, the old link signs nothing any more. */
  stop(tenantId: string, outsideId: string, why: string): Promise<void>;
  /** Deletes what the law allows to delete. */
  forget(tenantId: string, outsideId: string): Promise<void>;
  end(tenantId: string): Promise<void>;
}
/** The service said no for good, for example because the address doesn't exist. Another try would end the same way. */
export class NotTaken extends Error { override name = 'NotTaken'; }
declare module '../core/action.ts' { interface Ports { signatures?: Signatures } }

const OPEN = ['waiting', 'sent', 'seen'];
const service = (rt: Runtime): Signatures => { const s = rt.ports.signatures; if (!s) throw new Refused('no signature service is connected', 'outside_down'); return s; };
const load = (rt: Runtime, tenantId: string, id: string) => rt.for(tenantId, async (tx) => (await tx.query<Rows['signature'] & { quote_status: string; quote_version: number; number: string }>('select s.*, q.status as quote_status, q.version_no as quote_version, q.number from app.signature s join app.quote q on q.id = s.quote_id where s.id = $1', [id])).rows[0]);

/** Everything that the PDF shows, from the saved version. */
export async function pdfData(tx: Tx, quoteId: string, n: number, signer?: { name: string }): Promise<Parameters<typeof offerPdf>[0]> {
  const q = (await tx.query<{ number: string; valid_until: string | null; account: string; tenant: string; contract: string | null; day: string }>(`select q.number, q.valid_until::text, a.name as account, coalesce((select t.settings ->> 'name' from app.tenant t), '') as tenant, c.number as contract, coalesce(v.closed_at, now())::date::text as day
    from app.quote q join app.account a on a.id = q.account_id join app.quote_version v on v.quote_id = q.id and v.version_no = $2 left join app.contract c on c.id = q.contract_id where q.id = $1`, [quoteId, n])).rows[0]!, v = await versionOf(tx, quoteId, n), lines = await linesOf(tx, quoteId, n);
  return { from: q.tenant, to: q.account, ...(signer ? { toPerson: signer.name } : {}), number: q.number, versionNo: n, day: q.day, validUntil: q.valid_until, startsOn: v.starts_on, months: v.months, currency: String(v.currency), list: String(v.list_total), discount: String(v.discount_total), net: String(v.net_total), hash: v.content_hash, ...(q.contract ? { contract: q.contract } : {}),
    lines: lines.map((l) => ({ name: l.name, words: l.words, quantity: l.quantity, unit: l.unit, price: l.list_price, per: l.per, discount: l.discount, fromDay: l.from_day, toDay: l.to_day, net: l.net_total, isLess: l.is_less })) };
}
/** Puts the PDF of a closed version into the file store, once. */
async function pdfOf(rt: Runtime, tenantId: string, s: { quote_id: string; version_no: number; signer_name: string; number: string }): Promise<Uint8Array> {
  const files = rt.ports.files; if (!files) throw new Refused('there is no file store here', 'outside_down');
  const have = await rt.for(tenantId, async (tx) => (await tx.query<{ key: string | null }>('select f.store_key as key from app.quote_version v left join app.file f on f.id = v.pdf_file_id where v.quote_id = $1 and v.version_no = $2', [s.quote_id, s.version_no])).rows[0]?.key);
  if (have) return files.get(have);
  const bytes = await offerPdf(await rt.for(tenantId, (tx) => pdfData(tx, s.quote_id, s.version_no, { name: s.signer_name }))), key = `${tenantId}/quotes/${randomBytes(16).toString('hex')}`;
  await files.put(key, bytes, 'application/pdf');
  await rt.for(tenantId, async (tx) => {
    const id = await addFile(tx, { name: `${s.number} version ${s.version_no}.pdf`, mediaType: 'application/pdf', bytes, key, userId: null, scan: 'clean' });
    await tx.query(`insert into app.file_link (tenant_id, file_id, record_type, record_id) values (app.tenant(), $1, 'quote', $2) on conflict do nothing`, [id, s.quote_id]);
    await tx.query('update app.quote_version set pdf_file_id = $3 where quote_id = $1 and version_no = $2 and pdf_file_id is null', [s.quote_id, s.version_no, id]);
  });
  return bytes;
}

/** Hands a closed offer over. Killed in between, the next try finds the same offer at the service by our number. */
export const handOver: JobKind = { kind: 'signature.hand_over', module: 'quotes', async outside(job, rt, tenantId) {
  const { signatureId } = job.input as { signatureId: string }, s = await load(rt, tenantId, signatureId);
  if (!s || s.status !== 'waiting' || s.quote_status !== 'sent' || s.quote_version !== s.version_no) return { finished: true };
  const bytes = await pdfOf(rt, tenantId, s), until = await rt.for(tenantId, async (tx) => (await tx.query<{ d: string | null }>('select valid_until::text as d from app.quote where id = $1', [s.quote_id])).rows[0]?.d);
  let outsideId: string;
  try { outsideId = await service(rt).send(tenantId, { key: s.id, title: `Offer ${s.number}`, file: { name: `${s.number}.pdf`, bytes }, signer: { name: s.signer_name, email: s.signer_email }, ...(until ? { validUntil: until } : {}) }); }
  catch (e) {
    if (!(e instanceof NotTaken)) throw e;
    await rt.for(tenantId, (tx) => byItself(tx, rt, job.actionRun ?? job.id, async (w) => {
      await w.set('signature', s.id, { status: 'stopped', ended_at: await w.now(), problem: e.message.slice(0, 500) });
      if ((await w.look('quote', s.quote_id))?.status === 'sent') await w.set('quote', s.quote_id, { status: 'approved' });
      w.tell({ type: 'quote', id: s.quote_id }, 'quote.not_taken');
    }));
    return { finished: true, problems: [{ why: e.message }] };
  }
  await rt.for(tenantId, async (tx) => {
    const now = (await tx.query<{ status: string }>('select status from app.signature where id = $1 for update', [s.id])).rows[0]!;
    await tx.query(`update app.signature set outside_id = $2, provider = $3, sent_at = now(), status = case when status = 'waiting' then 'sent' else status end where id = $1`, [s.id, outsideId, service(rt).name]);
    // Somebody withdrew it while it was on its way.
    if (now.status === 'stopped') await queue(tx, 'signature.stop', { signatureId: s.id, why: 'The offer was withdrawn' }, { record: { type: 'quote', id: s.quote_id } });
  });
  return { finished: true, did: 1 };
} };
/** Tells the service that an offer counts no more. Our own table says no from the first second on, whatever the service still shows. */
export const stopSigning: JobKind = { kind: 'signature.stop', module: 'quotes', async outside(job, rt, tenantId) {
  const { signatureId, why } = job.input as { signatureId: string; why: string }, s = await load(rt, tenantId, signatureId);
  if (s?.outside_id && s.status === 'stopped') await service(rt).stop(tenantId, s.outside_id, why);
  return { finished: true };
} };
/** Reads the state of one signature from the service and saves it through quote.take_signature. */
export const readSignature: JobKind = { kind: 'signature.read', module: 'quotes', async outside(job, rt, tenantId) {
  const { signatureId } = job.input as { signatureId: string }, s = await load(rt, tenantId, signatureId);
  if (!s?.outside_id || s.status === 'signed' || s.status === 'refused') return { finished: true };
  const now = await service(rt).state(tenantId, s.outside_id);
  if (now.status === s.status || now.status === 'sent' || now.status === 'stopped') return { finished: true };
  if (s.status === 'stopped' && now.status !== 'signed') return { finished: true };
  let fileId: string | undefined;
  if (now.status === 'signed') {
    const files = rt.ports.files; if (!files) throw new Refused('there is no file store here', 'outside_down');
    const bytes = await service(rt).file(tenantId, s.outside_id), key = `${tenantId}/quotes/${randomBytes(16).toString('hex')}`;
    await files.put(key, bytes, 'application/pdf');
    fileId = await rt.for(tenantId, async (tx) => { const id = await addFile(tx, { name: `${s.number} signed.pdf`, mediaType: 'application/pdf', bytes, key, userId: null, scan: 'waiting' }); await tx.query(`insert into app.file_link (tenant_id, file_id, record_type, record_id) values (app.tenant(), $1, 'quote', $2)`, [id, s.quote_id]); await queue(tx, 'file.scan', { fileId: id }); return id; });
  }
  try { await rt.act('quote.take_signature', { tenantId, actor: system(job.id), input: { signatureId: s.id, status: now.status, ...(fileId ? { fileId } : {}) }, retryKey: `signature-${s.id}-${now.status}` }); }
  catch (e) {
    if (!(e instanceof Refused) || e.code !== 'rule_broken') throw e;
    // Signed at the service although the offer was gone here. It doesn't count, and somebody has to tell the customer.
    await rt.for(tenantId, async (tx) => tell(tx, system(job.id), 'quote.signed_too_late', { type: 'quote', id: s.quote_id }, job.id));
    return { finished: true, problems: [{ why: e.message }] };
  }
  return { finished: true, did: 1 };
} };
/** A message of the signature service came in. We only use it to look there ourselves. */
export async function signatureMoved(rt: Runtime, tenantId: string, outsideId: string): Promise<boolean> {
  return rt.for(tenantId, async (tx) => { const s = (await tx.query<{ id: string; quote_id: string }>('select id, quote_id from app.signature where outside_id = $1', [outsideId])).rows[0]; if (s) await queue(tx, 'signature.read', { signatureId: s.id }, { record: { type: 'quote', id: s.quote_id } }); return Boolean(s); });
}
/** Messages get lost, so open signatures are looked at once in a while. Offers that wait too long for their hand-over are taken up again. */
export async function lookAgain(tx: Tx): Promise<void> {
  for (const s of (await tx.query<{ id: string; quote_id: string; status: string }>(`select s.id, s.quote_id, s.status from app.signature s where s.status in ('waiting', 'sent', 'seen') and s.sent_at < now() - interval '30 minutes' and not exists (select 1 from app.job j where j.state in ('waiting', 'running') and j.input ->> 'signatureId' = s.id::text) order by s.sent_at limit 200`)).rows)
    await queue(tx, s.status === 'waiting' ? 'signature.hand_over' : 'signature.read', { signatureId: s.id }, { record: { type: 'quote', id: s.quote_id } });
}
/** Ends every open signature of a quote and tells the service. */
export async function stopAll(w: import('../core/work.ts').Work, quoteId: string, why: string): Promise<number> {
  const open = await w.rows<{ id: string; status: string }>('select id, status from app.signature where quote_id = $1 and status = any ($2) for update', [quoteId, OPEN]);
  for (const s of open) { await w.set('signature', s.id, { status: 'stopped', ended_at: await w.now() }); if (!w.trying) await queue(w.tx, 'signature.stop', { signatureId: s.id, why }, { record: { type: 'quote', id: quoteId }, forUser: w.by, run: w.around.runId || null }); }
  return open.length;
}
/** Everything about a forgotten person that the law doesn't ask us to keep. A signed contract stays, as long as its keeping time runs. */
export const forgetSigner: JobKind = { kind: 'signature.forget', module: 'quotes', async outside(job, rt, tenantId) {
  const { ids } = job.input as { ids: string[] };
  for (const id of ids) { const s = await load(rt, tenantId, id); if (s?.outside_id) await service(rt).forget(tenantId, s.outside_id); }
  return { finished: true, did: ids.length };
} };
/** The customer leaves: every signed file comes home first, then the connection ends. */
export const fetchAll: JobKind = { kind: 'signature.fetch_all', module: 'quotes', async outside(_job, rt, tenantId) {
  const files = rt.ports.files, s = rt.ports.signatures; if (!s || !files) return { finished: true };
  const some = await rt.for(tenantId, async (tx) => (await tx.query<{ id: string; quote_id: string; outside_id: string; number: string }>(`select s.id, s.quote_id, s.outside_id, q.number from app.signature s join app.quote q on q.id = s.quote_id where s.status = 'signed' and s.file_id is null and s.outside_id is not null limit 20`)).rows);
  for (const x of some) {
    const bytes = await s.file(tenantId, x.outside_id), key = `${tenantId}/quotes/${randomBytes(16).toString('hex')}`;
    await files.put(key, bytes, 'application/pdf');
    await rt.for(tenantId, async (tx) => { const id = await addFile(tx, { name: `${x.number} signed.pdf`, mediaType: 'application/pdf', bytes, key, userId: null, scan: 'clean' }); await tx.query('update app.signature set file_id = $2 where id = $1', [x.id, id]); await tx.query(`insert into app.file_link (tenant_id, file_id, record_type, record_id) values (app.tenant(), $1, 'quote', $2)`, [id, x.quote_id]); });
  }
  if (some.length === 20) return { did: some.length };
  await s.end(tenantId);
  return { finished: true, did: some.length };
} };
export const canSign = (ports: { signatures?: Signatures } | undefined): void => { if (!ports?.signatures) throw new Refused('no signature service is connected yet. An admin connects one under Connections', 'outside_down'); };
export const mustBeOpen = (status: string): void => { if (status === 'signed') throw broken('this offer was signed, so it stays as it is'); };
export type { Ref };
