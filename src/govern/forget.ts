// Deletes a person from every table. SPEC.md 6.11: across every store, including search, reports, files and agent memory.
// plan/modules.json says for each table whether it can hold personal data. A test puts one person into every text of all these tables and looks for them afterwards.
// It runs as crm_mover, because history such as app.field_change can't be edited by the app. It finds full names, addresses and phone numbers.
// Nicknames and first names alone are the agent's part: it reads the person's own timeline, proposes what else has to go, and a person says yes.
import { createHash } from 'node:crypto';
import type { Tx } from '../core/action.ts';
import { allTables } from './tenant-copy.ts';

export interface Person { id: string; names: string[]; addresses: string[]; phones: string[] }
export const REMOVED = '[removed]';
export const fingerprint = (address: string) => createHash('sha256').update(address.trim().toLowerCase()).digest('hex');
const LOG = new Set(['audit_entry', 'audit_seal', 'person_key', 'forgotten_person']);

const quoted = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole names, addresses and numbers only: "Ann" is not found in "Annual", and "ann@x.com" not in "joann@x.com". */
const patternOf = (p: Person) => [...p.addresses.map((t) => `(?<![\\w.%+-])${quoted(t)}(?![\\w-])`), ...p.phones.map((t) => `(?<!\\d)${quoted(t)}(?!\\d)`), ...p.names.map((t) => `(?<!\\w)${quoted(t)}(?!\\w)`)].join('|');

/** Replaces every trace in every text, list and JSON column of the given tables. Returns the number of rows that changed in each table. */
export async function forget(tx: Tx, person: Person, requestId: string | null, tables: ReadonlySet<string>): Promise<Record<string, number>> {
  const hold = (await tx.query<{ reason: string }>('select reason from app.legal_hold where person_id = $1 and released_at is null', [person.id])).rows[0];
  if (hold) throw new Error(`a legal hold is on: ${hold.reason}`);
  const clean = (l: string[]) => [...new Set(l.map((t) => t.trim()).filter((t) => t.length > 3))], p = { ...person, names: clean(person.names), addresses: clean(person.addresses), phones: clean(person.phones) };
  if (!p.names.length && !p.addresses.length && !p.phones.length) return {};
  const pattern = `(${patternOf(p)})`, changed: Record<string, number> = {};
  const types = (await tx.query<{ t: string; c: string; type: string; needed: boolean; key: boolean }>(`select c.relname as t, a.attname as c, format_type(a.atttypid, null) as type, a.attnotnull as needed, exists (select 1 from pg_index i where i.indrelid = c.oid and i.indisunique and a.attnum = any (i.indkey::int2[])) as key
    from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relispartition and a.attnum > 0 and not a.attisdropped`)).rows;
  for (const { name: t } of await allTables(tx)) {
    if (LOG.has(t) || !tables.has(t)) continue;
    const cols = types.filter((x) => x.t === t && ['text', 'text[]', 'jsonb', 'tsvector'].includes(x.type));
    if (!cols.length) continue;
    // An address is emptied, or gets a mark of its own where it must stay different from the others.
    const mark = `'${REMOVED}'`, own = `'removed-' || gen_random_uuid()`;
    const set = cols.map((x) => {
      const q = `"${x.c}"`;
      if (x.type === 'jsonb') return `${q} = regexp_replace(${q}::text, $1, ${mark}, 'gi')::jsonb`;
      if (x.type === 'text[]') return `${q} = array(select regexp_replace(v, $1, ${mark}, 'gi') from unnest(${q}) v)`;
      if (x.type === 'tsvector') return `${q} = ''::tsvector`;
      if (x.key) return `${q} = case when ${q} ~* $1 then ${own} else ${q} end`;
      return ['email', 'phone', 'email_as_typed', 'phone_as_typed'].includes(x.c) && !x.needed ? `${q} = case when ${q} ~* $1 then null else ${q} end` : `${q} = regexp_replace(${q}, $1, ${mark}, 'gi')`;
    });
    const words = cols.some((x) => x.type === 'tsvector');   // a search entry can hold the name in its words alone. The event builds it again without the name
    const where = cols.map((x) => (x.type === 'tsvector' ? `exists (select 1 from unnest($2::text[]) w where "${x.c}" @@ phraseto_tsquery('simple', w))` : `"${x.c}"::text ~* $1`)).join(' or ');
    const n = (await tx.query<{ n: number }>(`with u as (update app."${t}" set ${set.join(', ')} where ${where} returning 1) select count(*)::int as n from u`, words ? [pattern, [...p.names, ...p.addresses]] : [pattern])).rows[0]!.n;
    if (n) changed[t] = n;
  }
  // Without the key, the values in the log can't be read any more. The fingerprints stay, so that a restore can do all of this again.
  await tx.query(`update app.person_key set wrapped_key = null, destroyed_at = now() where person_id = $1 and destroyed_at is null`, [person.id]);
  if (requestId) await tx.query('insert into app.forgotten_person (tenant_id, person_id, address_hashes, request_id) values (app.tenant(), $1, $2, $3) on conflict do nothing', [person.id, person.addresses.map(fingerprint), requestId]);
  return changed;
}
/** After a restore: everybody on the list is looked up in the old copy and deleted again. */
export async function forgetAgain(tx: Tx, tables: ReadonlySet<string>): Promise<number> {
  const list = (await tx.query<{ person_id: string }>('select person_id from app.forgotten_person')).rows;
  for (const { person_id: id } of list) {
    const found = (await tx.query<{ name: string; email: string | null; phone: string | null }>('select name, email, phone from app.contact where id = $1 union all select name, email, null from app.lead where id = $1', [id])).rows;
    const text = (x: string | null) => (x && !x.includes(REMOVED) ? [x] : []);
    if (found.length) await forget(tx, { id, names: found.flatMap((f) => text(f.name)), addresses: found.flatMap((f) => text(f.email)), phones: found.flatMap((f) => text(f.phone)) }, null, tables);
  }
  return list.length;
}
