// What can be found by words: one entry for each record, with its name first, then what tells it apart, such as an email address.
// An entry is brought up to date within 5 seconds after a change. A private entry on the timeline never gets one.
import type { Viewer } from '../access/lists.ts';
import type { Tx } from '../core/action.ts';
import { isCustom, tableOf } from '../core/names.ts';
import { tables } from '../core/tables.ts';

/** name: what people know it by. about: what tells it apart, behind the dot. more: words that are found and not shown. All of it is SQL over the row r. */
interface Entry { name: string; about?: string; more?: string; owner?: string; skip?: string }
const of = (table: string, id: string, column: string) => `(select x.${column} from app.${table} x where x.id = r.${id})`;
const ENTRIES: Readonly<Record<string, Entry>> = {
  account: { name: 'r.name', about: 'r.domain' }, contact: { name: 'r.name', about: `concat_ws(' · ', r.email, r.phone)` }, lead: { name: 'r.name', about: `concat_ws(' · ', r.company, r.email)` },
  deal: { name: 'r.name', about: of('account', 'account_id', 'name') }, support_case: { name: 'r.subject', about: `concat_ws(' · ', '#' || r.number, ${of('account', 'account_id', 'name')})` },
  quote: { name: 'r.number', about: of('account', 'account_id', 'name'), owner: of('deal', 'deal_id', 'owner_id') }, contract: { name: 'r.number', about: of('account', 'account_id', 'name'), owner: of('account', 'account_id', 'owner_id') },
  product: { name: 'r.name', about: 'r.code', more: 'r.description', owner: 'null::uuid' }, campaign: { name: 'r.name', owner: 'null::uuid' },
  activity: { name: `coalesce(nullif(r.subject, ''), r.kind)`, more: 'left(r.body, 20000)', skip: 'r.is_private' },
  article: { name: `(select v.title from app.article_version v where v.article_id = r.id and v.version_no = r.live_version order by v.language limit 1)`, more: `(select string_agg(v.title || ' ' || left(v.body, 20000), ' ') from app.article_version v where v.article_id = r.id and v.version_no = r.live_version)`, owner: 'null::uuid', skip: 'r.live_version is null' },
};
export const FOUND: readonly string[] = Object.keys(ENTRIES);
export const canBeFound = (type: string): boolean => type in ENTRIES || isCustom(type);

/** Writes the entries of these records again, and takes away the ones of records that are gone. */
export async function refreshEntries(tx: Tx, type: string, ids: readonly string[] | { sql: string; params: unknown[] }): Promise<void> {
  if (!canBeFound(type)) return;
  const e: Entry = ENTRIES[type] ?? { name: 'r.name' }, table = tableOf(type), byList = Array.isArray(ids), params: unknown[] = byList ? [ids] : [...(ids as { params: unknown[] }).params], which = byList ? 'r.id = any ($1::uuid[])' : (ids as { sql: string }).sql;
  const bin = tables[table].bin ? 'r.deleted_at is null' : 'true', hasCustom = 'custom' in tables[table].columns;
  const custom = hasCustom ? `(select string_agg(left(c.value, 500), ' ') from jsonb_each_text(r.custom) c join app.field_def f on f.object_type = $${params.push(type)} and f.name = c.key and f.can_filter and f.deleted_at is null and f.kind in ('text', 'email', 'phone', 'choice', 'number'))` : 'null::text';
  const kind = `$${params.push(type)}`, ownKind = isCustom(type) ? ` and r.object_type = ${kind}` : '';
  await tx.query(`with x as (select r.id, ${e.owner ?? 'r.owner_id'} as owner_id, left(concat_ws(' · ', nullif(${e.name}, ''), nullif(${e.about ?? 'null::text'}, '')), 1000) as title, concat_ws(' ', ${e.more ?? 'null::text'}, ${custom}) as more
      from app."${table}" r where ${which}${ownKind} and ${bin}${e.skip ? ` and not (${e.skip})` : ''})
    insert into app.search_entry (tenant_id, record_type, record_id, owner_id, title, words, changed_at)
    select app.tenant(), ${kind}, id, owner_id, title, to_tsvector('simple', t) || to_tsvector('simple', regexp_replace(normalize(t, NFKD), E'[\\u0300-\\u036f]', '', 'g')), now() from (select x.*, concat_ws(' ', replace(title, ' · ', ' '), regexp_replace(title, '[@./_-]+', ' ', 'g'), more) as t from x) y
    on conflict (tenant_id, record_type, record_id) do update set owner_id = excluded.owner_id, title = excluded.title, words = excluded.words, changed_at = excluded.changed_at`, params);
  if (byList) await tx.query(`delete from app.search_entry s where s.record_type = $2 and s.record_id = any ($1::uuid[]) and not exists (select 1 from app."${table}" r where r.id = s.record_id and ${bin}${e.skip ? ` and not (${e.skip})` : ''})`, [ids, type]);
}

export interface Hit { type: string; id: string; title: string; fit: number }
/** Records whose name, address, number or words fit, best first, and only those that this person reaches. */
export async function search(tx: Tx, v: Viewer, words: string, kinds: readonly string[] | null, most: number, namesOnly = false): Promise<Hit[]> {
  let find = words.trim().slice(0, 200);
  if (/^[+\d][\d\s()/.-]{5,}$/.test(find)) find = find.replace(/[\s()/.-]/g, '');         // a phone number, however somebody types it
  const list = find.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 12), query = list.map((w) => `'${w}':*`).join(' & ');
  return (await tx.query<Hit>('select record_type as type, record_id as id, title, fit from app.search($1, $2, $3::text[], $4::uuid[], $5, $6, $7)', [find, query, kinds, [...new Set([...v.groups, ...v.owners])], v.seesAll, namesOnly, most])).rows;
}
