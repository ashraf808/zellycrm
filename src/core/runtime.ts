// Holds everything together while the product runs: the database, the permission service, every action, question, listener, job and duty, and the outside systems.
// The modules bring the parts, and src/registry.ts puts them together. Nothing here knows a module.
import { execute, type Action, type Actor, type Call, type Db, type Outcome, type Permissions, type Ports, type Ref, type Tx, Refused } from './action.ts';
import { ask, type Question } from './ask.ts';
import type { Work } from './work.ts';

export interface Event { id: string; topic: string; at: string; tenant: string; record?: Ref; run: string; by: 'person' | 'agent' | 'system'; round?: number }
export interface Listener {
  /** Its name never changes, because it says which events were handled already. */
  name: string; module: string;
  /** Topics. "deal.*" stands for all of them. */
  on: readonly string[];
  /** Seconds after which it has to be done. */
  within: number;
  /** All of its work goes through this transaction, so an event is handled exactly once. */
  run(tx: Tx, event: Event, rt: Runtime): Promise<unknown>;
}
export interface Job { id: string; kind: string; input: any; cursor: any; done: number; total: number | null; forUser: string | null; actionRun: string | null; record: Ref | null; problems: unknown[]; tries: number }
/** What one part of a job says at its end. */
export interface Part { cursor?: unknown; /** How many more are done. */ did?: number; total?: number; problems?: unknown[]; /** A function is asked while the job is locked, so work that came in a moment ago isn't missed. */ finished?: boolean | ((tx: Tx) => Promise<boolean>); result?: unknown; fileId?: string; /** Seconds until the next part. A function is asked while the job is locked, so a wake-up that came in a moment ago isn't lost. */ wait?: number | ((tx: Tx) => Promise<number>) }
export interface JobKind {
  kind: string; module: string;
  /** One part of the work, in one transaction together with the place where it goes on. */
  part?(tx: Tx, job: Job, rt: Runtime, tenantId: string): Promise<Part>;
  /** A part that talks to an outside system. It holds no transaction open, so it may run twice after a crash and has to bear that. */
  outside?(job: Job, rt: Runtime, tenantId: string): Promise<Part>;
}
/** Work that comes back by the clock, for each customer. */
export interface Duty { name: string; module: string; every: number; run?(tx: Tx, rt: Runtime, tenantId: string): Promise<unknown>; outside?(rt: Runtime, tenantId: string): Promise<unknown> }

/** What another program sent to one of our addresses. */
export interface HookCall { /** What stands in the address after the customer. */ path: readonly string[]; method: 'GET' | 'POST'; query: Readonly<Record<string, string>>; header(name: string): string | undefined; /** Exactly the text that came in, because signatures are made from it. */ body: string; /** The whole address, which some systems sign too. */ address: string }
export interface HookAnswer { status: number; body?: string; type?: string }
/** An address that other programs call: /hooks/<name>/<customer>/… It checks who calls, keeps the message and answers at once. The work is left to a worker. The message is never believed when the other system can be asked. */
export interface Hook { name: string; module: string; take(rt: Runtime, tenantId: string, call: HookCall): Promise<HookAnswer> }

/** What a new customer starts with. Each module adds its own part, in the same transaction, so a customer is complete or not there at all. */
export interface Start { adminId: string; name: string; currency: string; country: string | null }
/** A rule of a higher module that an action of a lower one has to respect, such as a legal hold before something is deleted. It throws when the answer is no, and it may give values that the action should use. */
export interface Guard { name: string; module: string; on: readonly string[]; check(w: Work, refs: readonly Ref[]): Promise<Record<string, unknown> | void> }
/** What a module adds to the screen of a record, such as the score of a lead or the steps of a deal. The person who looks may see the record already. */
/** What a module shows next to a record. '*' stands for every kind of record. */
export interface Panel { name: string; module: string; on: readonly string[]; read(tx: Tx, ref: Ref, userId: string, rt: Runtime): Promise<unknown> }
export interface Module { id: string; /** Events that it sends besides those of its actions. Automations and other programs may wait for them too. */ topics?: readonly string[]; guards?: readonly Guard[]; panels?: readonly Panel[]; setUp?(w: Work, start: Start): Promise<void>; actions?: readonly Action<any, any>[]; questions?: readonly Question<any, any>[]; listeners?: readonly Listener[]; jobs?: readonly JobKind[]; duties?: readonly Duty[]; hooks?: readonly Hook[] }

export class Runtime {
  readonly db: Db; readonly permissions: Permissions; readonly ports: Partial<Ports>;
  readonly actions = new Map<string, Action<any, any>>(); readonly questions = new Map<string, Question<any, any>>();
  readonly topics: ReadonlySet<string>;
  readonly modules: readonly Module[]; readonly listeners: Listener[] = []; readonly jobs = new Map<string, JobKind>(); readonly duties: Duty[] = []; readonly hooks = new Map<string, Hook>();
  constructor(db: Db, permissions: Permissions, modules: readonly Module[], ports: Partial<Ports> = {}) {
    this.db = db; this.permissions = permissions; this.ports = ports; this.modules = modules;
    const once = <T>(map: Map<string, T>, name: string, x: T) => { if (map.has(name)) throw new Error(`${name} is there twice`); map.set(name, x); };
    for (const m of modules) {
      for (const a of m.actions ?? []) once(this.actions, a.name, a);
      for (const q of m.questions ?? []) once(this.questions, q.name, q);
      for (const j of m.jobs ?? []) once(this.jobs, j.kind, j);
      for (const h of m.hooks ?? []) once(this.hooks, h.name, h);
      this.listeners.push(...(m.listeners ?? [])); this.duties.push(...(m.duties ?? []));
    }
    this.topics = new Set([...[...this.actions.values()].map((a) => a.event), ...modules.flatMap((m) => m.topics ?? [])]);
    for (const list of [this.listeners, this.duties]) if (new Set(list.map((x) => x.name)).size !== list.length) throw new Error('two listeners or duties have the same name');
  }
  get around() { return { ports: this.ports, actions: this.actions, questions: this.questions, topics: this.topics, panels: async (tx: Tx, ref: Ref, userId: string) => { const out: Record<string, unknown> = {}; for (const m of this.modules) for (const p of m.panels ?? []) if (p.on.includes(ref.type) || p.on.includes('*')) { const x = await p.read(tx, ref, userId, this); if (x !== undefined && x !== null) out[p.name] = x; } return out; }, guard: async (name: string, w: Work, refs: readonly Ref[]) => { const out: Record<string, unknown> = {}; for (const m of this.modules) for (const g of m.guards ?? []) if (g.on.includes(name)) Object.assign(out, await g.check(w, refs)); return out; }, parts: this.modules.filter((m) => m.setUp).map((m) => m.id), setUp: async (w: Work, start: Start, only?: readonly string[]) => { for (const m of this.modules) if (!only || only.includes(m.id)) await m.setUp?.(w, start); } }; }
  /** Runs an action by its name. Inside a transaction that is already open, the action joins it. */
  act(name: string, call: Call, inside?: Tx): Promise<Outcome<any>> {
    const a = this.actions.get(name);
    if (!a) throw new Refused(`there is no action called ${name}`, 'not_found');
    return execute(inside ? joined(inside) : this.db, this.permissions, a, call, this.around);
  }
  ask(name: string, call: { tenantId: string; actor: Actor; input: unknown }): Promise<any> {
    const q = this.questions.get(name);
    if (!q) throw new Refused(`there is no question called ${name}`, 'not_found');
    return ask(this.db, this.permissions, q, call, this.around);
  }
  /** A transaction for one customer. */
  for<T>(tenantId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => { await tx.query(`select set_config('app.tenant_id', $1, true)`, [tenantId]); return work(tx); });
  }
}
/** A database that is really one open transaction. A part that fails is taken back alone. */
export const joined = (tx: Tx): Db => ({ async transaction(work) {
  await tx.query('savepoint part');
  try { const r = await work(tx); await tx.query('release savepoint part'); return r; } catch (e) { await tx.query('rollback to savepoint part'); throw e; }
} });
