// How sure a lead is, with its reasons, and who should call it back. SPEC.md 6.5.
import { z } from 'zod';
import { broken, type Tx } from '../core/action.ts';
import { When } from '../core/define.ts';
import type { Runtime } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { alive, extraFields, meets, where } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { tableOf } from '../core/names.ts';
import { byItself } from '../core/itself.ts';
import { remember } from '../objects/save.ts';
import { isOpen, WORKDAYS } from '../messages/times.ts';
import type { OpenHours } from '../messages/ports.ts';

const Happened = z.strictObject({ kind: z.enum(['email', 'message', 'call', 'meeting', 'any']), days: z.int().min(1).max(365), fromThem: z.boolean().default(true) });
export const Factor = z.strictObject({ why: z.string().trim().min(1).max(200), points: z.number().min(-100).max(100), when: When.optional(), happened: Happened.optional() }).refine((f) => Boolean(f.when) !== Boolean(f.happened), { message: 'needs either when or happened' });
export type Factor = z.output<typeof Factor>;
export interface Score { score: number; reasons: { why: string; points: number }[] }
/** What a new customer starts with. It is a first guess, and the test against old leads shows how good it is. */
export const FIRST_FACTORS: readonly Factor[] = [
  { why: 'wrote to us in the last 14 days', points: 30, happened: { kind: 'any', days: 14, fromThem: true } }, { why: 'met us in the last 30 days', points: 25, happened: { kind: 'meeting', days: 30, fromThem: false } },
  { why: 'names a company', points: 15, when: { field: 'company', is: 'filled' } }, { why: 'left a phone number', points: 10, when: { field: 'phone', is: 'filled' } }, { why: 'left an email address', points: 10, when: { field: 'email', is: 'filled' } },
  { why: 'somebody qualified it', points: 20, when: { field: 'status', is: '=', value: 'qualified' } },
];
/** The questions of a model as columns of one query, so a thousand records cost one trip. */
async function asked(tx: Tx, type: string, factors: readonly Factor[], params: unknown[], when = 'now()'): Promise<string> {
  const extra = await extraFields(tx, type);
  return factors.map((f) => {
    if (f.when) return `(${where(type, f.when, extra, params)})`;
    const h = f.happened!; return `exists (select 1 from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_id = r.id and a.kind ${h.kind === 'any' ? `in ('email', 'message', 'call', 'meeting')` : `= '${h.kind}'`} and a.happened_at between ${when} - interval '${h.days} days' and ${when}${h.fromThem ? ' and a.from_outside' : ''})`;
  }).join(', ');
}
export async function scoresOf(tx: Tx, type: string, factors: readonly Factor[], ids: readonly string[]): Promise<Map<string, Score>> {
  const params: unknown[] = [ids], rows = (await tx.query<{ id: string; fits: (boolean | null)[] }>(`select r.id, array[${await asked(tx, type, factors, params)}]::boolean[] as fits from app."${tableOf(type)}" r where r.id = any ($1::uuid[])`, params)).rows;
  return new Map(rows.map((r) => { const reasons = factors.filter((_, i) => r.fits[i]).map((f) => ({ why: f.why, points: f.points })), sum = reasons.reduce((n, x) => n + x.points, 0); return [r.id, { score: Math.max(0, Math.min(100, sum)), reasons: reasons.length ? reasons : [{ why: 'none of the signs fits yet', points: 0 }] }]; }));
}
export const liveModel = async (tx: Tx, type: string): Promise<{ id: string; factors: Factor[] } | undefined> => (await tx.query<{ id: string; factors: Factor[] }>('select id, factors from app.score_model where object_type = $1 and is_live order by version_no desc limit 1', [type])).rows[0];
/** Writes the scores that changed, and tells about them. */
export async function writeScores(w: Work, type: string, ids: readonly string[], tellAll = false): Promise<number> {
  const m = await liveModel(w.tx, type);
  if (!m || !ids.length) return 0;
  const now = await scoresOf(w.tx, type, m.factors, ids), old = new Map((await w.rows<{ record_id: string; score: string; reasons: unknown; model_id: string }>('select record_id, score::text, reasons, model_id from app.record_score where record_type = $1 and record_id = any ($2::uuid[]) for update', [type, ids])).map((r) => [r.record_id, r]));
  let n = 0;
  for (const [id, s] of now) {
    const was = old.get(id), key = { record_type: type, record_id: id }, row = { model_id: m.id, score: String(s.score), reasons: s.reasons as never, made_at: await w.now() };
    const same = was && Number(was.score) === s.score && JSON.stringify(was.reasons) === JSON.stringify(s.reasons) && was.model_id === m.id;
    if (!same) { if (was) await w.set('record_score', key, row); else await w.add('record_score', { ...key, ...row }); n += 1; }
    if (tellAll || !same) w.tell({ type, id }, 'lead.scored');
  }
  return n;
}
/** How the model would have done on leads whose end is known. It is written next to the model, also when it looks bad. */
export async function testModel(tx: Tx, factors: readonly Factor[]): Promise<{ leads: number; became: number; aboveHalf: number; becameAbove: number; words: string }> {
  const params: unknown[] = [], cols = await asked(tx, 'lead', factors, params, 'r.changed_at');
  const rows = (await tx.query<{ won: boolean; fits: (boolean | null)[] }>(`select r.status = 'converted' as won, array[${cols}]::boolean[] as fits from app.lead r where ${alive('lead')} and r.status in ('converted', 'not a fit') order by r.changed_at desc limit 5000`, params)).rows;
  const scored = rows.map((r) => ({ won: r.won, s: factors.reduce((n, f, i) => (r.fits[i] ? n + f.points : n), 0) })), high = scored.filter((r) => r.s >= 50), became = scored.filter((r) => r.won).length, highWon = high.filter((r) => r.won).length, part = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'none');
  return { leads: rows.length, became, aboveHalf: high.length, becameAbove: highWon, words: rows.length < 30 ? `Only ${rows.length} old leads have an end, which is too few for a test` : `Of ${high.length} old leads above 50 points, ${part(highWon, high.length)} became customers. Of the other ${rows.length - high.length} it was ${part(became - highWon, rows.length - high.length)}` };
}

interface Candidate { id: string; load: number; open: boolean; hours: OpenHours; zone: string; last: string | null }
/** Colleagues who could take it: they have the skill, they work now if anybody does, and they have the least to do. */
async function candidates(tx: Tx, rule: Rows['routing_rule'], without: readonly string[], now: Date): Promise<Candidate[]> {
  const who = rule.give_to_kind === 'user' ? 'u.id = $1' : rule.give_to_kind === 'team' ? 'u.team_id = $1' : 'exists (select 1 from app.territory_member m where m.territory_id = $1 and m.user_id = u.id)';
  const rows = (await tx.query<{ id: string; load: number; hours: OpenHours | null; zone: string | null; last: string | null }>(`select u.id, (select count(*)::int from app.lead l where l.owner_id = u.id and l.deleted_at is null and l.status not in ('converted', 'not a fit')) as load,
      m.open_hours as hours, m.time_zone as zone, (select max(a.given_at) from app.assignment a where a.user_id = u.id) as last
    from app.app_user u left join lateral (select open_hours, time_zone from app.mailbox b where b.user_id = u.id and b.status <> 'off' order by b.id limit 1) m on true
    where u.status = 'active' and not u.id = any ($2::uuid[]) and ${who} and ($3::uuid is null or exists (select 1 from app.user_skill k where k.user_id = u.id and k.skill_id = $3)) order by u.id`, [rule.give_to, without, rule.skill_id])).rows;
  const all = rows.map((r) => { const hours = r.hours ?? WORKDAYS, zone = r.zone ?? 'UTC'; return { id: r.id, load: r.load, hours, zone, last: r.last, open: r.hours === null || isOpen(hours, zone, now, new Date(now.getTime() + 60_000)) }; });
  const inside = all.filter((c) => c.open);
  return (inside.length ? inside : all).sort((a, b) => a.load - b.load || String(a.last ?? '').localeCompare(String(b.last ?? '')) || (a.id < b.id ? -1 : 1));
}
/** The clock runs only while this person works. */
export function answerBy(now: Date, minutes: number, hours: OpenHours, zone: string): Date {
  const step = 5; let left = minutes, at = now.getTime() - (now.getTime() % 60_000);
  for (let i = 0; i < 14 * 24 * 12 && left > 0; i += 1, at += step * 60_000) if (isOpen(hours, zone, new Date(at), new Date(at + step * 60_000))) left -= step;
  return new Date(left > 0 ? now.getTime() + minutes * 60_000 : at + left * 60_000);
}
/** Gives a lead to the person who fits best. Everybody who had it and didn't answer is left out. */
export async function give(w: Work, leadId: string): Promise<{ userId: string } | null> {
  const lead = await w.take('lead', leadId), now = await w.now();
  if (['converted', 'not a fit'].includes(lead.status ?? 'new')) throw broken(`this lead is ${lead.status} already`);
  const had = await w.rows<{ id: string; user_id: string; waits: boolean }>(`select id, user_id, answered_at is null and moved_on_at is null as waits from app.assignment where record_type = 'lead' and record_id = $1 order by id for update`, [leadId]);
  for (const r of await w.rows<Rows['routing_rule']>(`select * from app.routing_rule where object_type = 'lead' and is_on order by place, id`)) {
    if (!(await meets(w.tx, 'lead', leadId, r.when_true as never, now))) continue;
    const c = (await candidates(w.tx, r, had.map((h) => h.user_id), now))[0];
    if (!c) continue;
    for (const h of had.filter((x) => x.waits)) await w.set('assignment', h.id, { moved_on_at: now });
    if (lead.owner_id !== c.id) { await w.set('lead', leadId, { owner_id: c.id }); await remember(w, 'lead', leadId, 'owner_id', lead.owner_id ?? null, c.id); }
    await w.add('assignment', { record_type: 'lead', record_id: leadId, user_id: c.id, rule_id: r.id, given_at: now, answer_by: r.answer_minutes ? answerBy(now, r.answer_minutes, c.hours, c.zone) : null });
    return { userId: c.id };
  }
  return null;
}
/** Leads that waited too long go to the next person. When nobody is left, the lead stays, and an admin hears about it. */
export async function passOnLate(tx: Tx, rt: Runtime): Promise<void> {
  for (const a of (await tx.query<{ id: string; record_id: string }>(`select id, record_id from app.assignment where answered_at is null and moved_on_at is null and answer_by < now() and record_type = 'lead' order by answer_by limit 100 for update skip locked`)).rows)
    await byItself(tx, rt, 'duty', async (w) => {
      const lead = (await w.row<{ status: string }>('select status from app.lead where id = $1 and deleted_at is null', [a.record_id]));
      if (!lead || ['converted', 'not a fit'].includes(lead.status)) { await w.set('assignment', a.id, { moved_on_at: await w.now() }); return; }
      if (await give(w, a.record_id)) { w.tell({ type: 'lead', id: a.record_id }, 'lead.routed'); w.tell({ type: 'lead', id: a.record_id }, 'record.owner_changed'); } else { await w.set('assignment', a.id, { answer_by: null }); w.tell({ type: 'lead', id: a.record_id }, 'lead.unanswered'); }
    });
}
