// The forecast: what each person and each manager expects from the deals of a period, now and on any past day. docs/technical-plan/09-tests.md: every total matches a second, separate query.
import type { Tx } from '../core/action.ts';
import { units } from '../catalog/price.ts';
import { rateSql } from './money.ts';
import { cut, rollUp, type Deal } from './rollup.ts';

export type Sure = 'won' | 'commit' | 'best case' | 'pipeline';
export const KINDS_OF_FORECAST = ['commit', 'best case', 'pipeline'] as const;
export type Kind = (typeof KINDS_OF_FORECAST)[number];
/** Each kind holds the surer ones too: the pipeline is everything that could still come in, with what has come in. */
export const HOLDS: Readonly<Record<Kind, readonly Sure[]>> = { commit: ['won', 'commit'], 'best case': ['won', 'commit', 'best case'], pipeline: ['won', 'commit', 'best case', 'pipeline'] };
export interface Period { from: string; to: string }
export interface Value { id: string; name: string; ownerId: string | null; splits: { userId: string; share: number }[]; amount: bigint | null; state: Sure | 'lost' | 'left out'; inside: boolean; createdOn: string }

const read = (rows: { id: string; name: string; owner_id: string | null; amount: string | null; kind: string; sure: string; inside: boolean; splits: { u: string; s: number }[] | null; created_on: string }[]): Value[] =>
  rows.map((r) => ({ id: r.id, name: r.name, ownerId: r.owner_id, amount: r.amount === null ? null : units(r.amount), state: r.kind === 'won' ? 'won' : r.kind === 'lost' ? 'lost' : r.sure as Value['state'], inside: r.inside, createdOn: r.created_on, splits: r.splits?.length ? r.splits.map((s) => ({ userId: s.u, share: Number(s.s) })) : r.owner_id ? [{ userId: r.owner_id, share: 1 }] : [] }));
/** Every deal of the period as it stands: open ones by the day they should close, closed ones by the day they did. A locked amount never gets into a sum. */
export async function dealsNow(tx: Tx, p: Period, currency: string, day: string, only?: readonly string[]): Promise<Value[]> {
  return read((await tx.query<any>(`select d.id, d.name, d.owner_id, s.kind, coalesce(d.forecast, s.forecast) as sure, to_char(d.created_at, 'YYYY-MM-DD') as created_on, coalesce(d.closed_on, d.close_date) between $1::date and $2::date as inside,
      case when exists (select 1 from app.value_label l where l.record_type = 'deal' and l.record_id = d.id and l.field in ('amount', '*')) then null else round(d.amount * case when s.kind = 'open' then ${rateSql('d', '$3', '$4')} else coalesce(d.closed_rate, ${rateSql('d', '$3', 'd.closed_on')}) end, 4)::text end as amount,
      (select jsonb_agg(jsonb_build_object('u', x.user_id, 's', x.share) order by x.user_id) from app.deal_split x where x.deal_id = d.id and x.kind = 'revenue') as splits
    from app.deal d join app.stage s on s.id = d.stage_id where d.deleted_at is null and ((s.kind = 'open' and d.close_date between $1::date and $2::date) or (d.closed_on between $1::date and $2::date) or d.id = any ($5::uuid[])) order by d.id`, [p.from, p.to, currency, day, only ?? []])).rows);
}
/** The same from the pictures of one past day. They never change, so the first of March is the same number in December. */
export async function dealsThen(tx: Tx, p: Period, day: string): Promise<Value[]> {
  return read((await tx.query<any>(`with x as (select distinct on (n.deal_id) n.* from app.pipeline_snapshot n where n.taken_on <= $3::date and (n.taken_on = $3::date or n.stage_kind <> 'open') order by n.deal_id, n.taken_on desc)
      select x.deal_id as id, coalesce(d.name, 'a deleted deal') as name, x.owner_id, x.stage_kind as kind, coalesce(x.forecast, 'pipeline') as sure, coalesce(to_char(d.created_at, 'YYYY-MM-DD'), '2000-01-01') as created_on, coalesce(x.closed_on, x.close_date) between $1::date and $2::date as inside, round(x.amount * x.rate, 4)::text as amount, x.splits
      from x left join app.deal d on d.id = x.deal_id where coalesce(x.closed_on, x.close_date) between $1::date and $2::date
        and not (x.stage_kind <> 'open' and exists (select 1 from app.pipeline_snapshot o where o.deal_id = x.deal_id and o.taken_on = $3::date and o.stage_kind = 'open')) order by x.deal_id`, [p.from, p.to, day])).rows);
}
/** The last day up to this one that has a picture. */
export const pictureBefore = async (tx: Tx, day: string): Promise<string | null> => (await tx.query<{ d: string | null }>('select max(taken_on)::text as d from app.pipeline_snapshot where taken_on <= $1::date', [day])).rows[0]?.d ?? null;

/** Takes the picture of today: every open deal, and those that closed since the last one. */
export async function takePicture(tx: Tx, currency: string): Promise<number> {
  return (await tx.query(`insert into app.pipeline_snapshot (tenant_id, taken_on, deal_id, stage_name, stage_kind, owner_id, amount, currency, rate, close_date, closed_on, forecast, pipeline_id, splits)
    select app.tenant(), current_date, d.id, s.name, s.kind, d.owner_id, case when exists (select 1 from app.value_label l where l.record_type = 'deal' and l.record_id = d.id and l.field in ('amount', '*')) then null else d.amount end, d.currency,
      case when d.currency is null then null when s.kind = 'open' then ${rateSql('d', '$1', 'current_date')} else coalesce(d.closed_rate, ${rateSql('d', '$1', 'd.closed_on')}) end, d.close_date, d.closed_on, coalesce(d.forecast, s.forecast), s.pipeline_id,
      coalesce((select jsonb_agg(jsonb_build_object('u', x.user_id, 's', x.share) order by x.user_id) from app.deal_split x where x.deal_id = d.id and x.kind = 'revenue'), '[]')
    from app.deal d join app.stage s on s.id = d.stage_id where d.deleted_at is null and (s.kind = 'open' or not exists (select 1 from app.pipeline_snapshot o where o.deal_id = d.id and o.stage_kind = s.kind and o.closed_on = d.closed_on))
    on conflict (tenant_id, taken_on, deal_id) do update set stage_name = excluded.stage_name, stage_kind = excluded.stage_kind, owner_id = excluded.owner_id, amount = excluded.amount, currency = excluded.currency, rate = excluded.rate, close_date = excluded.close_date, closed_on = excluded.closed_on, forecast = excluded.forecast, pipeline_id = excluded.pipeline_id, splits = excluded.splits returning 1`, [currency])).rows.length;
}

export type Sums = Record<Sure, { own: bigint; team: bigint }>;
export const managers = async (tx: Tx): Promise<Map<string, string | null>> => new Map((await tx.query<{ id: string; m: string | null }>('select id, manager_id as m from app.app_user')).rows.map((r) => [r.id, r.m]));
/** Adds up for everybody at once. What has no amount, no rate or no owner is counted as a gap and not guessed. */
export function addUp(values: readonly Value[], managerOf: ReadonlyMap<string, string | null>): { of: Map<string, Sums>; gaps: number } {
  const by: Record<Sure, Deal[]> = { won: [], commit: [], 'best case': [], pipeline: [] }; let gaps = 0;
  for (const v of values) {
    if (!v.inside || v.state === 'lost' || v.state === 'left out') continue;
    if (v.amount === null || !v.splits.length || v.splits.some((s) => !managerOf.has(s.userId))) { gaps += 1; continue; }
    by[v.state].push({ id: v.id, amount: v.amount, splits: v.splits });
  }
  const of = new Map<string, Sums>([...managerOf.keys()].map((u) => [u, { won: { own: 0n, team: 0n }, commit: { own: 0n, team: 0n }, 'best case': { own: 0n, team: 0n }, pipeline: { own: 0n, team: 0n } }]));
  for (const k of Object.keys(by) as Sure[]) for (const [u, s] of rollUp(by[k], managerOf)) of.get(u)![k] = s;
  return { of, gaps };
}
export const kindSum = (s: Sums, kind: Kind, which: 'own' | 'team'): bigint => HOLDS[kind].reduce((n, k) => n + s[k][which], 0n);
/** Everybody below one person, and the person. */
export function teamOf(userId: string, managerOf: ReadonlyMap<string, string | null>): Set<string> {
  const out = new Set([userId]); let more = true;
  while (more) { more = false; for (const [u, m] of managerOf) if (m && out.has(m) && !out.has(u)) { out.add(u); more = true; } }
  return out;
}
/** What a deal is worth for this team. */
const worth = (v: Value | undefined, team: ReadonlySet<string>): bigint => {
  if (!v || !v.inside || v.amount === null || v.state === 'lost' || v.state === 'left out' || !v.splits.length) return 0n;
  const parts = cut(v.amount, v.splits.map((s) => s.share)); return v.splits.reduce((n, s, i) => (team.has(s.userId) ? n + parts[i]! : n), 0n);
};
export interface Move { id: string; name: string; kind: 'added' | 'won' | 'lost' | 'moved' | 'amount'; from: bigint; to: bigint }
/** Every deal that changed the number, and what it added or took. Together they make up the whole difference. */
export function movesBetween(then: readonly Value[], now: readonly Value[], team: ReadonlySet<string>, since: string): { before: bigint; now: bigint; moves: Move[] } {
  const a = new Map(then.map((v) => [v.id, v])), b = new Map(now.map((v) => [v.id, v])), moves: Move[] = []; let before = 0n, after = 0n;
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id), y = b.get(id), from = worth(x, team), to = worth(y, team), won = y?.state === 'won' && y.inside && x?.state !== 'won' && to > 0n; before += from; after += to;
    if (from === to && !won) continue;
    moves.push({ id, name: (y ?? x)!.name, from, to, kind: won ? 'won' : y?.state === 'lost' ? 'lost' : from === 0n && y && y.createdOn > since ? 'added' : from === 0n || to === 0n ? 'moved' : 'amount' });
  }
  const size = (m: Move) => (m.to > m.from ? m.to - m.from : m.from - m.to);
  return { before, now: after, moves: moves.sort((p, q) => (size(p) === size(q) ? (p.id < q.id ? -1 : 1) : size(p) > size(q) ? -1 : 1)) };
}
