// Quotes, contracts and renewals: from the offer to the signature, and on to the renewal. SPEC.md 6.6.
import { hashOf, NOBODY, Refused, system, versionsOf, type Change, type Ref, type Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import { queue } from '../core/jobs.ts';
import type { Event, Module, Runtime } from '../core/runtime.ts';
import type { Work } from '../core/work.ts';
import { amendContract, createContract, explainRevenue, openRenewal, prepareRenewal, stopContract } from './actions-contracts.ts';
import { checkQuote, createQuote, saveRule, sendQuote, submitQuote, takeSignature, updateQuote, withdrawQuote } from './actions.ts';
import { askedPolicies, changedPrices } from './check.ts';
import { afterEnd } from './contracts.ts';
import { lastDay, versionOf } from './offer.ts';
import { panels } from './panels.ts';
import { fetchAll, forgetSigner, handOver, lookAgain, readSignature, stopAll, stopSigning } from './signatures.ts';

const here = async (tx: Tx): Promise<string> => (await tx.query<{ id: string }>('select app.tenant() as id')).rows[0]!.id;
/** The quote that an approval is about. */
async function quoteOf(tx: Tx, e: Event): Promise<{ id: string; status: string; note: string | null } | undefined> {
  return e.record?.type === 'approval_request' ? (await tx.query<{ id: string; status: string; note: string | null }>(`select r.record_id as id, r.status, (select string_agg(s.note, '; ' order by s.decided_at) from app.approval_step s where s.request_id = r.id and s.status = 'refused') as note from app.approval_request r where r.id = $1 and r.record_type = 'quote'`, [e.record.id])).rows[0] : undefined;
}
async function decided(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const r = await quoteOf(tx, e);
  if (!r || (r.status !== 'approved' && r.status !== 'refused')) return;
  await byItself(tx, rt, e.run, async (w) => {
    const q = await w.take('quote', r.id); if (q.status !== 'in approval') return;
    if (r.status === 'approved') { await w.set('quote', r.id, { status: 'approved', why: null }); w.tell({ type: 'quote', id: r.id }, 'quote.approved'); }
    else { await w.set('quote', r.id, { status: 'draft', why: r.note ?? 'It was refused without a reason' }); w.tell({ type: 'quote', id: r.id }, 'quote.given_back'); }
  });
}

/** Who says yes to a contract: the owner of the deal if their role allows it, else the first person above them, else an admin. */
async function whoDecides(w: Work, ownerId: string | null, action: string, quoteId: string): Promise<string | null> {
  let at = ownerId; const seen = new Set<string>();
  while (at && !seen.has(at)) {
    seen.add(at);
    const u = await w.row<{ status: string; manager_id: string | null }>('select status, manager_id from app.app_user where id = $1', [at]);
    if (u?.status === 'active' && !(await w.around.permissions.mayDo(w.tx, at, action, [{ type: 'quote', id: quoteId, need: 'read' }]))) return at;
    at = u?.manager_id ?? null;
  }
  return null;
}
/** A signed offer becomes a contract, or changes one. A person says yes to it, with every difference from the usual terms in front of them. */
async function prepareContract(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  if (e.record?.type !== 'quote') return;
  const quoteId = e.record.id;
  await byItself(tx, rt, e.run, async (w) => {
    const q = await w.look('quote', quoteId); if (q?.status !== 'signed' || await w.row('select 1 from app.contract where quote_id = $1 union all select 1 from app.subscription where quote_id = $1 limit 1', [quoteId])) return;
    const v = await versionOf(tx, quoteId, q.version_no), today = await w.today(), runs = await w.row<{ n: number }>(`select count(*)::int as n from app.quote_line where quote_id = $1 and version_no = $2 and per <> 'once'`, [quoteId, q.version_no]);
    if (!runs?.n) return;                                                       // paid once, so there is nothing that runs on
    const from = v.starts_on ?? today, action = q.contract_id ? 'contract.amend' : 'contract.create';
    const input = q.contract_id ? { contractId: q.contract_id, quoteId, fromDay: from } : { quoteId, fromDay: from, toDay: lastDay(from, v.months ?? 12), renews: 'by order' as const };
    let preview: Change[] = []; try { preview = await rt.actions.get(action)!.preview(tx, input as never, system(), { ...rt.around, permissions: rt.permissions, runId: '', name: action }); } catch (x) { if (!(x instanceof Refused)) throw x; preview = [{ record: { type: 'quote', id: quoteId }, field: 'problem', from: null, to: x.message }]; }
    const differs = [...(v.terms_file_id ? ['The offer carries terms of its own. Read them before you agree'] : []), ...(!q.contract_id && v.months && v.months !== 12 ? [`It runs for ${v.months} months, and the usual term is 12`] : []), ...(Number(q.discount) > 0 ? [`One line has ${Number((Number(q.discount) * 100).toFixed(2))}% discount`] : []),
      ...(await w.rows<{ n: number }>(`select n from app.quote_line where quote_id = $1 and version_no = $2 and per <> 'once' and (from_day <> $3::date or to_day <> $4::date) order by n`, [quoteId, q.version_no, from, q.contract_id ? null : lastDay(from, v.months ?? 12)])).map((l) => `Line ${l.n} has days of its own`)];
    const owner = (await w.row<{ o: string | null }>('select owner_id as o from app.deal where id = $1', [q.deal_id]))?.o ?? null, who = await whoDecides(w, owner, action, quoteId), ref: Ref = { type: 'quote', id: quoteId };
    const id = await w.add('approval', { action, input, input_hash: hashOf(action, input), preview: preview as never, why: `${q.number} is signed. ${q.contract_id ? 'The contract changes with it.' : 'This is the contract that follows from it.'}`, evidence: [{ record: ref, words: `Signed offer ${q.number}, version ${q.version_no}` }, ...differs.map((words) => ({ words }))] as never, needs_admin: !who, asked_by: NOBODY, approver_id: who, record_versions: await versionsOf(tx, [ref]) });
    w.tell({ type: 'approval', id }, 'approval.asked');
  });
}
/** The yes to such a contract. It runs with the rights of the person who said yes. */
async function makeAgreed(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  const a = e.record?.type === 'approval' ? (await tx.query<{ id: string; status: string; action: string; input: { quoteId: string }; decided_by: string; asked_by: string }>('select id, status, action, input, decided_by, asked_by from app.approval where id = $1 for update', [e.record.id])).rows[0] : undefined;
  if (!a || a.status !== 'approved' || a.asked_by !== NOBODY || !['contract.create', 'contract.amend'].includes(a.action)) return;
  const actor = system(a.id, 'job', a.decided_by), tenantId = await here(tx);
  try { await rt.act(a.action, { tenantId, actor, input: a.input, retryKey: `contract-after-yes-${a.id}` }, tx); await tx.query(`update app.approval set status = 'used' where id = $1`, [a.id]); }
  catch (x) {
    if (!(x instanceof Refused)) throw x;
    await rt.act('task.create', { tenantId, actor, input: { subject: `The contract could not be made: ${x.message}`.slice(0, 1000), ownerId: a.decided_by, records: [{ type: 'quote', id: a.input.quoteId }] }, retryKey: `contract-task-${a.id}` }, tx);
  }
}
/** Problems on the way to a signature that somebody has to know about: the address was wrong, or a dead offer was signed after all. */
async function tellOwner(tx: Tx, e: Event, rt: Runtime): Promise<void> {
  if (e.record?.type !== 'quote') return;
  const q = (await tx.query<{ number: string; owner_id: string | null; deal_id: string; problem: string | null; signer: string | null }>(`select q.number, d.owner_id, q.deal_id, (select s.problem from app.signature s where s.quote_id = q.id order by s.id desc limit 1) as problem, (select s.signer_name from app.signature s where s.quote_id = q.id order by s.id desc limit 1) as signer from app.quote q join app.deal d on d.id = q.deal_id where q.id = $1`, [e.record.id])).rows[0];
  if (!q) return;
  const subject = e.topic === 'quote.signed_too_late' ? `${q.signer ?? 'The other side'} signed ${q.number} although it doesn't count any more. Tell them, and send a new offer` : `${q.number} didn't reach the signature service: ${q.problem ?? 'no reason given'}`;
  await rt.act('task.create', { tenantId: await here(tx), actor: system(e.id, 'job', q.owner_id ?? undefined), input: { subject: subject.slice(0, 1000), ...(q.owner_id ? { ownerId: q.owner_id } : {}), records: [{ type: 'deal', id: q.deal_id }] }, retryKey: `quote-told-${e.id}` }, tx);
}

export const quotes: Module = {
  id: 'quotes', topics: ['quote.approved', 'quote.in_approval', 'quote.looked_at', 'quote.seen', 'quote.refused', 'quote.given_back', 'quote.signed_too_late', 'quote.not_taken', 'quote.ended'],
  panels,
  guards: [
    { name: 'quotes: discounts and margins ask for approvals', module: 'quotes', on: ['approval.policies'], async check(w, refs) { const q = refs.find((r) => r.type === 'quote'); return q ? askedPolicies(w.tx, q.id) : undefined; } },
    { name: 'quotes: an approval that began or was taken back', module: 'quotes', on: ['approval.began', 'approval.withdrawn'], async check(w, refs) {
      for (const r of refs.filter((x) => x.type === 'quote')) { const q = await w.look('quote', r.id), running = (await w.rows(`select 1 from app.approval_request where record_id = $1 and status = 'running'`, [r.id])).length > 0; if (q && running && q.status === 'draft') await w.set('quote', r.id, { status: 'in approval' }); if (q && !running && q.status === 'in approval') await w.set('quote', r.id, { status: 'draft' }); }
    } },
  ],
  actions: [saveRule, createQuote, updateQuote, submitQuote, sendQuote, withdrawQuote, takeSignature, createContract, amendContract, stopContract, prepareRenewal, openRenewal],
  questions: [checkQuote, explainRevenue],
  listeners: [
    { name: 'quotes: a yes or a no to a quote', module: 'quotes', on: ['approval.decided'], within: 5, run: decided },
    { name: 'quotes: an edit asks again', module: 'quotes', on: ['approval.asked'], within: 5, async run(tx, e, rt) {
      const r = await quoteOf(tx, e); if (r?.status !== 'running') return;
      const q = (await tx.query<{ status: string }>('select status from app.quote where id = $1', [r.id])).rows[0];
      if (q && ['draft', 'approved'].includes(q.status)) await byItself(tx, rt, e.run, async (w) => { await w.set('quote', r.id, { status: 'in approval' }); });
    } },
    { name: 'quotes: prices changed under a draft', module: 'quotes', on: ['catalog.changed'], within: 60, async run(tx) {
      for (const q of (await tx.query<{ id: string; version_no: number; prices_changed: boolean }>(`select q.id, q.version_no, q.prices_changed from app.quote q join app.quote_version v on v.quote_id = q.id and v.version_no = q.version_no where q.status in ('draft', 'in approval', 'approved') and v.closed_at is null and q.deleted_at is null order by q.changed_at desc limit 1000`)).rows) {
        const now = (await changedPrices(tx, q.id, q.version_no)).length > 0; if (now !== q.prices_changed) await tx.query('update app.quote set prices_changed = $2 where id = $1', [q.id, now]);
      }
    } },
    { name: 'quotes: a signed offer becomes a contract', module: 'quotes', on: ['quote.signed'], within: 60, run: prepareContract },
    { name: 'quotes: make the contract after the yes', module: 'quotes', on: ['approval.decided'], within: 60, run: makeAgreed },
    { name: 'quotes: tell the owner what went wrong', module: 'quotes', on: ['quote.not_taken', 'quote.signed_too_late'], within: 60, run: tellOwner },
    { name: 'quotes: forget somebody at the signature service', module: 'quotes', on: ['person.forgotten'], within: 3600, async run(tx, e) {
      if (!e.record) return;
      const emails = (await tx.query<{ email: string }>(`select lower(email) as email from app.contact where id = $1 and email is not null union select lower(email) from app.lead where id = $1 and email is not null`, [e.record.id])).rows.map((r) => r.email); if (!emails.length) return;
      const ids = (await tx.query<{ id: string }>(`select id from app.signature where signer_email = any ($1) and status <> 'signed'`, [emails])).rows.map((r) => r.id); if (!ids.length) return;
      await queue(tx, 'signature.forget', { ids });
      await tx.query(`update app.signature set signer_name = 'a deleted person', signer_email = 'deleted@invalid', status = case when status in ('waiting', 'sent', 'seen') then 'stopped' else status end where id = any ($1::uuid[])`, [ids]);
    } },
    { name: 'quotes: bring home signed files', module: 'quotes', on: ['tenant.closing'], within: 3600, async run(tx) { await queue(tx, 'signature.fetch_all', {}); } },
  ],
  jobs: [handOver, stopSigning, readSignature, forgetSigner, fetchAll],
  duties: [
    { name: 'quotes: look at open signatures', module: 'quotes', every: 1800, run: (tx) => lookAgain(tx) },
    { name: 'quotes: offers that ran out', module: 'quotes', every: 3600, run: (tx, rt) => byItself(tx, rt, 'duty', async (w) => {
      for (const q of await w.rows<{ id: string }>(`select id from app.quote where status = 'sent' and valid_until < $1::date and deleted_at is null order by valid_until limit 200`, [await w.today()])) { await stopAll(w, q.id, 'The offer ran out'); await w.set('quote', q.id, { status: 'ended', why: 'It ran out' }); w.tell({ type: 'quote', id: q.id }, 'quote.ended'); }
    }) },
    { name: 'quotes: contracts that end', module: 'quotes', every: 3600, run: (tx, rt) => byItself(tx, rt, 'duty', async (w) => {
      for (const c of await w.rows<{ id: string }>(`select id from app.contract where status = 'active' and to_day < $1::date and deleted_at is null order by to_day limit 200`, [await w.today()])) { const is = await afterEnd(w, c.id); if (is) w.tell({ type: 'contract', id: c.id }, is === 'goes on' ? 'contract.changed' : 'contract.ended'); }
    }) },
    { name: 'quotes: renewals ahead of the end', module: 'quotes', every: 3600, async run(tx, rt) {
      const tenantId = await here(tx);
      for (const r of (await tx.query<{ id: string; renews: string; ready: boolean }>(`select c.id, c.renews, r.prepared_at is not null as ready from app.renewal r join app.contract c on c.id = r.contract_id where r.status = 'watching' and c.status = 'active' and c.deleted_at is null and r.ask_on <= current_date and (c.renews = 'by order' or r.prepared_at is null) order by r.ask_on limit 100`)).rows)
        await rt.act(r.renews === 'by order' ? 'renewal.open_deal' : 'renewal.prepare', { tenantId, actor: system(), input: { contractId: r.id }, retryKey: `renewal-${r.id}-${new Date().toISOString().slice(0, 10)}` }, tx);
    } },
  ],
};
