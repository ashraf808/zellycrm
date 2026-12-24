// Finds records that stand twice. Equal email addresses or web domains are strong hints, and names that look alike are weaker ones.
// Each hint has points, and the points add up like independent witnesses: two weak ones together can be enough, and the sureness never passes 1.
import type { Tx } from '../core/action.ts';
import type { Viewer } from '../access/lists.ts';
import { EVERYTHING, reachOf } from '../access/reach.ts';
import { broken, wrong } from '../core/action.ts';
import { isCustom, tableOf } from '../core/names.ts';
import { present } from '../core/kinds.ts';
import { alive, extraFields } from '../core/where.ts';
import { fieldsOf } from '../objects/fields.ts';
import { uniqueForm } from '../objects/save.ts';
import { search } from '../objects/search.ts';

export interface Hint { field: string; /** same: equal. similar: written almost the same. */ how: 'same' | 'similar'; points: number }
export interface Rule { id: string | null; type: string; compare: Hint[]; sureFrom: number; maybeFrom: number; whichWins: Record<string, string> }
/** What a new customer starts with. */
export const FIRST_RULES: readonly Omit<Rule, 'id'>[] = [
  { type: 'account', compare: [{ field: 'domain', how: 'same', points: 0.9 }, { field: 'name', how: 'similar', points: 0.8 }], sureFrom: 0.95, maybeFrom: 0.7, whichWins: { '*': 'kept' } },
  { type: 'contact', compare: [{ field: 'email', how: 'same', points: 0.95 }, { field: 'phone', how: 'same', points: 0.75 }, { field: 'name', how: 'similar', points: 0.6 }], sureFrom: 0.95, maybeFrom: 0.7, whichWins: { '*': 'kept' } },
  { type: 'lead', compare: [{ field: 'email', how: 'same', points: 0.95 }, { field: 'name', how: 'similar', points: 0.5 }, { field: 'company', how: 'similar', points: 0.5 }], sureFrom: 0.95, maybeFrom: 0.7, whichWins: { '*': 'kept' } },
];
export const WINS = ['kept', 'other', 'newest', 'longest'] as const;

/** Endings that say how a company is registered, and not what it is called. */
const LEGAL = new Set('ag,ab,as,bv,co,corp,corporation,company,gmbh,inc,incorporated,kg,kft,limited,llc,llp,ltd,mbh,nv,ohg,oy,plc,pte,pty,pvt,sa,sarl,sas,se,sl,spa,srl,sro,ug,the,und,and,holding,group,gruppe'.split(','));
export function plainName(name: string, company: boolean): string[] {
  const parts = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/(\p{L})\.(?=\p{L}\b)/gu, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  const own = company ? parts.filter((p) => !LEGAL.has(p)) : parts;
  return (own.length ? own : parts).sort();
}
const threes = (words: readonly string[]): Set<string> => { const out = new Set<string>(); for (const w of words) { const s = `  ${w} `; for (let i = 0; i + 3 <= s.length; i += 1) out.add(s.slice(i, i + 3)); } return out; };
/** 1 is the same, and 0 has nothing in common. The order of the words doesn't count, so "Weber, Anna" is Anna Weber. */
export function alike(a: string, b: string, company = false): number {
  const x = plainName(a, company), y = plainName(b, company);
  if (!x.length || !y.length) return 0;
  if (x.join(' ') === y.join(' ')) return 1;
  const p = threes(x), q = threes(y); let both = 0;
  for (const t of p) if (q.has(t)) both += 1;
  return (2 * both) / (p.size + q.size);
}

export function judge(rule: Pick<Rule, 'compare'>, type: string, a: Record<string, unknown>, b: Record<string, unknown>, labels: ReadonlyMap<string, string>): { sureness: number; because: string[] } {
  let open = 1; const because: string[] = [];
  for (const h of rule.compare) {
    const x = a[h.field], y = b[h.field];
    if (x === null || x === undefined || x === '' || y === null || y === undefined || y === '') continue;
    const label = (labels.get(h.field) ?? h.field).toLowerCase();
    if (h.how === 'same') { if (uniqueForm(x) === uniqueForm(y)) { open *= 1 - h.points; because.push(`the same ${label}`); } continue; }
    const s = alike(String(x), String(y), type === 'account' || h.field === 'company');
    if (s >= 0.6) { open *= 1 - h.points * s; because.push(s === 1 ? `the same ${label}` : `a ${label} that looks alike`); }
  }
  return { sureness: Math.round((1 - open) * 1e4) / 1e4, because };
}

export async function ruleFor(tx: Tx, type: string): Promise<Rule | undefined> {
  const r = (await tx.query<{ id: string; compare: Hint[]; sure: number; maybe: number; wins: Record<string, string> }>('select id, compare, sure_from::float8 as sure, maybe_from::float8 as maybe, which_wins as wins from app.duplicate_rule where record_type = $1 and is_on order by id limit 1', [type])).rows[0];
  return r && { id: r.id, type, compare: r.compare, sureFrom: r.sure, maybeFrom: r.maybe, whichWins: r.wins };
}
export async function soundRule(tx: Tx, type: string, compare: readonly Record<string, unknown>[], sureFrom: number, maybeFrom: number, wins: Record<string, unknown>): Promise<{ compare: Hint[]; whichWins: Record<string, string> }> {
  const defs = await fieldsOf(tx, type), out: Hint[] = [];
  if (!compare.length) throw wrong('compare', 'needs at least one field');
  for (const [n, c] of compare.entries()) {
    const field = String(c.field ?? ''), how = String(c.how ?? 'same'), points = Number(c.points ?? 0.9), d = defs.get(field);
    if (!d) throw wrong(`compare.${n}.field`, `there is no field called ${field.slice(0, 60)}`);
    if (d.custom && !d.filterable) throw wrong(`compare.${n}.field`, `${d.label} has no index yet. Turn on "can be searched" for this field first`);
    if (how !== 'same' && how !== 'similar') throw wrong(`compare.${n}.how`, 'is same or similar');
    if (how === 'similar' && d.kind !== 'text') throw wrong(`compare.${n}.how`, 'only a text can be similar');
    if (!(points > 0 && points <= 1)) throw wrong(`compare.${n}.points`, 'is above 0 and at most 1');
    out.push({ field, how, points });
  }
  if (!(maybeFrom > 0 && maybeFrom <= sureFrom && sureFrom <= 1)) throw wrong('sureFrom', 'both limits lie between 0 and 1, and maybeFrom is the smaller one');
  const whichWins = Object.fromEntries(Object.entries(wins).map(([f, w]) => { if (f !== '*' && !defs.has(f)) throw wrong('whichWins', `there is no field called ${f.slice(0, 60)}`); if (!(WINS as readonly unknown[]).includes(w)) throw wrong('whichWins', `choose one of ${WINS.join(', ')}`); return [f, String(w)]; }));
  if (!Object.keys(whichWins).length) throw broken('whichWins needs at least {"*": "kept"}');
  return { compare: out, whichWins };
}

export interface Twin { id: string; sureness: number; because: string[]; record: Record<string, unknown> }
/** Records that may be the same as this one. v: whoever looks. The product itself looks at everything. */
export async function twinsOf(tx: Tx, type: string, record: Record<string, unknown>, rule: Rule, v: Viewer = EVERYTHING, most = 20): Promise<Twin[]> {
  const table = tableOf(type), extra = await extraFields(tx, type), ids = new Set<string>(), self = String(record.id ?? '');
  for (const h of rule.compare) {
    const x = record[h.field];
    if (x === null || x === undefined || x === '') continue;
    if (h.how === 'similar') {
      // The first words of a name find the ones that begin the same way, and the comparison of letters finds the rest.
      const words = plainName(String(x), type === 'account' || h.field === 'company').join(' ');
      if (words.length >= 2 && (h.field === 'name' || isCustom(type))) for (const hit of await search(tx, EVERYTHING, words, [type], 25, true)) ids.add(hit.id);
      continue;
    }
    const e = extra.get(h.field), col = e ? `r.id in (select f.record_id from app.field_value f where f.field_id = '${e.id}' and ${typeof x === 'number' ? 'f.as_number = $1::float8' : 'f.as_text = $1::text'})` : `r."${h.field}" = $1`;
    for (const r of (await tx.query<{ id: string }>(`select r.id from app."${table}" r where ${col} and ${alive(type)} limit 50`, [e && typeof x !== 'number' ? String(x).toLowerCase().slice(0, 1000) : x])).rows) ids.add(r.id);
  }
  ids.delete(self);
  if (!ids.size) return [];
  const labels = new Map([...(await fieldsOf(tx, type)).values()].map((d) => [d.name, d.label])), rows = (await tx.query<Record<string, unknown>>(`select * from app."${table}" r where r.id = any ($1::uuid[]) and ${alive(type)}${isCustom(type) ? '' : type === 'lead' ? ` and r.status <> 'converted'` : ''}`, [[...ids]])).rows.map((r) => present(type, r));
  const may = v === EVERYTHING ? undefined : await reachOf(tx, v, rows.map((r) => ({ type, id: String(r.id) })));
  return rows.filter((r) => !may || may.has(`${type} ${String(r.id)}`)).map((r) => ({ id: String(r.id), record: r, ...judge(rule, type, record, r, labels) })).filter((t) => t.sureness >= rule.maybeFrom).sort((a, b) => b.sureness - a.sureness || (a.id < b.id ? -1 : 1)).slice(0, most);
}

/** Brings the list of pairs up to date for these records. A pair that a person called different stays that way. */
export async function lookForTwins(tx: Tx, type: string, ids: readonly string[]): Promise<number> {
  const rule = await ruleFor(tx, type);
  if (!rule || !ids.length) return 0;
  const rows = (await tx.query<Record<string, unknown>>(`select * from app."${tableOf(type)}" r where r.id = any ($1::uuid[]) and ${alive(type)}${type === 'lead' ? ` and r.status <> 'converted'` : ''}`, [ids])).rows, found: { a: string; b: string; score: number; reasons: string[] }[] = [];
  for (const row of rows) for (const t of await twinsOf(tx, type, present(type, row), rule)) { const [a, b] = [String(row.id), t.id].sort() as [string, string]; if (!found.some((f) => f.a === a && f.b === b)) found.push({ a, b, score: t.sureness, reasons: t.because }); }
  await tx.query(`delete from app.duplicate_pair p where p.record_type = $1 and p.status = 'open' and (p.a_id = any ($2::uuid[]) or p.b_id = any ($2::uuid[])) and not exists (select 1 from jsonb_to_recordset($3::jsonb) as f (a uuid, b uuid) where f.a = p.a_id and f.b = p.b_id)`, [type, ids, JSON.stringify(found)]);
  if (found.length) await tx.query(`insert into app.duplicate_pair as p (tenant_id, record_type, a_id, b_id, score, reasons) select app.tenant(), $1, f.a, f.b, f.score, f.reasons from jsonb_to_recordset($2::jsonb) as f (a uuid, b uuid, score numeric, reasons jsonb) on conflict (tenant_id, record_type, a_id, b_id) do update set score = excluded.score, reasons = excluded.reasons where p.status = 'open'`, [type, JSON.stringify(found)]);
  return found.length;
}
/** The values that the rule would choose when two records become one. Fields that stay as they are in the kept record are left out. */
export function winners(rule: Rule, keep: Record<string, unknown>, other: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}, empty = (v: unknown) => v === null || v === undefined || v === '', newer = String(other.changed_at ?? '') > String(keep.changed_at ?? '');
  for (const f of fields) {
    const a = keep[f], b = other[f], how = rule.whichWins[f] ?? rule.whichWins['*'] ?? 'kept';
    if (empty(b) || JSON.stringify(a) === JSON.stringify(b)) continue;
    if (empty(a) || how === 'other' || (how === 'newest' && newer) || (how === 'longest' && String(b).length > String(a).length)) out[f] = b;
  }
  return out;
}
