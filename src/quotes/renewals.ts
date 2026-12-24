// Renewals: how sure they are, what to do about it, and the deal that is opened ahead of the end. SPEC.md 6.6.
import { broken, type Tx } from '../core/action.ts';
import type { Work } from '../core/work.ts';
import { text } from '../catalog/price.ts';
import { createRecord } from '../objects/save.ts';
import { aMonthOn, contractOf } from './contracts.ts';
import { nextDay, runningOn } from './offer.ts';

export interface Reason { words: string; points: number }
/** The signs that we can see, and what each of them counts. These are first values: they get better once real renewals are known. */
export async function reasonsFor(w: Work, contractId: string): Promise<{ risk: number; reasons: Reason[] }> {
  const c = await contractOf(w.tx, contractId), today = await w.today(), reasons: Reason[] = [], put = (points: number, words: string) => reasons.push({ points, words });
  const last = (await w.row<{ days: number | null }>(`select extract(day from now() - max(a.happened_at))::int as days from app.activity a join app.activity_link l on l.activity_id = a.id where a.happened_at <= now() and a.kind in ('email', 'call', 'meeting', 'message')
    and ((l.record_type = 'account' and l.record_id = $1) or (l.record_type = 'contact' and l.record_id in (select x.contact_id from app.account_contact x where x.account_id = $1)) or (l.record_type = 'deal' and l.record_id in (select d.id from app.deal d where d.account_id = $1)))`, [c.account_id]))?.days;
  if (last === null || last === undefined) put(0.2, 'There is no contact with this company on record'); else if (last > 60) put(0.25, `Nobody has talked with them for ${last} days`);
  const less = await w.row<{ n: number }>(`select count(*)::int as n from app.subscription where contract_id = $1 and change = 'less'`, [contractId]), more = await w.row<{ n: number }>(`select count(*)::int as n from app.subscription where contract_id = $1 and change = 'more'`, [contractId]);
  if (less!.n) put(0.2, 'They made the contract smaller during its term'); if (more!.n) put(-0.1, 'They added to the contract during its term');
  const notice = nextDay(c.to_day, -(await w.look('contract', contractId))!.notice_days); if (notice >= today && notice <= nextDay(today, 30)) put(0.1, `They can give notice until ${notice}`);
  // Modules above this one know more, such as open cases.
  const extra = (await w.ask('renewal.reasons', { type: 'contract', id: contractId })) as Record<string, Reason[] | undefined>;
  for (const list of Object.values(extra)) for (const r of list ?? []) put(r.points, r.words);
  return { risk: Math.min(1, Math.max(0, 0.1 + reasons.reduce((a, r) => a + r.points, 0))), reasons };
}
/** The plan in plain words, with days that follow from the contract. */
export async function planFor(w: Work, contractId: string, reasons: readonly Reason[]): Promise<string> {
  const c = await contractOf(w.tx, contractId), row = (await w.look('contract', contractId))!, today = await w.today(), later = (d: string) => (d < today ? today : d), notice = nextDay(c.to_day, -row.notice_days), steps: string[] = [];
  const main = await w.row<{ name: string }>(`select p.name from app.account_contact x join app.contact p on p.id = x.contact_id where x.account_id = $1 and p.deleted_at is null order by (select max(a.happened_at) from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'contact' and l.record_id = p.id) desc nulls last, p.name limit 1`, [c.account_id]);
  steps.push(`Until ${later(nextDay(c.to_day, -110))}: ask ${main ? main.name : 'the person who signed'} what worked and what didn't`);
  for (const r of reasons.filter((x) => x.points > 0)) steps.push(`Look into this first: ${r.words}`);
  steps.push(`Until ${later(nextDay(notice, -14))}: send the offer for the next ${c.term_months} months`, `${notice}: last day to give notice`, `${c.to_day}: the contract ends`);
  return steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
}
export async function prepare(w: Work, contractId: string): Promise<void> {
  const c = await w.take('contract', contractId);
  if (c.status !== 'active') throw broken(`this contract is over: ${c.status}`);
  const { risk, reasons } = await reasonsFor(w, contractId), values = { risk: risk.toFixed(4), reasons: reasons as never, plan: await planFor(w, contractId, reasons), prepared_at: await w.now() }, days = await contractOf(w.tx, contractId);
  if (await w.look('renewal', contractId)) await w.set('renewal', contractId, values); else await w.add('renewal', { contract_id: contractId, ask_on: nextDay(days.to_day, -c.days_asked), ...values });
}
/** Opens the deal for the next term: the same products at the same prices, for the person who looks after the company. */
export async function openDeal(w: Work, contractId: string): Promise<string> {
  const row = await w.take('contract', contractId), c = await contractOf(w.tx, contractId);
  if (row.status !== 'active') throw broken(`this contract is over: ${row.status}`);
  const r = await w.look('renewal', contractId);
  if (r?.deal_id) { const d = await w.look('deal', r.deal_id); if (d) throw broken(`the renewal deal is open already: ${d.name}`); }
  if (r?.status === 'renewed') throw broken('this contract was renewed already');
  const a = (await w.look('account', c.account_id))!, stage = await w.row<{ id: string }>(`select s.id from app.stage s join app.pipeline p on p.id = s.pipeline_id where s.kind = 'open' and s.retired_at is null order by p.name = 'Sales' desc, p.id, s.position limit 1`);
  if (!stage) throw broken('there is no pipeline with an open stage');
  const owner = await w.row<{ id: string }>(`select u.id from app.app_user u where u.status = 'active' and u.id in ($1::uuid, (select d.owner_id from app.quote q join app.deal d on d.id = q.deal_id where q.id = $2)) order by u.id = $1::uuid desc limit 1`, [a.owner_id, c.quote_id]);
  const runs = (await runningOn(w.tx, contractId, c.to_day)).filter((x) => Number(x.quantity) > 0), value = (await aMonthOn(w.tx, contractId, c.to_day)) * BigInt(c.term_months), needs = `Renewal ${a.name} ${nextDay(c.to_day).slice(0, 4)}`;
  const id = await createRecord(w, 'deal', { name: needs.slice(0, 200), account_id: c.account_id, ...(value > 0n ? { amount: { amount: text(value, 2), currency: c.currency.trim() } } : {}), close_date: c.to_day, ...(owner ? { owner_id: owner.id } : {}), next_step: 'Ask how they are doing with it, before the offer goes out' }, { columns: { stage_id: stage.id } });
  await w.add('deal_stage_history', { deal_id: id, to_stage_id: stage.id, by_user: w.by });
  for (const x of runs) await w.add('deal_product', { deal_id: id, product_id: x.product_id, quantity: x.quantity, amount: x.per === 'month' ? x.a_month : x.per === 'year' ? (Number(x.a_month) * 12).toFixed(4) : x.price, per: x.per });
  if (!r?.prepared_at) await prepare(w, contractId);
  if (r) await w.set('renewal', contractId, { deal_id: id, status: 'open' }); else await w.set('renewal', contractId, { deal_id: id, status: 'open' });
  return id;
}
export type { Tx };
