// Contracts, their changes, their end, renewals and recurring revenue. SPEC.md 6.6.
import { wrong } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import { clause } from '../access/rules.ts';
import { viewerFor } from '../access/reach.ts';
import { digitsOf } from '../catalog/prices.ts';
import { mainCurrency } from '../sales/money.ts';
import { amend, endContract, makeContract } from './contracts.ts';
import { openDeal, prepare } from './renewals.ts';

export const createContract = action('contract.create', {
  description: 'Makes a contract from a signed quote: its lines become what runs, and its recurring revenue counts from the first day. fromDay and toDay are the first and the last day. The term has to be as long as the signed one. A contract for a renewal deal follows the old one, so nothing counts twice. serviceLevel names the answer times that it promises, such as Gold: without it the ones of the contract before count, or the usual ones.',
  async run(w, i) { return { type: 'contract', id: await makeContract(w, i) }; },
  touches: (i) => [{ type: 'quote', id: i.quoteId, need: 'read' }],
});
export const amendContract = action('contract.amend', {
  description: 'Puts a signed offer into a running contract: more seats, another product, or fewer seats. fromDay is the first day of the change. An addition ends on the same day as the contract and costs only the time that is left. Earlier days stay as they were. serviceLevel changes the answer times that it promises.',
  touches: (i) => [{ type: 'contract', id: i.contractId, need: 'write' }, { type: 'quote', id: i.quoteId, need: 'read' }],
  async run(w, i) { await amend(w, i); return { type: 'contract', id: i.contractId }; },
  differences: false,
});
export const stopContract = action('contract.end', {
  description: 'Ends a contract on a certain day, for example after a notice. lastDay is the last day that still counts. From the next day on its revenue counts as lost. Say why: the reasons of lost contracts show what to do better.',
  touches: (i) => [{ type: 'contract', id: i.contractId, need: 'write' }],
  async run(w, i) { await endContract(w, i); return { type: 'contract', id: i.contractId }; },
  differences: (i, saved) => (saved.to_day === i.lastDay ? [] : ['last day']),
});
export const prepareRenewal = action('renewal.prepare', {
  description: 'Weighs how sure the renewal of a contract is, with every reason in plain words, and writes the plan: whom to ask, when the offer has to go out, and the last day to give notice. It opens no deal and sends nothing.',
  touches: (i) => [{ type: 'contract', id: i.contractId, need: 'read' }],
  async run(w, i) { await prepare(w, i.contractId); return { type: 'renewal', id: i.contractId }; },
  differences: false,
});
export const openRenewal = action('renewal.open_deal', {
  description: 'Opens the deal for the next term of a contract, with the same products at the same prices, for the person who looks after the company. It happens by itself 120 days before the end, so call it only when it should be earlier.',
  touches: (i) => [{ type: 'contract', id: i.contractId, need: 'read' }],
  async run(w, i) { return { type: 'deal', id: await openDeal(w, i.contractId) }; },
  differences: false,
});

export const explainRevenue = question('revenue.explain', {
  description: 'Shows the revenue that comes back each month, at the start and at the end of a period, and every change in between: new, more, less, lost, or another price. Everything is in the main currency, each change at the rate of its day. Only contracts that this person may see count.',
  touches: (i) => (i.accountId ? [{ type: 'account', id: i.accountId, need: 'read' }] : []),
  async answer(tx, i, actor) {
    if (i.period.to < i.period.from) throw wrong('period.to', 'lies before the first day');
    const v = await viewerFor(tx, actor.userId, 'revenue.explain'), params: unknown[] = [i.period.from, i.period.to, i.accountId ?? null], may = clause('contract', v, 'read', (x) => `$${params.push(x)}`), currency = (await mainCurrency(tx)).trim(), digits = digitsOf(currency);
    const from = `from app.revenue_change x join app.contract r on r.id = x.contract_id where r.deleted_at is null and ($3::uuid is null or r.account_id = $3) and ${may}`;
    const sums = (await tx.query<{ a: string; b: string }>(`select round(coalesce(sum(x.a_month * x.rate) filter (where x.day < $1::date), 0), ${digits})::text as a, round(coalesce(sum(x.a_month * x.rate) filter (where x.day <= $2::date), 0), ${digits})::text as b ${from}`, params)).rows[0]!;
    const rows = (await tx.query<{ id: string; number: string; account: string; kind: 'new'; amount: string; day: string }>(`select r.id, r.number, (select a.name from app.account a where a.id = r.account_id) as account, x.kind, round(x.a_month * x.rate, ${digits})::text as amount, x.day::text ${from} and x.day between $1::date and $2::date order by x.day, x.id limit 5000`, params)).rows, money = (amount: string) => ({ amount, currency });
    return { start: money(sums.a), end: money(sums.b), changes: rows.map((r) => ({ contract: { type: 'contract', id: r.id, name: `${r.number} · ${r.account}` }, kind: r.kind, amount: money(r.amount), at: r.day })) };
  },
});
