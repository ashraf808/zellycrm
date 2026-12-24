// The eight checks that every action has to pass. docs/technical-plan/09-tests.md. A new action only needs one line: an input that is right.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { system, type Actor, type Ports } from '../../src/core/action.ts';
import { tables, type TableName } from '../../src/core/tables.ts';
import { customer, refused, store, world, type Customer, type World } from './world.ts';

/** A customer with people, and short ways to make what an action needs. */
export class Scene {
  readonly c: Customer; readonly w: World; readonly files: ReturnType<typeof store>; #n = 0;
  constructor(c: Customer, w: World, files: ReturnType<typeof store>) { this.c = c; this.w = w; this.files = files; }
  get n(): number { this.#n += 1; return this.#n; }
  id(who: string): string { return this.c.people[who]!; }
  account(more: object = {}, who = 'rina') { return this.c.make('account.create', { name: `Company ${this.n}`, ...more }, who); }
  contact(more: object = {}, who = 'rina') { return this.c.make('contact.create', { name: `Person ${this.n}`, ...more }, who); }
  lead(more: object = {}, who = 'rina') { return this.c.make('lead.create', { name: `Lead ${this.n}`, ...more }, who); }
  async role(name: string): Promise<string> { return (await this.c.sql<{ id: string }>('select id from app.role where name = $1', [name]))[0]!.id; }
  async one(sql: string, params: unknown[] = []): Promise<string> { return (await this.c.sql<{ id: string }>(sql, params))[0]!.id; }
}
export interface Given {
  input: object;
  /** Who does it. An admin does it when nobody is named. */
  who?: string | Actor;
  /** A new customer can only be made outside of one. */
  tenantId?: string;
  /** Tables that stay changed after an undo, with a good reason. */
  stays?: readonly TableName[];
}
export type Case = (s: Scene) => Promise<Given> | Given;
/** These block the whole customer, so they get one of their own. */
const ALONE = new Set(['tenant.suspend', 'tenant.close']);

/** What the action layer itself writes down. It grows with every call and never goes back. */
const LOG = new Set<string>(['action_run', 'audit_entry', 'audit_seal', 'outbox', 'event_seen', 'listener_try', 'duty', 'job', 'field_change']);
const HOUSE = `- 'version' - 'edit_version' - 'changed_at' - 'changed_by'`;
/** A fingerprint of every table of this customer. */
async function picture(c: Customer, all: boolean, but: readonly string[] = []): Promise<Record<string, string>> {
  const names = Object.keys(tables).filter((t) => (all || !LOG.has(t)) && !but.includes(t)) as TableName[];
  const sql = names.map((t) => `select '${t}' as t, md5(coalesce(string_agg(r, '|' order by r), '')) as h from (select (to_jsonb(x) ${all ? '' : HOUSE})::text as r from app."${t}" x ${!all && tables[t].bin ? 'where deleted_at is null' : t === 'deal_total' ? 'where x.deals <> 0' : ''}) y`).join(' union all ');
  return Object.fromEntries((await c.sql<{ t: string; h: string }>(sql)).map((r) => [r.t, r.h]));
}
const changedIn = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((t) => a[t] !== b[t]);

export function everyAction(modules: readonly string[], cases: Record<string, Case>, more: { ports?: Partial<Ports>; prepare?: (s: Scene) => Promise<void> } = {}): void {
  describe(`every action of ${modules.join(', ')}`, () => {
    let w: World, shared: Scene, other: Customer; const files = store();
    const scene = async () => {
      const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' } }, { seats: 200 });
      const none = await c.make('role.create', { name: 'Nothing at all', actions: ['me.get'], reach: 'all' }); c.people.nobody = await c.make('user.invite', { email: 'nobody@example.test', name: 'Nobody', roleIds: [none] });
      const s = new Scene(c, w, files); if (more.prepare) await more.prepare(s); await c.settle(); return s;
    };
    beforeAll(async () => { w = await world({ files: files.files, scanner: files.scanner, ...more.ports }); other = await customer(w); shared = await scene(); });
    afterAll(() => w.close());
    it('has a right input for each one', () => {
      const all = w.rt.modules.filter((m) => modules.includes(m.id)).flatMap((m) => (m.actions ?? []).map((a) => a.name));
      expect(all.filter((n) => !cases[n])).toEqual([]); expect(Object.keys(cases).filter((n) => !all.includes(n))).toEqual([]);
    });
    for (const [name, make] of Object.entries(cases)) it(name, async () => {
      const s = ALONE.has(name) ? await scene() : shared, g = await make(s), c = s.c, action = w.rt.actions.get(name)!, tenantId = g.tenantId ?? c.id, key = randomUUID();
      const actor: Actor = g.who === undefined ? action.connectionOnly ? system() : c.as('admin') : typeof g.who === 'string' ? c.as(g.who) : g.who, call = (input: object, by: Actor = actor, at = tenantId, k: string = randomUUID(), extra: object = {}) => w.rt.act(name, { tenantId: at, actor: by, input, retryKey: k, ...extra });
      await c.settle(); const before = await picture(c, false), all = await picture(c, true);
      // Only trying changes nothing, not even in the log.
      const tried = await call(g.input, actor, tenantId, randomUUID(), { dryRun: true }); expect(tried.status).toBe('preview'); expect(changedIn(all, await picture(c, true)), 'only trying').toEqual([]);
      // Somebody without the right gets a no, and the no stands in the log.
      if (actor.kind === 'person') {
        const no = await refused(call(g.input, c.as('nobody'))); expect(no.code, no.message).toBe('not_allowed');
        expect((await c.sql(`select outcome from app.audit_entry where action = $1 and actor_id = $2 order by id desc limit 1`, [name, s.id('nobody')]))[0]?.outcome, 'the refusal in the log').toBe('refused');
      }
      // Another customer doesn't find these records.
      if (!g.tenantId && /[0-9a-f]{8}-[0-9a-f]{4}-7/.test(JSON.stringify(g.input))) { const there = await refused(call(g.input, actor.kind === 'person' ? { ...actor, id: other.admin, userId: other.admin } : actor, other.id)); expect(['not_found', 'input_wrong', 'rule_broken', 'no_undo'], `${there.code}: ${there.message}`).toContain(there.code); }
      // An old version number shows that somebody was faster.
      if ('version' in g.input) expect((await refused(call({ ...g.input, version: (g.input as { version: number }).version + 7 }))).code).toBe('changed_meanwhile');
      expect(changedIn(before, await picture(c, false)), 'after calls that were refused').toEqual([]);
      // It works, it is saved, and the same call again does nothing more.
      const done = await call(g.input, actor, tenantId, key); if (done.status !== 'done') throw new Error(`${name}: ${done.status}`); const after = await picture(c, true);
      const twice = await call(g.input, actor, tenantId, key); expect(twice).toMatchObject({ status: 'done', runId: done.runId, repeated: true }); expect(changedIn(after, await picture(c, true)), 'the same call again').toEqual([]);
      if (g.tenantId) return;
      expect((await c.sql(`select count(*)::int as n from app.outbox where payload ->> 'run' = $1`, [done.runId]))[0].n, 'events').toBeGreaterThan(0);
      expect((await c.sql(`select count(*)::int as n from app.audit_entry where action_run_id = $1 and outcome = 'done' and action = $2`, [done.runId, name]))[0].n, 'log entries').toBeGreaterThan(0);
      const card = done.result as { id?: string }; expect(card.id ?? done.record.id).toBeTruthy();
      // The way back.
      if (action.undo) { await w.rt.act('run.undo', { tenantId, actor: actor.kind === 'agent' ? c.as('admin') : actor, input: { runId: done.runId }, retryKey: randomUUID() }); expect(changedIn(before, await picture(c, false)).filter((t) => !g.stays?.includes(t as TableName)), 'after the undo').toEqual([]); }
      else expect((await refused(w.rt.act('run.undo', { tenantId, actor, input: { runId: done.runId }, retryKey: randomUUID() }))).code).toBe('no_undo');
    });
  });
}
