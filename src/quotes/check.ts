// Is this offer ready to go out? The highest discount, the lowest margin, whose yes is needed, and whether the prices are still right. SPEC.md 6.6.
import { broken, type Ref, type Tx } from '../core/action.ts';
import type { MaybeFilter } from '../core/filter.ts';
import type { Rows } from '../core/tables.ts';
import { meets } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { agreed, needed, stepsOf } from '../approvals/flow.ts';
import { workOut } from '../catalog/prices.ts';
import { asGiven, linesOf, plain, versionOf } from './offer.ts';

export interface Problem { line?: number; rule: string; words: string; /** The offer can't go out while this is so. */ stops: boolean }
const percent = (v: number): string => `${Number((v * 100).toFixed(2))}%`;

/** The rules on discounts and margins that this quote breaks. A rule with an approval policy lets it pass after a yes. */
export async function brokenRules(tx: Tx, quoteId: string): Promise<{ rule: Rows['discount_rule']; problems: Problem[] }[]> {
  const q = (await tx.query<{ version_no: number; margin: string | null }>('select version_no, margin::text from app.quote where id = $1', [quoteId])).rows[0], out: { rule: Rows['discount_rule']; problems: Problem[] }[] = [];
  if (!q) return out;
  const lines = await linesOf(tx, quoteId, q.version_no);
  for (const rule of (await tx.query<Rows['discount_rule']>('select * from app.discount_rule order by name, id')).rows) {
    if (!(await meets(tx, 'quote', quoteId, rule.when_true as MaybeFilter))) continue;
    const most = Number(rule.highest_discount), least = rule.lowest_margin === null ? null : Number(rule.lowest_margin), stops = !rule.policy_id;
    const problems: Problem[] = lines.filter((l) => Number(l.discount) > most).map((l) => ({ line: l.n, rule: rule.name, words: `${l.name} has ${percent(Number(l.discount))} discount, and ${percent(most)} is the most without a yes`, stops }));
    if (least !== null && q.margin !== null && Number(q.margin) < least) problems.push({ rule: rule.name, words: `The margin is below the lowest one of ${percent(least)}`, stops });
    if (problems.length) out.push({ rule, problems });
  }
  return out;
}
/** Which policies the rules on discounts ask for. The approvals module calls this before it starts a request and after every edit. */
export async function askedPolicies(tx: Tx, quoteId: string): Promise<{ known: string[]; asked: string[] }> {
  const known = (await tx.query<{ id: string }>('select distinct policy_id as id from app.discount_rule where policy_id is not null')).rows.map((r) => r.id);
  return { known, asked: known.length ? [...new Set((await brokenRules(tx, quoteId)).flatMap((b) => b.rule.policy_id ?? []))] : [] };
}

/** Lines whose price in the price list is another one by now. */
export async function changedPrices(tx: Tx, quoteId: string, versionNo: number): Promise<{ n: number; name: string; was: string; is: string }[]> {
  const v = await versionOf(tx, quoteId, versionNo), lines = (await linesOf(tx, quoteId, versionNo)).filter((l) => !l.is_less);
  if (!v.price_book_id || !lines.length) return [];
  const out: { n: number; name: string; was: string; is: string }[] = [];
  for (const l of lines) {
    const [g] = asGiven([l]);
    let now: string; try { const p = (await workOut(tx, v.price_book_id, [{ productId: g!.productId, quantity: g!.quantity, per: g!.per, ...(l.from_day && l.to_day ? { fromDay: l.from_day, toDay: new Date(Date.parse(`${l.to_day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) } : {}) }])).lines[0]!; now = p.each; } catch { now = 'no longer for sale'; }
    if (now === 'no longer for sale' || Number(now) !== Number(l.list_price)) out.push({ n: l.n, name: l.name, was: plain(l.list_price), is: now });
  }
  return out;
}

export async function problemsOf(tx: Tx, quoteId: string): Promise<Problem[]> {
  const q = (await tx.query<{ status: string; version_no: number; valid_until: string | null; prices_changed: boolean; closed: boolean }>('select q.status, q.version_no, q.valid_until::text, q.prices_changed, v.closed_at is not null as closed from app.quote q join app.quote_version v on v.quote_id = q.id and v.version_no = q.version_no where q.id = $1', [quoteId])).rows[0]!;
  const out: Problem[] = [], lines = await linesOf(tx, quoteId, q.version_no);
  if (!lines.length) out.push({ rule: 'lines', words: 'The offer has no lines yet', stops: true });
  if (q.valid_until && q.valid_until < new Date().toISOString().slice(0, 10)) out.push({ rule: 'valid until', words: `The offer was valid until ${q.valid_until}`, stops: true });
  if (!q.closed) for (const p of await changedPrices(tx, quoteId, q.version_no)) out.push({ line: p.n, rule: 'price', words: p.is === 'no longer for sale' ? `${p.name} is no longer for sale at this price` : `The price of ${p.name} is ${p.is} by now, and this draft has ${p.was}`, stops: p.is === 'no longer for sale' });
  for (const b of await brokenRules(tx, quoteId)) out.push(...b.problems);
  return out;
}

/** Whose yes this quote needs right now, and whether all of them have given it to exactly these values. */
export async function yesFor(w: Work, quoteId: string): Promise<{ policies: Map<string, { name: string; people: string[] }>; all: boolean }> {
  const ref: Ref = { type: 'quote', id: quoteId }, wanted = await needed(w, ref), policies = new Map<string, { name: string; people: string[] }>(), a = await agreed(w.tx, ref);
  const names = new Map((await w.rows<{ id: string; name: string }>('select id, name from app.approval_policy where id = any ($1::uuid[])', [[...new Set(wanted.map((x) => x.policyId))]])).map((r) => [r.id, r.name]));
  for (const x of wanted) policies.set(x.policyId, { name: names.get(x.policyId) ?? '', people: [] });
  if (a) for (const s of await stepsOf(w.tx, a.requestId)) if (s.policy_id && policies.has(s.policy_id) && s.status !== 'starts again') { const p = policies.get(s.policy_id)!; if (!p.people.includes(s.approver_id)) p.people.push(s.approver_id); }
  return { policies, all: !wanted.length || Boolean(a?.all) };
}
/** Stops an offer that isn't ready. The status on the quote is never enough: the rules are looked at again at the last moment. */
export async function mustBeReady(w: Work, quoteId: string): Promise<void> {
  const stops = (await problemsOf(w.tx, quoteId)).filter((p) => p.stops);
  if (stops.length) throw broken(stops.map((p) => p.words).join('; '), stops.map((p) => ({ field: p.line ? `lines.${p.line - 1}` : p.rule, why: p.words })));
  const yes = await yesFor(w, quoteId);
  if (!yes.all) throw broken(`this offer still needs a yes: ${[...yes.policies.values()].map((p) => p.name).join(', ')}. Use quote.submit_for_approval`, [{ field: 'approval', why: 'is missing' }]);
}
