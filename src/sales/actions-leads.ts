// Scoring leads and giving them to the right person.
import { z } from 'zod';
import { broken, notFound, parse, Refused, wrong } from '../core/action.ts';
import { action } from '../core/define.ts';
import { startJob } from '../core/jobs.ts';
import { sound } from '../core/where.ts';
import { GROUP_KINDS } from '../access/actions.ts';
import { Factor, give, liveModel, testModel, writeScores } from './leads.ts';

export const scoreLead = action('lead.score', {
  description: 'Works out how promising a lead is, from 0 to 100, with every reason and its points. The score stands on the lead in record.get, under panels. It happens by itself when a lead changes, so call it only when somebody wants the newest number now.',
  async run(w, i) {
    if (!(await liveModel(w.tx, 'lead'))) throw broken('nobody has said yet what makes a good lead. An admin does that with score_model.publish');
    await w.take('lead', i.leadId); await writeScores(w, 'lead', [i.leadId], true);
    return { type: 'lead', id: i.leadId };
  },
  differences: false,
});
export const routeLead = action('lead.route', {
  description: 'Gives a lead to the colleague who fits: by the routing rules in their order, then by skill, working hours and how much each one has to do. Somebody who had this lead and didn\'t answer in time is left out.',
  async run(w, i) {
    if (!(await give(w, i.leadId))) throw broken('no routing rule fits this lead, or nobody is left who could take it. Give it to somebody with record.change_owner');
    w.tell({ type: 'lead', id: i.leadId }); w.tell({ type: 'lead', id: i.leadId }, 'record.owner_changed');
    return { type: 'lead', id: i.leadId };
  },
  differences: (_i, s) => (s.owner_id ? [] : ['owner']),
});
export const acceptAssignment = action('assignment.accept', {
  description: 'Says that you take over the lead that you were given. The clock stops, and it doesn\'t move on to somebody else. An email, a call or a note to the lead counts as well.',
  async run(w, i) {
    const a = await w.take('assignment', i.assignmentId);
    if (a.user_id !== w.by) throw new Refused('only the person who was given the lead can take it over', 'not_allowed', { rule: 'owner' });
    if (a.moved_on_at) throw broken('this lead went to somebody else already');
    if (a.answered_at) throw broken('you took this lead over already');
    await w.set('assignment', i.assignmentId, { answered_at: await w.now() });
    return { type: 'assignment', id: i.assignmentId };
  },
  differences: (_i, s) => (s.answered_at ? [] : ['answer']),
});
export const publishModel = action('score_model.publish', {
  shapes: { factors: z.array(Factor).min(1).max(50) },
  description: 'Puts a new way of scoring live. Each factor has a reason in plain words, its points, and either when, a condition on the record, or happened, something on the timeline: {"why": "wrote to us", "points": 30, "happened": {"kind": "email", "days": 14}}. The product tests it on old leads first and keeps the result with the model. All open leads get their new score within an hour.',
  touches: () => [],
  async run(w, i) {
    if (i.type !== 'lead') throw wrong('type', 'only leads are scored');
    const factors = parse(z.array(Factor).min(1).max(50), i.factors, 'factors');
    for (const [n, f] of factors.entries()) if (f.when) try { await sound(w.tx, i.type, f.when); } catch (e) { throw wrong(`factors.${n}.when`, (e as Error).message); }
    const last = await w.row<{ n: number }>('select coalesce(max(version_no), 0)::int as n from app.score_model where object_type = $1', [i.type]);
    for (const m of await w.rows<{ id: string }>('select id from app.score_model where object_type = $1 and is_live for update', [i.type])) await w.set('score_model', m.id, { is_live: false });
    const id = await w.add('score_model', { object_type: i.type, version_no: last!.n + 1, factors: factors as never, tested: await testModel(w.tx, factors) as never, is_live: true });
    await startJob(w, 'leads.score', {}, { record: { type: 'score_model', id } });
    return { type: 'score_model', id };
  },
  async afterUndo(w) { await startJob(w, 'leads.score', {}); },
  differences: (_i, s) => (s.is_live ? [] : ['live']),
});
export const saveRule = action('routing_rule.save', {
  description: 'Sets who gets which new lead. The rules are tried in the order of place, and the first whose when fits decides. giveTo names a colleague, a team or a territory, and inside a team the one with the least to do gets it. skill is a word that this person needs to have. After answerMinutes of working time without an answer the lead moves to the next person. isOn false switches the rule off.',
  touches: () => [],
  async run(w, i) {
    if (i.type !== 'lead') throw wrong('type', 'only leads are given out by rules. Cases have queues');
    const kind = GROUP_KINDS[i.giveTo.type];
    if (!kind || kind === 'role') throw wrong('giveTo', 'give it to a person, a team or a territory');
    if (!(await w.look(kind === 'user' ? 'app_user' : kind, i.giveTo.id))) throw notFound(kind === 'user' ? 'colleague' : kind);
    if (i.answerMinutes !== undefined && (i.answerMinutes < 1 || i.answerMinutes > 10_080)) throw wrong('answerMinutes', 'between a minute and a week');
    await sound(w.tx, 'lead', i.when);
    const skill = i.skill?.trim() ? await w.row<{ id: string }>('select id from app.skill where lower(name) = lower($1)', [i.skill.trim()]) : null;
    if (i.skill?.trim() && !skill) throw wrong('skill', 'nobody has this skill. Give it to a colleague first with user.update');
    const values = { object_type: i.type, place: i.place, when_true: i.when, give_to_kind: kind, give_to: i.giveTo.id, answer_minutes: i.answerMinutes ?? null, skill_id: skill?.id ?? null, is_on: i.isOn ?? true };
    if (i.ruleId) { await w.take('routing_rule', i.ruleId); await w.set('routing_rule', i.ruleId, values); return { type: 'routing_rule', id: i.ruleId }; }
    return { type: 'routing_rule', id: await w.add('routing_rule', values) };
  },
  differences: (i, s) => (s.place === i.place ? [] : ['place']),
});
