// What the screens show next to a quote, a contract, a deal and a company.
import type { Panel } from '../core/runtime.ts';
import { titles } from '../core/kinds.ts';
import { clause } from '../access/rules.ts';
import { hiderFor, viewerFor } from '../access/reach.ts';
import { text } from '../catalog/price.ts';
import { aMonthOn } from './contracts.ts';
import { linesOf, plain, runningOn, versionOf } from './offer.ts';

const money = (amount: string, currency: unknown) => ({ amount: plain(amount), currency: String(currency).trim() });
export const panels: Panel[] = [
  { name: 'offer', module: 'quotes', on: ['quote'], async read(tx, ref, userId) {
    const q = (await tx.query<{ version_no: number }>('select version_no from app.quote where id = $1', [ref.id])).rows[0]; if (!q) return undefined;
    const v = await versionOf(tx, ref.id, q.version_no), lines = await linesOf(tx, ref.id, q.version_no), hide = await hiderFor(tx, userId, [{ type: 'product', id: ref.id }]), see = !hide({ type: 'product', id: ref.id }, 'cost');
    const versions = (await tx.query<{ version_no: number; net_total: string; closed_at: string | null; made_at: string; currency: string; pdf_file_id: string | null }>('select version_no, net_total::text, closed_at, made_at, currency::text, pdf_file_id from app.quote_version where quote_id = $1 order by version_no desc', [ref.id])).rows;
    const signatures = (await tx.query<{ id: string; version_no: number; status: string; signer_name: string; signer_email: string; sent_at: string; ended_at: string | null; file_id: string | null; problem: string | null }>('select id, version_no, status, signer_name, signer_email, sent_at, ended_at, file_id, problem from app.signature where quote_id = $1 order by id desc', [ref.id])).rows;
    return { versionNo: q.version_no, isClosed: v.closed_at !== null, months: v.months, startsOn: v.starts_on, priceBookId: v.price_book_id, termsFileId: v.terms_file_id, pdfFileId: v.pdf_file_id, list: money(String(v.list_total), v.currency), discount: money(String(v.discount_total), v.currency), net: money(String(v.net_total), v.currency), ...(see && v.cost_total !== null ? { cost: money(String(v.cost_total), v.currency) } : {}),
      lines: lines.map((l) => ({ n: l.n, product: { type: 'product', id: l.product_id, name: l.name }, words: l.words, quantity: Number(l.quantity), unit: l.unit, price: money(l.list_price, v.currency), per: l.per, discount: Number(l.discount), fromDay: l.from_day, toDay: l.to_day, net: money(l.net_total, v.currency), ...(l.is_less ? { less: true } : {}) })),
      versions: versions.map((x) => ({ versionNo: x.version_no, net: money(x.net_total, x.currency), sentAt: x.closed_at, madeAt: x.made_at, pdfFileId: x.pdf_file_id })),
      signatures: signatures.map((s) => ({ id: s.id, versionNo: s.version_no, status: s.status, signer: { name: s.signer_name, email: s.signer_email }, sentAt: s.sent_at, endedAt: s.ended_at, fileId: s.file_id, problem: s.problem })) };
  } },
  { name: 'quotes', module: 'quotes', on: ['deal', 'account'], async read(tx, ref, userId) {
    const v = await viewerFor(tx, userId, 'record.find'), params: unknown[] = [ref.id], may = clause('quote', v, 'read', (x) => `$${params.push(x)}`);
    const rows = (await tx.query<{ id: string; number: string; status: string; version_no: number; net_total: string | null; currency: string | null; valid_until: string | null }>(`select r.id, r.number, r.status, r.version_no, r.net_total::text, r.currency::text, r.valid_until::text from app.quote r where r.${ref.type === 'deal' ? 'deal_id' : 'account_id'} = $1 and r.deleted_at is null and ${may} order by r.id desc limit 50`, params)).rows;
    return rows.length ? rows.map((r) => ({ quote: { type: 'quote', id: r.id, name: r.number }, status: r.status, versionNo: r.version_no, net: r.net_total ? money(r.net_total, r.currency) : null, validUntil: r.valid_until })) : undefined;
  } },
  { name: 'contracts', module: 'quotes', on: ['account'], async read(tx, ref, userId) {
    const v = await viewerFor(tx, userId, 'record.find'), params: unknown[] = [ref.id], may = clause('contract', v, 'read', (x) => `$${params.push(x)}`), today = new Date().toISOString().slice(0, 10);
    const rows = (await tx.query<{ id: string; number: string; status: string; from_day: string; to_day: string; currency: string; renews: string }>(`select r.id, r.number, r.status, r.from_day::text, r.to_day::text, r.currency::text, r.renews from app.contract r where r.account_id = $1 and r.deleted_at is null and ${may} order by r.from_day desc, r.id desc limit 50`, params)).rows;
    if (!rows.length) return undefined;
    const out: Record<string, unknown>[] = []; for (const r of rows) out.push({ contract: { type: 'contract', id: r.id, name: r.number }, status: r.status, fromDay: r.from_day, toDay: r.to_day, renews: r.renews, aMonth: money(text(await aMonthOn(tx, r.id, today < r.from_day ? r.from_day : today), 4), r.currency) });
    return out;
  } },
  { name: 'contract', module: 'quotes', on: ['contract'], async read(tx, ref) {
    const c = (await tx.query<{ currency: string; from_day: string; to_day: string; status: string }>('select currency::text, from_day::text, to_day::text, status from app.contract where id = $1', [ref.id])).rows[0]; if (!c) return undefined;
    const today = new Date().toISOString().slice(0, 10), day = today < c.from_day ? c.from_day : today > c.to_day ? c.to_day : today, runs = await runningOn(tx, ref.id, day);
    const rows = (await tx.query<{ product_id: string; name: string; quantity: string; price: string; per: string; from_day: string; to_day: string; change: string; quote_id: string | null; number: string | null }>('select s.product_id, p.name, s.quantity::text, s.price::text, s.per, s.from_day::text, s.to_day::text, s.change, s.quote_id, q.number from app.subscription s join app.product p on p.id = s.product_id left join app.quote q on q.id = s.quote_id where s.contract_id = $1 order by s.from_day, s.id', [ref.id])).rows;
    const n = (await tx.query<{ ask_on: string; risk: string | null; reasons: unknown; plan: string | null; status: string; deal_id: string | null }>('select ask_on::text, risk::text, reasons, plan, status, deal_id from app.renewal where contract_id = $1', [ref.id])).rows[0], names = n?.deal_id ? await titles(tx, [{ type: 'deal', id: n.deal_id }]) : new Map<string, string>();
    return { onDay: day, aMonth: money(text(await aMonthOn(tx, ref.id, day), 4), c.currency), runs: runs.map((r) => ({ product: { type: 'product', id: r.product_id, name: r.name }, quantity: Number(r.quantity), price: money(r.price, c.currency), per: r.per, aMonth: money(r.a_month, c.currency) })),
      changes: rows.map((r) => ({ product: { type: 'product', id: r.product_id, name: r.name }, quantity: Number(r.quantity), price: money(r.price, c.currency), per: r.per, fromDay: r.from_day, toDay: r.to_day, change: r.change, ...(r.quote_id ? { quote: { type: 'quote', id: r.quote_id, name: r.number } } : {}) })),
      ...(n ? { renewal: { askOn: n.ask_on, risk: n.risk === null ? null : Number(n.risk), reasons: n.reasons, plan: n.plan, status: n.status, ...(n.deal_id ? { deal: { type: 'deal', id: n.deal_id, name: names.get(`deal ${n.deal_id}`) ?? '' } } : {}) } } : {}) };
  } },
];
