// Says an automation in plain words, so that an admin can read what it does before anybody says yes to it.
import type { Around, Tx } from '../core/action.ts';
import { isEmpty, type Condition, type Filter, type MaybeFilter } from '../core/filter.ts';
import { KINDS } from '../core/kinds.ts';
import { nameOf } from '../core/names.ts';
import { tables, type TableName } from '../core/tables.ts';
import { columnOf, extraFields, type Extra } from '../core/where.ts';
import type { Starts, Step, Who } from './steps.ts';
import { linkOf, pathOf } from './values.ts';

/** Set-up records that steps point at by their number. */
const NAMED: readonly TableName[] = ['app_user', 'team', 'role', 'stage', 'pipeline', 'queue', 'template', 'sequence', 'label', 'automation', 'form', 'segment', 'campaign', 'price_book', 'product', 'playbook', 'macro', 'routing_rule', 'metric', 'article'];
export async function namesOf(tx: Tx, ids: readonly string[]): Promise<Map<string, { type: string; name: string }>> {
  const out = new Map<string, { type: string; name: string }>(); if (!ids.length) return out;
  const sql = NAMED.filter((t) => 'name' in tables[t].columns && 'id' in tables[t].columns).map((t) => `select id, '${t}' as type, name from app."${t}" where id = any ($1::uuid[])`).join(' union all ');
  for (const r of (await tx.query<{ id: string; type: string; name: string }>(sql, [ids])).rows) out.set(r.id, { type: r.type, name: r.name });
  return out;
}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
export const idsIn = (v: unknown): string[] => [...new Set((JSON.stringify(v) ?? '').match(UUID) ?? [])];
const human = (s: string) => s.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replaceAll('_', ' ').replace(/ (id|at)$/i, '').replace(/^id$/i, 'number');
const region = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
/** What the reader makes of "nobody has replied". It is said back in the same words. */
const NO_ANSWER = JSON.stringify([{ field: 'record.last_reply_at', is: 'empty' }, { field: 'record.last_reply_at', is: '<', value: '{{start.at}}' }]), ANSWER = JSON.stringify([{ field: 'record.last_reply_at', is: 'filled' }, { field: 'record.last_reply_at', is: '>=', value: '{{start.at}}' }]);
const plainOrder = (list: Filter[]) => JSON.stringify(list.map((x) => { const c = x as Condition; return { field: c.field, is: c.is, ...(c.value === undefined ? {} : { value: c.value }) }; }));
const a = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`, plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const IS: Record<Condition['is'], string> = { '=': 'is', '!=': 'isn\'t', '<': 'is below', '<=': 'is at most', '>': 'is above', '>=': 'is at least', has: 'contains', starts: 'starts with', in: 'is one of', empty: 'is empty', filled: 'is filled in', within: 'lies within' };
const EVENTS: Record<string, string> = { created: 'is added', changed: 'changes', stage_changed: 'moves to another stage', owner_changed: 'gets another owner', deleted: 'is deleted', signed: 'is signed', sent: 'is sent', received: 'arrives', assigned: 'is assigned', solved: 'is solved', escalated: 'is escalated', merged: 'is merged', converted: 'is converted', completed: 'is done', routed: 'is given to somebody', needs_owner: 'needs an owner', unrouted: 'finds nobody who takes it', unanswered: 'isn\'t answered in time', booked: 'is booked', decided: 'is decided' };
const THINGS: Record<string, string> = { account: 'company', contact: 'person', case: 'case', record: 'record', mail: 'email', call: 'call', chat: 'chat message', meeting: 'meeting', sms: 'text message' };
export function eventWords(topic: string): string { const [thing, what] = topic.split('.') as [string, string], name = THINGS[thing] ?? thing.replaceAll('_', ' '); return what === '*' ? `anything happens to ${a(name)}` : `${a(name)} ${EVENTS[what] ?? `is ${what.replaceAll('_', ' ')}`}`; }

/** Reads names from the database once, and then says every part. */
export class Speaker {
  readonly tx: Tx; readonly around: Around; #names = new Map<string, { type: string; name: string }>(); #extra = new Map<string, Map<string, Extra>>(); type: string | undefined;
  constructor(tx: Tx, around: Around, type?: string) { this.tx = tx; this.around = around; this.type = type; }
  async learn(...parts: unknown[]): Promise<this> { for (const [id, n] of await namesOf(this.tx, idsIn(parts))) this.#names.set(id, n); return this; }
  async #fields(type: string) { let x = this.#extra.get(type); if (!x) this.#extra.set(type, x = await extraFields(this.tx, type)); return x; }
  get it(): string { return this.type ? nameOf(this.type) : 'record'; }

  /** A place such as record.owner.manager_id: "the manager of its owner". */
  async place(text: string): Promise<string> {
    const p = pathOf(text); if (!p) return text;
    const span = p.plus ? `${plural(Math.abs(p.plus.n), p.plus.unit)} ${p.plus.n < 0 ? 'before ' : p.root === 'now' || p.root === 'today' ? 'later' : 'after '}` : '';
    const at = p.at ? ` at ${p.at}` : '', base = async (): Promise<string> => {
      if (p.root === 'now') return span ? '' : 'now'; if (p.root === 'today') return span ? '' : 'today';
      if (p.root === 'start') return p.rest === 'at' || !p.rest ? 'the start' : `the ${human(p.rest)} of the start`; if (p.root === 'input') return `"${human(p.rest)}" from the request`;
      if (p.root === 'admin') return 'the person who looks after this automation'; if (p.root === 'company') return 'the name of our company';
      const own = p.root === 'record' ? this.type : KINDS[p.root] ? p.root : undefined, thing = p.root === 'record' ? `the ${this.it}` : p.root === 'item' ? 'it' : `the ${THINGS[p.root] ?? p.root.replaceAll('_', ' ')}`;
      if (!p.rest || p.rest === 'id') return thing;
      const parts = p.rest.split('.'), said: string[] = []; let type = own;
      for (const [i, part] of parts.entries()) {
        const link = type && i < parts.length - 1 ? await linkOf(this.tx, type, part) : undefined, col = type ? columnOf(type, link?.field ?? part, await this.#fields(type)) : undefined;
        if (part !== 'id') said.push((col?.label ?? human(part)).toLowerCase().replace(/ id$/, '')); type = link?.to;
      }
      return `the ${said.reverse().join(' of its ')}${p.root === 'record' ? '' : ` of ${thing}`}`;
    };
    const b = await base(); return `${span}${b}${at}`.trim();
  }
  async value(v: unknown): Promise<string> {
    if (v === null || v === undefined || v === '') return 'nothing';
    if (typeof v === 'string') {
      const name = this.#names.get(v); if (name) return name.name;
      if (/^\s*\{\{[^{}]*\}\}\s*$/.test(v)) return this.place(v.replace(/[{}]/g, ''));
      let out = '', at = 0; for (const m of v.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)) { out += `${v.slice(at, m.index)}[${await this.place(m[1]!)}]`; at = m.index + m[0].length; }
      return `"${out}${v.slice(at)}"`;
    }
    if (Array.isArray(v)) { const out: string[] = []; for (const x of v.slice(0, 5)) out.push(await this.value(x)); return `${out.join(', ')}${v.length > 5 ? ` and ${v.length - 5} more` : ''}`; }
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>; if ('amount' in o && 'currency' in o) return `${String(o.amount)} ${String(o.currency)}`;
      if ('type' in o && 'id' in o && Object.keys(o).length <= 3) return this.value(o.id);
      const out: string[] = []; for (const [k, x] of Object.entries(o).slice(0, 8)) out.push(`${human(k)}: ${await this.value(x)}`); return out.join(', ');
    }
    return typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v);
  }
  async condition(f: MaybeFilter | undefined): Promise<string> {
    if (!f || isEmpty(f)) return 'always';
    if ('any' in f && plainOrder((f as { any: Filter[] }).any) === NO_ANSWER) return 'nobody has replied since the start'; if ('all' in f && plainOrder((f as { all: Filter[] }).all) === ANSWER) return 'somebody has replied since the start';
    if ('all' in f || 'any' in f) { const all = 'all' in f, out: string[] = []; for (const x of (all ? (f as { all: Filter[] }).all : (f as { any: Filter[] }).any)) { const t = await this.condition(x); out.push('all' in x || 'any' in x ? `(${t})` : t); } return out.join(all ? ' and ' : ' or '); }
    const c = f as Condition, root = c.field.split('.')[0]!, known = this.type && !['record', 'start', 'input', 'item', 'admin'].includes(root) && columnOf(this.type, c.field, await this.#fields(this.type));
    if (/^(record\.)?stage\.kind$/.test(c.field) && (c.is === '=' || c.is === '!=') && typeof c.value === 'string') return `the ${this.it} ${c.is === '=' ? 'is' : 'isn\'t'} ${c.value}`;
    const field = known ? `the ${known.label.toLowerCase().split(': ').reverse().join(' of its ')}` : await this.place(c.field), dated = /(_at|_on|_date|_day|due|day)$/.test(c.field) || (known && ['date', 'time'].includes(known.kind)), said = (await this.value(c.value)).replace(/^"([^"]*)"$/, '$1');
    const is = dated && ['<', '<=', '>', '>='].includes(c.is) ? ({ '<': 'is before', '<=': 'is on or before', '>': 'is after', '>=': 'is on or after' } as Record<string, string>)[c.is]! : IS[c.is];
    return `${field} ${is}${c.is === 'empty' || c.is === 'filled' ? '' : ` ${/(^|\.)country$/.test(c.field) && /^[A-Z]{2}$/.test(said) ? region.of(said) ?? said : said}`}`;
  }
  async starts(s: Starts): Promise<string> {
    const when = 'when' in s && s.when && !isEmpty(s.when) ? `, if ${await this.condition(s.when)}` : '', about = 'type' in s && s.type ? nameOf(s.type) : undefined;
    if (s.on === 'event') { const f: string[] = []; for (const x of s.fields ?? []) f.push(((s.type && columnOf(s.type, x, await this.#fields(s.type))?.label) ?? human(x)).toLowerCase()); return `When ${s.fields?.length ? `${f.join(' or ')} of ${a(about ?? 'record')} changes` : eventWords(s.topic)}${when}`; }
    if (s.on === 'form') return `When somebody fills in ${s.formId ? `the form ${this.#names.get(s.formId)?.name ?? ''}`.trim() : 'a form'}${when}`;
    if (s.on === 'message') return `When ${{ email: 'an email comes in', chat: 'somebody writes in the chat', phone: 'somebody calls', any: 'somebody writes or calls' }[s.channel]}${about ? ` that belongs to ${a(about)}` : ''}${when}`;
    if (s.on === 'webhook') return 'When another program calls its address';
    if (s.on === 'flow') return 'When another automation calls it';
    const days = s.days?.map((d) => d[0]!.toUpperCase() + d.slice(1)), minute = s.at.split(':')[1]!;
    const time = s.every === 'hour' ? `Every hour${minute === '00' ? '' : ` at ${Number(minute)} minutes past`}` : `${s.every === 'month' ? `Every month on day ${s.day ?? 1}` : s.every === 'week' ? `Every ${(days ?? ['Monday']).join(' and ')}` : days ? `Every ${days.join(', ')}` : 'Every day'} at ${s.at}${s.zone ? ` (${s.zone})` : ''}`;
    return `${time}${about ? `, for each ${about}${s.when && !isEmpty(s.when) ? ` where ${await this.condition(s.when)}` : ''}` : ''}`;
  }
  async who(w: Who): Promise<string> { return w === 'owner' ? `the owner of the ${this.it}` : w === 'manager' ? `the manager of its owner` : this.#names.get(w.id)?.name ?? (w.type === 'role' ? 'somebody with this role' : 'a colleague'); }
  /** One step in one line. The steps inside it come on lines of their own. */
  async step(s: Step): Promise<string> {
    switch (s.do) {
      case 'act': {
        const act = this.around.actions?.get(s.action), parts: string[] = [];
        for (const [k, v] of Object.entries(s.input)) if (k !== 'version' && !(typeof v === 'string' && /^\{\{\s*record(\.id)?\s*\}\}$/.test(v)) && !(Array.isArray(v) && v.length === 1 && /^\{\{\s*record\s*\}\}$/.test(String(v[0])))) parts.push(`${human(k)}: ${await this.value(v)}`);
        return `${act?.title ?? s.action}${parts.length ? ` (${parts.join('; ')})` : ''}`;
      }
      case 'ask': return `Look up: ${this.around.questions?.get(s.question)?.title ?? s.question}`;
      case 'if': return `If ${await this.condition(s.when)}`;
      case 'each': return s.find ? `For each ${nameOf(s.find.type)}${s.find.filter && !isEmpty(s.find.filter) ? ` where ${await new Speaker(this.tx, this.around, s.find.type).condition(s.find.filter)}` : ''}, ${s.find.most ?? 200} at most` : `For each of ${await this.value(s.of)}`;
      case 'wait': {
        const most = s.minutes ? plural(s.minutes, 'minute') : s.hours ? plural(s.hours, 'hour') : s.days ? plural(s.days, 'day') : s.workingDays ? plural(s.workingDays, 'working day') : '';
        if (s.for) return `Wait until ${eventWords(s.for)}${most ? `, ${most} at most` : ''}`;
        return s.until ? `Wait until ${await this.value(s.until)}` : `Wait ${most}`;
      }
      case 'approve': return `Ask ${await this.who(s.who)} for a yes: ${(await this.value(s.words)).replace(/^"|"$/g, '')}`;
      case 'flow': return `Run the automation ${this.#names.get(s.automationId)?.name ?? 'that it names'}${s.record ? ` for ${await this.value(s.record)}` : ''}`;
      case 'think': return `Let the AI work out ${Object.keys(s.gives).map(human).join(', ')}: ${(await this.value(s.words)).replace(/^"|"$/g, '')}`;
      case 'stop': return 'Stop here';
    }
  }
  /** All steps, with their depth, so that a screen can set them in. */
  async lines(steps: readonly Step[], deep = 0): Promise<{ words: string; deep: number }[]> {
    const out: { words: string; deep: number }[] = [];
    for (const s of steps) {
      out.push({ words: await this.step(s), deep });
      if (s.do === 'if') { out.push(...await this.lines(s.then, deep + 1)); if (s.else) out.push({ words: 'Otherwise', deep }, ...await this.lines(s.else, deep + 1)); }
      if (s.do === 'each') out.push(...await this.lines(s.steps, deep + 1));
      if (s.do === 'approve') { if (s.else) out.push({ words: 'After a no', deep }, ...await this.lines(s.else, deep + 1)); }
    }
    return out;
  }
}
