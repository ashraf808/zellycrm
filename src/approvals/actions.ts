// Everything that waits for a yes: the cards of the agent, and records on their way through a policy.
import { z } from 'zod';
import { hiderFor, reachOf, viewerFor } from '../access/reach.ts';
import { broken, NOBODY, notFound, Refused, versionsOf, wrong, type Change, type Ref } from '../core/action.ts';
import { action, pageAfter, pageFrom, pageSize, question } from '../core/define.ts';
import type { MaybeFilter } from '../core/filter.ts';
import { titles, whoIs } from '../core/kinds.ts';
import { isCustom, nameOf } from '../core/names.ts';
import { factsOf } from '../core/where.ts';
import type { Rows } from '../core/tables.ts';
import { tidy, type Work } from '../core/work.ts';
import { fieldsOf } from '../objects/fields.ts';
import { kindOf, say } from '../objects/find.ts';
import { answer, begin, close, factsFor, fingerprint, PolicyStep, soundSteps, stepsOf } from './flow.ts';

const isAdmin = async (w: Work): Promise<boolean> => !(await w.around.permissions.mayDo(w.tx, w.by ?? '', 'agent.set_level', [], w.actor));
const WITHOUT = new Set(['app_user', 'agent', 'role', 'approval', 'approval_request']);

export const savePolicy = action('approval_policy.save', {
  shapes: { steps: z.array(PolicyStep).min(1).max(20) },
  description: 'Sets who has to agree to what: a kind of record, a condition such as a discount above 20 percent, and the steps. Each step names a person, a role or the manager, and the fields that this person agrees to. Steps with the same number run side by side, and the others run one after another.',
  touches: () => [],
  async run(w, i) {
    const type = await kindOf(w.tx, i.type); if (WITHOUT.has(type)) throw wrong('type', `a ${nameOf(type)} doesn't go through a policy`);
    const steps = await soundSteps(w, type, i.when as MaybeFilter, i.steps), values = { object_type: type, name: i.name.trim(), when_true: i.when, steps, ...(i.isOn === undefined ? {} : { is_on: i.isOn }) };
    if (!i.policyId) return { type: 'approval_policy', id: await w.add('approval_policy', values) };
    const old = await w.take('approval_policy', i.policyId);
    await w.set('approval_policy', i.policyId, { ...values, version_no: old.version_no + 1 });
    return { type: 'approval_policy', id: i.policyId };
  },
  differences: (i, saved) => (saved.name === i.name.trim() && (saved.steps as unknown[]).length === i.steps.length ? [] : ['name']),
});

export const requestApproval = action('approval.request', {
  description: 'Sends a record through its approval policy, such as a deal with a high discount. Everybody whose yes is needed gets the question, in the order that the policy names. When nobody has to agree, it says so.',
  touches: (i) => [i.record],
  async run(w, i) {
    const record: Ref = { type: await kindOf(w.tx, i.record.type), id: i.record.id }, id = await begin(w, record, i.note);
    if (!id) throw broken('no approval policy fits this record, so nobody has to agree');
    return { type: 'approval_request', id };
  },
  differences: (_i, saved) => (saved.status === 'running' ? [] : ['status']),
});

export const withdrawApproval = action('approval.withdraw', {
  description: 'Takes back a request that nobody has finished deciding, or a card of the agent. Nobody is asked any more, and the record can be sent through its policy again later.',
  touches: () => [],
  async run(w, { requestId }) {
    const r = await w.look('approval_request', requestId);
    if (r) {
      if (r.asked_by !== w.by && !(await isAdmin(w))) throw notFound('request for approval');
      if (r.status !== 'running') throw broken(`this request is over: ${r.status}`);
      await close(w, requestId, 'withdrawn');
      await w.ask('approval.withdrawn', { type: r.record_type, id: r.record_id });
      return { type: 'approval_request', id: requestId };
    }
    const a = await w.look('approval', requestId);
    if (!a || (a.asked_by !== w.actor.id && a.approver_id !== w.by && !(await isAdmin(w)))) throw notFound('request for approval');
    if (a.status !== 'waiting') throw broken(`this card is over: ${a.status}`);
    await w.set('approval', requestId, { status: 'expired', note: 'taken back' });
    return { type: 'approval', id: requestId };
  },
  differences: (_i, saved) => (['withdrawn', 'expired'].includes(String(saved.status)) ? [] : ['status']),
});

export const decide = action('approval.decide', {
  description: 'Says yes or no to a card or to a record that waits for this person. Only a person can do this, never an agent. The yes counts for exactly what the person saw: when the record changed in between, the question comes back.',
  touches: () => [],
  async run(w, i) {
    const yes = i.answer === 'yes', r = await w.look('approval_request', i.approvalId);
    if (r) { await answer(w, r, yes, i.note, i.seen); return { type: 'approval_request', id: i.approvalId }; }
    const a = await w.look('approval', i.approvalId);
    if (!a || (a.needs_admin ? !(await isAdmin(w)) : a.approver_id !== w.by)) throw notFound('approval');
    if (a.status !== 'waiting' || new Date(a.expires_at).getTime() <= Date.now()) throw broken(a.status === 'waiting' ? 'this card ran out. The agent has to ask again' : `this was already decided: ${a.status}`);
    if (yes) {
      const want = a.record_versions as Record<string, number>, now = await versionsOf(w.tx, Object.keys(want).map((k) => ({ type: k.slice(0, k.indexOf(' ')), id: k.slice(k.indexOf(' ') + 1) })));
      if (Object.entries(want).some(([k, v]) => now[k] !== v)) throw new Refused('the record changed after this question was asked, so the card no longer counts', 'changed_meanwhile');
      // A yes to a batch starts it, so whoever says yes has to be allowed to run it with the rights of the person it was made for.
      if (a.action === 'batch.run' && !a.needs_admin && a.approver_id !== w.by) throw notFound('approval');
    }
    await w.set('approval', i.approvalId, { status: yes ? 'approved' : 'refused', decided_by: w.by, decided_at: await w.now(), note: i.note });
    return { type: 'approval', id: i.approvalId };
  },
  differences: false,
});

export const delegate = action('approval.delegate', {
  description: 'Names a colleague who answers for this person while they are away, from the first to the last day. Approvals and cases that wait go to the stand-in within a minute, and new ones go there directly.',
  touches: () => [],
  async run(w, i) {
    if (i.standInId === w.by) throw wrong('standInId', 'somebody else has to stand in');
    if (i.toDay < i.fromDay) throw wrong('toDay', 'lies before the first day'); if (i.toDay < await w.today()) throw wrong('toDay', 'lies in the past');
    const u = await w.look('app_user', i.standInId); if (!u) throw notFound('colleague'); if (u.status !== 'active') throw wrong('standInId', 'this person was switched off');
    const other = await w.row<{ from_day: string }>('select from_day::text from app.stand_in where user_id = $1 and from_day <= $3::date and to_day >= $2::date', [w.by, i.fromDay, i.toDay]);
    if (other) await w.remove('stand_in', { user_id: w.by!, from_day: other.from_day });
    await w.add('stand_in', { user_id: w.by!, stand_in_id: i.standInId, from_day: i.fromDay, to_day: i.toDay });
    return { type: 'app_user', id: w.by! };
  },
  differences: false,
});

interface Card { approvalId: string; kind: string; status: string; title: string; record?: Ref; changes: Record<string, unknown>[]; askedBy: Ref; why: string; evidence?: Record<string, unknown>[]; canUndo?: boolean; batch?: Record<string, unknown>; dueAt?: string; seen?: string }
/** The record that a card is about: the first one that it would change, or the one that it names, such as the case of a refund. */
const aboutCard = (c: Rows['approval']): Ref | undefined => { const k = Object.keys(c.record_versions as object)[0], r = (c.input as { record?: Ref } | null)?.record; return k ? { type: k.slice(0, k.indexOf(' ')), id: k.slice(k.indexOf(' ') + 1) } : r && typeof r.type === 'string' && typeof r.id === 'string' ? { type: r.type, id: r.id } : undefined; };
const HISTORY: Readonly<Record<string, readonly string[]>> = { waiting: ['waiting'], decided: ['approved', 'refused', 'used'], approved: ['approved', 'used'], refused: ['refused'], expired: ['expired'] };
export const listApprovals = question('approval.list', {
  description: 'Shows everything that waits for a yes from one person: what would change, who asks and why, until when, and whether it can be undone. status: waiting, decided, approved, refused or expired.',
  touches: () => [],
  async answer(tx, i, actor, around) {
    const me = i.userId ?? actor.userId, states = HISTORY[i.status ?? 'waiting'], most = pageSize(i.limit), after = pageFrom<{ id: string }>(i.after)?.id ?? null;
    if (!states) throw wrong('status', `choose one of ${Object.keys(HISTORY).join(', ')}`);
    const boss = !(await around.permissions.mayDo(tx, actor.userId, 'agent.set_level', [], actor));
    if (me !== actor.userId && !boss && !(await tx.query(`select 1 from app.access_group where user_id = $1 and group_id = $2 and why = 'below'`, [actor.userId, me])).rows.length) throw notFound('colleague');
    const admin = me === actor.userId ? boss : !(await around.permissions.mayDo(tx, me, 'agent.set_level', []));
    const cards = (await tx.query<Rows['approval']>(`select a.* from app.approval a where a.status = any ($1) and ($1 <> '{waiting}' or a.expires_at > now()) and (a.approver_id = $2 or (a.needs_admin and $3) or a.decided_by = $2) and ($4::uuid is null or a.id < $4) order by a.id desc limit ${most + 1}`, [states, me, admin, after])).rows;
    const steps = states.includes('waiting') ? ['waiting'] : states.filter((s) => s === 'approved' || s === 'refused');
    const requests = (await tx.query<Rows['approval_request']>(`select r.* from app.approval_request r where ($1::text[] <> '{waiting}' or r.status = 'running') and exists (select 1 from app.approval_step s where s.request_id = r.id and s.status = any ($1) and coalesce(s.decided_by, s.approver_id) = $2) and ($3::uuid is null or r.id < $3) order by r.id desc limit ${most + 1}`, [steps, me, after])).rows;
    const all = [...cards.map((c) => ({ id: c.id, card: c, request: undefined })), ...requests.map((r) => ({ id: r.id, card: undefined, request: r }))].sort((a, b) => (a.id < b.id ? 1 : -1)), page = all.slice(0, most), out: Card[] = [];
    const who = await whoIs(tx, page.map((x) => (x.card ? { kind: x.card.asked_by === NOBODY ? 'system' : 'agent', id: x.card.asked_by } : { kind: 'person', id: x.request!.asked_by }))), v = await viewerFor(tx, me, 'record.get');
    const about = page.flatMap((x): Ref[] => (x.request ? [{ type: x.request.record_type, id: x.request.record_id }] : [aboutCard(x.card!)].filter((r) => r !== undefined))), reach = await reachOf(tx, v, about), names = await titles(tx, about.filter((r) => reach.has(`${r.type} ${r.id}`)));
    const named = (r: Ref): Ref => ({ ...r, name: names.get(`${r.type} ${r.id}`) ?? `a ${nameOf(r.type)} you can't see` });
    for (const x of page) {
      if (x.card) {
        const a = x.card, act = around.actions?.get(a.action), input = a.input as { batchId?: string; title?: string; calls?: number; sample?: number[]; problems?: unknown[]; record?: Ref }, k = aboutCard(a), record = k ? named(k) : undefined;
        out.push({ approvalId: a.id, kind: a.kind, status: a.status, title: input.batchId ? `${input.calls} × ${input.title}` : !act && input.title ? input.title : `${act?.title ?? a.action}${record ? `: ${record.name}` : ''}`, ...(record ? { record } : {}), changes: (await say(tx, me, a.preview as Change[], 1000)).map((c) => ({ ...c })), askedBy: who.get(a.asked_by)!, why: a.why, ...((a.evidence as unknown[]).length ? { evidence: a.evidence as Record<string, unknown>[] } : {}), canUndo: input.batchId ? true : Boolean(act?.undo), ...(input.batchId ? { batch: { batchId: input.batchId, calls: input.calls, sample: input.sample, problems: input.problems } } : {}), dueAt: new Date(a.expires_at).toISOString() });
        continue;
      }
      const r = x.request!, record = named({ type: r.record_type, id: r.record_id }), rows = await stepsOf(tx, r.id), mine = rows.filter((s) => (s.decided_by ?? s.approver_id) === me && steps.includes(s.status as 'waiting')), facts = await factsFor(tx, record, mine), defs = await fieldsOf(tx, r.record_type), hide = await hiderFor(tx, me, [record]), money = Object.keys(facts).some((f) => defs.get(f)?.kind === 'money') ? (await factsOf(tx, r.record_type, r.record_id, ['currency']))?.currency : undefined;
      const live = rows.filter((s) => s.status !== 'starts again'), again = mine.some((s) => s.round > 1);
      out.push({ approvalId: r.id, kind: 'request', status: mine[0]?.status ?? r.status, title: `${isCustom(r.record_type) ? 'Record' : nameOf(r.record_type)[0]!.toUpperCase() + nameOf(r.record_type).slice(1)} ${record.name}`, record,
        changes: Object.entries(facts).filter(([f]) => !hide(record, f)).map(([f, value]) => ({ field: f, label: defs.get(f)?.label ?? f.replaceAll('_', ' '), value: money && value !== null && defs.get(f)?.kind === 'money' ? { amount: tidy('numeric', String(value)), currency: money } : value })), askedBy: who.get(r.asked_by)!,
        why: [r.note?.trim().replace(/([^.!?])$/, '$1.'), again ? 'It changed after your last yes, so it needs a new one.' : null, `${live.filter((s) => s.status === 'approved').length} of ${live.length} have agreed.`].filter(Boolean).join(' '), canUndo: false, ...(mine[0]?.escalate_at ? { dueAt: new Date(mine[0].escalate_at).toISOString() } : {}), seen: fingerprint(facts, mine) });
    }
    return { waiting: out as never, ...(all.length > most ? { next: pageAfter({ id: page.at(-1)!.id }) } : {}) };
  },
});
