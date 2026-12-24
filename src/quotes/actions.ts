// Quotes from the first draft to the signature. SPEC.md 6.6.
import { z } from 'zod';
import { broken, notFound, parse, wrong, type Tx } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import { queue } from '../core/jobs.ts';
import { readBack } from '../core/kinds.ts';
import { sound } from '../core/where.ts';
import { Work } from '../core/work.ts';
import { hiderFor } from '../access/reach.ts';
import { begin, close, agreed } from '../approvals/flow.ts';
import { workOut } from '../catalog/prices.ts';
import { units } from '../catalog/price.ts';
import { defOf, fieldsOf } from '../objects/fields.ts';
import { changeRecord, createRecord } from '../objects/save.ts';
import { isClosed } from '../sales/deals.ts';
import { mustBeReady, problemsOf, yesFor } from './check.ts';
import { nextNumber } from './numbers.ts';
import { asGiven, hashOfVersion, headOf, LineIn, linesFrom, linesOf, offerOf, plain, savedOffer, versionOf, writeVersion, type Terms } from './offer.ts';
import { canSign, mustBeOpen, stopAll } from './signatures.ts';

const VALID_DAYS = 30;
const inDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const saveRule = action('discount_rule.save', {
  description: 'Sets how much discount a quote may give and how low its margin may be before somebody has to agree. when says which quotes it counts for, such as {"field": "net_total", "is": ">", "value": 50000}. highestDiscount 0.15 means 15%. With policyId a quote above the limit goes through that approval policy. Without it such a quote can\'t go out at all.',
  touches: () => [],
  async run(w, i) {
    if (i.highestDiscount < 0 || i.highestDiscount > 1) throw wrong('highestDiscount', 'lies between 0 and 1, so 15% is 0.15');
    if (i.lowestMargin !== undefined && (i.lowestMargin < -1 || i.lowestMargin > 1)) throw wrong('lowestMargin', 'lies between -1 and 1, so 40% is 0.4');
    await sound(w.tx, 'quote', i.when);
    if (i.policyId) { const p = await w.look('approval_policy', i.policyId); if (!p || p.object_type !== 'quote') throw wrong('policyId', 'there is no approval policy for quotes with this number'); }
    const values = { name: i.name.trim(), when_true: i.when as never, highest_discount: String(i.highestDiscount), lowest_margin: i.lowestMargin === undefined ? null : String(i.lowestMargin), policy_id: i.policyId ?? null };
    if (i.ruleId) { await w.take('discount_rule', i.ruleId); await w.set('discount_rule', i.ruleId, values); return { type: 'discount_rule', id: i.ruleId }; }
    return { type: 'discount_rule', id: await w.add('discount_rule', values) };
  },
});

/** The products of the deal as lines. A price that was agreed for the deal stays as a discount on the list price. */
async function fromDeal(tx: Tx, dealId: string, priceBookId: string): Promise<LineIn[]> {
  const rows = (await tx.query<{ product_id: string; quantity: string; amount: string; per: LineIn['per'] }>('select product_id, quantity::text, amount::text, per from app.deal_product where deal_id = $1 order by id', [dealId])).rows, out: LineIn[] = [];
  for (const r of rows) {
    const day = '2026-01-01', one = (await workOut(tx, priceBookId, [{ productId: r.product_id, quantity: plain(r.quantity), per: r.per }], { startsOn: day, months: r.per === 'year' ? 12 : 1 }).catch(() => null))?.lines[0], asked = units(plain(r.amount));
    out.push({ productId: r.product_id, quantity: Number(r.quantity), per: r.per, ...(one && one.list > 0n && asked < one.list ? { discount: Number((Number(one.list - asked) / Number(one.list)).toFixed(5)) } : {}) });
  }
  return out;
}
export const createQuote = action('quote.create', {
  shapes: { lines: z.array(LineIn).max(500) },
  description: 'Starts a quote for a deal, as a draft that nobody outside sees. lines are maps such as {"productId": "…", "quantity": 100, "discount": 0.1}; per, fromDay, toDay and words are optional. Without lines it takes the products of the deal. Products that are paid by month or year need months and startsOn. The prices come from the price list and never from you. With contractId the offer changes that running contract: its lines end with the contract, and a line with "less": true takes seats away.',
  async run(w, i) {
    const d = await w.take('deal', i.dealId);
    if (await isClosed(w.tx, d.stage_id)) throw broken('this deal is closed. Move it back to an open stage first');
    if (i.contractId) { const c = await w.look('contract', i.contractId); if (!c || c.account_id !== d.account_id) throw wrong('contractId', 'this contract belongs to another company'); }
    const lines = i.lines ? linesFrom(i.lines) : i.contractId ? [] : await fromDeal(w.tx, i.dealId, i.priceBookId), today = await w.today();
    if (i.months !== undefined && (i.months < 1 || i.months > 120)) throw wrong('months', 'lies between 1 and 120');
    const terms: Terms = { priceBookId: i.priceBookId, months: i.months, startsOn: i.startsOn, contractId: i.contractId }, offer = await offerOf(w.tx, lines, terms);
    const id = await createRecord(w, 'quote', { valid_until: inDays(today, VALID_DAYS) }, { columns: { number: await nextNumber(w, 'quote'), deal_id: i.dealId, account_id: d.account_id, status: 'draft', version_no: 1, contract_id: i.contractId ?? null, ...headOf(offer) } });
    await writeVersion(w, id, 1, offer, terms, true);
    return { type: 'quote', id };
  },
  differences: (i, saved) => [...(saved.deal_id === i.dealId ? [] : ['deal']), ...(i.months !== undefined && saved.months !== i.months ? ['months'] : [])],
});

const Change = z.strictObject({ months: z.int().min(1).max(120).nullable().optional(), startsOn: z.iso.date().nullable().optional(), priceBookId: z.uuid().optional(), termsFileId: z.uuid().nullable().optional() });
const TERMS: Readonly<Record<string, keyof z.output<typeof Change>>> = { months: 'months', startsOn: 'startsOn', starts_on: 'startsOn', priceBookId: 'priceBookId', price_book_id: 'priceBookId', termsFileId: 'termsFileId', terms_file_id: 'termsFileId' };
export const updateQuote = action('quote.update', {
  shapes: { lines: z.array(LineIn).max(500), change: Change },
  description: 'Changes the lines or the terms of a quote. lines is the full new list. change takes months, startsOn, validUntil, priceBookId, termsFileId and your own fields. A quote that was sent never changes: this makes the next version as a new draft, and the old one can\'t be signed any more. Only the approvals that the change affects are asked again. Without lines and change, the draft takes the prices of today.',
  async run(w, i) {
    const q = await w.take('quote', i.quoteId, { version: i.version }), old = await versionOf(w.tx, i.quoteId, q.version_no), given = (i.change ?? {}) as Record<string, unknown>, defs = await fieldsOf(w.tx, 'quote');
    mustBeOpen(q.status);
    const own: Record<string, unknown> = {}, terms: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(given)) { if (TERMS[k]) terms[TERMS[k]] = v; else if (defOf(defs, k)) own[k] = v; else throw wrong(`change.${k}`, 'a quote has no such field'); }
    const t = parse(Change, terms, 'change'), next: Terms = { priceBookId: t.priceBookId ?? old.price_book_id!, months: t.months === undefined ? old.months ?? undefined : t.months ?? undefined, startsOn: t.startsOn === undefined ? old.starts_on ?? undefined : t.startsOn ?? undefined, contractId: q.contract_id ?? undefined, termsFileId: t.termsFileId === undefined ? old.terms_file_id : t.termsFileId };
    if (t.termsFileId && !(await w.look('file', t.termsFileId))) throw wrong('change.termsFileId', 'there is no such file');
    const refresh = !i.lines && !i.change, reprice = Boolean(i.lines) || refresh || t.months !== undefined || t.startsOn !== undefined || t.priceBookId !== undefined, sent = old.closed_at !== null, n = sent ? q.version_no + 1 : q.version_no;
    if (!reprice && !sent) {
      if (t.termsFileId !== undefined) await w.set('quote_version', { quote_id: i.quoteId, version_no: n }, { terms_file_id: t.termsFileId });
      if (Object.keys(own).length) await changeRecord(w, 'quote', i.quoteId, own, { version: i.version }); else await w.touch('quote', i.quoteId, i.version);
      return { type: 'quote', id: i.quoteId };
    }
    // Lines that carried the days of the old term take those of the new one.
    const kept = asGiven(await linesOf(w.tx, i.quoteId, q.version_no)).map((l) => (l.fromDay === old.starts_on || t.months !== undefined || t.startsOn !== undefined ? { ...l, fromDay: undefined, toDay: undefined } : l));
    const offer = !reprice ? await savedOffer(w.tx, i.quoteId, q.version_no) : await offerOf(w.tx, i.lines ? linesFrom(i.lines) : kept.map((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined)) as LineIn), next);
    await writeVersion(w, i.quoteId, n, offer, next, sent);
    if (sent) await stopAll(w, i.quoteId, 'A new version takes its place');
    // A yes that somebody gave stays until the approvals have looked at the change. Without one, the quote is a draft again.
    const asked = await agreed(w.tx, { type: 'quote', id: i.quoteId }), status = !sent && asked && ['in approval', 'approved'].includes(q.status) && ['running', 'approved'].includes(asked.status) ? q.status : 'draft', late = q.valid_until && String(q.valid_until).slice(0, 10) < await w.today() && own.valid_until === undefined && own.validUntil === undefined ? { valid_until: inDays(await w.today(), VALID_DAYS) } : {};
    await changeRecord(w, 'quote', i.quoteId, { ...own, ...late }, { version: i.version, columns: { ...headOf(offer), version_no: n, status, why: null } });
    return { type: 'quote', id: i.quoteId };
  },
  differences: (i, saved) => { const c = (i.change ?? {}) as Record<string, unknown>, m = c.months; return m !== undefined && saved.months !== m ? ['months'] : []; },
});

export const checkQuote = question('quote.check', {
  description: 'Looks at a quote before it goes out: its total, its margin when this person may see it, everything that is wrong with it, and whose yes it needs. isFine means that it can be sent right now. It changes nothing.',
  async answer(tx, i, actor, around) {
    const q = (await tx.query<{ net_total: string; currency: string; margin: string | null }>('select net_total::text, currency::text, margin::text from app.quote where id = $1 and deleted_at is null', [i.quoteId])).rows[0];
    if (!q) throw notFound('quote');
    const w = new Work(tx, actor, around), problems = await problemsOf(tx, i.quoteId), yes = await yesFor(w, i.quoteId), hide = await hiderFor(tx, actor.userId, [{ type: 'quote', id: i.quoteId }, { type: 'product', id: i.quoteId }]);
    const people = [...new Set([...yes.policies.values()].flatMap((p) => p.people))], names = new Map((await tx.query<{ id: string; name: string }>('select id, name from app.app_user where id = any ($1::uuid[])', [people])).rows.map((r) => [r.id, r.name]));
    const see = q.margin !== null && !hide({ type: 'quote', id: i.quoteId }, 'margin') && !hide({ type: 'product', id: i.quoteId }, 'cost');
    return { isFine: !problems.some((p) => p.stops || p.rule === 'price') && yes.all, net: { amount: plain(q.net_total), currency: q.currency.trim() }, ...(see ? { margin: Number(q.margin) } : {}), problems: problems.map((p) => ({ ...(p.line ? { line: p.line } : {}), rule: p.rule, words: p.words })),
      needs: yes.all ? [] : [...yes.policies.values()].map((p) => ({ policy: p.name, from: p.people.map((id) => ({ type: 'app_user', id, name: names.get(id) ?? '' })) })) };
  },
});

export const submitQuote = action('quote.submit_for_approval', {
  description: 'Asks everybody whose yes this quote needs, because of its discount, its margin or its terms. When nobody has to agree, the quote is approved at once. quote.check shows beforehand who will be asked.',
  async run(w, i) {
    const q = await w.take('quote', i.quoteId);
    if (q.status !== 'draft') throw broken(q.status === 'in approval' ? 'this quote waits for its approvals already' : `only a draft goes into approval, and this quote is ${q.status}`);
    const stops = (await problemsOf(w.tx, i.quoteId)).filter((p) => p.stops);
    if (stops.length) throw broken(stops.map((p) => p.words).join('; '), stops.map((p) => ({ field: p.line ? `lines.${p.line - 1}` : p.rule, why: p.words })));
    const ref = { type: 'quote', id: i.quoteId }, a = await agreed(w.tx, ref), id = a?.all ? null : await begin(w, ref, i.note);
    await w.set('quote', i.quoteId, { status: id ? 'in approval' : 'approved' });
    if (!id) w.tell(ref, 'quote.approved'); else { w.tell({ type: 'approval_request', id }); w.tell(ref, 'quote.in_approval'); }
    return ref;
  },
  differences: (_i, saved) => (['in approval', 'approved'].includes(String(saved.status)) ? [] : ['status']),
  async afterUndo(w, list) { const id = list.find((c) => c.record.type === 'quote')?.record.id, r = id && await w.row<{ id: string }>(`select id from app.approval_request where record_id = $1 and status = 'running'`, [id]); if (r) await close(w, r.id, 'withdrawn'); },
});

export const sendQuote = action('quote.send', {
  description: 'Sends a quote to one person for their signature, through the signature service. From then on this version never changes. It works only when every approval is there and all rules hold: quote.check shows that beforehand. An offer that is on its way can\'t come back, but quote.withdraw makes it worthless at once.',
  async run(w, i) {
    canSign(w.around.ports as never);
    const q = await w.take('quote', i.quoteId);
    if (!['draft', 'approved'].includes(q.status)) throw broken(q.status === 'in approval' ? 'this quote still waits for its approvals' : `this quote can't go out: it is ${q.status}`);
    await mustBeReady(w, i.quoteId);
    const v = await versionOf(w.tx, i.quoteId, q.version_no), key = { quote_id: i.quoteId, version_no: q.version_no };
    if (!v.closed_at) await w.set('quote_version', key, { content_hash: await hashOfVersion(w.tx, i.quoteId, q.version_no), closed_at: await w.now() }, { quiet: true });
    const id = await w.add('signature', { ...key, provider: (w.around.ports as { signatures: { name: string } }).signatures.name, status: 'waiting', signer_name: i.signerName.trim(), signer_email: i.signerEmail.toLowerCase() });
    await w.set('quote', i.quoteId, { status: 'sent' });
    if (!w.trying) await queue(w.tx, 'signature.hand_over', { signatureId: id }, { record: { type: 'quote', id: i.quoteId }, forUser: w.by, run: w.around.runId || null });
    return { type: 'quote', id: i.quoteId };
  },
  read: async (tx, ref) => ({ ...(await readBack(tx, ref)), ...(await tx.query<{ signer_name: string; signer_email: string }>('select signer_name, signer_email from app.signature where quote_id = $1 order by id desc limit 1', [ref.id])).rows[0] }),
});

export const withdrawQuote = action('quote.withdraw', {
  description: 'Withdraws a quote. From this second nobody can sign it, not even from an old link, and the signature service is told as well. Say why, so that colleagues understand it later. For better terms use quote.update instead: it makes a new version.',
  async run(w, i) {
    const q = await w.take('quote', i.quoteId);
    mustBeOpen(q.status);
    if (q.status === 'withdrawn') throw broken('this quote was withdrawn already');
    await stopAll(w, i.quoteId, i.why);
    const r = await w.row<{ id: string }>(`select id from app.approval_request where record_type = 'quote' and record_id = $1 and status = 'running'`, [i.quoteId]);
    if (r) await close(w, r.id, 'withdrawn');
    await w.set('quote', i.quoteId, { status: 'withdrawn', why: i.why.trim() });
    return { type: 'quote', id: i.quoteId };
  },
  differences: (_i, saved) => (saved.status === 'withdrawn' ? [] : ['status']),
});

export const takeSignature = action('quote.take_signature', {
  description: 'Saves what the signature service says about one offer: seen, signed or refused. Only the connection to that service calls this, after it has looked there itself. An offer that was withdrawn, replaced or ran out can\'t be signed.',
  touches: () => [],
  async run(w, i) {
    const s = await w.take('signature', i.signatureId), q = await w.take('quote', s.quote_id), ref = { type: 'quote', id: s.quote_id };
    if (s.status === i.status) { w.tell(ref, 'quote.looked_at'); return ref; }
    if (s.status === 'signed' || s.status === 'refused') throw broken(`this signature is over: ${s.status}`);
    if (i.status !== 'signed' && s.status === 'stopped') throw broken('this offer counts no more');
    const late = Boolean((await w.row<{ late: boolean }>('select valid_until < $2::date as late from app.quote where id = $1', [q.id, await w.today()]))?.late);
    if (i.status === 'signed') {
      if (q.status !== 'sent' || q.version_no !== s.version_no || s.status === 'stopped' || late) throw broken(q.status === 'withdrawn' ? 'this offer was withdrawn, so it can\'t be signed' : late ? 'this offer ran out, so it can\'t be signed any more' : 'this version was replaced, so it can\'t be signed');
      await w.set('signature', i.signatureId, { status: 'signed', ended_at: await w.now(), file_id: i.fileId ?? null });
      await w.set('quote', s.quote_id, { status: 'signed' });
      w.tell(ref); return ref;
    }
    await w.set('signature', i.signatureId, { status: i.status, ...(i.status === 'refused' ? { ended_at: await w.now() } : {}) });
    if (i.status === 'refused' && q.status === 'sent' && q.version_no === s.version_no) await w.set('quote', s.quote_id, { status: 'ended', why: `${s.signer_name} said no` });
    w.tell(ref, i.status === 'seen' ? 'quote.seen' : 'quote.refused');
    return ref;
  },
  differences: false,
});
