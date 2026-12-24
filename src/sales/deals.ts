// What a deal may do on its way: which stage it may enter, what stays when it is closed, and how it follows a playbook.
import { broken, notFound, Refused, wrong, type Ref, type Tx } from '../core/action.ts';
import { titles } from '../core/kinds.ts';
import type { Panel } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { meets } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { reachOf, viewerFor } from '../access/reach.ts';
import { fieldsOf } from '../objects/fields.ts';
import { changeRecord, saved } from '../objects/save.ts';
import { mainCurrency, rateOn } from './money.ts';

export const FORECASTS = ['commit', 'best case', 'pipeline', 'left out'] as const;
export async function stageAt(tx: Tx, id: string): Promise<Rows['stage']> {
  const s = (await tx.query<Rows['stage']>('select * from app.stage where id = $1 and retired_at is null', [id])).rows[0];
  if (!s) throw wrong('stageId', 'there is no such stage');
  return s;
}
const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
/** A deal can't enter a stage while one of its fields is empty. */
export async function needs(w: Work, stage: Rows['stage'], dealId: string): Promise<void> {
  if (!stage.needs_fields.length) return;
  const row = await saved(w.tx, 'deal', dealId), defs = await fieldsOf(w.tx, 'deal'), gaps = stage.needs_fields.filter((f) => defs.has(f) && empty(row[f]));
  if (gaps.length) throw broken(`${stage.name} needs ${gaps.map((f) => defs.get(f)!.label.toLowerCase()).join(', ')} first`, gaps.map((f) => ({ field: f, why: `is needed for ${stage.name}` })));
}
/** Moves a deal, with everything that hangs on it: the day it closed, the rate of that day, and the history. */
export async function moveTo(w: Work, dealId: string, stageId: string, version?: number): Promise<void> {
  const d = await w.take('deal', dealId, { version }), to = await stageAt(w.tx, stageId), from = (await w.look('stage', d.stage_id))!;
  if (to.id === d.stage_id) throw broken(`this deal is in ${to.name} already`);
  const today = await w.today(), closing = to.kind !== 'open' && from.kind !== to.kind, opening = to.kind === 'open' && from.kind !== 'open';
  await changeRecord(w, 'deal', dealId, {}, { version, columns: { stage_id: to.id, ...(closing ? { closed_on: today, closed_rate: d.currency ? await rateOn(w.tx, d.currency, await mainCurrency(w.tx), today) : null } : {}), ...(opening ? { closed_on: null, closed_rate: null } : {}) } });
  await needs(w, to, dealId);
  await w.add('deal_stage_history', { deal_id: dealId, from_stage_id: from.id, to_stage_id: to.id, by_user: w.by });
}
export const isClosed = async (tx: Tx, stageId: string): Promise<boolean> => (await tx.query<{ kind: string }>('select kind from app.stage where id = $1', [stageId])).rows[0]?.kind !== 'open';
export function openOnly(closed: boolean, what: string): void { if (closed) throw broken(`a closed deal keeps ${what}. Move it back to an open stage first`); }

/** The first playbook that fits, and the step that its signs show. A step without a sign waits for a person. */
export async function followPlaybook(tx: Tx, dealId: string): Promise<void> {
  const d = (await tx.query<{ closed: boolean }>(`select s.kind <> 'open' as closed from app.deal d join app.stage s on s.id = d.stage_id where d.id = $1 and d.deleted_at is null`, [dealId])).rows[0];
  if (!d) return;
  let p = (await tx.query<{ playbook_id: string; step_n: number }>('select playbook_id, step_n from app.deal_playbook where deal_id = $1 for update', [dealId])).rows[0];
  if (!p) {
    if (d.closed) return;
    for (const b of (await tx.query<{ id: string; when_true: any }>('select id, when_true from app.playbook where is_on order by id')).rows) if (await meets(tx, 'deal', dealId, b.when_true)) { p = { playbook_id: b.id, step_n: 1 }; break; }
    if (!p) return;
    await tx.query('insert into app.deal_playbook (tenant_id, deal_id, playbook_id) values (app.tenant(), $1, $2)', [dealId, p.playbook_id]);
  }
  const steps = (await tx.query<{ n: number; done_when: any }>('select n, done_when from app.playbook_step where playbook_id = $1 order by n', [p.playbook_id])).rows;
  let n = p.step_n;
  for (;;) { const s = steps.find((x) => x.n === n); if (!s || !Object.keys(s.done_when).length || !(await meets(tx, 'deal', dealId, s.done_when))) break; n += 1; }
  if (n !== p.step_n) await tx.query('update app.deal_playbook set step_n = $2, since = now() where deal_id = $1', [dealId, n]);
}

/** Only colleagues that are there, each of them once. */
export async function active(tx: Tx, field: string, ids: readonly string[]): Promise<void> {
  if (new Set(ids).size !== ids.length) throw wrong(field, 'the same person stands there twice');
  const there = new Set((await tx.query<{ id: string }>(`select id from app.app_user where id = any ($1::uuid[]) and status = 'active'`, [ids])).rows.map((r) => r.id)), gone = ids.filter((id) => !there.has(id));
  if (gone.length) throw wrong(field, `there is no such colleague, or they were switched off: ${gone.join(', ')}`);
}

const named = (tx: Tx, refs: Ref[]) => titles(tx, refs), money = (a: string | null, c: string | null) => (a === null ? null : { amount: a.replace(/\.?0+$/, ''), currency: c });
export const dealPanels: Panel[] = [
  { name: 'stages', module: 'sales', on: ['deal'], async read(tx, ref) {
    return (await tx.query(`select s.id, s.name, s.kind, s.id = d.stage_id as "isNow", s.needs_fields as "needsFields" from app.deal d join app.stage x on x.id = d.stage_id join app.stage s on s.pipeline_id = x.pipeline_id where d.id = $1 and (s.retired_at is null or s.id = d.stage_id) order by s.position`, [ref.id])).rows;
  } },
  { name: 'playbook', module: 'sales', on: ['deal'], async read(tx, ref) {
    const p = (await tx.query<{ id: string; name: string; step: number }>('select p.id, p.name, x.step_n as step from app.deal_playbook x join app.playbook p on p.id = x.playbook_id where x.deal_id = $1', [ref.id])).rows[0];
    return p && { name: p.name, step: p.step, steps: (await tx.query('select n, title, help, n < $2::int as "isDone" from app.playbook_step where playbook_id = $1 order by n', [p.id, p.step])).rows };
  } },
  { name: 'team', module: 'sales', on: ['deal'], async read(tx, ref) {
    const team = (await tx.query<{ user_id: string; job: string; access: string }>('select user_id, job, access from app.deal_member where deal_id = $1 order by job, user_id', [ref.id])).rows, shares = (await tx.query<{ user_id: string; kind: string; share: string }>('select user_id, kind, share::text from app.deal_split where deal_id = $1 order by kind desc, share desc, user_id', [ref.id])).rows;
    if (!team.length && !shares.length) return undefined;
    const names = await named(tx, [...team, ...shares].map((x) => ({ type: 'app_user', id: x.user_id }))), who = (id: string) => ({ type: 'app_user', id, name: names.get(`app_user ${id}`) ?? '' });
    return { members: team.map((m) => ({ person: who(m.user_id), job: m.job, access: m.access })), splits: shares.map((s) => ({ person: who(s.user_id), kind: s.kind, share: Number(s.share) })) };
  } },
  { name: 'products', module: 'sales', on: ['deal'], async read(tx, ref) {
    const rows = (await tx.query<{ product_id: string; name: string; quantity: string; amount: string; per: string }>('select x.product_id, p.name, x.quantity::text, x.amount::text, x.per from app.deal_product x join app.product p on p.id = x.product_id where x.deal_id = $1 order by x.id', [ref.id])).rows, c = (await tx.query<{ c: string | null }>('select coalesce(currency::text, (select reporting_currency::text from app.tenant)) as c from app.deal where id = $1', [ref.id])).rows[0]?.c ?? null;
    return rows.length ? rows.map((r) => ({ productId: r.product_id, name: r.name, quantity: Number(r.quantity), amount: money(r.amount, c), per: r.per })) : undefined;
  } },
];
/** Whose numbers this person may look at: their own, those of everybody below them, or all. */
export async function mayLookAt(tx: Tx, userId: string, action: string, other: string): Promise<void> {
  if (userId === other) return;
  const v = await viewerFor(tx, userId, action);
  if (v.seesAll || v.owners.includes(other)) return;
  if ((await reachOf(tx, v, [{ type: 'app_user', id: other }])).size) throw new Refused('these are the numbers of somebody who doesn\'t report to you', 'not_allowed', { rule: 'manager' });
  throw notFound('colleague');
}
