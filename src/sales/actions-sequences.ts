// Sequences: writing them, starting them for people, and stopping them.
import { z } from 'zod';
import { broken, notFound, parse, wrong } from '../core/action.ts';
import { action } from '../core/define.ts';
import { startJob } from '../core/jobs.ts';
import { personBy } from '../messages/consent.ts';
import { mailboxOf } from '../messages/outbound.ts';
import { Hours, soundHours, WORKDAYS } from '../messages/times.ts';
import { end } from './sequences.ts';

const Step = z.strictObject({ kind: z.enum(['email', 'call', 'task', 'message']), waitDays: z.int().min(0).max(365).default(0), templateId: z.uuid().optional(), words: z.string().trim().min(1).max(1000).optional() });
export const saveSequence = action('sequence.save', {
  shapes: { steps: z.array(Step).min(1).max(50), sendHours: Hours },
  description: 'Writes a sequence: emails, text messages, calls and tasks with days between them. steps is the full list, such as [{"kind": "email", "waitDays": 0, "templateId": "…"}, {"kind": "call", "waitDays": 3, "words": "Ask about the demo"}]. An email needs a template. A call or a task becomes a task for the sender. sendHours are the hours in which the reader gets it, in their own time zone. mostADay is 50 when it is not given. People who are in it already finish the version that they began with.',
  touches: () => [],
  async run(w, i) {
    const steps = parse(z.array(Step).min(1).max(50), i.steps, 'steps'), hours = Object.keys(i.sendHours).length ? soundHours(i.sendHours) : WORKDAYS; let quiet = 1;
    if (i.mostADay !== undefined && (i.mostADay < 1 || i.mostADay > 500)) throw wrong('mostADay', 'between 1 and 500');
    for (const [n, s] of steps.entries()) {
      const at = `steps.${n}`, sends = s.kind === 'email' || s.kind === 'message', t = s.templateId ? await w.look('template', s.templateId) : undefined; quiet += s.waitDays;
      if (s.templateId && (!t || t.deleted_at)) throw wrong(`${at}.templateId`, 'there is no such template');
      if (s.kind === 'email' && t?.channel !== 'email') throw wrong(`${at}.templateId`, 'an email needs a template for emails');
      if (s.kind === 'message' && t && t.channel !== 'sms') throw wrong(`${at}.templateId`, 'a text message needs a template for text messages');
      if (s.kind !== 'email' && !t && !s.words) throw wrong(`${at}.words`, s.kind === 'message' ? 'what should it say?' : 'what should the person do?');
      if (sends && quiet < 1) throw wrong(`${at}.waitDays`, 'nobody gets two messages on one day. Wait at least one day after the message before');
      if (sends) quiet = 0;
    }
    const old = i.sequenceId ? await w.take('sequence', i.sequenceId) : undefined, version = (old?.version_no ?? 0) + 1;
    const values = { name: i.name.trim(), version_no: version, send_hours: hours as never, most_a_day: i.mostADay ?? old?.most_a_day ?? 50, is_on: i.isOn ?? old?.is_on ?? true }, id = old ? old.id : await w.add('sequence', values);
    if (old) await w.set('sequence', id, values);
    for (const [n, s] of steps.entries()) await w.add('sequence_step', { sequence_id: id, version_no: version, n: n + 1, kind: s.kind, wait_days: s.waitDays, template_id: s.templateId ?? null, words: s.words ?? null });
    return { type: 'sequence', id };
  },
  differences: (i, s) => (s.name === i.name.trim() ? [] : ['name']),
});
export const startPeopleIn = action('sequence.start_people', {
  description: 'Starts a sequence for people, in the name of the person who asks. people are leads and contacts. Whoever said no, has no address or is in another sequence is left out, and the result lists them with the reason. It stops for each person at their first answer, a meeting or a deal.',
  touches: (i) => i.people.map((p) => ({ ...p, need: 'read' as const })),
  async run(w, i) {
    const s = await w.look('sequence', i.sequenceId);
    if (!s) throw notFound('sequence');
    if (!s.is_on) throw broken('this sequence is switched off');
    if (!w.by) throw broken('a sequence goes out in the name of a person');
    if (!i.people.length) throw wrong('people', 'needs at least one person');
    if (i.people.some((p) => p.type !== 'lead' && p.type !== 'contact')) throw wrong('people', 'only leads and contacts get a sequence');
    const kinds = new Set((await w.rows<{ kind: string }>('select kind from app.sequence_step where sequence_id = $1 and version_no = $2', [s.id, s.version_no])).map((x) => x.kind));
    if (kinds.has('email') && !(await mailboxOf(w.tx, w.by))) throw broken('your mailbox isn\'t connected. Connect it first with mailbox.connect');
    if (kinds.has('message') && !(await w.row(`select 1 from app.channel_account where channel = 'sms' and is_on`))) throw broken('no number for text messages is connected');
    const people = [...new Map(i.people.map((p) => [p.id, { type: p.type, id: p.id }])).values()];
    for (const p of people) w.note(p, 'sequence', null, s.name);
    await startJob(w, 'sequence.start', { sequenceId: s.id, people, senderId: w.by }, { record: { type: 'sequence', id: s.id }, total: people.length });
    return { type: 'sequence', id: s.id };
  },
  differences: false,
});
export const stopPerson = action('sequence.stop_person', {
  description: 'Stops a sequence for one person. personRunId stands on the lead or the contact in record.get, under panels. A message that is planned and hasn\'t left yet doesn\'t go out.',
  async run(w, i) {
    const r = await w.take('sequence_person', i.personRunId), p = await personBy(w.tx, r.person_id);
    if (!p) throw notFound('person');
    await w.may({ type: p.type, id: p.id, need: 'write' });
    if (r.status !== 'running') throw broken(`this sequence is over already: ${r.why ?? r.status}`);
    await end(w, r, 'stopped', i.why.trim());
    return { type: 'sequence_person', id: i.personRunId };
  },
  differences: (_i, s) => (s.status === 'stopped' ? [] : ['status']),
});
