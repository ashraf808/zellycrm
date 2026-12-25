// Turns a usual sentence into an automation, such as: "When a lead from Germany arrives, assign it, wait one working day, and escalate if nobody has replied."
// It knows a fixed set of phrases and says which part it can't read. It never guesses, because a wrong guess would run by itself every day.
// For everything else the agent builds the definition, and the same checks look at it.
import { Refused, wrong, type Around, type Tx } from '../core/action.ts';
import type { Condition, Filter } from '../core/filter.ts';
import { nameOf } from '../core/names.ts';
import { extraFields, type Extra } from '../core/where.ts';
import { KINDS, type Field } from '../core/kinds.ts';
import { DAYS, WORKDAYS, type Plan, type Starts, type Step, type Who } from './steps.ts';

const no = (part: string, hint = ''): Refused => wrong('words', `can't read "${part.trim()}"${hint ? `. ${hint}` : '. Say it another way, or give the steps themselves'}`);
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const count = (t: string | undefined): number | undefined => { if (!t) return undefined; const w = t.trim().toLowerCase(); if (w === 'a' || w === 'an') return 1; const i = NUMBERS.indexOf(w); return i > 0 ? i : /^\d{1,6}$/.test(w) ? Number(w) : undefined; };
const N = `(\\d{1,6}|a|an|${NUMBERS.slice(1).join('|')})`;
/** What people call each kind of record. */
const KIND: Readonly<Record<string, string>> = { lead: 'lead', contact: 'contact', person: 'contact', company: 'account', account: 'account', customer: 'account', deal: 'deal', opportunity: 'deal', case: 'support_case', ticket: 'support_case', quote: 'quote', contract: 'contract', campaign: 'campaign', product: 'product' };
const PART: Readonly<Record<string, string>> = { account: 'account', contact: 'contact', lead: 'lead', deal: 'deal', support_case: 'case', quote: 'quote', contract: 'contract' };   // the first word of its events and actions
const ID: Readonly<Record<string, string>> = { account: 'accountId', contact: 'contactId', lead: 'leadId', deal: 'dealId', support_case: 'caseId' };
let countries: Map<string, string> | undefined;
/** The country behind a name, such as Germany or the United States. */
export function countryOf(name: string): string | undefined {
  if (!countries) {
    countries = new Map(); const n = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }), A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const a of A) for (const b of A) { const x = n.of(a + b); if (x && !/^(EU|EZ|UN|XA|XB|ZZ|QO)$/.test(a + b)) countries.set(x.toLowerCase(), a + b); }
    for (const [k, v] of [['usa', 'US'], ['the us', 'US'], ['uk', 'GB'], ['great britain', 'GB'], ['england', 'GB'], ['holland', 'NL'], ['turkey', 'TR'], ['czech republic', 'CZ']] as const) countries.set(k, v);
  }
  const t = name.trim().toLowerCase().replace(/^the\s+/, ''); return countries.get(t) ?? (/^[A-Z]{2}$/.test(name.trim()) && [...countries.values()].includes(name.trim()) ? name.trim() : undefined);
}

/** Everything that the reader has to look up in this company. */
interface Desk { tx: Tx; around: Around; kinds: { word: string; type: string }[]; type: string | undefined; extra: Map<string, Extra> }
const small = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim(), bare = (s: string) => s.trim().replace(/^["“'‘]|["”'’]$/g, '').trim();
async function desk(tx: Tx, around: Around): Promise<Desk> {
  const own = (await tx.query<{ name: string; label: string }>('select name, label from app.object_type')).rows;
  const kinds = [...Object.entries(KIND).map(([word, type]) => ({ word, type })), ...own.map((r) => ({ word: small(r.label), type: r.name }))].sort((a, b) => b.word.length - a.word.length);
  return { tx, around, kinds, type: undefined, extra: new Map() };
}
const many = (w: string) => (w === 'person' ? 'people' : w === 'company' ? 'companies' : w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`);
/** Takes the name of a kind of record from the start of a text. */
function kindIn(d: Desk, text: string): { type: string; rest: string } | undefined {
  const t = text.trimStart();
  for (const k of d.kinds) for (const w of [many(k.word), k.word]) { const cut = t.slice(0, w.length); if (cut.toLowerCase() === w && !/^[a-z0-9]/i.test(t.slice(w.length))) return { type: k.type, rest: t.slice(w.length) }; }
  return undefined;
}
async function about(d: Desk, type: string): Promise<void> { d.type = type; d.extra = await extraFields(d.tx, type); }
interface Named { name: string; kind: string; to?: string | undefined; choices?: readonly string[] | undefined }
/** A field by the name that people see, such as "next step" or "stage". */
function fieldNamed(d: Desk, text: string): Named | undefined {
  const t = small(text).replace(/^(the|its|their|his|her|a|an)\s+/, ''), of = d.type ? KINDS[d.type]?.fields ?? [] : [], hit = (of as readonly Field[]).find((f) => [f.label.toLowerCase(), f.name, f.name.replace(/_id$/, '').replaceAll('_', ' ')].includes(t));
  if (hit) return { name: hit.name, kind: hit.kind, to: hit.to, choices: hit.choices };
  for (const [name, x] of d.extra) if ([x.label.toLowerCase(), name].includes(t)) return { name, kind: x.kind, to: x.settings.to as string | undefined, choices: x.settings.choices as string[] | undefined };
  return ({ 'last activity': { name: 'last_activity_at', kind: 'time' }, 'last answer': { name: 'last_reply_at', kind: 'time' }, created: { name: 'created_at', kind: 'time' } } as Record<string, Named>)[t];
}
async function personNamed(d: Desk, text: string): Promise<string> {
  const t = bare(text), rows = (await d.tx.query<{ id: string }>(`select id from app.app_user where status = 'active' and (lower(name) = lower($1) or lower(split_part(name, ' ', 1)) = lower($1) or lower(email) = lower($1)) limit 2`, [t])).rows;
  if (rows.length !== 1) throw no(text, rows.length ? `More than one colleague is called ${t}. Write the whole name` : `There is no colleague called ${t}`); return rows[0]!.id;
}
/** The owner, a manager, a colleague or a role. */
async function whoNamed(d: Desk, text: string): Promise<Who> {
  const t = small(text).replace(/^the\s+/, ''); if (/^(owner|its owner|person who owns it)$/.test(t)) return 'owner'; if (/^(manager|owner's manager|manager of (the|its) owner|boss)$/.test(t)) return 'manager';
  const role = (await d.tx.query<{ id: string }>('select id from app.role where lower(name) = lower($1)', [bare(t).replace(/^(an?|the)\s+/, '')])).rows[0]; return role ? { type: 'role', id: role.id } : { type: 'app_user', id: await personNamed(d, text) };
}
async function stageNamed(d: Desk, text: string): Promise<string | undefined> { const rows = (await d.tx.query<{ id: string }>('select id from app.stage where lower(name) = lower($1) and retired_at is null order by pipeline_id, position limit 2', [bare(text).replace(/^(the\s+)?(stage\s+)?/i, '').replace(/\s+stage$/i, '')])).rows; if (rows.length > 1) throw no(text, 'Two pipelines have a stage with this name. Give the steps themselves, with the number of the stage'); return rows[0]?.id; }
/** A value as the field needs it. */
async function valueFor(d: Desk, f: Named, text: string): Promise<unknown> {
  const t = bare(text), n = /^([\d,. ]+)\s*(?:k\b)?\s*([A-Z]{3}|€|\$|£|percent|%)?$/i.exec(t);
  if (f.kind === 'money' || f.kind === 'number' || f.kind === 'formula' || f.kind === 'roll-up') { if (!n) throw no(text, 'A number is needed here'); return Number(n[1]!.replace(/[, ]/g, '')) * (/\d\s*k\b/i.test(t) ? 1000 : 1); }
  if (f.name === 'stage_id') { const id = await stageNamed(d, t); if (!id) throw no(text, 'There is no stage with this name'); return id; }
  if (f.to === 'app_user') return personNamed(d, t); if (f.kind === 'link') throw no(text, 'Name a value and not another record');
  if (f.name === 'country') { const c = countryOf(t); if (!c) throw no(text, 'There is no country with this name'); return c; }
  if (f.kind === 'yes or no') return /^(yes|true|on)$/i.test(t); if (f.choices) { const c = f.choices.find((x) => x.toLowerCase() === t.toLowerCase()); if (!c) throw no(text, `Choose one of ${f.choices.join(', ')}`); return c; }
  return t;
}
const BELOW = '(?:below|under|less than|smaller than|lower than)', ABOVE = '(?:above|over|more than|bigger than|larger than|higher than)';
/** One condition, such as "nobody has replied" or "the amount is above 50,000". */
async function condition(d: Desk, text: string): Promise<Filter> {
  const t = text.trim().replace(/^(that|which)\s+/i, ''), s = small(t); let m: RegExpExecArray | null;
  const parts = t.split(/\s+or\s+(?=(?:the|its|it|nobody|no one|somebody)\b)/i); if (parts.length > 1) { const any: Filter[] = []; for (const p of parts) any.push(await condition(d, p)); return { any }; }
  const ands = t.split(/\s+and\s+(?=(?:the|its|it|nobody|no one|somebody)\b)/i); if (ands.length > 1) { const all: Filter[] = []; for (const p of ands) all.push(await condition(d, p)); return { all }; }
  if (/^(nobody|no one|no-one|no colleague|none of us) (has |have )?(replied|answered|reacted|responded|been in touch)( yet| so far)?$/.test(s) || /^(there is |there was )?no (reply|answer|response)( yet| so far)?$/.test(s) || /^(it|the lead|the case) (has|had) no (reply|answer)( yet)?$/.test(s) || /^it (is|was) (still )?(not |un)answered$/.test(s)) return { any: [{ field: 'record.last_reply_at', is: 'empty' }, { field: 'record.last_reply_at', is: '<', value: '{{start.at}}' }] };
  if (/^(somebody|someone) (has )?(replied|answered|reacted|responded)$/.test(s)) return { all: [{ field: 'record.last_reply_at', is: 'filled' }, { field: 'record.last_reply_at', is: '>=', value: '{{start.at}}' }] };
  if (/^it('s| is) still open$/.test(s) && d.type) return d.type === 'deal' ? { field: 'closed_on', is: 'empty' } : d.type === 'support_case' ? { all: [{ field: 'status', is: '!=', value: 'solved' }, { field: 'status', is: '!=', value: 'closed' }] } : (() => { throw no(t); })();
  if ((m = /^it('s| is) (?:still )?from (.+)$/i.exec(t))) return { field: 'country', is: '=', value: await valueFor(d, { name: 'country', kind: 'text' }, m[2]!) };
  if ((m = /^it('s| is) (?:still )?(?:in |at )(?:the stage )?(.+)$/i.exec(t)) && d.type === 'deal') { const id = await stageNamed(d, m[2]!); if (id) return { field: 'stage_id', is: '=', value: id }; }
  if ((m = new RegExp(`^it('s| is) worth ${ABOVE} (.+)$`, 'i').exec(t))) return { field: 'amount', is: '>', value: await valueFor(d, { name: 'amount', kind: 'money' }, m[2]!) };
  if ((m = /^(?:it |they )?(?:has|have) no (.+)$/i.exec(t)) || (m = /^(?:the |its )?(.+?) (?:is|are) (?:still )?(?:empty|missing)$/i.exec(t))) { const f = fieldNamed(d, m[1]!); if (f) return { field: f.name, is: 'empty' }; }
  if ((m = /^(?:it |they )?(?:has|have) an? (.+)$/i.exec(t)) || (m = /^(?:the |its )?(.+?) (?:is|are) filled(?: in)?$/i.exec(t))) { const f = fieldNamed(d, m[1]!); if (f) return { field: f.name, is: 'filled' }; }
  const rules: [RegExp, Condition['is']][] = [[new RegExp(`^(.+?) (?:is |are )?${ABOVE} (.+)$`, 'i'), '>'], [new RegExp(`^(.+?) (?:is |are )?${BELOW} (.+)$`, 'i'), '<'], [/^(.+?) (?:is |are )?at least (.+)$/i, '>='], [/^(.+?) (?:is |are )?at most (.+)$/i, '<='], [/^(.+?) (?:contains|has the word) (.+)$/i, 'has'], [/^(.+?) starts with (.+)$/i, 'starts'], [/^(.+?) (?:isn't|is not|are not|aren't) (.+)$/i, '!='], [/^(.+?) (?:is|are|=) (?:still )?(.+)$/i, '=']];
  for (const [r, is] of rules) if ((m = r.exec(t))) { const f = fieldNamed(d, m[1]!) ?? (/^it$/i.test(m[1]!.trim()) && is === '=' && d.type ? fieldNamed(d, 'status') : undefined); if (f) return { field: f.name, is, value: ['has', 'starts'].includes(is) ? bare(m[2]!) : await valueFor(d, f, m[2]!) }; }
  throw no(t, 'Conditions look like "the amount is above 50,000", "it is from Germany" or "nobody has replied"');
}
/** What stands between the kind of record and the verb: from Germany, with a next step, worth more than 50,000, where … */
async function qualities(d: Desk, text: string): Promise<Filter[]> {
  const out: Filter[] = []; let t = text.trim(), m: RegExpExecArray | null;
  while (t) {
    if ((m = /^from (.+?)(?=\s+(?:with|without|worth|where|whose|that|in)\b|$)/i.exec(t)) || (m = /^in (.+?)(?=\s+(?:with|without|worth|where|whose|that)\b|$)/i.exec(t)) && !!countryOf(m[1]!)) out.push({ field: 'country', is: '=', value: await valueFor(d, { name: 'country', kind: 'text' }, m[1]!) });
    else if ((m = /^in (?:the stage )?(.+?)(?=\s+(?:with|without|worth|where|whose|that)\b|$)/i.exec(t)) && d.type === 'deal') out.push(await condition(d, `it is in ${m[1]!}`));
    else if ((m = new RegExp(`^worth ${ABOVE} (\\S+(?:\\s[A-Z]{3})?)`, 'i').exec(t))) out.push(await condition(d, `it is worth more than ${m[1]!}`));
    else if ((m = /^(without|with no) (?:an? )?(.+?)(?=\s+(?:with|worth|where|whose|that|from)\b|$)/i.exec(t))) out.push(await condition(d, `it has no ${m[2]!}`));
    else if ((m = new RegExp(`^with an? (.+?) (${ABOVE}|${BELOW}|of) (\\S+(?:\\s[A-Z]{3})?)`, 'i').exec(t))) out.push(await condition(d, `the ${m[1]!} is ${m[2]!.toLowerCase() === 'of' ? '' : m[2]!} ${m[3]!}`.replace(/\s+/g, ' ')));
    else if ((m = /^with an? (.+?)(?=\s+(?:without|worth|where|whose|that|from)\b|$)/i.exec(t))) out.push(await condition(d, `it has a ${m[1]!}`));
    else if ((m = /^(?:where|whose|that) (.+)$/i.exec(t))) out.push(await condition(d, m[1]!));
    else throw no(t);
    t = t.slice(m![0].length).replace(/^\s*(?:and|,)\s+/, '').trim();
  }
  return out;
}
const both = (f: Filter[]): { when?: Filter } => (f.length ? { when: f.length === 1 ? f[0]! : { all: f } } : {});
const clockTime = (t: string | undefined): string | undefined => { const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(t?.trim() ?? ''); if (!m) return undefined; const h = (Number(m[1]) % (m[3] ? 12 : 24)) + (/pm/i.test(m[3] ?? '') ? 12 : 0); return `${String(h).padStart(2, '0')}:${m[2] ?? '00'}`; };

/** Reads when it starts, and leaves the rest of the sentence. */
async function starts(d: Desk, text: string): Promise<{ starts: Starts; rest: string }> {
  const topics = d.around.topics ?? new Set<string>(); let m: RegExpExecArray | null;
  if ((m = /^(?:every|each|once an?)\s+(hour|day|weekday|working day|week|month|(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day(?:(?:\s*,\s*|\s+and\s+)(?=(?:sun|mon|tues|wednes|thurs|fri|satur)day))?)+)(?:\s+(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th))?(?:\s+at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?\s*(?:,|:)?\s*(.*)$/is.exec(text))) {
    const word = small(m[1]!), at = clockTime(m[3]) ?? '08:00', days = DAYS.filter((x) => word.includes(x)); let rest = m[4]!;
    const s: Extract<Starts, { on: 'clock' }> = { on: 'clock', every: word === 'hour' ? 'hour' : word === 'month' ? 'month' : word === 'week' || days.length ? 'week' : 'day', at: word === 'hour' ? '00:00' : at, ...(days.length ? { days: [...days] } : /weekday|working/.test(word) ? { days: [...WORKDAYS] } : {}), ...(m[2] ? { day: Number(m[2]) } : {}) };
    if ((m = /^(?:for\s+)?(?:each|every|all)\s+(.+)$/is.exec(rest)) || (m = /^look at (?:all |every |each )?(.+)$/is.exec(rest))) {
      const k = kindIn(d, m[1]!); if (!k) throw no(m[1]!.split(',')[0]!, 'Name a kind of record, such as every deal'); await about(d, k.type);
      const cut = k.rest.search(/,(?!\d{3}(?!\d))/), q = cut < 0 ? k.rest : k.rest.slice(0, cut); rest = cut < 0 ? '' : k.rest.slice(cut + 1); return { starts: { ...s, type: k.type, ...both(await qualities(d, q)) }, rest };
    }
    return { starts: s, rest };
  }
  const head = /^(?:when|whenever|if|once|as soon as|every time|each time)\s+(.+)$/is.exec(text); if (!head) throw no(text.split(',')[0]!, 'Begin with when it starts, such as "When a lead arrives, …" or "Every day at 9:00, …"');
  const t = head[1]!, cut = /,(?!\d{3}(?!\d))\s*(?:then\s+)?|\s+then\s+|:\s+/.exec(t), first = (cut ? t.slice(0, cut.index) : t).trim(), rest = cut ? t.slice(cut.index + cut[0].length) : '', s = small(first);
  if ((m = /^(?:somebody|someone|a visitor|anybody) (?:fills in|fills out|submits|sends) (?:a form|the form(?: (.+))?|(["“].+["”]))$/i.exec(first))) { const name = m[1] ?? m[2], form = name ? (await d.tx.query<{ id: string }>('select id from app.form where lower(name) = lower($1)', [bare(name)])).rows[0] : undefined; if (name && !form) throw no(first, `There is no form called ${bare(name)}`); return { starts: { on: 'form', ...(form ? { formId: form.id } : {}) }, rest }; }
  if (/^(an? )?(new )?(email|mail) (arrives|comes in|is received)$|^(somebody|someone|a customer) (writes|sends) (an )?email$/.test(s)) return { starts: { on: 'message', channel: 'email' }, rest };
  if (/^(somebody|someone|a visitor|a customer) (writes|asks something) (in|on) the (web )?chat$|^a (new )?chat (message )?(arrives|comes in)$/.test(s)) return { starts: { on: 'message', channel: 'chat' }, rest }; if (/^(somebody|someone|a customer) calls$|^a call comes in$/.test(s)) return { starts: { on: 'message', channel: 'phone' }, rest };
  if (/^(somebody|someone|a customer) (writes|writes or calls|contacts us|gets in touch)$/.test(s)) return { starts: { on: 'message', channel: 'any' }, rest }; if (/^another (program|system) calls( (it|its address))?$/.test(s)) return { starts: { on: 'webhook' }, rest };
  // "the stage of a deal changes"
  if ((m = /^the (.+?) of (?:an? |any )(.+?) (?:changes|is changed)$/i.exec(first))) { const k = kindIn(d, m[2]!); if (k && !k.rest.trim()) { await about(d, k.type); const f = fieldNamed(d, m[1]!); if (!f) throw no(first, `A ${nameOf(k.type)} has no field ${m[1]!}`); if (f.name === 'stage_id') return { starts: { on: 'event', topic: 'deal.stage_changed', type: k.type }, rest }; if (f.name === 'owner_id') return { starts: { on: 'event', topic: 'record.owner_changed', type: k.type }, rest }; return { starts: { on: 'event', topic: topicOf(d, topics, k.type, 'changed'), type: k.type, fields: [f.name] }, rest }; } }
  const k = kindIn(d, first.replace(/^(?:an?|any|the|some)\s+/i, '').replace(/^new\s+/i, '')); if (!k) throw no(first, 'Name what it is about, such as a lead, a deal or a case'); await about(d, k.type);
  const verb = /\s*(?:(arrives|comes in|is created|is added|is opened|appears|is new)|(is won)|(is lost)|(?:moves|goes|is moved) to (.+)|reaches (.+)|(changes|is changed|is updated)|(is deleted)|(is signed)|(is solved)|(gets (?:another|a new) owner|changes hands)|(is escalated)|(is sent))$/i.exec(k.rest);
  if (!verb) throw no(first, 'Say what happens to it, such as arrives, changes, is won or moves to a stage'); const q = await qualities(d, k.rest.slice(0, verb.index)), on = (topic: string, more: Filter[] = []): { starts: Starts; rest: string } => ({ starts: { on: 'event', topic, type: k.type, ...both([...q, ...more]) }, rest });
  if (verb[1]) return on(topicOf(d, topics, k.type, 'created')); if (verb[6]) return on(topicOf(d, topics, k.type, 'changed')); if (verb[7]) return on('record.deleted'); if (verb[10]) return on('record.owner_changed');
  if (k.type === 'deal' && (verb[2] || verb[3])) return on('deal.stage_changed', [{ field: 'stage.kind', is: '=', value: verb[2] ? 'won' : 'lost' }]);
  if (k.type === 'deal' && (verb[4] || verb[5])) { const id = await stageNamed(d, (verb[4] ?? verb[5])!); if (!id) throw no(first, 'There is no stage with this name'); return on('deal.stage_changed', [{ field: 'stage_id', is: '=', value: id }]); }
  const topic = `${PART[k.type]}.${verb[8] ? 'signed' : verb[9] ? 'solved' : verb[11] ? 'escalated' : 'sent'}`; if ((verb[8] || verb[9] || verb[11] || verb[12]) && topics.has(topic)) return on(topic);
  throw no(first, `This doesn't happen to a ${nameOf(k.type)}`);
}
const topicOf = (_d: Desk, topics: ReadonlySet<string>, type: string, what: string): string => { const own = `${PART[type]}.${what}`; return topics.has(own) ? own : `record.${what}`; };

const VERBS = 'assign|give|wait|escalate|create|add|open|remind|tell|notify|send|write|set|change|move|label|mark|ask|get|stop|end|if|start|otherwise|draft';
/** Cuts a text into its steps. Words in quotes stay together. */
function cutUp(text: string): string[] {
  const kept: string[] = [], t = text.replace(/["“][^"“”]*["”]/g, (q) => `\u0001${kept.push(q) - 1}\u0001`).replace(/\s+/g, ' ').trim().replace(/[.;]+$/, '');
  const out = t.split(new RegExp(`\\s*(?:[;]|\\.(?=\\s))\\s*(?:and\\s+|then\\s+|after that,?\\s+)*|\\s*,\\s*(?:and\\s+|then\\s+|and then\\s+)?(?=(?:${VERBS})\\b)|\\s+(?:and then|then|and)\\s+(?=(?:${VERBS})\\b)`, 'i'));
  return out.map((x) => x.replace(/\u0001(\d+)\u0001/g, (_, i: string) => kept[Number(i)]!).trim().replace(/^(?:and|then)\s+/i, '')).filter(Boolean);
}
const it = '{{record}}', itsId = '{{record.id}}';
/** One step in words. */
async function one(d: Desk, text: string): Promise<Step[]> {
  const t = text.trim().replace(/[.,;]+$/, ''), s = small(t); let m: RegExpExecArray | null;
  // "escalate if nobody has replied", but not "ask if …"
  if ((m = /^(?!if\b|otherwise\b)(.+?),?\s+(?:if|unless|when)\s+(.+)$/i.exec(t)) && !/["“][^"”]*$/.test(m[1]!)) { const when = await condition(d, m[2]!), inner = await one(d, m[1]!); return [/\sunless\s/i.test(t) ? { do: 'if', when, then: [{ do: 'stop' }], else: inner } : { do: 'if', when, then: inner }]; }
  if (/^(stop|end|do nothing|that's all)( here| it)?$/.test(s)) return [{ do: 'stop' }];
  if ((m = new RegExp(`^wait (?:for )?(?:up to )?${N} (?:(working|business|work) )?(minute|hour|day|week)s?$`, 'i').exec(t))) { const n = count(m[1])!, unit = m[3]!.toLowerCase(); if (m[2] && unit !== 'day') throw no(t, 'Only days can be working days'); return [m[2] ? { do: 'wait', workingDays: n } : unit === 'minute' ? { do: 'wait', minutes: n } : unit === 'hour' ? { do: 'wait', hours: n } : { do: 'wait', days: unit === 'week' ? 7 * n : n }]; }
  if ((m = new RegExp(`^wait until (?:${N} (working day|day|week)s? (before|after) )?(?:the |its )?(.+?)(?: at (\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?))?$`, 'i').exec(t))) { const f = fieldNamed(d, m[4]!); if (!f || !['date', 'time'].includes(f.kind)) throw no(t, 'Name a day of the record, such as "wait until 14 days before the close date"'); return [{ do: 'wait', until: `{{record.${f.name}${m[1] ? ` ${/before/i.test(m[3]!) ? '-' : '+'} ${count(m[1])} ${m[2]!.toLowerCase()}s` : ''}${m[5] ? ` at ${clockTime(m[5])}` : f.kind === 'date' ? ' at 09:00' : ''}}}` }]; }
  if ((m = /^(?:assign|give) (?:it|them|the \w+)(?: to (.+))?$/i.exec(t)) || (m = /^route (?:it|the lead)$/i.exec(t))) {
    if (!m[1] || /^(the right|the next|a) (person|colleague|one)$/i.test(m[1])) { // The routing rules may have given it to somebody a moment ago. Then it stays there.
      if (d.type === 'lead') return [{ do: 'if', when: { field: 'owner_id', is: 'empty' }, then: [{ do: 'act', action: 'lead.route', input: { leadId: itsId } }] }]; if (d.type === 'support_case') return [{ do: 'act', action: 'case.assign', input: { caseId: itsId } }]; throw no(t, `Say who gets the ${d.type ? nameOf(d.type) : 'record'}`); }
    const to = await whoNamed(d, m[1]); if (to === 'owner') throw no(t, 'It belongs to its owner already'); return [{ do: 'act', action: 'record.change_owner', input: { records: [it], ownerId: to === 'manager' ? '{{record.owner.manager_id}}' : (to as { type: string; id: string }).type === 'role' ? (() => { throw no(t, 'Name one person here, and not a role'); })() : (to as { id: string }).id } }];
  }
  if ((m = /^escalate(?: it| the \w+)?(?: to (.+))?$/i.exec(t))) {
    const to = m[1] ? await whoNamed(d, m[1]) : 'manager', id = to === 'manager' ? '{{record.owner.manager_id}}' : to === 'owner' ? '{{record.owner_id}}' : to.type === 'role' ? (() => { throw no(t, 'Name one person here, and not a role'); })() : to.id;
    if (d.type === 'support_case') return [{ do: 'act', action: 'case.escalate', input: { caseId: itsId, why: 'An automation moved it up, because its rule says so', ...(m[1] ? { toUserId: id } : {}) } }];
    return [{ do: 'act', action: 'task.create', input: { subject: `Please look at {{record}}: it needs somebody now`, ownerId: id, records: [it], dueAt: '{{now + 1 working day}}' }, name: 'escalated' }];
  }
  // Capital letters show where a name ends, so this looks at them.
  const verb = t.replace(/^\p{Lu}/u, (c) => c.toLowerCase()), NAME = "the owner|the manager|\\p{Lu}[\\p{L}'-]*(?: \\p{Lu}[\\p{L}'-]*)*";
  if ((m = new RegExp(`^(?:create|add|open) an? task(?: for (${NAME}))?(?:(?: to|:|,)? (.+?))?$`, 'u').exec(verb)) || (m = new RegExp(`^(?:remind|tell|notify) (${NAME})(?:(?: to|:|,| that| about)? (.+?))?$`, 'u').exec(verb))) {
    let words = m[2]?.trim(), due: string | undefined; const inn = words && new RegExp(`^(.*?),?\\s*(?:due )?(?:in|within) ${N} (working day|day|hour|week)s?$`, 'i').exec(words); if (inn) { words = inn[1]!.trim(); due = `{{now + ${count(inn[2])} ${inn[3]!.toLowerCase()}s}}`; }
    const soon = !inn && words ? /^(.*?),?\s*(?:(?:for|by|until|due|due by) )?(today|tomorrow)$/i.exec(words) : null; if (soon) { words = soon[1]!.trim(); due = `{{now + ${/today/i.test(soon[2]!) ? 0 : 1} days at 17:00}}`; }
    // The name of a task in quotes ends with the quotes. Words after it that nobody understood never slip into the name.
    const named = words ? /^["“](.+?)["”]\s*(.*)$/.exec(words) : null; if (named?.[2]) throw no(named[2], 'After the name of a task comes when it is due, such as "in 2 days", "within 4 hours" or "tomorrow"');
    const to = m[1] ? await whoNamed(d, m[1]) : 'owner', id = to === 'owner' ? (d.type && KINDS[d.type]?.fields.some((f) => f.name === 'owner_id') !== false ? '{{record.owner_id}}' : undefined) : to === 'manager' ? '{{record.owner.manager_id}}' : (to as { id: string }).id;
    const subject = words ? bare(words).replace(/^(\w)/, (c) => c.toUpperCase()) : 'Please look at {{record}}'; return [{ do: 'act', action: 'task.create', input: { subject: subject.includes('{{') ? subject : d.type ? `${subject} ({{record}})` : subject, ...(id ? { ownerId: id } : {}), ...(d.type ? { records: [it] } : {}), ...(due ? { dueAt: due } : {}) } }];
  }
  if ((m = /^(send|write|draft)(?: (?:them|it|him|her|the \w+))? (?:the |an? )?(?:email|mail|draft)(?: (?:called|with the template|from the template))? (["“].+["”])(?: to (?:them|it|the \w+))?$/i.exec(t)) || (m = /^(send|draft)(?: (?:them|it|him|her|the \w+))? the template (["“].+["”])$/i.exec(t))) {
    const name = bare(m[2]!), rows = (await d.tx.query<{ subject: string | null; body: string }>(`select subject, body from app.template where channel = 'email' and lower(name) = lower($1) order by (language = 'en') desc limit 1`, [name])).rows; if (!rows[0]) throw no(t, `There is no email template called ${name}`);
    const near = d.type === 'contact' || d.type === 'lead' ? 'record' : 'contact', put = (x: string) => x.replace(/\{\{\s*contact\.(\w+)\s*\}\}/g, (_, f: string) => `{{${near}.${f}}}`).replace(/\{\{\s*account\.name\s*\}\}/g, d.type === 'account' ? '{{record.name}}' : '{{account.name}}').replace(/\{\{\s*user\.name\s*\}\}/g, '{{admin.name}}');
    const draft: Step = { do: 'act', action: 'mail.draft', input: { to: [`{{${near}.email}}`], subject: put(rows[0].subject ?? name), body: put(rows[0].body), records: [it] }, name: 'mail' };
    return /^send$/i.test(m[1]!) ? [draft, { do: 'act', action: 'mail.send', input: { draftId: '{{mail.id}}' } }] : [draft];
  }
  if ((m = /^move (?:it|the deal) to (.+)$/i.exec(t)) && d.type === 'deal') { const id = await stageNamed(d, m[1]!); if (!id) throw no(t, 'There is no stage with this name'); return [{ do: 'act', action: 'deal.change_stage', input: { dealId: itsId, stageId: id } }]; }
  if ((m = /^start (?:the )?sequence (["“].+["”]|.+)$/i.exec(t))) { const q = (await d.tx.query<{ id: string }>('select id from app.sequence where lower(name) = lower($1)', [bare(m[1]!)])).rows[0]; if (!q) throw no(t, `There is no sequence called ${bare(m[1]!)}`); return [{ do: 'act', action: 'sequence.start_people', input: { sequenceId: q.id, people: [it] } }]; }
  if ((m = /^(?:set|change) (?:the |its )?(.+?) to (.+)$/i.exec(t)) || (m = /^mark (?:it|the \w+) as (.+)$/i.exec(t))) {
    const field = m[2] ? m[1]! : 'status', value = m[2] ?? m[1]!, f = fieldNamed(d, field); if (!f || !d.type) throw no(t, 'There is no such field'); if (f.name === 'stage_id') return one(d, `move it to ${value}`); if (f.name === 'owner_id') return one(d, `give it to ${value}`);
    const key = ID[d.type], v = await valueFor(d, f, value), change = { [f.name]: f.kind === 'money' ? { amount: String(v), currency: /\b([A-Z]{3})\b/.exec(value)?.[1] ?? '{{record.amount.currency}}' } : v }; if (!key) throw no(t, `The fields of a ${nameOf(d.type)} can't be changed by an automation in words`);
    return [{ do: 'act', action: `${PART[d.type]}.update`, input: { [key]: itsId, change } }];
  }
  if ((m = /^(?:ask|get a yes from) (.+?)(?: for (?:a yes|approval|an approval|an ok))?(?:(?: to|:|,) (.+))?$/i.exec(t))) { const who = await whoNamed(d, m[1]!); return [{ do: 'approve', who, words: m[2] ? bare(m[2]).replace(/^(\w)/, (c) => c.toUpperCase()) : 'May this go on for {{record}}?' }]; }
  throw no(t);
}
async function steps(d: Desk, parts: string[]): Promise<Step[]> {
  const out: Step[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]!; let m = /^if\s+(.+?)(?:,(?!\d{3}(?!\d))|\s+then)\s*(.*)$/i.exec(p); // the comma in 50,000 ends nothing
    if (!m && /^if\s+/i.test(p)) m = [p, p.replace(/^if\s+/i, ''), ''] as unknown as RegExpExecArray;
    if (m) {
      // Everything after an "if" belongs to it, until "otherwise".
      const rest = [...(m[2] ? [m[2]] : []), ...parts.slice(i + 1)], other = rest.findIndex((x) => /^otherwise\b/i.test(x)), yes = other < 0 ? rest : rest.slice(0, other), no2 = other < 0 ? [] : [rest[other]!.replace(/^otherwise,?\s*/i, ''), ...rest.slice(other + 1)].filter(Boolean);
      if (!yes.length) throw no(p, 'Say what happens then'); out.push({ do: 'if', when: await condition(d, m[1]!), then: await steps(d, yes), ...(no2.length ? { else: await steps(d, no2) } : {}) }); return out;
    }
    if (/^otherwise\b/i.test(p)) { const last = out.at(-1); if (last?.do !== 'if' || last.else) throw no(p); last.else = await steps(d, [p.replace(/^otherwise,?\s*/i, ''), ...parts.slice(i + 1)].filter(Boolean)); return out; }
    out.push(...await one(d, p));
  }
  return out;
}
export async function read(tx: Tx, around: Around, words: string): Promise<Plan> {
  const d = await desk(tx, around), text = words.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, ''), s = await starts(d, text);
  const parts = cutUp(s.rest); if (!parts.length) throw no(text, 'Say what should happen then, such as "assign it"');
  const list = await steps(d, parts); let n = 0;
  // Two emails or two escalations need two names.
  const seen = new Set<string>(), rename = (x: Step[], from: Map<string, string>): Step[] => x.map((y) => { const z = JSON.parse(JSON.stringify(y).replace(/\{\{(\w+)\./g, (all, r: string) => (from.has(r) ? `{{${from.get(r)}.` : all))) as Step; if ('name' in z && z.name) { const was = z.name; if (seen.has(was)) { n += 1; z.name = `${was}_${n + 1}`; } seen.add(z.name!); from.set(was, z.name!); } if (z.do === 'if') { z.then = rename(z.then, from); if (z.else) z.else = rename(z.else, from); } return z; });
  return { starts: s.starts, steps: rename(list, new Map()) };
}
/** A short name for the list, taken from the sentence. */
export const nameFrom = (words: string): string => { const t = words.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, ''); if (t.length <= 60) return t; const cut = t.slice(0, 60), at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; ')); return at > 15 ? cut.slice(0, at) : `${cut.slice(0, 57).replace(/\s+\S*$/, '')} …`; };
