// How customer service is set up: queues, answer times, working hours, macros, help centres and who may sign in to the portal. SPEC.md 6.7.
import { z } from 'zod';
import { broken, notFound, parse, Refused, wrong, type Ref } from '../core/action.ts';
import { action, When } from '../core/define.ts';
import type { MaybeFilter } from '../core/filter.ts';
import { claimName, soundName } from '../core/pages.ts';
import { NOW, type Rows } from '../core/tables.ts';
import { sound } from '../core/where.ts';
import type { Work } from '../core/work.ts';
import { isZone } from '../core/zones.ts';
import { companyName, fill, placesIn } from '../messages/actions.ts';
import { mayContact, peopleAt, personBy } from '../messages/consent.ts';
import { putOn } from '../messages/mail.ts';
import { Hours, soundHours } from '../messages/times.ts';
import { startJob } from '../core/jobs.ts';
import { soundLanguage } from './articles.ts';
import { changeCase, giveTo, moveUp, noteOn, place, PRIORITIES, solve, takeCase, type Case } from './cases.ts';
import { after, type WorkHours } from './clock.ts';
import { setClocks, type Kind } from './clocks.ts';

const active = async (w: Work, id: string): Promise<boolean> => Boolean(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [id]));
const nameOf = (v: string, field = 'name'): string => { const n = v.trim(); if (!n) throw wrong(field, 'needs a name'); return n.slice(0, 200); };

// ---------- queues ----------
export const saveQueue = action('queue.save', {
  shapes: { when: When },
  description: 'Adds or changes a queue: a list of cases that a group of people works on. when says which new cases come here, such as urgent ones or those of one company. memberIds is the full list of people: an empty list means everybody who may answer cases. needsSkills names the skills that somebody needs, and atOnce is the most open cases one person gets. fromMailboxes and fromChannels are the shared mailboxes and the chat or phone lines whose messages open cases here.',
  touches: () => [],
  async run(w, i) {
    const old = i.queueId ? await w.take('queue', i.queueId) : undefined, name = nameOf(i.name);
    if (await w.row('select 1 from app.queue where lower(name) = lower($1) and id is distinct from $2::uuid', [name, i.queueId ?? null])) throw wrong('name', 'another queue has this name');
    if (i.when !== undefined) await sound(w.tx, 'support_case', i.when as MaybeFilter);
    if (i.atOnce !== undefined && (i.atOnce < 1 || i.atOnce > 1000)) throw wrong('atOnce', 'goes from 1 to 1,000');
    if (i.workHoursId && !(await w.look('work_hours', i.workHoursId))) throw wrong('workHoursId', 'there are no such working hours');
    const skills = [...new Set(i.needsSkills ?? [])], members = [...new Set(i.memberIds)];
    if (skills.length && (await w.rows('select 1 from app.skill where id = any ($1::uuid[])', [skills])).length !== skills.length) throw wrong('needsSkills', 'one of these skills doesn\'t exist. Skills are given to people with user.update');
    for (const id of members) { if (!(await active(w, id))) throw wrong('memberIds', 'one of these people isn\'t there, or was switched off'); if (await w.around.permissions.mayDo(w.tx, id, 'case.reply', [])) throw wrong('memberIds', `${(await w.look('app_user', id))!.name} may not answer cases. Give them a role that does first`); }
    const values = { name, ...(i.when === undefined ? {} : { when_true: i.when }), ...(i.needsSkills ? { needs_skills: skills } : {}), ...(i.workHoursId === undefined ? {} : { work_hours_id: i.workHoursId }), ...(i.isOn === undefined ? {} : { is_on: i.isOn }) };
    const id = old ? (await w.set('queue', old.id, values), old.id) : await w.add('queue', values), have = await w.rows<Rows['queue_member']>('select * from app.queue_member where queue_id = $1 for update', [id]), most = i.atOnce ?? have[0]?.at_once ?? 5;
    for (const h of have) if (!members.includes(h.user_id)) await w.remove('queue_member', { queue_id: id, user_id: h.user_id }); else if (i.atOnce && h.at_once !== i.atOnce) await w.set('queue_member', { queue_id: id, user_id: h.user_id }, { at_once: i.atOnce });
    for (const user_id of members) if (!have.some((h) => h.user_id === user_id)) await w.add('queue_member', { queue_id: id, user_id, at_once: most });
    if (i.fromMailboxes) await sources(w, id, 'mailbox', [...new Set(i.fromMailboxes)]);
    if (i.fromChannels) await sources(w, id, 'channel_account', [...new Set(i.fromChannels)]);
    return { type: 'queue', id };
  },
});
/** The full list of mailboxes or lines that feed a queue. */
async function sources(w: Work, queueId: string, type: 'mailbox' | 'channel_account', ids: readonly string[]): Promise<void> {
  const field = type === 'mailbox' ? 'fromMailboxes' : 'fromChannels', have = await w.rows<{ id: string }>('select source_id as id from app.queue_source where queue_id = $1 and source_type = $2', [queueId, type]);
  for (const h of have) if (!ids.includes(h.id)) await w.remove('queue_source', { source_type: type, source_id: h.id });
  for (const id of ids) {
    const from = await w.look(type, id), other = await w.look('queue_source', { source_type: type, source_id: id });
    if (!from) throw wrong(field, type === 'mailbox' ? 'there is no such mailbox' : 'there is no such line');
    // The mail of one person is private, so it never becomes cases by itself.
    if (type === 'mailbox' && !(from as Rows['mailbox']).team_id) throw wrong(field, `${(from as Rows['mailbox']).address} belongs to one person. Only a shared mailbox can feed a queue`);
    if (other && other.queue_id !== queueId) throw wrong(field, `this feeds the queue "${(await w.look('queue', other.queue_id))!.name}" already`);
    if (!other) await w.add('queue_source', { source_type: type, source_id: id, queue_id: queueId, since: NOW as typeof NOW });
  }
}

// ---------- answer times ----------
export const saveTarget = action('service_target.save', {
  shapes: { stopsWhile: z.array(z.enum(['new', 'open', 'waiting'])) },
  description: 'Promises how fast customers get an answer. Each line is for one priority and one kind: first answer or solved. Lines with the same name belong together, such as "Standard" and "Gold": a contract names the set that counts for its cases, and the oldest set counts for everybody else. minutes are counted in the working hours of workHoursId, and stopsWhile says in which status the time stands still. warnAt is the share of the time after which the owner is warned, such as 0.8. When the time is over, the case moves up to escalateTo.',
  touches: () => [],
  async run(w, i) {
    const name = nameOf(i.name), priority = i.priority.trim().toLowerCase(), stops = i.stopsWhile?.map((s) => s.trim().toLowerCase());
    if (!(PRIORITIES as readonly string[]).includes(priority)) throw wrong('priority', `is one of ${PRIORITIES.join(', ')}`);
    if (i.minutes < 1 || i.minutes > 525_600) throw wrong('minutes', 'goes from 1 minute to 525,600, which is a year');
    if (i.warnAt !== undefined && (i.warnAt <= 0 || i.warnAt > 1)) throw wrong('warnAt', 'is a share of the time, such as 0.8');
    if (stops?.some((s) => !['new', 'open', 'waiting'].includes(s)) || (stops?.includes('open') && stops.includes('new'))) throw wrong('stopsWhile', 'names new, open or waiting, and never both new and open: the time would not run at all');
    if (!(await w.look('work_hours', i.workHoursId))) throw wrong('workHoursId', 'there are no such working hours');
    if (i.escalateTo && !(await active(w, i.escalateTo))) throw wrong('escalateTo', 'there is no such colleague, or this person was switched off');
    const twin = await w.row<{ id: string }>('select id from app.service_target where lower(name) = lower($1) and priority = $2 and kind = $3 and id is distinct from $4::uuid', [name, priority, i.kind, i.targetId ?? null]);
    if (twin) throw broken(`"${name}" has a line for ${priority} and ${i.kind} already. Change it with targetId`, [{ field: 'targetId', why: twin.id }]);
    const values = { name, priority: priority as (typeof PRIORITIES)[number], kind: i.kind as Kind, minutes: i.minutes, work_hours_id: i.workHoursId, ...(i.warnAt === undefined ? {} : { warn_at: String(i.warnAt) }), ...(stops ? { stops_while: stops } : {}), ...(i.escalateTo === undefined ? {} : { escalate_to: i.escalateTo }), ...(i.isOn === undefined ? {} : { is_on: i.isOn }) };
    if (!i.targetId) return { type: 'service_target', id: await w.add('service_target', values) };
    await w.take('service_target', i.targetId); await w.set('service_target', i.targetId, values);
    return { type: 'service_target', id: i.targetId };
  },
});
const Holiday = z.strictObject({ day: z.iso.date(), name: z.string().trim().min(1).max(200) });
export const saveHours = action('work_hours.save', {
  shapes: { week: Hours, holidays: z.array(Holiday).max(1000) },
  description: 'Adds or changes the working hours in one time zone, with the days without work. Answer times count only these hours. week holds the hours of each weekday, such as {"mon": [["09:00", "18:00"]]}, and holidays is the full list. When the hours change, every running answer time is worked out again: the time that was used so far stays used.',
  touches: () => [],
  async run(w, i) {
    const name = nameOf(i.name), week = soundHours(i.week), days = i.holidays ? parse(z.array(Holiday).max(1000), i.holidays, 'holidays') : undefined;
    if (!isZone(i.timeZone)) throw wrong('timeZone', `"${i.timeZone.slice(0, 60)}" is not a time zone. Use a name such as Europe/Berlin`);
    const old = i.workHoursId ? await w.take('work_hours', i.workHoursId) : undefined, all = days ?? (old ? (await w.rows<{ day: string }>('select day::text from app.holiday where work_hours_id = $1', [old.id])) : []);
    try { after({ timeZone: i.timeZone, week: week as WorkHours['week'], holidays: all.map((d) => d.day) }, await w.now(), 1); } catch { throw wrong('week', 'these hours never open'); }
    const values = { name, time_zone: i.timeZone, week }, id = old ? (await w.set('work_hours', old.id, values), old.id) : await w.add('work_hours', values);
    if (days) {
      const want = new Map(days.map((d) => [d.day, d.name])), have = await w.rows<{ day: string; name: string }>('select day::text, name from app.holiday where work_hours_id = $1', [id]);
      for (const h of have) if (!want.has(h.day)) await w.remove('holiday', { work_hours_id: id, day: h.day }); else if (want.get(h.day) !== h.name) await w.set('holiday', { work_hours_id: id, day: h.day }, { name: want.get(h.day)! });
      for (const [day, title] of want) if (!have.some((h) => h.day === day)) await w.add('holiday', { work_hours_id: id, day, name: title });
    }
    return { type: 'work_hours', id };
  },
});

// ---------- macros ----------
const Text = z.string().trim().min(1).max(10_000);
export const MacroStep = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('set'), field: z.string().min(1).max(100).meta({ is: 'field' }), value: z.any().meta({ is: 'value' }) }),
  z.strictObject({ do: z.literal('assign'), giveTo: z.strictObject({ type: z.enum(['app_user', 'queue']), id: z.uuid(), name: z.string().optional() }).meta({ is: 'ref' }).optional() }),
  z.strictObject({ do: z.literal('answer'), body: Text }),
  z.strictObject({ do: z.literal('note'), body: Text }),
  z.strictObject({ do: z.literal('task'), subject: Text, inDays: z.int().min(0).max(365).optional() }),
  z.strictObject({ do: z.literal('escalate'), why: Text }),
  z.strictObject({ do: z.literal('solve'), how: Text }),
]);
export type MacroStep = z.output<typeof MacroStep>;
/** A macro never does more than its person may do step by step. */
const RIGHT: Readonly<Record<MacroStep['do'], string>> = { set: 'case.update', assign: 'case.assign', answer: 'case.reply', note: 'activity.log', task: 'task.create', escalate: 'case.escalate', solve: 'case.solve' };
/** What an answer can fill in by itself. */
export const CASE_PLACES = ['contact.name', 'contact.first_name', 'account.name', 'user.name', 'company.name', 'case.number', 'case.subject'];
export const saveMacro = action('macro.save', {
  shapes: { steps: z.array(MacroStep).min(1).max(20) },
  description: 'Saves several steps for cases as one click. Each step is one of: set (a field and its value), assign (to a colleague or a queue, or to the next free person), answer (a prepared text), note, task (with inDays), escalate, solve. An answer is only prepared: somebody reads it and sends it. The text may hold {{contact.first_name}}, {{contact.name}}, {{account.name}}, {{user.name}}, {{company.name}}, {{case.number}} and {{case.subject}}.',
  touches: () => [],
  async run(w, i) {
    const steps = parse(z.array(MacroStep).min(1).max(20), i.steps, 'steps'), name = nameOf(i.name);
    for (const [n, s] of steps.entries()) {
      const at = `steps.${n}`;
      if (s.do === 'set' && ['status', 'owner_id'].includes(s.field)) throw wrong(`${at}.field`, 'use the steps assign, solve or escalate for this');
      if (s.do === 'set') await sound(w.tx, 'support_case', { field: s.field, is: 'filled' } as MaybeFilter);
      if (s.do === 'assign' && s.giveTo && !(await w.look(s.giveTo.type, s.giveTo.id))) throw wrong(`${at}.giveTo`, 'there is no such colleague or queue');
      if (s.do === 'answer') { const strange = placesIn(s.body).filter((p) => !CASE_PLACES.includes(p)); if (strange.length) throw wrong(`${at}.body`, `there is no place called {{${strange[0]!.slice(0, 60)}}}`); }
    }
    if (steps.some((s, n) => s.do === 'solve' && n < steps.length - 1 && steps.slice(n + 1).some((x) => x.do !== 'task' && x.do !== 'note'))) throw wrong('steps', 'a case that is solved takes only notes and tasks after that');
    const values = { name, steps, ...(i.isOn === undefined ? {} : { is_on: i.isOn }) };
    if (!i.macroId) return { type: 'macro', id: await w.add('macro', values) };
    await w.take('macro', i.macroId); await w.set('macro', i.macroId, values);
    return { type: 'macro', id: i.macroId };
  },
  differences: (i, s) => (s.name === i.name.trim() && (s.steps as unknown[]).length === i.steps.length ? [] : ['steps']),
});
/** The words of an answer with the names of this case in them. */
export async function fillFor(w: Work, c: Case, text: string): Promise<string> {
  const person = c.contact_id ? await w.look('contact', c.contact_id) : undefined, name = person?.name ?? c.from_name ?? '', me = w.by ? await w.look('app_user', w.by) : undefined;
  return fill(text, { 'contact.name': name, 'contact.first_name': name.split(/\s+/)[0], 'account.name': c.account_id ? (await w.look('account', c.account_id))?.name : '', 'user.name': me?.name, 'company.name': await companyName(w.tx), 'case.number': String(c.number), 'case.subject': c.subject });
}
export const runMacro = action('macro.run', {
  description: 'Runs a macro on one case: all of its steps, or none when one of them can\'t be done. An answer in it is only prepared: it stands in the reply box of the case until somebody sends it. One undo takes everything back.',
  touches: (i) => [{ type: 'support_case', id: i.caseId, need: 'write' }],
  async run(w, i) {
    const m = await w.look('macro', i.macroId), first = await takeCase(w, i.caseId), ref: Ref = { type: 'support_case', id: first.id };
    if (!m) throw notFound('macro'); if (!m.is_on) throw broken('this macro is switched off');
    const steps = parse(z.array(MacroStep), m.steps, 'steps');
    for (const name of new Set(steps.map((s) => RIGHT[s.do]))) { const no = w.by ? await w.around.permissions.mayDo(w.tx, w.by, name, [{ ...ref, need: 'write' }], w.actor) : null; if (no) throw no instanceof Refused ? no : new Refused(`this macro holds a step that this person may not do: ${no}`, 'not_allowed', { rule: name }); }
    if (first.status === 'closed') throw broken(`case ${first.number} is closed`);
    for (const s of steps) {
      const c = await takeCase(w, first.id);
      if (s.do === 'set') { if (s.field === 'queue_id' && s.value) await place(w, c.id, String(s.value), 'moved'); else await changeCase(w, c.id, {}, { [s.field]: s.value }); }
      else if (s.do === 'assign') { if (s.giveTo?.type === 'app_user') { if (c.owner_id !== s.giveTo.id) await giveTo(w, c, s.giveTo.id); } else if (s.giveTo || !c.owner_id) await place(w, c.id, s.giveTo?.id ?? c.queue_id, 'given'); }
      else if (s.do === 'answer') await changeCase(w, c.id, { answer_draft: await fillFor(w, c, s.body) });
      else if (s.do === 'note') await noteOn(w, c.id, m.name, await fillFor(w, c, s.body));
      else if (s.do === 'task') { const at = new Date((await w.now()).getTime() + (s.inDays ?? 1) * 86_400_000).toISOString(), id = await w.add('activity', { kind: 'task', subject: s.subject, happened_at: NOW as typeof NOW, due_at: at, owner_id: c.owner_id ?? w.by }); await putOn(w, id, [ref]); w.tell({ type: 'activity', id }, 'task.created'); }
      else if (s.do === 'escalate') { await moveUp(w, c, null, s.why); w.tell(ref, 'case.escalated'); }
      else { await solve(w, c, s.how); w.tell(ref, 'case.solved'); }
    }
    await setClocks(w, [first.id]);
    w.tell(ref, 'case.changed');
    return ref;
  },
  differences: false,
});

// ---------- help centres and the portal ----------
export const saveSite = action('help_site.save', {
  description: 'Adds or changes a help centre: its name, its languages with the main one first, and whether visitors can open it. host is the word in its address, such as "acme" in https://…/acme/help. Without one it is the name of the company. Articles are written with article.draft.',
  touches: () => [],
  async run(w, i) {
    const old = i.siteId ? await w.take('help_site', i.siteId) : undefined, name = nameOf(i.name), host = i.host?.trim().toLowerCase(), languages = i.languages ? [...new Set(i.languages.map((l) => l.trim()))] : undefined;
    if (languages && (!languages.length || languages.some((l) => !soundLanguage(l)))) throw wrong('languages', 'needs codes such as en, de or pt-BR');
    if (languages && old) { const used = (await w.rows<{ l: string }>('select distinct v.language as l from app.article a join app.article_version v on v.article_id = a.id and v.version_no = a.live_version where a.site_id = $1', [old.id])).map((r) => r.l).filter((l) => !languages.includes(l)); if (used.length) throw broken(`there are live articles in ${used.join(', ')}, so this language stays`); }
    if (host) {
      if (host.includes('.')) throw wrong('host', 'an address of your own needs a certificate, and this isn\'t there yet. Choose one word, such as "acme"');
      if (!soundName(host)) throw wrong('host', 'takes 3 to 63 small letters, digits and hyphens');
      if (await w.row('select 1 from app.help_site where host = $1 and id is distinct from $2::uuid', [host, i.siteId ?? null])) throw wrong('host', 'another help centre of yours has this name');
      if (!(await claimName(w.tx, host))) throw wrong('host', 'this name is taken');
    }
    const values = { name, ...(host === undefined ? (old ? {} : { host: '' }) : { host }), ...(languages ? { languages } : {}), ...(i.isOn === undefined ? {} : { is_on: i.isOn }) };
    if (!old) { if (!host && await w.row(`select 1 from app.help_site where host = ''`)) throw wrong('host', 'a second help centre needs a name of its own in its address'); return { type: 'help_site', id: await w.add('help_site', { ...values, host: host ?? '' }) }; }
    await w.set('help_site', old.id, values);
    return { type: 'help_site', id: old.id };
  },
  differences: (i, s) => [...(s.name === i.name.trim() ? [] : ['name']), ...(i.isOn === undefined || s.is_on === i.isOn ? [] : ['is on'])],
});
export const inviteToPortal = action('portal_user.invite', {
  description: 'Invites a person at a customer to the portal, where they see their own cases and contracts and nothing else. They get an email with a link to set up a passkey. Needs an email address of this person.',
  touches: (i) => [{ type: 'contact', id: i.contactId, need: 'read' }],
  async run(w, i) {
    const p = await personBy(w.tx, i.contactId);
    if (!p || p.type !== 'contact') throw notFound('person'); if (!p.email) throw broken('there is no email address of this person');
    const may = await mayContact(w.tx, { channel: 'email', purpose: 'service', address: p.email, people: [p, ...((await peopleAt(w.tx, [p.email])).get(p.email) ?? []).filter((x) => x.id !== p.id)] });
    if (!may.may) throw new Refused(may.why, 'no_consent', { why: may.why });
    const old = await w.row<Rows['portal_user']>('select * from app.portal_user where email = $1 for update', [p.email]);
    if (old && old.status !== 'off') throw broken(old.contact_id === p.id ? `this person ${old.status === 'active' ? 'has a sign-in already' : 'was invited already'}` : 'this email address belongs to the sign-in of another person');
    const id = old ? (await w.set('portal_user', old.id, { status: 'invited', contact_id: p.id }), old.id) : await w.add('portal_user', { contact_id: p.id, email: p.email });
    await startJob(w, 'portal.invite', { portalUserId: id }, { record: { type: 'portal_user', id } });
    return { type: 'portal_user', id };
  },
  differences: (_i, s) => (s.status === 'invited' ? [] : ['status']),
});
export const switchOff = action('portal_user.switch_off', {
  description: 'Takes the sign-in to the portal away from a person. It works at once, also when they are signed in right now. Their cases stay.',
  touches: () => [],
  async run(w, i) {
    const u = await w.take('portal_user', i.portalUserId);
    if (u.status === 'off') throw broken('this sign-in is switched off already');
    await w.set('portal_user', u.id, { status: 'off' });
    return { type: 'portal_user', id: u.id };
  },
  differences: (_i, s) => (s.status === 'off' ? [] : ['status']),
});
