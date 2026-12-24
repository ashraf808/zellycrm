// Forecasts, targets, exchange rates and territories. SPEC.md 6.5.
import { z } from 'zod';
import { broken, notFound, parse, Refused, wrong } from '../core/action.ts';
import { action, pageAfter, pageFrom, pageSize, question, When } from '../core/define.ts';
import { queue, startJob } from '../core/jobs.ts';
import { named } from '../core/kinds.ts';
import { sound } from '../core/where.ts';
import { clause } from '../access/rules.ts';
import { reachOf, viewerFor } from '../access/reach.ts';
import { text, units } from '../catalog/price.ts';
import { active, mayLookAt } from './deals.ts';
import { addUp, dealsNow, dealsThen, kindSum, KINDS_OF_FORECAST, managers, movesBetween, pictureBefore, teamOf, type Period } from './forecast.ts';
import { mainCurrency } from './money.ts';
import { draftPlan, goBack } from './territories.ts';

const money = (v: bigint, currency: string) => ({ amount: text(v, 2), currency });
function sane(p: Period): void { if (p.to < p.from) throw wrong('period', 'ends before it begins'); if (new Date(p.to).getTime() - new Date(p.from).getTime() > 800 * 86_400_000) throw wrong('period', 'at most two years'); }

export const explainForecast = question('forecast.explain', {
  description: 'Shows what a person and everybody below them can expect in a period, and every deal that changed the number since last week. people holds one row for each of them: commit, best case and pipeline, each for the person alone (own) and with everybody below (team), next to what they said and their target. A deal that two people share counts once for a manager above both. gaps counts deals that no sum could take in, because an amount, an owner or an exchange rate is missing.',
  async answer(tx, i, actor) {
    const userId = i.userId ?? actor.userId; await mayLookAt(tx, actor.userId, 'forecast.explain', userId); sane(i.period);
    const currency = await mainCurrency(tx), day = (await tx.query<{ d: string; w: string }>(`select current_date::text as d, (current_date - 7)::text as w`)).rows[0]!, managerOf = await managers(tx), team = teamOf(userId, managerOf);
    const since = (await pictureBefore(tx, day.w)) ?? (await tx.query<{ d: string | null }>('select min(taken_on)::text as d from app.pipeline_snapshot where taken_on < current_date')).rows[0]?.d ?? null, then = since ? await dealsThen(tx, i.period, since) : [];
    const now = await dealsNow(tx, i.period, currency, day.d, then.map((v) => v.id)), diff = movesBetween(since ? then : now, now, team, since ?? day.d), all = addUp(now, managerOf);
    const said = new Map<string, Record<string, unknown>>();
    for (const f of (await tx.query<{ user_id: string; kind: string; said: string; adjusted: boolean; note: string | null }>(`select distinct on (user_id, kind, adjusted_by is not null) user_id, kind, said::text, adjusted_by is not null as adjusted, note from app.forecast where user_id = any ($1::uuid[]) and from_day = $2 and to_day = $3 and said is not null order by user_id, kind, adjusted_by is not null, made_at desc, id desc`, [[...team], i.period.from, i.period.to])).rows)
      said.set(f.user_id, { ...said.get(f.user_id), [`${f.adjusted ? 'changed ' : ''}${f.kind}`]: { ...money(units(f.said), currency), ...(f.adjusted && f.note ? { why: f.note } : {}) } });
    const targets = new Map((await tx.query<{ user_id: string; amount: string }>(`select distinct on (user_id) user_id, amount::text from app.quota where user_id = any ($1::uuid[]) and metric = 'revenue' and from_day = $2 and to_day = $3 and currency = $4 order by user_id, id desc`, [[...team], i.period.from, i.period.to, currency])).rows.map((q) => [q.user_id, q.amount]));
    const names = await named(tx, [...team].map((id) => ({ type: 'app_user', id }))), v = await viewerFor(tx, actor.userId, 'forecast.explain'), moves = diff.moves.slice(0, 500), seen = await reachOf(tx, v, moves.map((m) => ({ type: 'deal', id: m.id })));
    return {
      before: money(diff.before, currency), now: money(diff.now, currency), gaps: all.gaps,
      changes: moves.map((m) => ({ deal: { type: 'deal', id: m.id, name: seen.has(`deal ${m.id}`) ? m.name : 'a deal that you can\'t open' }, kind: m.kind, from: money(m.from, currency), to: money(m.to, currency) })),
      people: names.map((p) => { const s = all.of.get(p.id)!; return { person: p, managerId: managerOf.get(p.id) ?? null, won: { own: money(s.won.own, currency), team: money(s.won.team, currency) }, ...Object.fromEntries(KINDS_OF_FORECAST.map((k) => [k, { own: money(kindSum(s, k, 'own'), currency), team: money(kindSum(s, k, 'team'), currency) }])), said: said.get(p.id) ?? {}, target: targets.has(p.id) ? money(units(targets.get(p.id)!), currency) : null }; }).sort((a, b) => (a.person.id === userId ? -1 : b.person.id === userId ? 1 : (a.person.name ?? '').localeCompare(b.person.name ?? ''))),
    };
  },
});
async function sumOf(tx: Parameters<typeof mainCurrency>[0], userId: string, p: Period, kind: (typeof KINDS_OF_FORECAST)[number], currency: string, day: string): Promise<bigint> { const m = await managers(tx); return kindSum(addUp(await dealsNow(tx, p, currency, day), m).of.get(userId)!, kind, 'team'); }
export const submitForecast = action('forecast.submit', {
  description: 'Saves what a person expects to sell in a period, next to what their deals add up to. kind is commit, best case or pipeline. Every one is kept, so you can see later how the number moved. said is in the main currency of the company. It comes from the person: an agent may only write down a number that somebody named.',
  async run(w, i) {
    if (!w.by) throw broken('a forecast belongs to a person'); sane(i.period);
    const currency = await mainCurrency(w.tx), day = await w.today();
    if (i.said.currency !== currency) throw wrong('said', `forecasts are in ${currency}, the main currency of your reports`);
    const id = await w.add('forecast', { user_id: w.by, from_day: i.period.from, to_day: i.period.to, kind: i.kind, added_up: text(await sumOf(w.tx, w.by, i.period, i.kind, currency, day), 4), said: i.said.amount, currency, rate_day: day, note: i.note?.trim() || null, made_by_agent: w.actor.kind === 'agent', made_at: await w.now(), sent_at: await w.now() });
    return { type: 'forecast', id };
  },
  differences: false,
});
export const adjustForecast = action('forecast.adjust', {
  description: 'Changes the forecast of somebody who reports to you, with the reason. Their own number stays next to yours, and both can be seen.',
  async run(w, i) {
    const f = await w.take('forecast', i.forecastId), above = teamOf(w.by ?? '', await managers(w.tx));
    if (!w.by || f.user_id === w.by) throw broken('your own forecast is changed with forecast.submit');
    if (!above.has(f.user_id)) throw new Refused('only a manager above this person can change their forecast', 'not_allowed', { rule: 'manager' });
    if (i.said.currency !== f.currency) throw wrong('said', `this forecast is in ${f.currency}`);
    const id = await w.add('forecast', { user_id: f.user_id, from_day: f.from_day, to_day: f.to_day, kind: f.kind, added_up: f.added_up, said: i.said.amount, currency: f.currency, rate_day: f.rate_day, note: i.reason.trim(), made_by_agent: w.actor.kind === 'agent', made_at: await w.now(), sent_at: await w.now(), adjusted_by: w.by, adjusts_id: f.id });
    return { type: 'forecast', id };
  },
  differences: false,
});
export const setQuota = action('quota.set', {
  description: 'Sets the target of a person for a period. metric is revenue for money, or a word such as meetings or new customers for a count. Money needs a currency. A target for the same person, metric and period is replaced.',
  async run(w, i) {
    sane(i.period); await active(w.tx, 'userId', [i.userId]);
    const metric = i.metric.trim().toLowerCase(), currency = metric === 'revenue' ? i.currency ?? await mainCurrency(w.tx) : i.currency ?? null;
    if (i.amount < 0) throw wrong('amount', 'can\'t be below zero');
    if (i.period.to === i.period.from) throw wrong('period', 'needs more than one day');
    const old = await w.row<{ id: string }>('select id from app.quota where user_id = $1 and metric = $2 and from_day = $3 and to_day = $4 for update', [i.userId, metric, i.period.from, i.period.to]);
    if (old) { await w.set('quota', old.id, { amount: String(i.amount), currency }); return { type: 'quota', id: old.id }; }
    return { type: 'quota', id: await w.add('quota', { user_id: i.userId, metric, from_day: i.period.from, to_day: i.period.to, amount: String(i.amount), currency }) };
  },
  differences: (i, s) => (Number(s.amount) === i.amount ? [] : ['amount']),
});
const Rate = z.strictObject({ from: z.string().regex(/^[A-Z]{3}$/), to: z.string().regex(/^[A-Z]{3}$/), rate: z.coerce.number().positive().max(1e9) });
export const loadRates = action('fx_rate.load', {
  shapes: { rates: z.array(Rate).min(1).max(500) },
  description: 'Loads the exchange rates of one day, such as [{"from": "EUR", "to": "USD", "rate": 1.08}]. The product works out what it needs for the main currency. Open deals count at the newest rate, and closed deals keep the rate of their day. Only our own connection to the bank calls this.',
  touches: () => [],
  async run(w, i) {
    const list = parse(z.array(Rate).min(1).max(500), i.rates, 'rates'), main = await mainCurrency(w.tx), known = new Map<string, number>();
    if (i.day > await w.today()) throw wrong('day', 'lies ahead');
    for (const r of list) { if (r.from === r.to) throw wrong('rates', `${r.from} to itself is always 1`); known.set(`${r.from} ${r.to}`, r.rate); if (!known.has(`${r.to} ${r.from}`)) known.set(`${r.to} ${r.from}`, 1 / r.rate); }
    // A bank gives everything against one currency. The way to ours goes through it.
    for (const c of new Set(list.flatMap((r) => [r.from, r.to]))) if (c !== main && !known.has(`${c} ${main}`)) for (const via of new Set(list.flatMap((r) => [r.from, r.to]))) { const a = known.get(`${c} ${via}`), b = known.get(`${via} ${main}`); if (a && b) { known.set(`${c} ${main}`, a * b); break; } }
    const want = [...known].filter(([k]) => k.endsWith(` ${main}`) || list.some((r) => `${r.from} ${r.to}` === k));
    for (const [k, rate] of want) {
      const [from_currency, to_currency] = k.split(' ') as [string, string], key = { from_currency, to_currency, day: i.day }, value = rate.toFixed(8);
      if (Number(value) <= 0) throw wrong('rates', `${from_currency} to ${to_currency} is too small to be saved`);
      if (await w.look('fx_rate', key)) await w.set('fx_rate', key, { rate: value }); else await w.add('fx_rate', { ...key, rate: value });
    }
    return { type: 'fx_rate', id: `${want[0]![0].replace(' ', '/')}/${i.day}` };
  },
  read: async (tx, ref) => { const [f, t, d] = ref.id.split('/'); return (await tx.query<Record<string, unknown>>('select from_currency, to_currency, day::text, rate::text from app.fx_rate where from_currency = $1 and to_currency = $2 and day = $3', [f, t, d])).rows[0] ?? {}; },
  differences: false,
});

const Area = z.strictObject({ name: z.string().trim().min(1).max(100), parent: z.string().trim().max(100).optional(), when: When, people: z.array(z.union([z.uuid(), z.strictObject({ userId: z.uuid(), job: z.string().trim().min(1).max(50).default('owner') })])).min(1).max(100).meta({ is: 'people' }) });
export const draftTerritories = action('territory.draft', {
  shapes: { territories: z.array(Area).min(1).max(500) },
  description: 'Drafts a new set of territories and changes nothing yet. Each one has a name, a condition on companies such as {"field": "country", "is": "in", "value": ["DE", "AT"]}, and its people. parent names a larger territory. Look at territory.preview next: it lists every company that would move.',
  async run(w, i) {
    const list = parse(z.array(Area).min(1).max(500), i.territories, 'territories'), ids = new Map<string, string>();
    if (new Set(list.map((t) => t.name.toLowerCase())).size !== list.length) throw wrong('territories', 'two territories have the same name');
    const plan = await w.add('territory_plan', { name: i.name.trim(), starts_on: i.startsOn, made_by: w.by });
    for (const [n, t] of list.entries()) {
      try { await sound(w.tx, 'account', t.when); } catch (e) { throw wrong(`territories.${n}.when`, (e as Error).message); }
      if (t.parent && !ids.has(t.parent.toLowerCase())) throw wrong(`territories.${n}.parent`, `there is no territory called ${t.parent} before this one`);
      const people = t.people.map((p) => (typeof p === 'string' ? { userId: p, job: 'owner' } : p)); await active(w.tx, `territories.${n}.people`, people.map((p) => p.userId));
      const id = await w.add('territory', { plan_id: plan, parent_id: t.parent ? ids.get(t.parent.toLowerCase())! : null, name: t.name, when_true: t.when }); ids.set(t.name.toLowerCase(), id);
      for (const p of people) await w.add('territory_member', { territory_id: id, user_id: p.userId, job: p.job });
    }
    await startJob(w, 'territory.prepare', { planId: plan }, { record: { type: 'territory_plan', id: plan } });
    return { type: 'territory_plan', id: plan };
  },
  differences: (i, s) => (s.name === i.name.trim() ? [] : ['name']),
});
export const previewTerritories = question('territory.preview', {
  description: 'Lists every company that would move under a draft, from whom to whom, with its open deals, and what each person would have at the end. isReady is false while the product still works it out. Closed deals never move.',
  async answer(tx, i, actor) {
    const plan = (await tx.query<{ id: string }>('select id from app.territory_plan where id = $1', [i.planId])).rows[0];
    if (!plan) throw notFound('plan');
    const v = await viewerFor(tx, actor.userId, 'territory.preview'), most = pageSize(i.limit, 1000), after = pageFrom<string>(i.after) ?? '00000000-0000-0000-0000-000000000000', params: unknown[] = [i.planId, after, most + 1], may = clause('account', v, 'read', (x) => `$${params.push(x)}`);
    const rows = (await tx.query<{ id: string; name: string; from_owner: string | null; to_owner: string | null; open_deals: number }>(`select r.id, r.name, m.from_owner, m.to_owner, m.open_deals from app.territory_move m join app.account r on r.id = m.account_id where m.plan_id = $1 and m.account_id > $2::uuid and r.deleted_at is null and ${may} order by m.account_id limit $3`, params)).rows;
    const total = (await tx.query<{ n: number }>('select count(*)::int as n from app.territory_move where plan_id = $1', [i.planId])).rows[0]!.n, busy = (await tx.query(`select 1 from app.job where kind = 'territory.prepare' and record_id = $1 and state in ('waiting', 'running')`, [i.planId])).rows.length > 0;
    const currency = await mainCurrency(tx), people = (await tx.query<{ id: string; accounts: number; worth: string }>(`with x as (select a.id, coalesce(m.to_owner, a.owner_id) as who from app.account a left join app.territory_move m on m.account_id = a.id and m.plan_id = $1 where a.deleted_at is null)
      select x.who as id, count(*)::int as accounts, coalesce(sum((select sum(d.amount) from app.deal d where d.account_id = x.id and d.deleted_at is null and d.closed_on is null and d.currency = $2)), 0)::text as worth from x where x.who in (select tm.user_id from app.territory_member tm join app.territory t on t.id = tm.territory_id where t.plan_id = $1) group by 1 order by 2 desc`, [i.planId, currency])).rows;
    const page = rows.slice(0, most), names = new Map((await named(tx, [...new Set([...page.flatMap((r) => [r.from_owner, r.to_owner]), ...people.map((p) => p.id)])].filter((x): x is string => x !== null).map((id) => ({ type: 'app_user', id })))).map((r) => [r.id, r]));
    return { isReady: !busy, total, moves: page.map((r) => ({ account: { type: 'account', id: r.id, name: r.name }, ...(r.from_owner ? { from: names.get(r.from_owner)! } : {}), ...(r.to_owner ? { to: names.get(r.to_owner)! } : {}), openDeals: r.open_deals })), people: people.map((p) => ({ person: names.get(p.id)!, accounts: p.accounts, worth: money(units(Number(p.worth).toFixed(4)), currency) })), ...(rows.length > most ? { next: pageAfter(page.at(-1)!.id) } : {}) };
  },
});
export const applyTerritories = action('territory.apply', {
  description: 'Puts a draft of territories live on its first day. Every company from the preview moves to its new owner with its open deals. Closed deals keep the person who closed them, and a company that somebody moved by hand since the preview stays. An undo brings all of it back.',
  async run(w, i) {
    const p = await draftPlan(w.tx, i.planId), today = await w.today(), day = p.starts_on > today ? p.starts_on : today;
    if (p.status !== 'draft') throw broken(p.status === 'live' ? 'this plan is live already' : 'this is an old plan. Draft it again');
    if (await w.row(`select 1 from app.job where kind = 'territory.prepare' and record_id = $1 and state in ('waiting', 'running')`, [i.planId])) throw broken('the preview isn\'t ready yet. Look at it first with territory.preview');
    if (await w.row(`select 1 from app.job where kind = 'territory.apply' and state in ('waiting', 'running')`)) throw broken('another plan is on its way already');
    const old = await w.row<{ id: string }>(`select id from app.territory_plan where status = 'live'`), n = (await w.row<{ n: number }>('select count(*)::int as n from app.territory_move where plan_id = $1', [i.planId]))!.n;
    w.note({ type: 'territory_plan', id: i.planId }, 'companies that move', null, n); w.note({ type: 'territory_plan', id: i.planId }, 'first day', null, day);
    const jobId = await startJob(w, 'territory.apply', { planId: i.planId, day, oldId: old?.id ?? null }, { record: { type: 'territory_plan', id: i.planId }, total: n });
    if (day > today && !w.trying) await w.tx.query(`update app.job set next_at = $2::date where id = $1`, [jobId, day]);
    return { type: 'territory_plan', id: i.planId };
  },
  async afterUndo(w, changes) {
    // The job itself is gone by now. What it did stands under its number, and goes back step by step.
    const job = changes.find((c) => c.record.type === 'job' && c.field === 'input'), input = job?.to as { planId: string; day: string; oldId: string | null } | undefined;
    if (!job || !input) return;
    if ((await draftPlan(w.tx, input.planId)).status === 'live') await goBack(w.tx, input.planId, input.oldId, input.day);
    await queue(w.tx, 'runs.undo', { job: job.record.id });
  },
  differences: false,
});
