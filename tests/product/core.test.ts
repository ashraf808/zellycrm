// The parts that every module stands on: the journal, conditions, events, long jobs, and access that is worked out in advance.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rebuildAccess } from '../../src/access/groups.ts';
import { system, tell, type Actor, type Tx } from '../../src/core/action.ts';
import { dispatch } from '../../src/core/events.ts';
import { fits, type Filter } from '../../src/core/filter.ts';
import { duties, queue, readyJobs, workOn } from '../../src/core/jobs.ts';
import type { Event, Listener } from '../../src/core/runtime.ts';
import { extraFields, factsOf, where } from '../../src/core/where.ts';
import { reverse, Work } from '../../src/core/work.ts';
import { customer, refused, world, type Customer, type World } from './world.ts';

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(() => w.close());
const person = (c: Customer): Actor => c.as('admin');
/** Work outside of an action, the way the core gives it to one. */
const working = async <T>(c: Customer, run: (w: Work) => Promise<T>): Promise<{ out: T; changes: Work['changes'] }> => c.tx(async (tx) => { const k = new Work(tx, person(c), { permissions: w.rt.permissions, runId: randomUUID() }); return { out: await run(k), changes: k.changes }; });
const picture = (c: Customer) => c.sql(`select (select jsonb_agg(to_jsonb(x) - 'version' - 'changed_at' - 'changed_by' order by id) from app.account x where deleted_at is null) as a, (select jsonb_agg(to_jsonb(x) - 'version' - 'changed_at' - 'changed_by' order by id) from app.contact x) as c, (select jsonb_agg(to_jsonb(x) order by account_id, contact_id) from app.account_contact x) as l, (select jsonb_agg(to_jsonb(x) order by record_id, user_id) from app.record_share x) as s`);

describe('the journal', () => {
  it('takes every kind of change back, in the opposite order', async () => {
    const c = await customer(w, { sam: 'Sales' }), a = await c.make('account.create', { name: 'A', custom: {} }), b = await c.make('account.create', { name: 'B' }), p = await c.make('contact.create', { name: 'P', accountIds: [a, b] }), q = await c.make('contact.create', { name: 'Q', accountIds: [b] });
    const before = await picture(c);
    const { changes } = await working(c, async (k) => {
      await k.set('account', a, { name: 'A2', country: 'DE' }); await k.set('account', a, { name: 'A3', custom: { tier: 'gold', size: 3 } }, { into: 'custom' }); await k.set('account', a, { custom: { size: null } }, { into: 'custom' });
      const n = await k.add('account', { name: 'New', parent_id: a }); await k.add('account_contact', { account_id: n, contact_id: p, job: 'boss' }); await k.set('account_contact', { account_id: a, contact_id: p }, { job: 'x' });
      await k.moveAll('account_contact', 'account_id', b, a, { sql: `not exists (select 1 from app.account_contact o where o.account_id = '${a}' and o.contact_id = r.contact_id)`, params: [] });
      await k.remove('account_contact', { account_id: b, contact_id: p }); await k.remove('account', b); await k.add('record_share', { record_type: 'account', record_id: a, user_id: c.people.sam!, access: 'read' });
    });
    expect((await c.sql('select 1 from app.account_contact')).length).toBe(3); expect((await c.sql('select name, custom, country from app.account where id = $1', [a]))[0]).toEqual({ name: 'A3', custom: { tier: 'gold' }, country: 'DE' });
    expect((await c.sql('select contact_id as id from app.account_contact where account_id = $1 order by 1', [a])).map((r) => r.id)).toEqual([p, q].sort());
    await c.tx((tx) => reverse(tx, changes, person(c))); expect(await picture(c)).toEqual(before);
  });
  it('stops an undo as soon as one of the values was changed by somebody else', async () => {
    const c = await customer(w), a = await c.make('account.create', { name: 'A' }), run = await c.act('account.update', { accountId: a, version: 1, change: { name: 'A2', country: 'DE' } });
    await c.act('account.update', { accountId: a, version: 2, change: { domain: 'a.example' } });               // another field: no problem
    const later = await c.act('account.update', { accountId: a, version: 3, change: { country: 'FR' } });
    expect(await refused(c.undo(run.runId))).toMatchObject({ code: 'no_undo' }); expect((await c.sql('select name, country from app.account'))[0]).toEqual({ name: 'A2', country: 'FR' });
    await c.undo(later.runId); await c.undo(run.runId); expect((await c.sql('select name, country, domain from app.account'))[0]).toEqual({ name: 'A', country: null, domain: 'a.example' });
    expect(await refused(c.undo(run.runId))).toMatchObject({ code: 'no_undo', details: { why: 'already undone' } });
  });
});

describe('conditions', () => {
  it('gives the same answer for one record as for a list', async () => {
    const c = await customer(w); let seed = 7; const dice = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; }, one = <T>(l: readonly T[]): T => l[dice(l.length)]!;
    for (const [name, kind, settings] of [['size', 'number', {}], ['level', 'choice', { choices: ['low', 'high'] }], ['tags', 'choices', { choices: ['x', 'y', 'z'] }], ['since', 'date', {}], ['vip', 'yes or no', {}], ['worth', 'money', {}]] as const) await c.act('field.create', { type: 'account', name, label: name, kind, settings, holdsPersonalData: false, canFilter: kind !== 'choices' && dice(2) === 0 });
    const values: Record<string, readonly unknown[]> = { name: ['Acme', 'acme', 'Zoo %', 'Ölwerk'], country: ['DE', 'FR'], domain: ['a.example', 'b.example'], size: [0, 5, 12.5, -3], level: ['low', 'high'], tags: [['x'], ['y', 'z'], ['x', 'z']], since: ['2026-12-01', '2026-12-24', '2027-02-01', '23 days ago', 'in 39 days', 'today'], vip: [true, false], worth: [{ amount: '10', currency: 'EUR' }, { amount: '99.5', currency: 'EUR' }] };
    const ids: string[] = []; for (let i = 0; i < 40; i += 1) { const own: Record<string, unknown> = {}; for (const f of ['size', 'level', 'tags', 'since', 'vip', 'worth']) if (dice(3)) own[f] = one(f === 'since' ? values[f]!.slice(0, 3) : values[f]!); ids.push(await c.make('account.create', { name: one(values.name!) as string, ...(dice(2) ? { country: one(['DE', 'FR']) } : {}), ...(dice(2) ? { domain: one(['a.example', 'b.example']) } : {}), custom: own })); }
    await c.settle(); const today = new Date('2026-12-24T12:00:00Z');
    const condition = (): Filter => {
      const field = one(Object.keys(values)), kind = { size: 'n', worth: 'n', since: 'd', vip: 'b', tags: 'l' }[field] ?? 't';
      const is = one(kind === 'n' ? ['=', '!=', '<', '<=', '>', '>=', 'in', 'empty', 'filled'] : kind === 'd' ? ['=', '<', '>=', 'within', 'empty', 'filled'] : kind === 'b' ? ['=', '!=', 'empty'] : kind === 'l' ? ['has', 'in', 'empty', 'filled'] : ['=', '!=', 'has', 'starts', 'in', 'empty', 'filled']) as '=';
      const v = one(values[field]!), flat = Array.isArray(v) ? v[0] : v && typeof v === 'object' ? (v as { amount: string }).amount : v;
      return { field, is, ...(['empty', 'filled'].includes(is) ? {} : { value: (is as string) === 'within' ? one(['this month', 'next 60 days', 'last 30 days']) : (is as string) === 'in' ? [flat, one<unknown>(kind === 'n' ? [5, 7] : ['x', 'low', 'DE'])] : is === '=' && dice(8) === 0 ? null : flat }) } as Filter;
    };
    const filter = (deep: number): Filter => (deep === 0 || dice(2) ? condition() : dice(2) ? { all: [filter(deep - 1), filter(deep - 1)] } : { any: [filter(deep - 1), filter(deep - 1)] });
    const extra = await c.tx((tx) => extraFields(tx, 'account')), facts = new Map<string, Record<string, unknown>>(); for (const id of ids) facts.set(id, (await c.tx((tx) => factsOf(tx, 'account', id, Object.keys(values))))!);
    for (let i = 0; i < 400; i += 1) {
      const f = filter(2), params: unknown[] = [], sql = where('account', f, extra, params, today), list = (await c.sql<{ id: string }>(`select r.id from app.account r where ${sql}`, params)).map((r) => r.id).sort(), each = ids.filter((id) => fits(f, facts.get(id)!, today)).sort();
      expect(each, JSON.stringify(f)).toEqual(list);
    }
  });
  it('treats every value as a value, and never as a part of the question', async () => {
    const c = await customer(w); await c.make('account.create', { name: `x'); drop table app.account; --` });
    for (const value of [`x'); drop table app.account; --`, `' or 1=1 --`, '\\', '%', '_']) for (const is of ['=', 'has', 'starts', 'in']) await c.ask('record.find', { type: 'account', filter: { field: 'name', is, value: is === 'in' ? [value] : value } });
    for (const field of ['name" or 1=1 --', 'tenant_id', 'custom', 'key_hash', 'account.name']) expect(await refused(c.ask('record.find', { type: 'account', filter: { field, is: '=', value: 'x' } })), field).toMatchObject({ code: 'input_wrong' });
    expect((await c.ask('record.find', { type: 'account' })).count).toBe(1);
  });
});

describe('events', () => {
  /** Adds listeners for one test, and takes them away again. */
  const listening = async (more: Listener[], run: () => Promise<void>) => { const all = [...w.rt.listeners]; w.rt.listeners.splice(0, Infinity, ...more); try { await run(); } finally { w.rt.listeners.splice(0, Infinity, ...all); } };
  const say = (c: Customer, id: string, n: number) => c.tx(async (tx) => { for (let i = 0; i < n; i += 1) await tell(tx, system(), 'account.changed', { type: 'account', id }, `run ${i}`); });
  it('keeps the order of each record behind an event that failed, and does nothing twice', async () => {
    const c = await customer(w), a = randomUUID(), b = randomUUID(), seen: string[] = [], other: string[] = []; let broken = true;
    await listening([
      { name: 'test: one that fails', module: 'core', on: ['account.*'], within: 5, async run(_tx: Tx, e: Event) { if (broken && e.record!.id === a) throw new Error('not now'); seen.push(`${e.record!.id === a ? 'a' : 'b'} ${e.run}`); } },
      { name: 'test: one that works', module: 'core', on: ['account.changed'], within: 5, async run(_tx: Tx, e: Event) { other.push(e.run); } },
    ], async () => {
      await say(c, a, 2); await say(c, b, 1); await dispatch(w.rt, c.id);
      expect(seen).toContain('b run 0'); expect(seen.filter((s) => s.startsWith('a'))).toEqual([]);
      expect(await c.sql('select tries, error from app.listener_try order by event_id')).toEqual([{ tries: 1, error: 'not now' }, { tries: 1, error: 'an earlier event of this record is still waiting' }]);
      await say(c, a, 1); broken = false; await dispatch(w.rt, c.id); expect(seen.filter((s) => s.startsWith('a'))).toEqual([]);   // the first one waits for its time, and the others wait behind it
      await c.sql(`update app.listener_try set next_at = now()`); await dispatch(w.rt, c.id); await dispatch(w.rt, c.id);
      expect(seen.filter((s) => s.startsWith('a'))).toEqual(['a run 0', 'a run 1', 'a run 0']); expect(await c.sql('select 1 from app.listener_try')).toEqual([]);
      const n = other.length; await c.sql('update app.outbox set published_at = null'); await dispatch(w.rt, c.id); expect(other.length).toBe(n);      // the same event once more changes nothing
    });
  });
  it('gives up after three days, and an admin sees it', async () => {
    const c = await customer(w), a = randomUUID();
    await listening([{ name: 'test: never works', module: 'core', on: ['account.changed'], within: 5, async run() { throw new Error('no'); } }], async () => {
      await say(c, a, 1); await dispatch(w.rt, c.id); await c.sql(`update app.listener_try set first_at = now() - interval '4 days', next_at = now()`); await dispatch(w.rt, c.id);
      expect((await c.sql('select gave_up_at is not null as over, tries from app.listener_try'))[0]).toEqual({ over: true, tries: 2 }); await c.sql('update app.listener_try set next_at = now()'); await dispatch(w.rt, c.id); expect((await c.sql('select tries from app.listener_try'))[0]).toEqual({ tries: 2 });
    });
  });
});

describe('long jobs', () => {
  it('goes on after the last part that was saved, waits when somebody pauses it, and stops after six tries', async () => {
    const c = await customer(w), did: number[] = []; let dies = false;
    w.rt.jobs.set('test.count', { kind: 'test.count', module: 'core', async part(tx, job) { const at = (job.cursor as { at?: number }).at ?? 0; if (dies) throw new Error('killed'); await tx.query('select 1'); did.push(at); return { cursor: { at: at + 1 }, did: 10, total: 40, finished: at === 3, result: { at } }; } });
    const id = await c.tx((tx) => queue(tx, 'test.count', {}, { forUser: c.admin }));
    await workOn(w.rt, c.id, id); dies = true; await workOn(w.rt, c.id, id); expect((await c.sql('select tries, error, done::int from app.job where id = $1', [id]))[0]).toEqual({ tries: 1, error: 'killed', done: 10 });
    expect(await readyJobs(w.rt, c.id)).toEqual([]); dies = false; await c.sql('update app.job set next_at = now()');
    await c.act('job.pause', { jobId: id, isPaused: true }); expect(await workOn(w.rt, c.id, id)).toBeNull(); await c.act('job.pause', { jobId: id, isPaused: false });
    while (await workOn(w.rt, c.id, id) !== null); expect(did).toEqual([0, 1, 2, 3]); expect(await c.ask('job.get', { jobId: id })).toEqual({ state: 'done', done: 40, all: 40, problems: 0 });
    dies = true; const bad = await c.tx((tx) => queue(tx, 'test.count', {}, { forUser: c.admin })); for (let i = 0; i < 7; i += 1) { await workOn(w.rt, c.id, bad); await c.sql('update app.job set next_at = now()'); }
    expect((await c.sql('select state, tries from app.job where id = $1', [bad]))[0]).toEqual({ state: 'failed', tries: 6 });
  });
  it('shows a job only to its person and to an admin', async () => {
    const c = await customer(w, { rina: 'Sales', sam: 'Sales' }), id = await c.tx((tx) => queue(tx, 'test.count', {}, { forUser: c.people.rina! }));
    expect(await c.ask('job.get', { jobId: id }, 'rina')).toMatchObject({ state: 'waiting' }); expect(await c.ask('job.get', { jobId: id })).toMatchObject({ state: 'waiting' }); expect(await refused(c.ask('job.get', { jobId: id }, 'sam'))).toMatchObject({ code: 'not_found' });
  });
  it('does every duty that comes back by the clock, and none twice at the same time', async () => {
    const c = await customer(w); expect(await duties(w.rt, c.id)).toBe(w.rt.duties.length); expect(await c.sql('select name, error from app.duty where error is not null')).toEqual([]); expect(await duties(w.rt, c.id)).toBe(0);
  });
});

describe('access that is worked out in advance', () => {
  it('is the same after a hundred changes as when it is worked out from nothing', async () => {
    const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' }, tom: 'Sales' }); let seed = 3; const dice = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const people = ['vera', 'rina', 'sam', 'tom'], sales = (await c.sql(`select id from app.role where name = 'Sales'`))[0].id, north = await c.make('team.save', { name: 'North' });
    await c.act('sharing_rule.save', { name: 'Germany for all of sales', type: 'account', when: { field: 'country', is: '=', value: 'DE' }, shareWith: { type: 'role', id: sales }, access: 'read' });
    const ids: string[] = []; for (let i = 0; i < 12; i += 1) ids.push(await c.make('account.create', { name: `C${i}`, ...(dice(2) ? { country: 'DE' } : {}) }, people[dice(4)]!));
    for (let i = 0; i < 40; i += 1) {
      const id = ids[dice(ids.length)]!, who = c.people[people[dice(4)]!]!, version = (await c.sql('select version from app.account where id = $1', [id]))[0].version;
      const what = dice(6);
      if (what === 0) await c.act('account.update', { accountId: id, version, change: { country: dice(2) ? 'DE' : 'FR' } });
      else if (what === 1) await c.act('record.change_owner', { records: [{ type: 'account', id }], ownerId: who });
      else if (what === 2) await c.act('record.share', { record: { type: 'account', id }, userId: who, access: dice(2) ? 'read' : 'write' });
      else if (what === 3) await c.act('record.unshare', { record: { type: 'account', id }, userId: who }).catch(() => undefined);
      else if (what === 4) await c.act('user.update', { userId: c.people.tom!, managerId: dice(2) ? c.people.vera! : c.people.rina! });
      else await c.act('user.update', { userId: who, teamId: north });
      if (dice(3) === 0) await c.settle();
    }
    await c.settle(); const see = async () => { const out: Record<string, string[]> = {}; for (const p of people) out[p] = (await c.ask('record.find', { type: 'account', limit: 200 }, p)).rows.map((r: { name: string }) => r.name).sort(); return out; };
    const rows = () => c.sql('select record_type, record_id, group_id, access from app.record_access order by 1, 2, 3, 4'), before = [await rows(), await see()];
    await c.tx(async (tx) => { await rebuildAccess(tx, 'account', null); }); await c.settle(); expect([await rows(), await see()]).toEqual(before);
  });
});
