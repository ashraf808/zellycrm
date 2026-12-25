// Contracts and their recurring revenue. Every change adds rows and never edits an old one, so each day of the past can be worked out again. SPEC.md 6.6.
import { broken, type Tx } from '../core/action.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { months, text, units } from '../catalog/price.ts';
import { mainCurrency, rateOn } from '../sales/money.ts';
import { createRecord } from '../objects/save.ts';
import { nextNumber } from './numbers.ts';
import { lastDay, linesOf, nextDay, plain, runningOn, versionOf } from './offer.ts';

export type Contract = Rows['contract'];
export const contractOf = async (tx: Tx, id: string): Promise<{ id: string; number: string; account_id: string; from_day: string; to_day: string; status: string; currency: string; renews: string; term_months: number; follows_id: string | null; ended_why: string | null; quote_id: string | null }> =>
  (await tx.query<any>('select id, number, account_id, from_day::text, to_day::text, status, currency::text, renews, term_months, follows_id, ended_why, quote_id from app.contract where id = $1', [id])).rows[0]!;
const times = (v: bigint): string => text(v, 4);
/** What one line brings in a month. A line that is paid once, or by use, brings nothing that comes back. */
export function monthly(l: { per: string; from_day: string | null; to_day: string | null; net_total: string; is_less: boolean }): bigint {
  if ((l.per !== 'month' && l.per !== 'year') || !l.from_day || !l.to_day) return 0n;
  const [part, of] = months(l.from_day, nextDay(l.to_day)), a = (2n * units(plain(l.net_total)) * of + part) / (2n * part);
  return l.is_less ? -a : a;
}
/** The sum that comes in each month on one day, from what runs on it. */
export async function aMonthOn(tx: Tx, contractId: string, day: string): Promise<bigint> { return (await runningOn(tx, contractId, day)).reduce((a, r) => a + units(plain(r.a_month)), 0n); }

async function rate(w: Work, currency: string, day: string): Promise<string> {
  const main = await mainCurrency(w.tx), today = await w.today(), r = await rateOn(w.tx, currency.trim(), main.trim(), day < today ? day : today);
  if (!r) throw broken(`there is no exchange rate from ${currency.trim()} to ${main.trim()} yet, so the revenue can't be counted. An admin loads the rates`);
  return r;
}
export async function bookChange(w: Work, contractId: string, day: string, kind: 'new' | 'more' | 'less' | 'lost' | 'price', aMonth: bigint, currency: string): Promise<void> {
  if (aMonth !== 0n) await w.add('revenue_change', { contract_id: contractId, day, kind, a_month: times(aMonth), currency: currency.trim(), rate: await rate(w, currency, day) }, { quiet: true });
}
/** All contracts that follow each other share one line of revenue. Gives back whether that line ended already. */
async function isLost(tx: Tx, contractId: string): Promise<boolean> { return (await tx.query(`select 1 from app.revenue_change where contract_id = $1 and kind = 'lost'`, [contractId])).rows.length > 0; }

interface Piece { product_id: string; per: 'month' | 'year' | 'unit'; quantity: string; price: string; a_month: bigint; from: string; to: string; less: boolean }
/** The lines of a signed offer as rows of a contract. Lines with the days of the offer take the days of the contract. */
async function piecesOf(w: Work, quoteId: string, versionNo: number, fromDay: string, toDay: string): Promise<Piece[]> {
  const v = await versionOf(w.tx, quoteId, versionNo), end = v.starts_on && v.months ? lastDay(v.starts_on, v.months) : null, out: Piece[] = [];
  for (const l of await linesOf(w.tx, quoteId, versionNo)) {
    if (l.per === 'once') continue;
    const from = l.from_day && l.from_day !== v.starts_on ? l.from_day : fromDay, to = l.to_day && l.to_day !== end ? l.to_day : toDay, month = monthly(l), q = units(plain(l.quantity)), size = month < 0n ? -month : month;
    if (from < fromDay || to > toDay) throw broken(`line ${l.n} runs from ${from} to ${to}, and the contract from ${fromDay} to ${toDay}`, [{ field: 'toDay', why: `leaves out line ${l.n}` }]);
    out.push({ product_id: l.product_id, per: l.per, quantity: `${l.is_less ? '-' : ''}${plain(l.quantity)}`, price: l.per === 'unit' ? text(units(plain(l.list_price)) * (100_000n - BigInt(Math.round(Number(l.discount) * 100_000))) / 100_000n, 4) : times((2n * size * (l.per === 'year' ? 12n : 1n) * 10_000n + q) / (2n * q)), a_month: month, from, to, less: l.is_less });
  }
  return out;
}
const addPieces = async (w: Work, contractId: string, quoteId: string | null, list: readonly Piece[], change?: 'new' | 'more' | 'renewed') => {
  for (const p of list) await w.add('subscription', { contract_id: contractId, product_id: p.product_id, quantity: p.quantity, price: p.price, per: p.per, from_day: p.from, to_day: p.to, change: p.less ? 'less' : change ?? 'new', quote_id: quoteId, a_month: times(p.a_month) }, { quiet: true });
};
/** Every step up or down after the first day, for lines that begin later or end earlier. */
async function bookSteps(w: Work, contractId: string, list: readonly Piece[], fromDay: string, toDay: string, currency: string): Promise<void> {
  const steps = new Map<string, bigint>(), put = (day: string, v: bigint) => steps.set(day, (steps.get(day) ?? 0n) + v);
  for (const p of list) { if (p.from > fromDay) put(p.from, p.a_month); if (p.to < toDay) put(nextDay(p.to), -p.a_month); }
  for (const [day, v] of [...steps].sort()) await bookChange(w, contractId, day, v > 0n ? 'more' : 'less', v, currency);
}
/** The part of a change that comes from new prices, and the part that comes from more or fewer pieces. */
export function priceAndVolume(old: readonly { product_id: string; per: string; quantity: string; a_month: string }[], now: readonly { product_id: string; per: string; quantity: string; a_month: string }[]): { price: bigint; volume: bigint } {
  let price = 0n, volume = 0n; const key = (x: { product_id: string; per: string }) => `${x.product_id} ${x.per}`, was = new Map(old.map((x) => [key(x), x])), is = new Map(now.map((x) => [key(x), x]));
  for (const k of new Set([...was.keys(), ...is.keys()])) {
    const a = was.get(k), b = is.get(k), am = a ? units(plain(a.a_month)) : 0n, bm = b ? units(plain(b.a_month)) : 0n;
    if (!a || !b) { volume += bm - am; continue; }
    const aq = units(plain(a.quantity)), bq = units(plain(b.quantity)), both = aq < bq ? aq : bq;
    const p = aq > 0n && bq > 0n ? (bm * both) / bq - (am * both) / aq : 0n;
    price += p; volume += bm - am - p;
  }
  return { price, volume };
}

/** The service that this contract promises, such as "Gold". The module that keeps the promise knows which ones there are. */
async function levelOf(w: Work, level: string | undefined): Promise<string | null | undefined> {
  if (level === undefined) return undefined;
  if (!level.trim()) return null;
  const is = (await w.ask('service.level', { type: 'service_level', id: level.trim() })) as { level?: string };
  return is.level ?? level.trim().slice(0, 200);
}
export async function makeContract(w: Work, i: { quoteId: string; fromDay: string; toDay: string; renews: 'by itself' | 'by order' | 'no'; serviceLevel?: string | undefined }): Promise<string> {
  const q = await w.take('quote', i.quoteId), v = await versionOf(w.tx, i.quoteId, q.version_no);
  if (q.status !== 'signed') throw broken(`a contract needs a signed offer, and this one is ${q.status}`);
  if (q.contract_id) throw broken('this offer changes a running contract. Use contract.amend');
  const other = await w.row<{ number: string }>('select number from app.contract where quote_id = $1 and deleted_at is null', [i.quoteId]);
  if (other) throw broken(`this offer became contract ${other.number} already`);
  if (i.toDay <= i.fromDay) throw broken('the contract has to end after it starts', [{ field: 'toDay', why: 'lies before the first day' }]);
  const lines = await linesOf(w.tx, i.quoteId, q.version_no), runs = lines.some((l) => l.per === 'month' || l.per === 'year');
  if (runs && v.months && lastDay(i.fromDay, v.months) !== i.toDay) throw broken(`the signed offer runs for ${v.months} months, so a contract from ${i.fromDay} ends on ${lastDay(i.fromDay, v.months)}`, [{ field: 'toDay', why: 'differs from what was signed' }]);
  const pieces = await piecesOf(w, i.quoteId, q.version_no, i.fromDay, i.toDay), before = await w.row<{ id: string }>(`select r.contract_id as id from app.renewal r join app.contract c on c.id = r.contract_id where r.deal_id = $1 and r.status = 'open' and c.deleted_at is null`, [q.deal_id]);
  const file = await w.row<{ f: string | null }>(`select file_id as f from app.signature where quote_id = $1 and status = 'signed'`, [i.quoteId]), [part, of] = months(i.fromDay, nextDay(i.toDay)), term = Math.max(1, Math.round(Number(part) / Number(of))), currency = String(v.currency);
  // The next contract keeps the promise of the one before, unless it names another.
  const level = i.serviceLevel === undefined ? (before ? (await w.look('contract', before.id))?.service_level ?? null : null) : await levelOf(w, i.serviceLevel);
  const id = await createRecord(w, 'contract', { renews: i.renews }, { columns: { service_level: level, number: await nextNumber(w, 'contract'), account_id: q.account_id, quote_id: i.quoteId, status: 'active', from_day: i.fromDay, to_day: i.toDay, currency, term_months: term, file_id: file?.f ?? null, ...(before ? { follows_id: before.id } : {}) } });
  await addPieces(w, id, i.quoteId, pieces);
  const first = pieces.filter((p) => p.from === i.fromDay);
  if (before && !(await isLost(w.tx, before.id))) {
    const old = await contractOf(w.tx, before.id), until = i.fromDay <= old.to_day ? nextDay(i.fromDay, -1) : old.to_day, was = await runningOn(w.tx, old.id, until);
    if (until !== old.to_day) {
      if (until <= old.from_day) throw broken(`the old contract ${old.number} starts on ${old.from_day}, so the new one can't start on ${i.fromDay}`, [{ field: 'fromDay', why: 'lies before the contract that it follows' }]);
      for (const r of await w.rows<{ id: string }>('select id from app.revenue_change where contract_id = $1 and day > $2::date', [old.id, until])) await w.remove('revenue_change', r.id, { quiet: true });
      await w.set('contract', old.id, { to_day: until });
    }
    const { price, volume } = priceAndVolume(was, group(first));
    await bookChange(w, id, i.fromDay, 'price', price, currency); await bookChange(w, id, i.fromDay, volume > 0n ? 'more' : 'less', volume, currency);
  } else await bookChange(w, id, i.fromDay, 'new', first.reduce((a, p) => a + p.a_month, 0n), currency);
  if (before) await w.set('renewal', before.id, { status: 'renewed' });
  await bookSteps(w, id, pieces, i.fromDay, i.toDay, currency);
  if (i.renews !== 'no') await w.add('renewal', { contract_id: id, ask_on: nextDay(i.toDay, -(await w.look('contract', id))!.days_asked) }, { quiet: true });
  return id;
}
const group = (list: readonly Piece[]) => { const m = new Map<string, { product_id: string; per: string; quantity: string; a_month: string }>(); for (const p of list) { const k = `${p.product_id} ${p.per}`, x = m.get(k); m.set(k, { product_id: p.product_id, per: p.per, quantity: text(units(x?.quantity ?? '0') + units(p.quantity), 4), a_month: text(units(x?.a_month ?? '0') + p.a_month, 4) }); } return [...m.values()]; };

export async function amend(w: Work, i: { contractId: string; quoteId: string; fromDay: string; serviceLevel?: string | undefined }): Promise<void> {
  const c = await w.take('contract', i.contractId), days = await contractOf(w.tx, i.contractId), q = await w.take('quote', i.quoteId);
  if (c.status !== 'active') throw broken(`only a running contract can be changed, and this one is ${c.status}`);
  if (q.status !== 'signed') throw broken(`a change needs a signed offer, and this one is ${q.status}`);
  if (q.account_id !== c.account_id) throw broken('this offer belongs to another company');
  if (q.contract_id && q.contract_id !== i.contractId) throw broken('this offer changes another contract');
  if (await w.row('select 1 from app.subscription where quote_id = $1', [i.quoteId])) throw broken('this offer was put into a contract already');
  const v = await versionOf(w.tx, i.quoteId, q.version_no), lines = (await linesOf(w.tx, i.quoteId, q.version_no)).filter((l) => l.per !== 'once');
  if (String(v.currency).trim() !== String(c.currency).trim()) throw broken(`the contract runs in ${c.currency}, and the offer is in ${v.currency}`);
  if (!lines.length) throw broken('this offer has nothing that runs, so there is nothing to add to the contract');
  for (const l of lines) {
    if (l.to_day && l.to_day !== days.to_day) throw broken(`an addition ends with its contract on ${days.to_day}, and line ${l.n} ends on ${l.to_day}`, [{ field: 'quoteId', why: `line ${l.n} ends on another day` }]);
    if (l.from_day && l.from_day !== i.fromDay && l.from_day === v.starts_on) throw broken(`the signed offer starts on ${l.from_day}, and its price counts from that day`, [{ field: 'fromDay', why: 'differs from what was signed' }]);
  }
  if (i.fromDay < days.from_day || i.fromDay > days.to_day) throw broken(`the change has to start while the contract runs, from ${days.from_day} to ${days.to_day}`, [{ field: 'fromDay', why: 'lies outside the contract' }]);
  const pieces = await piecesOf(w, i.quoteId, q.version_no, i.fromDay, days.to_day);
  await addPieces(w, i.contractId, i.quoteId, pieces, 'more');
  const up = pieces.filter((p) => p.from === i.fromDay && !p.less).reduce((a, p) => a + p.a_month, 0n), down = pieces.filter((p) => p.from === i.fromDay && p.less).reduce((a, p) => a + p.a_month, 0n);
  await bookChange(w, i.contractId, i.fromDay, 'more', up, days.currency); await bookChange(w, i.contractId, i.fromDay, 'less', down, days.currency);
  await bookSteps(w, i.contractId, pieces, i.fromDay, days.to_day, days.currency);
  if (!q.contract_id) await w.set('quote', i.quoteId, { contract_id: i.contractId });
  const level = await levelOf(w, i.serviceLevel);
  if (level !== undefined && level !== c.service_level) await w.set('contract', i.contractId, { service_level: level }); else await w.touch('contract', i.contractId);
}

export async function endContract(w: Work, i: { contractId: string; lastDay: string; why: string }): Promise<void> {
  const c = await w.take('contract', i.contractId), days = await contractOf(w.tx, i.contractId), today = await w.today();
  if (c.status !== 'active') throw broken(`this contract is over already: ${c.status}`);
  if (i.lastDay <= days.from_day || i.lastDay > days.to_day) throw broken(`the last day has to lie after ${days.from_day} and not after ${days.to_day}`, [{ field: 'lastDay', why: 'lies outside the contract' }]);
  for (const r of await w.rows<{ id: string }>('select id from app.revenue_change where contract_id = $1 and day > $2::date', [i.contractId, i.lastDay])) await w.remove('revenue_change', r.id, { quiet: true });
  await bookChange(w, i.contractId, nextDay(i.lastDay), 'lost', -(await aMonthOn(w.tx, i.contractId, i.lastDay)), days.currency);
  await w.set('contract', i.contractId, { to_day: i.lastDay, renews: 'no', ended_why: i.why.trim(), ...(i.lastDay < today ? { status: 'stopped' } : {}) });
  if (await w.look('renewal', i.contractId)) await w.set('renewal', i.contractId, { status: 'lost' });
}

/** The end of a contract whose last day is over: it goes on by itself, another one follows it, or its revenue is lost. */
export async function afterEnd(w: Work, id: string): Promise<'goes on' | 'ended' | 'stopped' | null> {
  const row = await w.take('contract', id), c = await contractOf(w.tx, id), today = await w.today();
  if (row.status !== 'active' || c.to_day >= today) return null;
  const next = await w.row(`select 1 from app.contract where follows_id = $1 and deleted_at is null`, [id]);
  if (!next && c.renews === 'by itself' && !c.ended_why) {
    const from = nextDay(c.to_day), to = lastDay(from, c.term_months), runs = (await runningOn(w.tx, id, c.to_day)).filter((r) => Number(r.quantity) > 0);
    await w.set('contract', id, { to_day: to });
    await addPieces(w, id, null, runs.map((r) => ({ product_id: r.product_id, per: r.per, quantity: plain(r.quantity), price: plain(r.price), a_month: units(plain(r.a_month)), from, to, less: false })), 'renewed');
    const ask = nextDay(to, -row.days_asked); if (await w.look('renewal', id)) await w.set('renewal', id, { ask_on: ask, status: 'watching', deal_id: null }); else await w.add('renewal', { contract_id: id, ask_on: ask });
    return 'goes on';
  }
  if (!next && !(await isLost(w.tx, id))) await bookChange(w, id, nextDay(c.to_day), 'lost', -(await aMonthOn(w.tx, id, c.to_day)), c.currency);
  const status = c.ended_why ? 'stopped' : 'ended';
  await w.set('contract', id, { status });
  const r = await w.look('renewal', id); if (r && !next && r.status !== 'renewed') await w.set('renewal', id, { status: 'lost' });
  return status;
}
