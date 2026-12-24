// The journal of one change. An action adds, sets and removes rows through it and nothing else, so four things come for free:
// the dry run (the same work, taken back at the end), the old and new values, the check that the database holds what was written, and the undo.
import { broken, notFound, NotSaved, Refused, tell, type Actor, type Around, type Change, type Ref, type Told, type Touched, type Tx } from './action.ts';
import { nameOf, tableOf } from './names.ts';
import { NOW, tables, type Rows, type Table, type TableName, type Tables } from './tables.ts';

/** A value that is undefined is left alone, so an input that wasn't given can be passed on as it is. */
export type Loose<T> = { [K in keyof T]: {} extends Pick<T, K> ? T[K] | undefined : T[K] };
/** The number of a row, or its key columns when it has no number of its own. A table with one row for each customer needs {}. */
export type Key = string | Readonly<Record<string, string | number>>;
export interface SetOptions { version?: number | undefined; quiet?: boolean; /** Also when it lies in the recycle bin. */ gone?: boolean; /** Only these keys inside a JSON column are changed, and null takes one out. */ into?: string; /** The kind of record, when the customer added it. */ as?: string }

const q = (name: string) => `"${name}"`;
/** The number of a row as text. A key with several columns becomes a path. */
export const idOf = (t: Table, row: Record<string, unknown>): string => (t.key.length ? t.key.map((k) => encodeURIComponent(String(row[k]))).join('/') : String(row.tenant_id ?? ''));
export function keyOf(t: Table, key: Key): Record<string, unknown> {
  if (typeof key !== 'string') return { ...key };
  const parts = key.split('/').map(decodeURIComponent);
  return Object.fromEntries(t.key.map((k, i) => [k, parts[i]]));
}
/** Numbers lose their empty decimals, and moments become text, so that the same value always looks the same. */
export function tidy(type: string, v: unknown): unknown {
  if (v instanceof Date) return type === 'date' ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : v.toISOString();
  if (type.startsWith('numeric') && typeof v === 'string' && v.includes('.')) return v.replace(/\.?0+$/, '');
  if (typeof v === 'bigint') return Number(v);
  if (type === 'bytea') return '(locked)';
  return v;
}
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export class Work {
  readonly tx: Tx; readonly actor: Actor; readonly around: Around;
  readonly changes: Change[] = [];
  readonly told: Told[] = [];
  /** Set while the work is only tried. Then nothing may leave this transaction, and new numbers are made up. */
  readonly trying: boolean;
  jobId?: string;
  /** A new key that this one answer shows, and that is saved nowhere. */
  once?: Record<string, string>;
  #written = new Map<string, { table: TableName; key: Record<string, unknown>; values: Map<string, unknown>; gone: boolean }>();
  #now?: Date;
  constructor(tx: Tx, actor: Actor, around: Around, trying = false) { this.tx = tx; this.actor = actor; this.around = around; this.trying = trying; }

  /** The person that this is done for, or null when the product does it by itself. */
  get by(): string | null { return this.actor.userId === '00000000-0000-0000-0000-000000000000' ? null : this.actor.userId; }
  async rows<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> { return (await this.tx.query<R>(sql, params)).rows; }
  async row<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R | undefined> { return (await this.tx.query<R>(sql, params)).rows[0]; }
  /** Asks the permission service about records that only came up during the work. */
  async may(...records: Touched[]): Promise<void> {
    if (!records.length) return;
    const no = await this.around.permissions.mayDo(this.tx, this.actor.userId, this.around.name ?? '', records, this.actor);
    if (no) throw no instanceof Refused ? no : new Refused(no);
  }
  /** Lets higher modules say no, for example because of a legal hold, or add values that only they know. */
  async ask(name: string, ...records: Ref[]): Promise<Record<string, unknown>> { return (await this.around.guard?.(name, this, records)) ?? {}; }
  /** The time of this transaction. */
  async now(): Promise<Date> { return (this.#now ??= new Date(String((await this.row<{ at: string }>(`select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at`))!.at))); }
  async today(): Promise<string> { return (await this.now()).toISOString().slice(0, 10); }

  /** Loads a row and keeps it for this transaction. It is a "not found" when it isn't there, and a conflict when its version is another one. */
  async take<T extends TableName>(table: T, key: Key, opt: { version?: number | undefined; gone?: boolean; as?: string } = {}): Promise<Rows[T]> {
    const t = tables[table], p: unknown[] = [], where = this.#where(t, keyOf(t, key), p);
    const row = await this.row<Rows[T]>(`select * from app.${q(table)} where ${where} for update`, p) as (Rows[T] & Record<string, unknown>) | undefined;
    if (!row || (t.bin && !opt.gone && row.deleted_at)) throw notFound(nameOf(opt.as ?? table));
    if (opt.version !== undefined && t.version && row[t.version] !== opt.version) throw this.#conflict(table, opt.version, Number(row[t.version]));
    return row;
  }
  /** The same without locking it, and undefined when it isn't there. */
  async look<T extends TableName>(table: T, key: Key): Promise<Rows[T] | undefined> {
    const t = tables[table], p: unknown[] = [], where = this.#where(t, keyOf(t, key), p);
    const row = await this.row<Rows[T]>(`select * from app.${q(table)} where ${where}`, p) as (Rows[T] & Record<string, unknown>) | undefined;
    return row && t.bin && row.deleted_at ? undefined : row;
  }

  async add<T extends TableName>(table: T, values: Loose<Tables[T]>, opt: { quiet?: boolean; as?: string } = {}): Promise<string> {
    const t = tables[table], given = defined(values as Record<string, unknown>);
    if (t.version) { given.created_by ??= this.by; given.changed_by ??= this.by; }
    const names = Object.keys(given), p: unknown[] = [], cells = names.map((n) => cell(t, table, n, given[n], p));
    const row = (await this.tx.query(`insert into app.${q(table)} (tenant_id${names.map((n) => `, ${q(n)}`).join('')}) values (app.tenant()${cells.map((c) => `, ${c}`).join('')}) returning ${[...new Set([...(t.key.length ? t.key : ['tenant_id']), ...names])].map(q).join(', ')}`, p)).rows[0]!;
    const id = idOf(t, row), record: Ref = { type: opt.as ?? table, id }, quiet = opt.quiet ? { quiet: true as const } : {};
    this.changes.push({ record, field: 'created', from: null, to: true, ...quiet });
    for (const n of names) if (!t.key.includes(n) && !HOUSEKEEPING.has(n) && row[n] !== null) this.#say(t, record, n, null, row[n], given[n], quiet);
    this.#wrote(table, id, keyOf(t, id), given);
    return id;
  }

  /** Raises the version of a record whose own row stays the same, because something that belongs to it changed. */
  async touch(table: TableName, key: string, version?: number): Promise<void> {
    const t = tables[table], p: unknown[] = [key, this.by];
    const row = (await this.tx.query(`update app.${q(table)} set ${q(t.version!)} = ${q(t.version!)} + 1, changed_at = now(), changed_by = $2::uuid where id = $1${version === undefined ? '' : ` and ${q(t.version!)} = $${p.push(version)}::integer`}${t.bin ? ' and deleted_at is null' : ''} returning 1`, p)).rows[0];
    if (!row) { const now = await this.take(table, key); throw this.#conflict(table, version ?? 0, Number((now as Record<string, unknown>)[t.version ?? ''])); }
    this.#wrote(table, key, keyOf(t, key), {});
  }
  async set<T extends TableName>(table: T, key: Key, values: Loose<Partial<Tables[T]>>, opt: SetOptions = {}): Promise<Rows[T]> {
    const t = tables[table], given = defined(values as Record<string, unknown>), names = Object.keys(given), p: unknown[] = [], id = typeof key === 'string' ? key : idOf(t, key);
    if (!names.length) return this.take(table, key, { version: opt.version, ...(opt.gone ? { gone: true } : {}) });
    const parts = names.map((n) => {
      if (opt.into !== n) return `${q(n)} = ${cell(t, table, n, given[n], p)}`;
      const inside = given[n] as Record<string, unknown>, out = Object.keys(inside).filter((k) => inside[k] === null), put = Object.fromEntries(Object.entries(inside).filter(([, v]) => v !== null && v !== undefined));
      return `${q(n)} = (${q(n)} || $${p.push(JSON.stringify(put))}::jsonb) - $${p.push(out)}::text[]`;
    });
    if (t.version) { parts.push(`${q(t.version)} = ${q(t.version)} + 1`, 'changed_at = now()', `changed_by = $${p.push(this.by)}::uuid`); }
    const where = `${this.#where(t, keyOf(t, key), p)}${t.bin && !opt.gone ? ' and deleted_at is null' : ''}${opt.version !== undefined && t.version ? ` and ${q(t.version)} = $${p.push(opt.version)}::integer` : ''}`;
    const row = (await this.tx.query(`update app.${q(table)} set ${parts.join(', ')} where ${where} returning new.*, ${names.map((n) => `old.${q(n)} as ${q(`was ${n}`)}`).join(', ')}`, p)).rows[0];
    if (!row) { const now = await this.take(table, key, { ...(opt.gone ? { gone: true } : {}) }); throw this.#conflict(table, opt.version ?? 0, Number((now as Record<string, unknown>)[t.version ?? ''])); }
    const record: Ref = { type: opt.as ?? table, id: t.key.length ? id : idOf(t, row) }, quiet = opt.quiet ? { quiet: true as const } : {};
    for (const n of names) {
      if (opt.into !== n) { if (!same(tidy(t.columns[n]!, row[`was ${n}`]), tidy(t.columns[n]!, row[n]))) this.#say(t, record, n, row[`was ${n}`], row[n], given[n], quiet); continue; }
      const was = (row[`was ${n}`] ?? {}) as Record<string, unknown>, is = (row[n] ?? {}) as Record<string, unknown>;
      for (const k of Object.keys(given[n] as object)) if (!same(was[k], is[k])) this.changes.push({ record, field: `${n}.${k}`, from: was[k] ?? null, to: is[k] ?? null, ...quiet });
    }
    this.#wrote(table, id, keyOf(t, key), opt.into ? Object.fromEntries(names.map((n) => [n, n === opt.into ? row[n] : given[n]])) : given);
    return row as Rows[T];
  }

  /** Puts a record into the recycle bin. A row of a table without one is really deleted, and its values are kept for the undo. */
  async remove<T extends TableName>(table: T, key: Key, opt: { version?: number | undefined; quiet?: boolean; as?: string } = {}): Promise<void> {
    const t = tables[table], p: unknown[] = [], id = typeof key === 'string' ? key : idOf(t, key), record: Ref = { type: opt.as ?? table, id }, quiet = opt.quiet ? { quiet: true as const } : {};
    if (t.bin) {
      await this.take(table, key, { version: opt.version });
      await this.tx.query(`update app.${q(table)} set deleted_at = now(), ${q(t.version!)} = ${q(t.version!)} + 1, changed_at = now(), changed_by = $1::uuid where ${this.#where(t, keyOf(t, key), (p.push(this.by), p))}`, p);
      this.changes.push({ record, field: 'deleted', from: false, to: true, ...quiet });
    } else {
      const row = (await this.tx.query<{ was: Record<string, unknown> }>(`delete from app.${q(table)} where ${this.#where(t, keyOf(t, key), p)} returning to_jsonb(old.*) - 'tenant_id' as was`, p)).rows[0];
      if (!row) throw notFound(nameOf(table));
      this.changes.push({ record, field: 'removed', from: row.was, to: null, ...quiet });
    }
    const slot = this.#slot(table, id, keyOf(t, key)); slot.gone = true; slot.values.clear();
  }
  /** Takes a record out of the recycle bin again. */
  async restore<T extends TableName>(table: T, key: Key, opt: { as?: string } = {}): Promise<void> {
    const t = tables[table], p: unknown[] = [this.by], id = typeof key === 'string' ? key : idOf(t, key);
    const row = (await this.tx.query(`update app.${q(table)} set deleted_at = null, ${q(t.version!)} = ${q(t.version!)} + 1, changed_at = now(), changed_by = $1::uuid where ${this.#where(t, keyOf(t, key), p)} and deleted_at is not null returning 1`, p)).rows[0];
    if (!row) throw new Refused(`this ${nameOf(table)} isn't in the recycle bin`, 'not_found');
    this.changes.push({ record: { type: opt.as ?? table, id }, field: 'deleted', from: true, to: false });
    this.#slot(table, id, keyOf(t, key)).gone = false;
  }

  /** Moves every row that points at one record over to another one, in one step, however many there are. Rows that would then stand twice are taken out first. */
  async moveAll(table: TableName, column: string, from: string, to: string, only: { sql: string; params: unknown[] } = { sql: 'true', params: [] }): Promise<number> {
    const t = tables[table], cond = only.sql.replace(/\$(\d+)/g, (_, n: string) => `$${Number(n) + 2}`), type = t.columns[column];
    for (const u of [t.key, ...(t.unique ?? [])]) if (u.includes(column)) {
      const rest = u.filter((c) => c !== column).map((c) => ` and y.${q(c)} is not distinct from r.${q(c)}`).join('');
      const twice = await this.rows<{ was: Record<string, unknown> }>(`delete from app.${q(table)} r where r.${q(column)} = $1::${type} and ${cond} and exists (select 1 from app.${q(table)} y where y.${q(column)} = $2::${type}${rest}) returning to_jsonb(r.*) - 'tenant_id' as was`, [from, to, ...only.params]);
      for (const x of twice) this.changes.push({ record: { type: table, id: idOf(t, x.was) }, field: 'removed', from: x.was, to: null, quiet: true });
    }
    const keys = t.key.filter((k) => k !== column), moved = await this.rows<Record<string, unknown>>(`update app.${q(table)} r set ${q(column)} = $2::${type} where r.${q(column)} = $1::${type} and ${cond} returning ${keys.map((k) => `r.${q(k)}`).join(', ') || '1 as one'}`, [from, to, ...only.params]);
    if (moved.length) this.changes.push({ record: { type: table, id: `*/${column}` }, field: 'moved', from: { column, value: from, rows: moved.map((r) => keys.map((k) => r[k])) }, to, quiet: true });
    return moved.length;
  }

  /** The event of the action also goes out for this record, or another event does. */
  /** Sends what was told. An action does this by itself, and work outside of one calls it at its end. */
  async send(run: string): Promise<void> { for (const x of this.told.splice(0)) await tell(this.tx, this.actor, x.topic ?? 'record.changed', x.record, run); }
  tell(record: Ref, topic?: string): void { this.told.push({ record: { type: record.type, id: record.id }, ...(topic ? { topic } : {}) }); }
  /** Something changed that the journal can't see, such as a file. It appears on the card, and undo leaves it alone. */
  note(record: Ref, field: string, from: unknown, to: unknown): void { this.changes.push({ record, field, from, to }); }

  /** Reads every written row once more, and compares each value in the database itself. */
  async check(): Promise<void> {
    await this.tx.query('set constraints all immediate');
    const groups = new Map<string, { table: TableName; names: string[]; rows: { key: Record<string, unknown>; values: Map<string, unknown>; gone: boolean }[] }>();
    for (const s of this.#written.values()) {
      const names = [...s.values.keys()].filter((n) => s.values.get(n) !== NOW && tables[s.table].columns[n] !== 'bytea' && tables[s.table].columns[n] !== 'tsvector').sort(), k = `${s.table} ${s.gone} ${names.join()}`;
      const g = groups.get(k) ?? { table: s.table, names, rows: [] }; g.rows.push(s); groups.set(k, g);
    }
    const different: string[] = [];
    for (const g of groups.values()) {
      const t = tables[g.table], cols = [...t.key, ...g.names.filter((n) => !t.key.includes(n))], list = g.rows.map((r) => ({ ...r.key, ...Object.fromEntries(g.names.map((n) => [n, json(r.values.get(n))])) }));
      const on = t.key.length ? t.key.map((k) => `x.${q(k)} = w.${q(k)}`).join(' and ') : 'true', there = t.bin ? 'x.deleted_at is null' : 'x.tenant_id is not null';
      const found = await this.rows<{ there: boolean; bad: string[] }>(`select coalesce(${there} and x.tenant_id is not null, false) as there, array_remove(array[${g.names.map((n) => `case when x.${q(n)} is not distinct from w.${q(n)} then null else '${n}' end`).join(', ') || 'null'}]::text[], null) as bad
        from jsonb_to_recordset($1::jsonb) as w (${cols.length ? cols.map((c) => `${q(c)} ${t.columns[c]}`).join(', ') : 'nothing int'}) left join app.${q(g.table)} x on ${on}`, [JSON.stringify(list)]);
      const gone = g.rows[0]!.gone;
      for (const f of found) if (f.there === gone) different.push(`${nameOf(g.table)} ${gone ? 'is still there' : 'is missing'}`); else if (!gone) different.push(...f.bad.map((b) => b.replaceAll('_', ' ')));
    }
    if (different.length) throw new NotSaved(`the saved record is different: ${[...new Set(different)].join(', ')}`);
  }

  #where(t: Table, key: Record<string, unknown>, p: unknown[]): string {
    if (!t.key.length) return 'true';   // one row for each customer
    return t.key.map((k) => { if (key[k] === undefined) throw new Error(`the key needs ${k}`); return `${q(k)} = $${p.push(key[k])}::${t.columns[k]}`; }).join(' and ');
  }
  #conflict(table: string, saw: number, now: number): Refused { return new Refused(`someone changed this ${nameOf(table)}: you saw version ${saw}, and it is now ${now}`, 'changed_meanwhile', { version: now }); }
  #say(t: Table, record: Ref, field: string, from: unknown, to: unknown, given: unknown, quiet: { quiet?: true }): void {
    const type = t.columns[field]!;
    this.changes.push({ record, field, from: tidy(type, from) ?? null, to: this.trying && given === NOW ? 'now' : tidy(type, to) ?? null, ...quiet });
  }
  #slot(table: TableName, id: string, key: Record<string, unknown>) { const k = `${table} ${id}`, s = this.#written.get(k) ?? { table, key, values: new Map<string, unknown>(), gone: false }; this.#written.set(k, s); return s; }
  #wrote(table: TableName, id: string, key: Record<string, unknown>, values: Record<string, unknown>): void { const s = this.#slot(table, id, key); s.gone = false; for (const [n, v] of Object.entries(values)) s.values.set(n, v); }
}
const HOUSEKEEPING = new Set(['created_by', 'changed_by', 'created_at', 'changed_at']);
const defined = (o: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const json = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : v);
function cell(t: Table, table: string, name: string, v: unknown, p: unknown[]): string {
  const type = t.columns[name];
  if (!type) throw new Error(`app.${table} has no column ${name}`);
  if (v === NOW) return 'now()';
  return `$${p.push(v === null ? null : type === 'jsonb' ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : typeof v === 'number' && !type.startsWith('double') && !/^(integer|smallint)/.test(type) ? String(v) : v)}::${type}`;
}

/** Runs some work, takes it all back, and gives the changes it would have made. New numbers become "new-1", so that two tries look the same. */
export async function rehearse(tx: Tx, actor: Actor, around: Around, work: (w: Work) => Promise<unknown>): Promise<Change[]> {
  const w = new Work(tx, actor, around, true);
  await tx.query('savepoint rehearsal');
  try { await work(w); await tx.query('set constraints all immediate'); }
  finally { await tx.query('rollback to savepoint rehearsal'); }
  const made = new Map<string, string>();
  for (const c of w.changes) if (c.field === 'created') for (const part of c.record.id.split('/')) if (/^[0-9a-f-]{36}$/.test(part) && !made.has(part) && tables[tableOf(c.record.type)].key.includes('id')) made.set(part, `new-${made.size + 1}`);
  if (!made.size) return w.changes;
  return JSON.parse(JSON.stringify(w.changes).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (id) => made.get(id) ?? id)) as Change[];
}

/** The undo of every action with a journal. It goes back step by step, and stops when somebody changed the same value since. */
export async function reverse(tx: Tx, changes: Change[], actor: Actor): Promise<Change[]> {
  const w = new Work(tx, actor, { permissions: { mayDo: async () => null }, runId: '' });
  await tx.query('set constraints all deferred');
  const since = (type: string) => new Refused(`someone changed this ${nameOf(type)} since, so nothing was undone`, 'no_undo', { why: 'somebody changed the record since' });
  const made = new Set(changes.filter((c) => c.field === 'created').map((c) => `${c.record.type} ${c.record.id}`));
  const list = [...changes].reverse(), special = new Set(['moved', 'removed', 'deleted', 'created']);
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i]!, table = tableOf(c.record.type), t = tables[table], p: unknown[] = [], id = `${c.record.type} ${c.record.id}`;
    if (c.field === 'moved') {
      const m = c.from as { column: string; value: string; rows: unknown[][] }, keys = t.key.filter((k) => k !== m.column), type = t.columns[m.column];
      const match = keys.length ? keys.map((k, i) => `r.${q(k)} = (x ->> ${i})::${t.columns[k]}`).join(' and ') : 'true';
      const r = await tx.query(`update app.${q(table)} r set ${q(m.column)} = $1::${type} from jsonb_array_elements($3::jsonb) x where r.${q(m.column)} = $2::${type} and ${match} returning 1`, [m.value, c.to, JSON.stringify(m.rows)]);
      if (r.rows.length !== m.rows.length) throw since(c.record.type);
      continue;
    }
    const where = (from: unknown[]) => (t.key.length ? t.key.map((k) => `${q(k)} = $${from.push(keyOf(t, c.record.id)[k])}::${t.columns[k]}`).join(' and ') : 'true');
    if (c.field === 'removed') {
      const row = c.from as Record<string, unknown>, names = Object.keys(row).filter((n) => t.columns[n]);
      await tx.query(`insert into app.${q(table)} (tenant_id, ${names.map(q).join(', ')}) select app.tenant(), ${names.map(q).join(', ')} from jsonb_populate_record(null::app.${q(table)}, $1::jsonb)`, [JSON.stringify(row)]).catch((e: unknown) => { throw (e as { code?: string }).code === '23505' ? since(c.record.type) : e; });
      continue;
    }
    if (c.field === 'deleted') { const back = c.to === true; const r = await tx.query(`update app.${q(table)} set deleted_at = ${back ? 'null' : 'now()'}, ${q(t.version!)} = ${q(t.version!)} + 1, changed_at = now(), changed_by = $1::uuid where ${where((p.push(w.by), p))} and deleted_at is ${back ? 'not null' : 'null'} returning 1`, p); if (!r.rows.length) throw since(c.record.type); continue; }
    if (c.field === 'created') {
      const mine = changes.filter((x) => x.record.type === c.record.type && x.record.id === c.record.id && !['created', 'deleted', 'removed'].includes(x.field)), last = new Map(mine.map((x) => [x.field, x.to]));
      const cond = [...last].filter(([f]) => t.columns[f.split('.')[0]!] !== 'bytea' && t.columns[f] !== 'tsvector').map(([f, to]) => ` and ${unchanged(t, f, to, p)}`).join('');
      const key = where(p);
      const r = t.bin ? await tx.query(`update app.${q(table)} set deleted_at = now(), ${q(t.version!)} = ${q(t.version!)} + 1, changed_at = now() where ${key} and deleted_at is null${cond} returning 1`, p) : await tx.query(`delete from app.${q(table)} where ${key}${cond} returning 1`, p);
      if (!r.rows.length) throw since(c.record.type);
      continue;
    }
    if (made.has(id)) continue;                                   // goes away with its record
    // All fields of one row go back in one step, because some of them only fit together.
    const fields = new Map<string, { from: unknown; to: unknown }>();
    for (; i < list.length; i += 1) {
      const x = list[i]!; if (special.has(x.field) || `${x.record.type} ${x.record.id}` !== id) { i -= 1; break; }
      if (splitField(t, x.field)[0]) fields.set(x.field, { from: x.from, to: fields.has(x.field) ? fields.get(x.field)!.to : x.to });
    }
    if (!fields.size) continue;                                   // only notes about something else
    const put = new Map<string, string>(), where_ = [where(p)];
    for (const [field, { from, to }] of fields) {
      const [col, inside] = splitField(t, field) as [string, string | undefined], now = put.get(col) ?? q(col);
      put.set(col, inside === undefined ? `$${p.push(from === null ? null : t.columns[col] === 'jsonb' ? JSON.stringify(from) : from)}::${t.columns[col]}` : from === null ? `(${now} - $${p.push(inside)}::text)` : `(${now} || jsonb_build_object($${p.push(inside)}::text, $${p.push(JSON.stringify(from))}::jsonb))`);
      where_.push(unchanged(t, field, to, p));
    }
    const r = await tx.query(`update app.${q(table)} set ${[...put].map(([col, v]) => `${q(col)} = ${v}`).join(', ')}${t.version ? `, ${q(t.version)} = ${q(t.version)} + 1, changed_at = now(), changed_by = $${p.push(w.by)}::uuid` : ''} where ${where_.join(' and ')} returning 1`, p);
    if (!r.rows.length) throw since(c.record.type);
  }
  await tx.query('set constraints all immediate').catch((e: unknown) => { throw (e as { code?: string }).code === '23503' ? new Refused('something newer points at this record, so nothing was undone', 'no_undo', { why: 'something newer points at this record' }) : e; });
  return changes;
}
function splitField(t: Table, field: string): [string | undefined, string | undefined] {
  if (t.columns[field]) return [field, undefined];
  const i = field.indexOf('.'), col = field.slice(0, i);
  return i > 0 && t.columns[col] === 'jsonb' ? [col, field.slice(i + 1)] : [undefined, undefined];
}
function unchanged(t: Table, field: string, to: unknown, p: unknown[]): string {
  const [col, inside] = splitField(t, field);
  if (!col) return 'true';
  if (inside !== undefined) return to === null ? `not ${q(col)} ? $${p.push(inside)}::text` : `${q(col)} -> $${p.push(inside)}::text = $${p.push(JSON.stringify(to))}::jsonb`;
  return to === null ? `${q(col)} is null` : `${q(col)} is not distinct from $${p.push(t.columns[col] === 'jsonb' ? JSON.stringify(to) : to)}::${t.columns[col]}`;
}
export { broken, notFound };
