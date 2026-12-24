// The mandate is the owner's yes in advance. This file decides whether one act lies inside it. Plain code decides, never an agent.
// An act is one step that reaches somebody outside this project, or a choice that nobody will check again.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const readJson = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback);
export const KINDS = ['spend', 'message', 'offer', 'terms', 'publish', 'data', 'delete', 'decide', 'fill'];
/** Acts that need a service outside: money, mail, signature, website, access. */
export const THROUGH_DOOR = ['spend', 'message', 'offer', 'terms', 'publish', 'data', 'delete'];
export const sha = (text) => createHash('sha256').update(text).digest('hex');
/** The middle of an odd number of marks. One judge alone is too noisy, and an average lets one extreme mark decide. */
export const middle = (marks) => [...marks].sort((a, b) => a - b)[Math.floor(marks.length / 2)];
export const readLog = (root) => { const f = path.join(root, 'owner/acts.jsonl'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
export const readMandate = (root) => ({ mandate: readJson(path.join(root, 'owner/mandate.json'), null), countries: readJson(path.join(root, 'docs/countries.json'), {}), signed: readJson(path.join(root, 'owner/signed.json'), {}), stop: readJson(path.join(root, 'owner/never-again.json'), []),
  realData: (readJson(path.join(root, 'plan/state.json'), {}).tasks?.['7.15']?.notes ?? []).some((n) => /The owner: (yes|ok|okay|agreed)\b/i.test(n)) });

const days = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;
const usd = (x) => `$${Math.round(x).toLocaleString('en-US')}`;
const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s ?? '') && !Number.isNaN(Date.parse(s));

/** `log` holds every act that was carried out. Answers with ok, and with the reason in words that the owner understands. */
export function allows(act, { mandate, countries = {}, signed = {}, stop = [], realData = false }, log = [], today = new Date().toISOString().slice(0, 10), root = '.') {
  const no = (why) => ({ ok: false, why }), yes = (rule) => ({ ok: true, rule });
  const m = mandate;
  if (!m?.signed_by?.trim() || !isDay(m.signed_on)) return no('The mandate is not signed yet.');
  if (m.signed_on > today) return no('The mandate starts later.');
  if (!isDay(m.valid_until) || today > m.valid_until) return no(`The mandate ended on ${m.valid_until}.`);
  if (!act?.what?.trim() || !KINDS.includes(act.kind)) return no(`The mandate doesn't know this kind of act: ${act?.kind}.`);
  const done = log.filter((x) => x.ok), month = today.slice(0, 7);

  if (act.kind === 'spend') {
    const cost = act.usd;
    if (!(cost > 0) || !Number.isFinite(cost)) return no('The act names no amount.');
    if (act.new_bank_details) return no('Bank details have changed, or came in a message. Only you can confirm them.');
    if (act.every && act.every !== 'once' && !act.for) return no('A cost that comes back has to say for which month or year it is.');
    const paid = done.filter((x) => x.act.kind === 'spend'), sum = (list) => list.reduce((s, x) => s + x.act.usd, 0);
    if (sum(paid) + cost > m.money.total_usd) return no(`It would pass the limit of ${usd(m.money.total_usd)} in all.`);
    if (sum(paid.filter((x) => x.day.startsWith(month))) + cost > m.money.month_usd) return no(`It would pass the limit of ${usd(m.money.month_usd)} for one month.`);
    const plan = m.money.planned[act.task];
    if (plan) {
      const same = paid.filter((x) => x.act.task === act.task && (plan.every === 'month' ? x.day.startsWith(month) : plan.every === 'year' ? days(x.day, today) < 330 : true));
      return sum(same) + cost <= plan.most_usd ? yes(`planned purchase, up to ${usd(plan.most_usd)}${plan.every && plan.every !== 'once' ? ` a ${plan.every}` : ''}`) : no(`The plan allows ${usd(plan.most_usd)} for this, and ${usd(sum(same) + cost)} would be spent.`);
    }
    if (cost > m.money.small_usd) return no(`It isn't in the plan, and it costs more than ${usd(m.money.small_usd)}.`);
    if (sum(paid.filter((x) => x.day.startsWith(month) && !m.money.planned[x.act.task])) + cost > m.money.small_month_usd) return no(`Small purchases would pass ${usd(m.money.small_month_usd)} this month.`);
    return yes('small purchase');
  }

  if (act.kind === 'message') {
    const l = m.messages, to = String(act.to ?? '').trim().toLowerCase();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) return no('A message goes to one address.');
    if (stop.includes(to)) return no('This person asked for no more messages.');
    if (!act.says_ai) return no('The message doesn\'t say that an AI agent wrote it.');
    if (act.they_wrote_first || act.works_for_us) return yes('answer, or mail to somebody who works for the company');
    if (!act.stop_line) return no('The message doesn\'t say how to stop.');
    if (!act.reason?.trim()) return no('The message doesn\'t say why it goes to this person.');
    if (countries[act.country]?.rule !== 'allowed') return no(countries[act.country] ? `The country table says for ${act.country}: ${countries[act.country].rule}.` : `The country table has no line for ${act.country ?? 'this country'}.`);
    const mails = done.filter((x) => x.act.kind === 'message' && !x.act.they_wrote_first && !x.act.works_for_us), before = mails.filter((x) => x.act.to.toLowerCase() === to);
    if (before.length > l.reminders) return no(`This person has had ${before.length} messages without an answer.`);
    if (before.length) return days(before.at(-1).day, today) >= l.days_before_reminder ? yes('one reminder') : no(`A reminder waits ${l.days_before_reminder} days.`);
    const first = new Map(); for (const x of mails) if (!first.has(x.act.to.toLowerCase())) first.set(x.act.to.toLowerCase(), x);
    if ([...first.values()].filter((x) => x.day === today).length >= l.new_people_a_day) return no(`Today's limit of ${l.new_people_a_day} new people is reached.`);
    if (first.size >= l.new_people_in_all) return no(`The limit of ${l.new_people_in_all} new people in all is reached.`);
    const last = [...first.keys()].slice(-l.look_at_last), angry = last.filter((x) => stop.includes(x)).length;
    if (last.length >= 20 && angry / last.length > l.most_complaints) return no(`${angry} of the last ${last.length} people complained.`);
    return yes('first message to a new person');
  }

  if (act.kind === 'offer') {
    const o = m.offers, f = path.join(root, o.document);
    if (act.document !== o.document) return no('Only the standard order may go out without you.');
    if (!signed[o.document]) return no('You haven\'t signed the standard order yet.');
    if (!fs.existsSync(f) || sha(fs.readFileSync(f, 'utf8')) !== signed[o.document].sha) return no('The standard order has changed since you signed it.');
    if (act.other_terms) return no('The customer wants other terms.');
    if (!(act.usd_year > 0) || act.usd_year > o.most_usd_year) return no(`An order may be worth up to ${usd(o.most_usd_year)} a year.`);
    if (!(act.months > 0) || act.months > o.most_months) return no(`An order may run for up to ${o.most_months} months.`);
    if (!(act.discount >= 0) || act.discount > o.most_discount) return no(`The discount may be up to ${Math.round(100 * o.most_discount)}%.`);
    return yes('standard order without changes');
  }

  if (act.kind === 'terms') {
    if (act.trains_on_our_data !== false) return no('The supplier may train on our data, or the act doesn\'t say.');
    if (!m.terms.regions.includes(act.region)) return no(`The data would be in ${act.region ?? 'an unknown place'}.`);
    if (act.months > m.terms.most_months) return no(`The terms bind the company for more than ${m.terms.most_months} months.`);
    return yes('standard terms of a supplier');
  }

  if (act.kind === 'publish') {
    if (!Array.isArray(act.claims)) return no('The act doesn\'t list its claims.');
    const bare = act.claims.filter((c) => !c.proof || !fs.existsSync(path.join(root, c.proof)));
    if (bare.length) return no(`No proof on file for: ${bare[0].text ?? 'a claim'}.`);
    const named = (act.names ?? []).filter((n) => !n.consent || !fs.existsSync(path.join(root, n.consent)));
    if (named.length) return no(`No written consent on file from ${named[0].name}.`);
    return yes('every claim has its proof');
  }

  if (act.kind === 'data') {
    if (act.whose === 'our agency') return realData ? yes('you said yes in task 7.15') : no('Real data waits for your yes in task 7.15.');
    if (!act.paper || !fs.existsSync(path.join(root, act.paper))) return no('No signed agreement for this data is on file.');
    return yes('data with a signed agreement');
  }

  if (act.kind === 'delete') {
    if (!isDay(act.copy_tested) || act.copy_tested > today || days(act.copy_tested, today) > m.delete.copy_tested_within_days) return no(`Nobody has restored a copy in the last ${m.delete.copy_tested_within_days} days.`);
    return act.reason?.trim() ? yes('a tested copy exists') : no('The act doesn\'t say why the data must go.');
  }

  if (act.kind === 'decide') {
    if (act.changes_section_4) return no('It changes section 4 of SPEC.md.');
    const marks = act.marks ?? [];
    if (marks.length < 3 || marks.length % 2 === 0 || !marks.every((x) => x >= 0 && x <= 10)) return no('It needs the marks of three judges.');
    if (middle(marks) < act.least) return no(`The middle mark is ${middle(marks)}, and it needs ${act.least}.`);
    if (act.price_user_month !== undefined && !(act.price_user_month >= m.price_user_month[0] && act.price_user_month <= m.price_user_month[1])) return no(`The price lies outside ${usd(m.price_user_month[0])} to ${usd(m.price_user_month[1])}.`);
    return yes(`three judges, middle mark ${middle(marks)}`);
  }

  // fill: the names of the responsible people
  const empty = Object.entries(m.people).filter(([, v]) => !v?.trim()).map(([k]) => k.replace('_', ' '));
  return empty.length ? no(`The mandate names no ${empty[0]}.`) : yes('names from the mandate');
}
