// Tries an automation on a real record. Every step really runs, one after the other, in a transaction that is taken back at the end.
// So the test shows what would happen, with the same rights and the same checks, and nothing of it stays or leaves the house.
import { execute, known, NotSaved, Refused, type Action, type Around, type Change, type Outcome, type Ref, type Tx } from '../core/action.ts';
import type { Question } from '../core/ask.ts';
import { KINDS, titles } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { joined, type Event } from '../core/runtime.ts';
import { alive } from '../core/where.ts';
import { find, say, type Said } from '../objects/find.ts';
import { typeOf } from './check.ts';
import { actorOf, carryOut, loadFlows, Needs, place, sceneOf, think, type Did, type Fetch, type Running } from './run.ts';
import { fits, nextTime, type Live } from './start.ts';
import { topicsOf, type Starts, type Step } from './steps.ts';
import { beside, officeOf } from './values.ts';
import { Speaker } from './words.ts';

const STEPS = 100, SECONDS = 8, DAY = 86_400_000;
export interface Line { step: string; record?: Ref; wouldDo: string; problem?: string }
export interface Tried { lines: Line[]; rows: { n: number; step: string; status: 'done' | 'failed'; input: unknown; output: unknown }[]; fine: boolean }
const when = (at: Date, zone: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: zone }).format(at), cut = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Changes in one line: what is added with its values, and what turns into what. */
export function inOne(all: readonly Said[], zone: string): string {
  // Rows that only connect two records say nothing to a person, unless there is nothing else to say.
  const main = all.filter((s) => s.record.type in KINDS || isCustom(s.record.type)), by = new Map<string, Said[]>(); for (const s of main.length ? main : all) by.set(`${s.record.type} ${s.record.id}`, [...(by.get(`${s.record.type} ${s.record.id}`) ?? []), s]);
  const out: string[] = [], shown = (t: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t) ? when(new Date(t), zone) : t);
  for (const raw of [...by.values()].slice(0, 5)) {
    const entry = raw[0]!.record.type === 'activity' ? raw.find((x) => x.field === 'kind')?.to : undefined, list = raw.filter((x) => !(entry && x.field === 'kind')).map((x) => ({ ...x, from: shown(x.from), to: shown(x.to) }));
    const r = raw[0]!.record, isNew = raw.some((x) => x.field === 'created'), kind = entry ?? nameOf(r.type), fields = list.filter((x) => x.field !== 'created' && !['tenant_id', 'search', 'version'].includes(x.field) && !(entry === 'task' && x.field === 'happened_at')).slice(0, 8);
    out.push(isNew ? `adds ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}${fields.length ? ` (${fields.map((x) => `${x.label}: ${cut(x.to)}`).join('; ')})` : ''}` : `${r.name ?? kind}: ${fields.map((x) => `${x.label} from ${cut(x.from, 80)} to ${cut(x.to, 80)}`).join('; ')}`);
  }
  return out.join('. ');
}
const start = (t: string) => t.replace(/^\w/, (c) => c.toUpperCase());

async function walk(tx: Tx, around: Around, asker: string, r: Running, answers: Map<number, unknown>): Promise<Tried> {
  const lines: Line[] = [], rows: Tried['rows'] = [], began = Date.now(), speaker = await new Speaker(tx, around, r.record?.type ?? typeOf(r.starts)).learn(r.steps); let now = new Date(), fine = true;
  for (let i = 0; ; i += 1) {
    await loadFlows(tx, r); const at = place(r); if (!at) break;
    if (i >= STEPS || Date.now() - began > SECONDS * 1000) { lines.push({ step: 'The test ends here', wouldDo: `It goes on in the same way. The test shows the first ${i} steps.` }); break; }
    const words = await speaker.step(at.step), office = await officeOf(tx, around); let changes: Change[] = [], did: Did;
    const hands = {
      async act(t: Tx, name: string, call: { actor: Parameters<typeof execute>[3]['actor']; input: unknown; retryKey: string }): Promise<Outcome<any>> {
        const a = around.actions?.get(name) as Action<any, any>, o = await execute(joined(t), around.permissions, a, { tenantId: r.tenantId, ...call }, { ...around, trying: true });
        if (o.status === 'done') changes = (await t.query<{ changes: Change[] }>('select changes from app.action_run where id = $1', [o.runId])).rows[0]?.changes ?? []; return o;
      },
      known: (n: number) => answers.get(n), now,
    };
    const step = () => joined(tx).transaction(async (t) => carryOut(await sceneOf(t, around, r, at, now), r, at, hands));
    try {
      try { did = await step(); } catch (e) {
        if (!(e instanceof Needs) || e.what.kind !== 'question' || (around.questions?.get(e.what.name) as Question<any, any> | undefined)?.fetch) throw e;
        answers.set(e.n, await answer(tx, around, r, e.what)); did = await step();
      }
    } catch (caught) {
      const e = known(caught); if (e instanceof Needs) throw e; if (!(e instanceof Refused || e instanceof NotSaved)) throw e;
      lines.push({ step: words, wouldDo: 'It would stop here, and the person who looks after it would see why', problem: start(e.message) }); rows.push({ n: at.n, step: words, status: 'failed', input: null, output: { why: e.message } }); fine = false; break;
    }
    const line = await tell(at.step, did); lines.push({ step: words, ...line }); r.rows.set(at.n, { status: 'done', output: did.output }); rows.push({ n: at.n, step: words, status: 'done', input: did.input ?? null, output: did.output });

    async function tell(s: Step, d: Did): Promise<Omit<Line, 'step'>> {
      const o = d.output as Record<string, any>;
      if (s.do === 'act') { const said = await say(tx, asker, changes, 40), main = said[0]?.record, text = inOne(said, office.zone); const risk = around.actions?.get(s.action)?.risk; return { ...(main && /^[0-9a-f-]{36}$/.test(main.id) && !said.some((x) => x.field === 'created' && x.record.id === main.id) ? { record: main } : {}), wouldDo: `${risk === 'external' ? 'Would reach somebody outside. ' : ''}${text ? start(text) : 'Would do it'}` }; }
      if (s.do === 'if') return { wouldDo: o.yes ? 'Yes, so it goes on inside' : s.else ? 'No, so it goes the other way' : 'No, so it leaves this out' };
      if (s.do === 'each') { const n = (o.items as unknown[]).length; return { wouldDo: n ? `Goes through ${n}${o.more ? ` of ${String(o.found)}` : ''}` : 'Finds none, so it leaves this out' }; }
      if (s.do === 'ask') return { wouldDo: Array.isArray(o.rows) ? `Finds ${o.rows.length}` : 'Looks it up' };
      if (s.do === 'think') return { wouldDo: cut(Object.entries(o).map(([k, v]) => `${start(k.replaceAll('_', ' '))}: ${String(v)}`).join('; '), 400) };
      if (s.do === 'wait') { const until = new Date(o.until as string); if (d.wait !== undefined) { d.output = { until: o.until, ...(o.topic ? { came: false } : {}) }; if (until > now) now = until; } return { wouldDo: `Waits until ${when(until, office.zone)}${o.topic ? ', or until it comes. The test goes on as if nothing came' : '. The test goes on at once'}` }; }
      if (s.do === 'approve') {
        const a = (await tx.query<{ approver_id: string | null; needs_admin: boolean; title: string }>(`select approver_id, needs_admin, input ->> 'title' as title from app.approval where id = $1`, [o.approvalId])).rows[0], who = a?.approver_id ? { type: 'app_user', id: a.approver_id } : null;
        d.output = { yes: true, ...(who ? { by: who } : {}) }; return { wouldDo: `Asks ${who ? (await titles(tx, [who])).get(`app_user ${who.id}`) ?? 'a colleague' : 'an admin'}: ${cut(a?.title ?? '', 300)}. The test goes on as if the answer was yes` };
      }
      return { wouldDo: s.do === 'flow' ? 'Goes on with its steps' : 'Ends here' };
    }
  }
  return { lines, rows, fine };
}
/** A question of a step, asked inside the rehearsal, so that it sees what the earlier steps did. */
async function answer(tx: Tx, around: Around, r: Running, f: Extract<Fetch, { kind: 'question' }>, fetched?: unknown): Promise<unknown> {
  const q = around.questions?.get(f.name) as Question<any, any> | undefined; if (!q) throw new Refused(`there is no question called ${f.name}`, 'not_found');
  const p = q.input.safeParse(f.input); if (!p.success) throw new Refused(p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), 'input_wrong', { fields: p.error.issues.map((i) => ({ field: i.path.join('.'), why: i.message })) });
  const no = await around.permissions.mayDo(tx, r.automation.ownerId, q.name, q.touches(p.data).map((x) => ({ need: 'read' as const, ...x })), actorOf(r)); if (no) throw no instanceof Refused ? no : new Refused(no);
  return q.output.parse(await q.answer(tx, p.data, actorOf(r), around, fetched));
}
/** The whole test. What has to come from outside, such as an answer of the AI, is fetched between two tries, because no transaction stays open meanwhile. */
export async function tryOut(around: Around, asker: string, make: (tx: Tx) => Promise<Running>, tenantId: string): Promise<Tried & { r: Running }> {
  const answers = new Map<number, unknown>();
  for (let i = 0; i < 20; i += 1) {
    let r: Running | undefined, needs: Needs | undefined;
    const out = await around.rehearse!(async (tx) => { r = await make(tx); try { return await walk(tx, around, asker, r, answers); } catch (e) { if (e instanceof Needs) { needs = e; return undefined; } throw e; } });
    if (out) return { ...out, r: r! };
    const { n, what } = needs!, words = 'An answer from outside';
    try {
      if (what.kind === 'thought') answers.set(n, await think(around, r!, what));
      else { const q = around.questions!.get(what.name) as Question<any, any>, input = q.input.parse(what.input), got = await q.fetch!(input, actorOf(r!), around, tenantId); answers.set(n, await around.look!((tx) => answer(tx, around, r!, what, got))); }
    } catch (caught) { const e = known(caught); if (!(e instanceof Refused)) throw e; return { r: r!, fine: false, rows: [], lines: [{ step: words, wouldDo: 'It would stop here, and the person who looks after it would see why', problem: start(e.message) }] }; }
  }
  throw new Refused('this automation asks outside too often for one test', 'too_slow');
}

// ---------- which record, and how often ----------
type Past = Event;
const past = async (tx: Tx, s: Starts, days: number, most: number): Promise<{ events: Past[]; all: number }> => {
  const topics = topicsOf(s); if (!topics.length) return { events: [], all: 0 };
  const cond = `created_at > now() - make_interval(days => $1) and (${topics.map((_, i) => `topic like $${i + 2}`).join(' or ')}) and coalesce((payload ->> 'round')::int, 0) = 0`, p = [days, ...topics.map((t) => t.replaceAll('_', '\\_').replace('*', '%'))];
  const all = (await tx.query<{ n: number }>(`select count(*)::int as n from app.outbox where ${cond}`, p)).rows[0]!.n, rows = (await tx.query<{ id: string; topic: string; payload: any; at: string }>(`select id, topic, payload, created_at as at from app.outbox where ${cond} order by id desc limit ${most}`, p)).rows;
  return { all, events: rows.map((x) => ({ id: x.id, topic: x.topic, at: new Date(x.at).toISOString(), record: x.payload.record ?? null, run: String(x.payload.run ?? ''), tenant: '', by: x.payload.by })) };
};
/** The record that this event would start it for. */
export async function forEvent(tx: Tx, s: Starts, e: Past): Promise<Ref | undefined> { const type = typeOf(s); if (!e.record) return undefined; return !type || s.on === 'form' ? e.record : [e.record, ...(await beside(tx, e.record))].find((x) => x.type === type); }
export interface Picked { record: Ref | null; start: Record<string, unknown>; input?: unknown; none?: string }
/** The newest record that would really have started it, and that the person who tests may read. */
export async function pick(tx: Tx, around: Around, a: Live, asker: string, tenantId: string): Promise<Picked> {
  const s = a.starts_on, type = typeOf(s), now = new Date().toISOString(), base = { topic: topicsOf(s)[0] ?? s.on, at: now, by: 'person' }, may = async (x: Ref) => !['app_user', 'approval', 'approval_request', 'form_entry'].includes(x.type) ? !(await around.permissions.mayDo(tx, asker, 'record.get', [{ type: x.type, id: x.id, need: 'read' }])) : true;
  for (const e of (await past(tx, s, 30, 50)).events) {
    const record = await forEvent(tx, s, e); if (!record || !(await may(record))) continue; const input = s.on === 'form' ? (await tx.query<{ answers: unknown; form_id: string }>('select answers, form_id from app.form_entry where id = $1', [e.record!.id])).rows[0] : undefined;
    if (s.on === 'form' && s.formId && input?.form_id !== s.formId) continue;
    if (await fits(tx, around, { ...e, tenant: tenantId }, a, record, { ...base, topic: e.topic, record: e.record }, input?.answers)) return { record, start: { ...base, topic: e.topic, ...(e.record ? { record: e.record } : {}) }, ...(input ? { input: input.answers } : {}) };
  }
  if (type && (isCustom(type) || ['account', 'contact', 'lead', 'deal', 'support_case', 'quote', 'contract', 'campaign', 'product'].includes(type))) {
    const f = await find(tx, a.owner_id, { type, ...('when' in s && s.when && s.on !== 'message' ? { filter: s.when } : {}), sort: { field: 'id', down: true }, limit: 20 });
    for (const x of f.rows) { const record = { type, id: String((x as { id: unknown }).id) }; if (await may(record)) return { record, start: { ...base, record } }; }
    return { record: null, start: base, none: `There is no ${nameOf(type)} that fits yet. Add one, or name the record that the test should use.` };
  }
  return type ? { record: null, start: base, none: `Nothing like this has come in yet. Send one to yourself, and test again.` } : { record: null, start: base };
}
/** How often it would have run in the last days. Of many events, the newest 200 are looked at, and they stand for the rest. */
export async function howOften(tx: Tx, around: Around, a: Live, days: number, tenantId: string): Promise<number> {
  const s = a.starts_on;
  if (s.on === 'clock') {
    const zone = (await officeOf(tx, around)).zone, now = new Date(); let n = 0;
    for (let at = nextTime(s, new Date(now.getTime() - days * DAY), zone); at <= now && n < 1000; at = nextTime(s, at, zone)) n += 1;
    return s.type ? n * (await find(tx, a.owner_id, { type: s.type, ...(s.when ? { filter: s.when } : {}), limit: 1 })).count : n;
  }
  const { events, all } = await past(tx, s, days, 200); let hits = 0;
  for (const e of events) {
    const record = await forEvent(tx, s, e); if (!record) continue; const input = s.on === 'form' ? (await tx.query<{ answers: unknown; form_id: string }>('select answers, form_id from app.form_entry where id = $1', [e.record!.id])).rows[0] : undefined;
    if (s.on === 'form' && s.formId && input?.form_id !== s.formId) continue;
    if (await fits(tx, around, { ...e, tenant: tenantId }, a, record, { topic: e.topic, at: e.at, by: e.by }, input?.answers)) hits += 1;
  }
  return events.length < all ? Math.round((hits * all) / events.length) : hits;
}
export const isThere = async (tx: Tx, x: Ref): Promise<boolean> => (await tx.query(`select 1 from app."${tableOf(x.type)}" r where r.id = $1 and ${alive(x.type)}`, [x.id])).rows.length > 0;
