// Sends a record through its approval policies: who has to agree, in which order, and what happens when the record, or the person, changes.
// Which yes starts again after an edit stands in again.ts. SPEC.md 6.3 and 6.6.
import { z } from 'zod';
import { broken, parse, Refused, wrong, type Ref, type Tx } from '../core/action.ts';
import { Filter, isEmpty, type MaybeFilter } from '../core/filter.ts';
import { nameOf, tableOf } from '../core/names.ts';
import { tables, type Rows } from '../core/tables.ts';
import { columnOf, extraFields, factsOf, meets, sound } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { rebuildAccess } from '../access/groups.ts';
import { afterEdit, allAgreed, open, seen, type Step } from './again.ts';

const Who = z.union([z.literal('manager'), z.strictObject({ manager: z.int().min(1).max(5) }), z.strictObject({ type: z.enum(['app_user', 'role']), id: z.uuid(), name: z.string().optional() })]).meta({ is: 'who' });
export const PolicyStep = z.strictObject({
  /** Steps with the same number run side by side. */
  n: z.int().min(1).max(20).optional(), who: Who,
  /** The fields that this person agrees to. When one of them changes, the yes counts no more. */
  looksAt: z.array(z.string().min(1).max(100)).max(30).meta({ is: 'fields' }).optional(),
  when: z.union([z.strictObject({}), Filter]).meta({ is: 'filter' }).optional(), remindAfterHours: z.int().min(1).max(720).optional(), escalateAfterHours: z.int().min(1).max(2160).optional(),
});
export type PolicyStep = z.output<typeof PolicyStep>;
const namesIn = (f: MaybeFilter | undefined): string[] => (!f || isEmpty(f) ? [] : 'all' in f ? (f as { all: Filter[] }).all.flatMap(namesIn) : 'any' in f ? (f as { any: Filter[] }).any.flatMap(namesIn) : [(f as { field: string }).field]);

/** Checks the steps of a policy before it is saved. Every step has to look at something, or its yes would survive any edit. */
export async function soundSteps(w: Work, type: string, when: MaybeFilter, given: unknown): Promise<PolicyStep[]> {
  const steps = parse(z.array(PolicyStep).min(1).max(20), given, 'steps'), extra = await extraFields(w.tx, type);
  await sound(w.tx, type, when);
  for (const [i, s] of steps.entries()) {
    await sound(w.tx, type, s.when);
    s.n ??= i + 1; s.looksAt = [...new Set(s.looksAt?.length ? s.looksAt : [...namesIn(when), ...namesIn(s.when)])];
    if (!s.looksAt.length) throw wrong(`steps.${i}.looksAt`, 'say which fields this person agrees to');
    for (const f of s.looksAt) if (!columnOf(type, f, extra)) throw wrong(`steps.${i}.looksAt`, `there is no field called ${f.slice(0, 60)}`);
    if (typeof s.who === 'object' && 'type' in s.who && !(await w.look(s.who.type, s.who.id))) throw wrong(`steps.${i}.who`, `there is no such ${nameOf(s.who.type)}`);
  }
  return steps;
}

export const today = (): string => new Date().toISOString().slice(0, 10);
/** The person who answers right now: a stand-in while somebody is away, and the manager of somebody who left. */
export async function present(tx: Tx, userId: string | null, day = today()): Promise<string | null> {
  let at = userId; const seenBefore = new Set<string>();
  while (at && !seenBefore.has(at) && seenBefore.size < 10) {
    seenBefore.add(at);
    const u = (await tx.query<{ status: string; manager_id: string | null; stand_in: string | null }>('select u.status, u.manager_id, (select s.stand_in_id from app.stand_in s where s.user_id = u.id and $2::date between s.from_day and s.to_day order by s.from_day desc limit 1) as stand_in from app.app_user u where u.id = $1', [at, day])).rows[0];
    if (!u) return null;
    if (u.status === 'active' && !u.stand_in) return at;
    at = u.stand_in ?? u.manager_id;
  }
  // Everybody in this chain is away. Then the first one who still works here gets it.
  return (await tx.query<{ id: string }>(`select id from app.app_user where id = any ($1::uuid[]) and status = 'active' limit 1`, [[...seenBefore]])).rows[0]?.id ?? null;
}
export const admins = async (tx: Tx, not: readonly string[]): Promise<string | null> => (await tx.query<{ id: string }>(`select u.id from app.app_user u join app.user_role ur on ur.user_id = u.id join app.role r on r.id = ur.role_id where u.status = 'active' and '*' = any (r.actions) and not u.id = any ($1::uuid[]) order by u.id limit 1`, [not])).rows[0]?.id ?? null;
const managerOf = async (tx: Tx, id: string): Promise<string | null> => (await tx.query<{ m: string | null }>('select manager_id as m from app.app_user where id = $1', [id])).rows[0]?.m ?? null;

/** One person for one step. Nobody says yes to their own request, so then the question goes one level up. */
export async function approver(tx: Tx, who: PolicyStep['who'], owner: string | null, asker: string): Promise<string> {
  let id: string | null;
  if (typeof who === 'object' && 'type' in who && who.type === 'app_user') id = who.id;
  else if (typeof who === 'object' && 'type' in who) {
    id = (await tx.query<{ id: string }>(`select u.id from app.app_user u join app.user_role ur on ur.user_id = u.id where ur.role_id = $1 and u.status = 'active' and u.id <> $2
      order by exists (select 1 from app.stand_in s where s.user_id = u.id and current_date between s.from_day and s.to_day), (select count(*) from app.approval_step x where x.approver_id = u.id and x.status = 'waiting'), u.id limit 1`, [who.id, asker])).rows[0]?.id ?? null;
  } else { id = owner ?? asker; for (let i = 0; i < (who === 'manager' ? 1 : (who as { manager: number }).manager) && id; i += 1) id = (await managerOf(tx, id)) ?? (i ? id : null); }
  id = await present(tx, id);
  for (let i = 0; id === asker && i < 5; i += 1) id = await present(tx, await managerOf(tx, id));
  id = id && id !== asker ? id : await admins(tx, [asker]);
  if (!id) throw broken('nobody else can say yes to this. Add a manager or a second admin');
  return id;
}

type StepRow = Rows['approval_step'];
export interface Wanted { step: PolicyStep; policyId: string }
/** Every step that this record needs right now. When several policies fit, all of them count.
    A higher module may point at policies by its own rules, such as the highest discount. Those count only when their rule asks for them. */
export async function needed(w: Work, record: Ref): Promise<Wanted[]> {
  const out: Wanted[] = [], { asked = [], known = [] } = (await w.ask('approval.policies', record)) as { asked?: string[]; known?: string[] };
  for (const p of await w.rows<Rows['approval_policy']>('select * from app.approval_policy where object_type = $1 and is_on order by id', [record.type]))
    if (known.includes(p.id) ? asked.includes(p.id) : await meets(w.tx, record.type, record.id, p.when_true as MaybeFilter))
      for (const step of p.steps as PolicyStep[]) if (await meets(w.tx, record.type, record.id, step.when)) out.push({ step, policyId: p.id });
  return out;
}
const asStep = (r: StepRow): Step => ({ n: r.n, branch: r.branch, looksAt: r.looks_at, status: r.status, ...(r.seen_hash ? { seenHash: r.seen_hash } : {}), round: r.round });
export const stepsOf = async (tx: Tx, requestId: string): Promise<StepRow[]> => (await tx.query<StepRow>('select * from app.approval_step where request_id = $1 order by n, branch, round', [requestId])).rows;
/** The values that all of these steps look at. */
export const factsFor = async (tx: Tx, record: Ref, steps: readonly { looks_at: string[] }[]): Promise<Record<string, unknown>> => (await factsOf(tx, record.type, record.id, [...new Set(steps.flatMap((s) => s.looks_at))])) ?? {};
const keyOf = (requestId: string, s: { n: number; branch: number; round: number }) => ({ request_id: requestId, n: s.n, branch: s.branch, round: s.round });
const soon = (hours: number | null): string | null => (hours ? new Date(Date.now() + hours * 3_600_000).toISOString() : null);

/** Whoever is asked for a yes may read the record, also when nothing else shows it to them. */
async function letRead(w: Work, record: Ref, userId: string): Promise<void> {
  const key = { record_type: record.type, record_id: record.id, user_id: userId };
  if (!(await w.around.permissions.mayDo(w.tx, userId, 'record.get', [{ ...record, need: 'read' }])) || await w.look('record_share', key)) return;
  await w.add('record_share', { ...key, access: 'read' }, { quiet: true });
  await rebuildAccess(w.tx, record.type, [record.id]);
}
/** Writes the steps as they are now. Steps that begin to wait get their reminder and their next person. Gives back whether anybody new was asked. */
async function save(w: Work, requestId: string, record: Ref, before: readonly StepRow[], after: readonly Step[], fill: (s: Step) => Pick<StepRow, 'approver_id' | 'remind_hours' | 'escalate_hours' | 'policy_id'> | Promise<Pick<StepRow, 'approver_id' | 'remind_hours' | 'escalate_hours' | 'policy_id'>>): Promise<boolean> {
  const was = new Map(before.map((r) => [`${r.n} ${r.branch} ${r.round}`, r])); let asked = false;
  for (const s of after) {
    const old = was.get(`${s.n} ${s.branch} ${s.round}`), waits = s.status === 'waiting' && old?.status !== 'waiting';
    asked ||= waits;
    if (!old) { const f = await fill(s); await letRead(w, record, f.approver_id); await w.add('approval_step', { ...keyOf(requestId, s), looks_at: s.looksAt, status: s.status, ...f, ...(waits ? { remind_at: soon(f.remind_hours), escalate_at: soon(f.escalate_hours) } : {}) }); continue; }
    if (old.status !== s.status) await w.set('approval_step', keyOf(requestId, s), { status: s.status, ...(waits ? { remind_at: soon(old.remind_hours), escalate_at: soon(old.escalate_hours) } : { remind_at: null, escalate_at: null }) });
  }
  return asked;
}
const fillFrom = (tx: Tx, wanted: readonly Wanted[], at: (s: Step) => number, owner: string | null, asker: string) => async (s: Step) => {
  const x = wanted[at(s)]!;
  return { approver_id: await approver(tx, x.step.who, owner, asker), remind_hours: x.step.remindAfterHours ?? 24, escalate_hours: x.step.escalateAfterHours ?? 72, policy_id: x.policyId };
};
async function ownerOf(tx: Tx, record: Ref): Promise<string | null> {
  if (record.type === 'quote' || record.type === 'contract') { const r = (await tx.query<{ o: string | null }>(record.type === 'quote' ? 'select d.owner_id as o from app.quote q join app.deal d on d.id = q.deal_id where q.id = $1' : 'select a.owner_id as o from app.contract c join app.account a on a.id = c.account_id where c.id = $1', [record.id])).rows[0]; return r?.o ?? null; }
  return 'owner_id' in tables[tableOf(record.type)].columns ? (await tx.query<{ o: string | null }>(`select owner_id as o from app."${tableOf(record.type)}" where id = $1`, [record.id])).rows[0]?.o ?? null : null;
}

/** Starts the way of a record through its policies. Null when nobody has to agree. */
export async function begin(w: Work, record: Ref, note?: string): Promise<string | null> {
  if ((await w.rows(`select 1 from app.approval_request where record_type = $1 and record_id = $2 and status = 'running'`, [record.type, record.id])).length) throw broken('this record is already on its way through its approvals');
  const wanted = await needed(w, record);
  if (!wanted.length) return null;
  const asker = w.by ?? (await ownerOf(w.tx, record)) ?? (await admins(w.tx, []))!, p = (await w.look('approval_policy', wanted[0]!.policyId))!;
  const id = await w.add('approval_request', { policy_id: p.id, policy_version: p.version_no, record_type: record.type, record_id: record.id, asked_by: asker, note });
  const branches = new Map<number, number>(), steps = open(wanted.map((x): Step => { const n = x.step.n!, branch = (branches.get(n) ?? 0) + 1; branches.set(n, branch); return { n, branch, looksAt: x.step.looksAt!, status: 'later', round: 1 }; }));
  const order = new Map(steps.map((s, i) => [s, i]));
  await save(w, id, record, [], steps, fillFrom(w.tx, wanted, (s) => order.get(s)!, await ownerOf(w.tx, record), asker));
  await w.ask('approval.began', record);
  return id;
}

/** The yes or no of the person who has to decide now. The yes belongs to exactly the values that the record has at this moment. */
export async function answer(w: Work, r: Rows['approval_request'], yes: boolean, note: string | undefined, shown: string | undefined): Promise<void> {
  const all = await stepsOf(w.tx, r.id), record: Ref = { type: r.record_type, id: r.record_id }, mine = all.filter((s) => s.status === 'waiting' && s.approver_id === w.by);
  if (r.status !== 'running') throw broken(`this request is over: ${r.status}`);
  if (!mine.length) throw all.some((s) => s.status === 'waiting') ? new Refused('this request waits for somebody else', 'not_allowed', { rule: 'only the person who was asked decides' }) : broken('nothing waits here');
  await w.may({ ...record, need: 'read' });
  const facts = await factsFor(w.tx, record, all);
  if (shown !== undefined && shown !== fingerprint(facts, mine)) throw new Refused('the record changed after you opened this. Look at it again', 'changed_meanwhile');
  const now = await w.now();
  for (const s of mine) await w.set('approval_step', keyOf(r.id, s), { status: yes ? 'approved' : 'refused', seen_hash: seen(facts, s.looks_at), decided_by: w.by, decided_at: now, note, remind_at: null, escalate_at: null });
  if (!yes) { await close(w, r.id, 'refused'); return; }
  const rows = await stepsOf(w.tx, r.id), steps = rows.map(asStep);
  if (allAgreed(steps, facts)) { await w.set('approval_request', r.id, { status: 'approved', ended_at: now }); return; }
  if (await save(w, r.id, record, rows, [...steps.filter((s) => s.status === 'starts again'), ...open(steps)], () => { throw new Error('no new step here'); })) w.tell({ type: 'approval_request', id: r.id }, 'approval.asked');
}
/** Ends a request before everybody has answered. Nobody is asked any more. */
export async function close(w: Work, requestId: string, status: 'refused' | 'withdrawn'): Promise<void> {
  for (const s of await stepsOf(w.tx, requestId)) if (s.status === 'waiting') await w.set('approval_step', keyOf(requestId, s), { status: 'later', remind_at: null, escalate_at: null }, { quiet: true });
  await w.set('approval_request', requestId, { status, ended_at: await w.now() });
}
export const fingerprint = (facts: Record<string, unknown>, steps: readonly { looks_at: string[] }[]): string => seen(facts, [...new Set(steps.flatMap((s) => s.looks_at))]);

/** Has everybody agreed to this record exactly as it is now? null: nobody was asked. */
export async function agreed(tx: Tx, record: Ref): Promise<{ requestId: string; status: string; all: boolean } | null> {
  const r = (await tx.query<Rows['approval_request']>('select * from app.approval_request where record_type = $1 and record_id = $2 order by id desc limit 1', [record.type, record.id])).rows[0];
  if (!r) return null;
  const rows = await stepsOf(tx, r.id);
  return { requestId: r.id, status: r.status, all: r.status === 'approved' && allAgreed(rows.map(asStep), await factsFor(tx, record, rows)) };
}

/** After an edit: only the approvals that the change affects start again. A record that needs one more yes by now gets one more step. */
export async function edited(w: Work, record: Ref): Promise<void> {
  const r = (await w.rows<Rows['approval_request']>(`select * from app.approval_request where record_type = $1 and record_id = $2 order by id desc limit 1 for update`, [record.type, record.id]))[0];
  if (!r || !['running', 'approved'].includes(r.status)) return;
  const rows = await stepsOf(w.tx, r.id), facts = await factsFor(w.tx, record, rows), { steps, again } = afterEdit(rows.map(asStep), facts);
  const known = new Set(rows.map((x) => `${x.policy_id} ${JSON.stringify([...x.looks_at].sort())} ${x.n}`)), more = (await needed(w, record)).filter((x) => !known.has(`${x.policyId} ${JSON.stringify([...x.step.looksAt!].sort())} ${x.step.n!}`));
  if (!again.length && !more.length) return;
  const top = new Map<number, number>(); for (const x of rows) top.set(x.n, Math.max(top.get(x.n) ?? 0, x.branch));
  const extra = more.map((x): Step => { const n = x.step.n!, branch = (top.get(n) ?? 0) + 1; top.set(n, branch); return { n, branch, looksAt: x.step.looksAt!, status: 'later', round: 1 }; }), place = new Map(extra.map((s, i) => [`${s.n} ${s.branch}`, i]));
  const next = [...steps.filter((s) => s.status === 'starts again'), ...open([...steps.filter((s) => s.status !== 'starts again'), ...extra].map((s) => (s.status === 'waiting' ? { ...s, status: 'later' as const } : s)))];
  const fresh = fillFrom(w.tx, more, (s) => place.get(`${s.n} ${s.branch}`)!, await ownerOf(w.tx, record), r.asked_by);
  // The same person looks again, because they know the case. Only somebody who is away passes it on.
  const asked = await save(w, r.id, record, rows, next, async (s) => { const old = rows.filter((x) => x.n === s.n && x.branch === s.branch).at(-1); return old ? { approver_id: (await present(w.tx, old.approver_id)) ?? old.approver_id, remind_hours: old.remind_hours, escalate_hours: old.escalate_hours, policy_id: old.policy_id } : fresh(s); });
  if (r.status === 'approved') await w.set('approval_request', r.id, { status: 'running', ended_at: null });
  if (asked || r.status === 'approved') w.tell({ type: 'approval_request', id: r.id }, 'approval.asked');
}

/** Gives everything that waits for somebody who is away, or who left, to the person who answers now. */
export async function passOn(w: Work, userId: string): Promise<number> {
  let n = 0;
  for (const s of await w.rows<StepRow & { asked_by: string; record_type: string; record_id: string }>(`select s.*, r.asked_by, r.record_type, r.record_id from app.approval_step s join app.approval_request r on r.id = s.request_id where s.approver_id = $1 and s.status in ('waiting', 'later') and r.status = 'running'`, [userId])) {
    let to = await present(w.tx, userId);
    if (to === s.asked_by) to = await present(w.tx, await managerOf(w.tx, s.asked_by));
    to ??= await admins(w.tx, [userId, s.asked_by]);                            // nobody above them, so an admin takes it
    if (!to || to === userId || to === s.asked_by) continue;
    await w.set('approval_step', keyOf(s.request_id, s), { approver_id: to }); await letRead(w, { type: s.record_type, id: s.record_id }, to); n += 1;
    if (s.status === 'waiting') w.tell({ type: 'approval_request', id: s.request_id }, 'approval.asked');
  }
  const to = (await present(w.tx, userId)) ?? await admins(w.tx, [userId]);
  if (to && to !== userId) for (const a of await w.rows<{ id: string }>(`select id from app.approval where approver_id = $1 and status = 'waiting'`, [userId])) { await w.set('approval', a.id, { approver_id: to }); w.tell({ type: 'approval', id: a.id }, 'approval.asked'); n += 1; }
  return n;
}
/** Reminds people whose time is over, and asks the next level when nobody answers. */
export async function chase(w: Work): Promise<void> {
  for (const s of await w.rows<StepRow & { asked_by: string; late: boolean; record_type: string; record_id: string }>(`select s.*, r.asked_by, r.record_type, r.record_id, s.escalate_at <= now() as late from app.approval_step s join app.approval_request r on r.id = s.request_id where s.status = 'waiting' and r.status = 'running' and (s.remind_at <= now() or s.escalate_at <= now()) limit 200`)) {
    const up = s.late ? await present(w.tx, await managerOf(w.tx, s.approver_id)) : null;
    if (up && up !== s.approver_id && up !== s.asked_by) { await w.set('approval_step', keyOf(s.request_id, s), { approver_id: up, remind_at: soon(s.remind_hours), escalate_at: soon(s.escalate_hours) }); await letRead(w, { type: s.record_type, id: s.record_id }, up); }
    else await w.set('approval_step', keyOf(s.request_id, s), { remind_at: soon(s.remind_hours), ...(s.late ? { escalate_at: null } : {}) });
    w.tell({ type: 'approval_request', id: s.request_id }, up ? 'approval.asked' : 'approval.reminded');
  }
}
/** A card runs out when one of its records changes first, or when its time is over. */
export async function runOut(w: Work, record?: Ref): Promise<void> {
  const cards = await w.rows<{ id: string }>(`select a.id from app.approval a where a.status in ('waiting', 'approved') and ${record ? 'a.record_versions ? $1' : 'a.expires_at <= now()'} limit 500`, record ? [`${record.type} ${record.id}`] : []);
  if (!cards.length) return;
  for (const c of cards) {
    if (record) { const a = (await w.look('approval', c.id))!, want = (a.record_versions as Record<string, number>)[`${record.type} ${record.id}`], t = tables[tableOf(record.type)], now = t.version ? (await w.row<{ v: number }>(`select "${t.version}" as v from app."${tableOf(record.type)}" where id = $1`, [record.id]))?.v : want; if (now === want) continue; }
    await w.set('approval', c.id, { status: 'expired' }); w.tell({ type: 'approval', id: c.id }, 'approval.expired');
  }
}
