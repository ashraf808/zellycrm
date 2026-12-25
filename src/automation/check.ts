// Finds what would go wrong before an automation is saved, before it goes live, and again when somebody changes a field or a stage that it uses.
import { Refused, system, type Action, type Around, type Tx } from '../core/action.ts';
import { wants } from '../core/events.ts';
import { fieldsOf as namedIn, isEmpty, type Condition, type Filter, type MaybeFilter } from '../core/filter.ts';
import { KINDS } from '../core/kinds.ts';
import { isCustom, nameOf, OWN } from '../core/names.ts';
import { tables, type TableName } from '../core/tables.ts';
import { columnOf, extraFields, where, type Extra } from '../core/where.ts';
import { isZone } from '../core/zones.ts';
import { everyStep, MOST, topicsOf, type Plan, type Starts, type Step } from './steps.ts';
import { BESIDE, linkOf, longName, pathOf, PEOPLE, placesIn, ROOTS } from './values.ts';
import { idsIn, namesOf } from './words.ts';

export interface Problem { field: string; why: string }
export interface Findings { problems: Problem[]; /** Fields that it needs, for each kind of record. */ uses: Map<string, Set<string>> }

/** The kind of record that a run is about, as far as the definition says it. */
export function typeOf(s: Starts): string | undefined {
  if ('type' in s && s.type) return s.type;
  if (s.on === 'event') { const thing = s.topic.split('.')[0]!; return OWN[thing] ?? (Object.hasOwn(tables, thing) ? thing : undefined); }
  return s.on === 'form' ? 'form_entry' : s.on === 'message' ? s.channel === 'chat' ? 'chat' : s.channel === 'any' ? undefined : 'activity' : undefined;
}
/** Acts that no automation takes over, whoever wrote it. The first ones would let it change itself. */
const NEVER = /^(automation\.|run\.undo$|approval\.(decide|delegate)|batch\.|tenant\.(close|suspend|create)|support\.|session\.|user\.deactivate$|key\.|sign_in\.)/;
export function whyNot(a: Pick<Action<unknown, unknown>, 'name' | 'peopleOnly' | 'connectionOnly'>): string | null {
  if (a.peopleOnly) return 'only a person does this'; if (a.connectionOnly) return 'only our own connections do this'; return NEVER.test(a.name) ? 'an automation can\'t do this' : null;
}
const PERSON = /^(owner|user|manager|standIn|toUser|newOwner|sender|assignee)Ids?$/;
const tableFor = (key: string): TableName | undefined => { if (PERSON.test(key)) return 'app_user'; const m = /^(.+)Ids?$/.exec(key); if (!m) return undefined; const t = m[1]!.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`); return Object.hasOwn(tables, t) ? t as TableName : undefined; };
const SETTINGS: ReadonlySet<string> = new Set(['app_user', 'team', 'role', 'stage', 'pipeline', 'queue', 'template', 'sequence', 'form', 'segment', 'campaign', 'price_book', 'product', 'playbook', 'macro']);

export async function look(tx: Tx, around: Around, plan: Plan, by: { ownerId: string; id?: string | undefined; /** Also ask whether its owner may do each step. */ rights?: boolean }): Promise<Findings> {
  const problems: Problem[] = [], uses = new Map<string, Set<string>>(), bad = (field: string, why: string) => { if (problems.length < 50 && !problems.some((p) => p.field === field && p.why === why)) problems.push({ field, why }); }, extras = new Map<string, Map<string, Extra>>();
  const extra = async (type: string) => { let x = extras.get(type); if (!x) extras.set(type, x = await extraFields(tx, type)); return x; }, use = (type: string, field: string) => uses.set(type, (uses.get(type) ?? new Set()).add(field));
  const kinds = new Set((await tx.query<{ name: string }>('select name from app.object_type')).rows.map((r) => r.name)), known = (type: string) => (isCustom(type) ? kinds.has(type) : true);
  const topics = around.topics ?? new Set<string>(), { starts, steps } = plan, about = typeOf(starts), type = about && known(about) ? about : undefined;

  /** A field exists, also behind a link such as owner.manager_id. */
  async function field(at: string, kind: string, path: string): Promise<void> {
    const dot = path.indexOf('.'), head = dot < 0 ? path : path.slice(0, dot);
    if (head === 'id' || head === 'type' || head === 'version') return;
    if (dot >= 0) { const l = await linkOf(tx, kind, head); if (!l) return bad(at, `a ${nameOf(kind)} has no ${head.replaceAll('_', ' ')} that leads further`); use(kind, l.field); return field(at, l.to, path.slice(dot + 1)); }
    if (head === 'first_name' && PEOPLE.has(kind)) return void use(kind, 'name');
    if (!columnOf(kind, head, await extra(kind))) return bad(at, `a ${nameOf(kind)} has no field ${head}`);
    use(kind, head);
  }
  /** A condition of a list, where every field belongs to one kind of record. Values that are filled in later aren't known yet. */
  async function filter(at: string, kind: string, f: MaybeFilter | undefined): Promise<void> {
    if (!f || isEmpty(f)) return;
    const bare = (x: Filter): Filter => ('all' in x ? { all: x.all.map(bare) } : 'any' in x ? { any: x.any.map(bare) } : placesIn((x as Condition).value).length ? { field: (x as Condition).field, is: 'filled' } : x);
    try { where(kind, bare(f as Filter), await extra(kind), []); for (const n of namedIn(f)) use(kind, n.split('.')[0]!); } catch (e) { if (!(e instanceof Refused)) throw e; bad(at, e.message); }
  }
  type Known = Map<string, string | undefined>;                               // the names of earlier steps, with the kind of record that each one gives
  async function place(at: string, text: string, names: Known): Promise<void> {
    const p = pathOf(text); if (!p) return bad(at, `{{${text}}} can't be read. Write it like {{record.name}} or {{today + 3 days}}`);
    if (names.has(p.root)) { const k = names.get(p.root); if (k && p.rest) await field(at, k, p.rest); return; }
    if (p.root === 'record') { if (type && p.rest) await field(at, type, p.rest); else if (!type && !about && ['clock', 'webhook'].includes(starts.on)) bad(at, 'this automation runs without a record'); return; }
    if (p.root === 'admin') { if (p.rest) await field(at, 'app_user', p.rest); return; }
    if (p.root === 'company' && p.rest && p.rest !== 'name') return bad(at, `our company has no ${p.rest} here. It knows name`);
    if (p.root === 'start' && p.rest && !['at', 'by', 'topic', 'record', 'record.id', 'record.type'].includes(p.rest)) return bad(at, `the start has no ${p.rest}. It knows at, by, topic and record`);
    if (ROOTS.has(p.root) && p.root !== 'item') return;
    if (BESIDE.has(p.root)) { if (p.rest) await field(at, p.root, p.rest); return; }
    bad(at, `nothing before this step is called ${p.root}`);
  }
  const places = async (at: string, v: unknown, names: Known) => { for (const t of placesIn(v)) await place(at, t, names); };
  async function test(at: string, f: MaybeFilter, names: Known): Promise<void> {
    if (isEmpty(f)) return bad(at, 'a condition can\'t be empty');
    for (const n of namedIn(f)) await place(at, longName(n, new Set(names.keys())), names);
    await places(at, f, names);
  }

  // ---------- when it starts ----------
  if (about && !type) bad('starts.type', `there is no kind of record called ${about}`);
  for (const t of topicsOf(starts)) if (![...topics].some((x) => wants([t], x))) bad('starts.topic', `there is no event ${t}`);
  if (starts.on === 'event') {
    if (/^(automation|job|outbox)\./.test(starts.topic)) bad('starts.topic', 'an automation can\'t wait for this event');
    if ((starts.when || starts.fields) && !type) bad('starts.type', 'a condition needs the kind of record that it looks at');
    if (type) { await filter('starts.when', type, starts.when); for (const f of starts.fields ?? []) await field('starts.fields', type, f); }
  }
  if (starts.on === 'clock') {
    if (starts.zone && !isZone(starts.zone)) bad('starts.zone', 'there is no such time zone. Write it like Europe/Berlin');
    if (starts.every === 'month' && starts.days) bad('starts.days', 'a month has a day, such as day: 1'); if (starts.every !== 'month' && starts.day) bad('starts.day', 'only a month has a day by number'); if (starts.every === 'hour' && starts.days) bad('starts.days', 'every hour runs on all days');
    if (starts.when && !type) bad('starts.type', 'a condition needs the kind of record that it looks at');
    if (type) await filter('starts.when', type, starts.when);
  }
  if ((starts.on === 'form' || starts.on === 'message') && starts.when) await test('starts.when', starts.when, new Map());
  if (starts.on === 'form' && starts.formId && !(await tx.query('select 1 from app.form where id = $1', [starts.formId])).rows.length) bad('starts.formId', 'there is no such form');

  // ---------- its steps ----------
  const all = [...everyStep(steps)];
  if (all.length > MOST.definition) bad('steps', `${MOST.definition} steps are the most. Put some of them into an automation of their own, and call it with a flow step`);
  const ids = await namesOf(tx, idsIn(steps)), off = new Set((await tx.query<{ id: string }>(`select id from app.app_user where id = any ($1::uuid[]) and status <> 'active'`, [idsIn(steps)])).rows.map((r) => r.id));
  const old = new Map((await tx.query<{ id: string; name: string }>('select id, name from app.stage where id = any ($1::uuid[]) and retired_at is not null', [idsIn([starts, steps])])).rows.map((r) => [r.id, r.name]));
  if (old.size) for (const x of [{ at: 'starts', v: starts as unknown }, ...all.map((s) => ({ at: s.at, v: { ...s.step, then: undefined, else: undefined, steps: undefined } }))]) for (const id of idsIn(x.v)) if (old.has(id)) bad(x.at, `the stage ${old.get(id)!} isn't used any more`);
  const literal = (at: string, input: unknown): void => {
    if (!input || typeof input !== 'object') return;
    for (const [k, v] of Object.entries(input)) { const t = tableFor(k); for (const id of (Array.isArray(v) ? v : [v])) if (t && SETTINGS.has(t) && typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) { if (ids.get(id)?.type !== t) bad(`${at}.${k}`, `there is no such ${nameOf(t)}`); else if (off.has(id) && by.rights) bad(`${at}.${k}`, 'this person was switched off'); } if (v && typeof v === 'object') literal(`${at}.${k}`, v); }
  };
  /** The input fits, apart from the values that are filled in later. */
  function shape(at: string, input: Record<string, unknown>, z: Action<any, any>['input']): void {
    const r = z.safeParse(input); if (r.success) return;
    for (const i of r.error.issues) {
      const v = i.path.reduce<any>((o, k) => o?.[k as string], input), name = [at, ...i.path].join('.');
      if (i.code === 'unrecognized_keys') { for (const k of i.keys) bad(`${name}.${k}`, 'this field doesn\'t exist here'); continue; }
      if (v !== undefined && placesIn(v).length) continue;
      if (v === undefined && i.path.length === 1 && i.path[0] === 'version') continue;                        // the runner fills in the version that it sees
      bad(name, i.message);
    }
  }
  const may = async (at: string, name: string) => {
    if (!by.rights) return;
    const no = await around.permissions.mayDo(tx, by.ownerId, name, [], system(by.id, 'automation', by.ownerId)); if (no) bad(at, `the person who looks after this automation may not do this: ${no instanceof Refused ? no.message : no}`);
  };
  /** raw: an AI step wrote something since the last yes. yes: a person agreed on every way that leads here. */
  interface State { raw: boolean; yes: boolean }
  async function walk(list: readonly Step[], at: string, names: Known, st: State, deep: number): Promise<State> {
    if (deep > 8) { bad(at, 'these steps lie too deep inside each other'); return st; }
    for (const [i, s] of list.entries()) {
      const here = `${at}.${i}`;
      if ('name' in s && s.name && (ROOTS.has(s.name) || BESIDE.has(s.name))) bad(`${here}.name`, `${s.name} already means something else`);
      if (s.do === 'act') {
        const a = around.actions?.get(s.action), no = a && whyNot(a);
        if (!a) bad(`${here}.action`, `there is no action called ${s.action}`); else if (no) bad(`${here}.action`, `${a.title}: ${no}`);
        else {
          shape(`${here}.input`, s.input, a.input); literal(`${here}.input`, s.input); await may(`${here}.action`, a.name);
          if (a.risk === 'external' && st.raw) bad(here, 'after an AI step, a message to somebody outside needs a yes. Put a step that asks for it in front');
          if (a.risk === 'restricted' && !st.yes) bad(here, `${a.title} needs a yes every time. Put a step that asks for it in front`);
          const own = OWN[a.name.split('.')[0]!]; for (const k of ['change', 'custom']) { const c = s.input[k]; if (own && c && typeof c === 'object' && !Array.isArray(c)) for (const f of Object.keys(c)) await field(`${here}.input.${k}`, own, f); }
        }
        await places(`${here}.input`, s.input, names);
        if (s.name) { const o = a && a.name.split('.')[0]!; names.set(s.name, o ? OWN[o] : undefined); }
      } else if (s.do === 'ask') {
        const q = around.questions?.get(s.question);
        if (!q || /^automation\./.test(s.question)) bad(`${here}.question`, `there is no question called ${s.question}`); else { shape(`${here}.input`, s.input, q.input); literal(`${here}.input`, s.input); await may(`${here}.question`, q.name); }
        await places(`${here}.input`, s.input, names); names.set(s.name, undefined);
        if (q?.outside) st = { ...st, raw: true };
      } else if (s.do === 'if') {
        await test(`${here}.when`, s.when, names);
        const one = await walk(s.then, `${here}.then`, names, st, deep + 1), two = s.else ? await walk(s.else, `${here}.else`, names, st, deep + 1) : st; st = { raw: one.raw || two.raw, yes: one.yes && two.yes };
      } else if (s.do === 'each') {
        if (!s.of === !s.find) bad(here, 'needs either of, a list from an earlier step, or find, a kind of record'); let kind: string | undefined;
        if (s.of) await places(`${here}.of`, s.of, names); if (s.of && placesIn(s.of).length !== 1) bad(`${here}.of`, 'names one list, such as {{found.rows}}');
        if (s.find) { if (known(s.find.type) && (isCustom(s.find.type) || KINDS[s.find.type])) { kind = s.find.type; await filter(`${here}.find.filter`, kind, s.find.filter); await places(`${here}.find.filter`, s.find.filter, names); } else bad(`${here}.find.type`, `there is no kind of record called ${s.find.type}`); await may(`${here}.find`, 'record.find'); }
        const body = await walk(s.steps, `${here}.steps`, new Map([...names, [s.as ?? 'item', kind]]), st, deep + 1); st = { raw: st.raw || body.raw, yes: st.yes };
      } else if (s.do === 'wait') {
        const spans = [s.minutes, s.hours, s.days, s.workingDays].filter((x) => x !== undefined).length;
        if (spans > 1 || (s.until && spans) || (!s.until && !spans && !s.for)) bad(here, 'needs one length of time, one moment, or an event with the longest time to wait for it');
        if (s.for && !spans) bad(here, 'an event may never come, so say how long to wait at most'); if (s.for && ![...topics].some((x) => wants([s.for!], x))) bad(`${here}.for`, `there is no event ${s.for}`);
        if (s.until) { await places(`${here}.until`, s.until, names); if (!placesIn(s.until).length && Number.isNaN(Date.parse(s.until))) bad(`${here}.until`, 'has to be a moment, such as {{record.close_date - 14 days at 09:00}}'); }
        if (s.name) names.set(s.name, undefined);
      } else if (s.do === 'approve') {
        await places(`${here}.words`, s.words, names);
        if (typeof s.who === 'string') { if (type && !columnOf(type, 'owner_id', new Map())) bad(`${here}.who`, `a ${nameOf(type)} has no owner. Name a person or a role`); } else if (ids.get(s.who.id)?.type !== s.who.type) bad(`${here}.who`, `there is no such ${nameOf(s.who.type)}`);
        if (s.name) names.set(s.name, undefined);
        if (s.else) await walk(s.else, `${here}.else`, names, st, deep + 1);
        st = { raw: false, yes: true };
      } else if (s.do === 'flow') {
        if (s.record) await places(`${here}.record`, s.record, names);
        await flow(here, s.automationId);
      } else if (s.do === 'think') {
        if (!around.ports?.models) bad(here, 'no language model is connected here yet, so an AI step can\'t run');
        if (!Object.keys(s.gives).length) bad(`${here}.gives`, 'name at least one thing that the AI works out');
        await places(`${here}.words`, s.words, names); names.set(s.name, undefined); st = { ...st, raw: true };
      }
    }
    return st;
  }
  /** The automation that a step calls has to be live, and may not lead back to this one. */
  async function flow(at: string, id: string): Promise<void> {
    const seen = new Set<string>(by.id ? [by.id] : []); let list = [id];
    for (let deep = 1; list.length; deep += 1) {
      if (deep > MOST.deep) return bad(at, `automations may call each other ${MOST.deep} deep at most`);
      const more: string[] = [];
      for (const x of list) {
        if (seen.has(x)) return bad(at, 'this would call itself');
        const a = (await tx.query<{ name: string; is_on: boolean; starts: Starts | null; steps: Step[] | null }>('select a.name, a.is_on, v.starts_on as starts, v.steps from app.automation a left join app.automation_version v on v.automation_id = a.id and v.version_no = a.live_version where a.id = $1', [x])).rows[0];
        if (!a) return bad(at, 'there is no such automation'); if (!a.steps || !a.is_on) return bad(at, `the automation ${a.name} isn't live`); if (a.starts!.on !== 'flow') return bad(at, `the automation ${a.name} starts by itself. Only one that waits for another automation can be called`);
        for (const y of everyStep(a.steps)) if (y.step.do === 'flow') more.push(y.step.automationId);
      }
      for (const x of list) seen.add(x); list = [...new Set(more)];
    }
  }
  await walk(steps, 'steps', new Map(starts.on === 'webhook' ? [] : []), { raw: false, yes: false }, 0);
  return { problems, uses };
}
/** What the database keeps next to a definition. */
export const saved = (s: Starts): Starts & { topics: string[] } => ({ ...s, topics: topicsOf(s) });
