// Deals, forecasts, lead routing, territories and sequences. The hard cases of SPEC.md 6.5.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { duties } from '../../src/core/jobs.ts';
import { system } from '../../src/core/action.ts';
import { signedIn } from '../../src/messages/module.ts';
import { answerBy } from '../../src/sales/leads.ts';
import { readersHour } from '../../src/sales/sequences.ts';
import { WORKDAYS } from '../../src/messages/times.ts';
import { postOffice, telephone } from './stand-ins.ts';
import { customer, refused, world, type Customer, type World } from './world.ts';

let w: World; const post = postOffice(), tel = telephone();
beforeAll(async () => { w = await world({ mailboxes: post.mailboxes, texts: tel.texts, phone: tel.phone }); });
afterAll(() => w.close());
const usd = (amount: string | number) => ({ amount: String(amount), currency: 'USD' }), YEAR = { from: `${new Date().getUTCFullYear()}-01-01`, to: `${new Date().getUTCFullYear() + 1}-12-31` }, day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const team = () => customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' } });
const stages = async (c: Customer) => Object.fromEntries((await c.sql<{ id: string; name: string }>('select id, name from app.stage where retired_at is null order by position')).map((s) => [s.name, s.id])) as Record<string, string>;
const duty = async (c: Customer, name: string) => { await duties(w.rt, c.id, new Set([name])); expect((await c.sql('select error from app.duty where name = $1', [name]))[0]?.error, name).toBeNull(); };
const deal = async (c: Customer, more: object = {}, who = 'rina') => c.make('deal.create', { name: 'Berg', accountId: await c.make('account.create', { name: `Company ${Math.random()}` }, who), stageId: (await stages(c)).New, amount: usd(1000), closeDate: day(20), ...more }, who);
const pips = (x: { amount: string }) => Number(x.amount);

describe('deals', () => {
  it('asks for the fields of a stage, and keeps the value and the owner of a closed deal', async () => {
    const c = await team(), s = await stages(c); await c.act('fx_rate.load', { day: day(-1), rates: [{ from: 'EUR', to: 'USD', rate: 1.1 }] }, system());
    const id = await deal(c, { amount: { amount: '2000', currency: 'EUR' }, closeDate: undefined });
    const no = await refused(c.act('deal.change_stage', { dealId: id, stageId: s.Proposal }, 'rina')); expect(no).toMatchObject({ code: 'rule_broken', message: 'Proposal needs expected close first' });
    await c.act('deal.update', { dealId: id, version: 1, change: { closeDate: day(10) } }, 'rina'); await c.act('deal.change_stage', { dealId: id, stageId: s.Proposal }, 'rina');
    const won = await c.act('deal.change_stage', { dealId: id, stageId: s.Won }, 'rina');
    expect((await c.sql('select closed_on = current_date as today, closed_rate::float8 as rate from app.deal'))[0]).toEqual({ today: true, rate: 1.1 });
    // The rate moves on, and the closed deal stays where it was.
    await c.act('fx_rate.load', { day: day(0), rates: [{ from: 'EUR', to: 'USD', rate: 1.5 }] }, system());
    const open = await deal(c, { amount: { amount: '100', currency: 'EUR' } }), f = (await c.ask('forecast.explain', { period: YEAR }, 'rina')).people[0]; expect(f.won.own.amount).toBe('2200.00'); expect(f.pipeline.own.amount).toBe('2350.00');
    for (const change of [{ amount: usd(5) }, { forecast: 'pipeline' }]) expect((await refused(c.act('deal.update', { dealId: id, version: 4, change }, 'rina'))).message).toContain('a closed deal keeps its amount');
    expect((await refused(c.act('record.change_owner', { records: [{ type: 'deal', id }], ownerId: c.people.sam }, 'vera'))).message).toContain('a closed deal keeps its owner: Berg');
    expect((await refused(c.act('deal.set_splits', { dealId: id, splits: [{ userId: c.people.sam, share: 1 }] }, 'rina'))).message).toContain('a closed deal keeps its shares');
    // Whoever leaves hands over open deals. The won one stays theirs.
    await c.act('user.deactivate', { userId: c.people.rina, newOwnerId: c.people.sam }); await c.settle();
    expect(await c.sql('select id, owner_id from app.deal order by id')).toEqual([{ id, owner_id: c.people.rina }, { id: open, owner_id: c.people.sam }]);
    await c.undo(won.runId); expect((await c.sql('select closed_on, closed_rate from app.deal where id = $1', [id]))[0]).toEqual({ closed_on: null, closed_rate: null });
    expect((await c.sql('select count(*)::int as n from app.deal_stage_history where deal_id = $1', [id]))[0].n).toBe(2);
  });
  it('changes a pipeline without losing a deal', async () => {
    const c = await team(), s = await stages(c), id = (await c.sql<{ id: string }>('select id from app.pipeline'))[0]!.id; await deal(c);
    const keep = (names: string[]) => names.map((name) => ({ stageId: s[name], name, kind: name === 'Won' ? 'won' : name === 'Lost' ? 'lost' : 'open' }));
    expect((await refused(c.act('pipeline.update', { pipelineId: id, stages: keep(['Qualified', 'Won', 'Lost']) }))).message).toContain('New still holds 1 deal');
    expect((await refused(c.act('pipeline.update', { pipelineId: id, stages: keep(['New', 'Qualified', 'Won']) }))).message).toContain('a stage for lost deals');
    const r = await c.act('pipeline.update', { pipelineId: id, stages: [keep(['Qualified'])[0], { name: 'Trial', chance: 0.5, forecast: 'best case' }, ...keep(['New', 'Won', 'Lost'])] });
    expect((await c.sql('select name, position from app.stage where retired_at is null order by position')).map((x) => `${x.position} ${x.name}`)).toEqual(['1 Qualified', '2 Trial', '3 New', '4 Won', '5 Lost']);
    await c.undo(r.runId); expect(Object.keys(await stages(c))).toEqual(['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']);
  });
  it('lists deals where nothing happens, and leaves out those with a meeting ahead', async () => {
    const c = await team(), a = await deal(c, { name: 'Quiet', amount: usd(9000) }), b = await deal(c, { name: 'Busy' }), d = await deal(c, { name: 'Meeting soon' }), e = await deal(c, { name: 'Of Sam' }, 'sam');
    await c.sql(`update app.deal set created_at = now() - interval '40 days'`); await c.sql(`update app.deal_stage_history set at = now() - interval '40 days'`);
    await c.act('activity.log', { kind: 'note', subject: 'Called', happenedAt: new Date().toISOString(), records: [{ type: 'deal', id: b }] }, 'rina');
    const meeting = await c.make('activity.log', { kind: 'meeting', subject: 'Demo', happenedAt: new Date(Date.now() - 30 * 86_400_000).toISOString(), records: [{ type: 'deal', id: d }] }, 'rina');
    await c.sql(`insert into app.meeting (tenant_id, activity_id, starts_at, ends_at, time_zone, status) values (app.tenant(), $1, now() + interval '2 days', now() + interval '2 days 1 hour', 'UTC', 'planned') on conflict (tenant_id, activity_id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at, status = 'planned'`, [meeting]);
    const mine = (await c.ask('deal.list_stalled', {}, 'rina')).deals; expect(mine.map((x: any) => x.deal.id)).toEqual([a]); expect(mine[0]).toMatchObject({ daysQuiet: 40, amount: usd(9000), reason: expect.stringContaining('Nothing happened for 40 days, in New for 40 days, no next step') });
    expect((await c.ask('deal.list_stalled', {}, 'vera')).deals.map((x: any) => x.deal.id).sort()).toEqual([a, e].sort());
    expect((await refused(c.ask('deal.list_stalled', { ownerId: c.people.sam }, 'rina'))).code).toMatch(/not_allowed|not_found/);
  });
  it('shows the step of its playbook that each deal is on', async () => {
    const c = await team(); await c.act('playbook.save', { name: 'Large deals', when: { field: 'amount', is: '>', value: 5000 }, steps: [{ title: 'Agree on the next step', doneWhen: { field: 'next_step', is: 'filled' } }, { title: 'Send the offer' }, { title: 'Sign' }] }, 'vera');
    const id = await deal(c, { amount: usd(9000) }), small = await deal(c); await c.settle(); const step = async (x = id) => (await c.ask('record.get', { type: 'deal', id: x }, 'rina')).panels.playbook;
    expect(await step(small)).toBeUndefined(); expect(await step()).toMatchObject({ name: 'Large deals', step: 1 });
    await c.act('deal.set_next_step', { dealId: id, nextStep: 'Call Eva' }, 'rina'); await c.settle(); expect((await step()).step).toBe(2); expect((await step()).steps.map((s: any) => s.isDone)).toEqual([true, false, false]);
    await c.act('playbook.set_step', { dealId: id, step: 4 }, 'rina'); expect((await step()).steps.every((s: any) => s.isDone)).toBe(true);
  });
});

describe('the forecast', () => {
  it('splits a $100,000 deal 60 to 40, and shows it once to every manager above both', async () => {
    const c = await team(), id = await deal(c, { amount: usd(100_000) }); await c.act('deal.set_splits', { dealId: id, splits: [{ userId: c.people.rina, share: 0.6 }, { userId: c.people.sam, share: 0.4 }] }, 'rina');
    const f = await c.ask('forecast.explain', { period: YEAR }, 'vera'), of = (who: string) => f.people.find((p: any) => p.person.id === c.people[who]).pipeline;
    expect(of('rina').own.amount).toBe('60000.00'); expect(of('sam').own.amount).toBe('40000.00'); expect(of('vera')).toEqual({ own: usd('0.00'), team: usd('100000.00') });
    expect((await refused(c.act('deal.set_splits', { dealId: id, splits: [{ userId: c.people.rina, share: 0.6 }] }, 'rina'))).message).toContain('add up to 0.6');
    const mine = await c.ask('forecast.explain', { period: YEAR }, 'rina'); expect(mine.people).toHaveLength(1); expect((await refused(c.ask('forecast.explain', { period: YEAR, userId: c.people.sam }, 'rina'))).code).toMatch(/not_allowed|not_found/);
    // The saved forecast stands next to it, and a manager changes it with a reason.
    const mineId = await c.make('forecast.submit', { period: YEAR, kind: 'commit', said: usd(50_000) }, 'rina'); await c.act('forecast.adjust', { forecastId: mineId, said: usd(30_000), reason: 'Berg will be late' }, 'vera'); await c.act('quota.set', { userId: c.people.rina, metric: 'revenue', period: YEAR, amount: 200_000 }, 'vera');
    expect((await c.ask('forecast.explain', { period: YEAR }, 'rina')).people[0]).toMatchObject({ said: { commit: usd('50000.00'), 'changed commit': { ...usd('30000.00'), why: 'Berg will be late' } }, target: usd('200000.00') });
    expect((await refused(c.act('forecast.adjust', { forecastId: mineId, said: usd(1), reason: 'No' }, 'sam'))).code).toMatch(/not_allowed|not_found/);
  });
  it('matches a second, separate query with five levels, split deals and four currencies', async () => {
    const c = await customer(w, { l1: 'Sales manager', l2a: { role: 'Sales manager', manager: 'l1' }, l2b: { role: 'Sales manager', manager: 'l1' }, l3a: { role: 'Sales manager', manager: 'l2a' }, l3b: { role: 'Sales manager', manager: 'l2b' }, l4a: { role: 'Sales manager', manager: 'l3a' }, l4b: { role: 'Sales manager', manager: 'l3b' }, r1: { role: 'Sales', manager: 'l4a' }, r2: { role: 'Sales', manager: 'l4a' }, r3: { role: 'Sales', manager: 'l4b' }, r4: { role: 'Sales', manager: 'l3a' } });
    await c.act('fx_rate.load', { day: day(-30), rates: [{ from: 'EUR', to: 'USD', rate: 1.0837 }, { from: 'EUR', to: 'GBP', rate: 0.8571 }, { from: 'EUR', to: 'JPY', rate: 161.37 }] }, system()); await c.act('fx_rate.load', { day: day(-2), rates: [{ from: 'EUR', to: 'USD', rate: 1.1411 }, { from: 'EUR', to: 'GBP', rate: 0.8433 }, { from: 'EUR', to: 'JPY', rate: 158.02 }] }, system());
    const s = await stages(c), account = await c.make('account.create', { name: 'One company' }), reps = ['r1', 'r2', 'r3', 'r4', 'l4a', 'l2b'].map((x) => c.people[x]!), names = Object.keys(s); let r = 7; const rand = (n: number) => { r = (r * 48271) % 2147483647; return r % n; };
    await c.tx(async (tx) => {
      for (let i = 0; i < 240; i += 1) {
        const cur = ['USD', 'EUR', 'GBP', 'JPY'][rand(4)]!, stage = names[rand(6)]!, closed = stage === 'Won' || stage === 'Lost', owner = reps[rand(6)]!, amount = (rand(9_000_000) + 100) / 100, on = day(-rand(28));
        const { rows: [d] } = await tx.query<{ id: string }>(`insert into app.deal (tenant_id, name, account_id, stage_id, amount, currency, close_date, owner_id, closed_on, closed_rate, forecast) values (app.tenant(), $1, $2, $3, $4, $5::text, $6, $7, $8::date, case when $8::date is null then null when $5::text = 'USD' then 1 else (select rate from app.fx_rate where from_currency = $5::text and to_currency = 'USD' and day <= $8::date order by day desc limit 1) end, $9) returning id`, [`Deal ${i}`, account, s[stage], amount, cur, day(rand(60)), owner, closed ? on : null, closed ? null : [null, null, null, 'commit', 'left out'][rand(5)]]);
        if (rand(3) === 0) { const a = reps[rand(3)]!, b = reps[3 + rand(3)]!, share = [0.6, 0.33333, 0.5, 0.12345][rand(4)]!; await tx.query(`insert into app.deal_split (tenant_id, deal_id, user_id, share) values (app.tenant(), $1, $2, $3), (app.tenant(), $1, $4, 1 - $3::numeric)`, [d!.id, a, String(share), b]); }
      }
    });
    const f = await c.ask('forecast.explain', { period: { from: day(-60), to: day(90) } }, 'l1');
    // The other way: whole tables, a recursive walk up the managers, and ordinary numbers.
    const rows = await c.sql<{ id: string; kind: string; own: number; team: number }>(`with recursive up as (select id as person, id as boss from app.app_user union all select up.person, u.manager_id from up join app.app_user u on u.id = up.boss where u.manager_id is not null),
        worth as (select d.id, case when st.kind = 'won' then 'won' else coalesce(d.forecast, st.forecast) end as kind, d.amount * case when d.closed_rate is not null then d.closed_rate when d.currency = 'USD' then 1 else (select f.rate from app.fx_rate f where f.from_currency = d.currency and f.to_currency = 'USD' order by f.day desc limit 1) end as v, d.owner_id from app.deal d join app.stage st on st.id = d.stage_id where st.kind <> 'lost'),
        parts as (select w.id, w.kind, coalesce(x.user_id, w.owner_id) as person, w.v * coalesce(x.share, 1) as v from worth w left join app.deal_split x on x.deal_id = w.id)
      select up.boss as id, p.kind, sum(p.v) filter (where up.person = up.boss)::float8 as own, sum(p.v)::float8 as team from parts p join up on up.person = p.person group by 1, 2`);
    const other = (id: string, kinds: string[], which: 'own' | 'team') => rows.filter((x) => x.id === id && kinds.includes(x.kind)).reduce((n, x) => n + (x[which] ?? 0), 0);
    expect(f.people).toHaveLength(11); expect(f.gaps).toBe(0);
    for (const p of f.people) for (const [kind, kinds] of [['won', ['won']], ['commit', ['won', 'commit']], ['best case', ['won', 'commit', 'best case']], ['pipeline', ['won', 'commit', 'best case', 'pipeline']]] as const) for (const which of ['own', 'team'] as const) expect(Math.abs(pips(p[kind][which]) - other(p.person.id, [...kinds], which)), `${p.person.name} ${kind} ${which}`).toBeLessThan(0.02);
    const top = f.people.find((p: any) => p.person.id === c.people.l1), whole = f.people.reduce((n: number, p: any) => n + Math.round(pips(p.pipeline.own) * 100), 0); expect(Math.abs(Math.round(pips(top.pipeline.team) * 100) - whole)).toBeLessThanOrEqual(11); expect(f.now.amount).toBe(top.pipeline.team.amount);
  });
  it('links every change since last week to its deal, and a picture of the past never changes', async () => {
    const c = await team(), s = await stages(c); const grows = await deal(c, { name: 'Grows' }), lost = await deal(c, { name: 'Lost one', amount: usd(700) }), slips = await deal(c, { name: 'Slips', amount: usd(300) }), wins = await deal(c, { name: 'Wins', amount: usd(500) }), same = await deal(c, { name: 'Same', amount: usd(50) });
    await duty(c, 'sales: the picture of the day'); expect((await c.sql('select count(*)::int as n from app.pipeline_snapshot'))[0].n).toBe(5);
    await w.pg.exec('reset role'); await w.pg.query('update app.pipeline_snapshot set taken_on = taken_on - 8 where tenant_id = $1', [c.id]); await w.pg.query(`update app.deal set created_at = created_at - interval '20 days' where tenant_id = $1`, [c.id]); await w.pg.exec('set role crm_app');
    const period = { from: day(-30), to: day(30) }, upd = (id: string, change: object) => c.act('deal.update', { dealId: id, version: 1, change }, 'rina');
    await upd(grows, { amount: usd(1500) }); await c.act('deal.change_stage', { dealId: lost, stageId: s.Lost }, 'rina'); await upd(slips, { closeDate: day(90) }); await c.act('deal.change_stage', { dealId: wins, stageId: s.Won }, 'rina'); const fresh = await deal(c, { name: 'New one', amount: usd(80) });
    const f = await c.ask('forecast.explain', { period }, 'vera'), by = Object.fromEntries(f.changes.map((x: any) => [x.deal.id, x]));
    expect([f.before.amount, f.now.amount]).toEqual(['2550.00', '2130.00']); expect(by[same]).toBeUndefined();
    expect([grows, lost, slips, wins, fresh].map((id) => [by[id].deal.name, by[id].kind, pips(by[id].to) - pips(by[id].from)])).toEqual([['Grows', 'amount', 500], ['Lost one', 'lost', -700], ['Slips', 'moved', -300], ['Wins', 'won', 0], ['New one', 'added', 80]]);
    expect(f.changes.reduce((n: number, x: any) => n + pips(x.to) - pips(x.from), 0)).toBeCloseTo(pips(f.now) - pips(f.before), 2);
    // A month later the old picture is the same number.
    await duty(c, 'sales: the picture of the day'); expect((await c.ask('forecast.explain', { period }, 'vera')).before.amount).toBe('2550.00');
  });
});

describe('leads', () => {
  it('gives a score with its reasons, tests it on old leads, and scores all leads again after a change', async () => {
    const c = await team(), id = await c.make('lead.create', { name: 'Eva', email: 'eva@berg.example', company: 'Berg', phone: '+49301234567', country: 'DE' }, 'rina'); await c.settle();
    const score = async () => (await c.ask('record.get', { type: 'lead', id }, 'rina')).panels.score; expect(await score()).toMatchObject({ score: 35, reasons: [{ why: 'names a company', points: 15 }, { why: 'left a phone number', points: 10 }, { why: 'left an email address', points: 10 }] });
    for (let i = 0; i < 40; i += 1) await c.sql(`insert into app.lead (tenant_id, name, company, status) values (app.tenant(), $1, $2, $3)`, [`Old ${i}`, i % 2 ? 'Some' : null, i % 2 && i % 5 ? 'converted' : 'not a fit']);
    const model = await c.make('score_model.publish', { type: 'lead', factors: [{ why: 'names a company', points: 60, when: { field: 'company', is: 'filled' } }] }); await c.settle();
    expect((await score()).score).toBe(60); expect((await c.sql('select tested from app.score_model where id = $1', [model]))[0].tested).toMatchObject({ leads: 40, aboveHalf: 20, becameAbove: 16, words: 'Of 20 old leads above 50 points, 80% became customers. Of the other 20 it was 0%' });
    expect((await refused(c.act('score_model.publish', { type: 'lead', factors: [{ why: 'strange', points: 5, when: { field: 'nothing', is: 'filled' } }] }))).code).toBe('input_wrong');
  });
  it('gives a new lead to the person who fits by territory, skill, load and working hours', async () => {
    const c = await customer(w, { vera: 'Sales manager', rina: { role: 'Sales', manager: 'vera' }, sam: { role: 'Sales', manager: 'vera' }, tom: { role: 'Sales', manager: 'vera' }, lea: { role: 'Sales', manager: 'vera' } }), teamId = await c.make('team.save', { name: 'North' });
    for (const who of ['rina', 'sam', 'tom']) await c.act('user.update', { userId: c.people[who], teamId, skills: who === 'tom' ? ['cooking'] : ['machines'] });
    // Rina has less to do, but she is asleep now. Sam works. Tom lacks the skill. Lea is on another team.
    const h = new Date().getUTCHours(), now = `${String(h).padStart(2, '0')}:00`, end = h === 23 ? '24:00' : `${String(h + 1).padStart(2, '0')}:00`, every = (a: string, b: string) => Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [[a, b]]])), asleep = h === 0 ? every('05:00', '06:00') : every('00:00', now);
    for (const [who, hours] of [['rina', asleep], ['sam', every(now, end)]] as const) await c.sql(`insert into app.mailbox (tenant_id, user_id, kind, address, status, open_hours, time_zone) values (app.tenant(), $1, 'forwarding', $2, 'on', $3, 'UTC')`, [c.people[who], `${who}@ours.example`, JSON.stringify(hours)]);
    await c.make('lead.create', { name: 'Old', ownerId: c.people.sam }, 'vera');
    await c.act('routing_rule.save', { type: 'lead', place: 1, when: { field: 'country', is: '=', value: 'DE' }, giveTo: { type: 'team', id: teamId }, skill: 'machines', answerMinutes: 30 }); await c.act('routing_rule.save', { type: 'lead', place: 2, when: { field: 'country', is: '=', value: 'FR' }, giveTo: { type: 'app_user', id: c.people.lea } }); await c.settle();
    const lead = async (country: string) => { const id = await c.make('lead.create', { name: `From ${country}`, country }, 'admin'); await c.sql('update app.lead set owner_id = null where id = $1', [id]); await c.settle(); return id; }, owner = async (id: string) => Object.entries(c.people).find(([, x]) => x === '')?.[0] ?? (await c.sql('select owner_id from app.lead where id = $1', [id]))[0].owner_id;
    expect(await owner(await lead('DE'))).toBe(c.people.sam); expect(await owner(await lead('FR'))).toBe(c.people.lea); expect(await owner(await lead('ES'))).toBeNull();
    expect((await c.sql(`select count(*)::int as n from app.outbox where topic = 'lead.unrouted'`))[0].n).toBeGreaterThan(0);
  });
  it('moves an unanswered lead to the next person, and tells an admin when nobody is left', async () => {
    const c = await team(), teamId = await c.make('team.save', { name: 'North' }); for (const who of ['rina', 'sam']) await c.act('user.update', { userId: c.people[who], teamId });
    await c.act('routing_rule.save', { type: 'lead', place: 1, when: {}, giveTo: { type: 'team', id: teamId }, answerMinutes: 30 }); await c.settle();
    const id = await c.make('lead.create', { name: 'Eva' }, 'vera'); await c.act('lead.route', { leadId: id }, 'vera'); const owner = async () => (await c.sql('select owner_id from app.lead where id = $1', [id]))[0].owner_id, first = await owner(), second = first === c.people.rina ? c.people.sam : c.people.rina;
    const late = async () => { await c.sql(`update app.assignment set answer_by = now() - interval '1 minute' where answered_at is null and moved_on_at is null`); await duty(c, 'sales: pass on leads that nobody answered'); await c.settle(); };
    await late(); expect(await owner()).toBe(second); expect((await c.sql('select count(*)::int as n from app.assignment where moved_on_at is not null'))[0].n).toBe(1);
    await late(); expect(await owner()).toBe(second); expect((await c.sql(`select count(*)::int as n from app.outbox where topic = 'lead.unanswered'`))[0].n).toBe(1);
    // An answer stops the clock: the button, and a call as well.
    const two = await c.make('lead.create', { name: 'Tom' }, 'vera'); await c.act('lead.route', { leadId: two }, 'vera'); const who = (await c.sql('select owner_id from app.lead where id = $1', [two]))[0].owner_id; await c.sql(`update app.assignment set given_at = now() - interval '5 minutes' where record_id = $1`, [two]);
    const mine = (await c.ask('record.get', { type: 'lead', id: two }, who)).panels.assignment[0]; expect(mine.isYours).toBe(true);
    await c.act('activity.log', { kind: 'call', subject: 'Called', happenedAt: new Date().toISOString(), records: [{ type: 'lead', id: two }] }, who); await c.settle(); await late(); expect((await c.sql('select owner_id from app.lead where id = $1', [two]))[0].owner_id).toBe(who);
    expect((await refused(c.act('assignment.accept', { assignmentId: mine.id }, who))).message).toContain('already'); expect((await refused(c.act('assignment.accept', { assignmentId: mine.id }, 'vera'))).code).toBe('not_allowed');
  });
  it('counts only working time while a lead waits for an answer', () => {
    expect(answerBy(new Date('2026-12-18T16:40:00Z'), 60, WORKDAYS, 'UTC').toISOString()).toBe('2026-12-21T09:40:00.000Z');
    expect(answerBy(new Date('2026-12-16T10:00:00Z'), 30, WORKDAYS, 'UTC').toISOString()).toBe('2026-12-16T10:30:00.000Z');
    expect(readersHour(WORKDAYS, 'JP', null, new Date('2026-12-16T12:00:00Z'))!.toISOString()).toBe('2026-12-17T00:00:00.000Z'); expect(readersHour(WORKDAYS, 'DE', null, new Date('2026-12-16T12:00:00Z'))).toBeNull();
  });
});

describe('territories', () => {
  it('lists every company that moves, moves its open deals, keeps closed deals, and goes back', async () => {
    const c = await team(), s = await stages(c), mk = async (name: string, country: string, who: string) => c.make('account.create', { name, country }, who);
    const berg = await mk('Berg', 'DE', 'rina'), paris = await mk('Paris', 'FR', 'rina'), tokio = await mk('Tokio', 'JP', 'rina'), stays = await mk('Stays', 'DE', 'sam'), at = async (accountId: string, name: string, stageId = s.New) => c.make('deal.create', { name, accountId, stageId, amount: usd(100), closeDate: day(5) }, 'rina');
    const open = await at(berg, 'Open'), done = await at(berg, 'Won'); await c.act('deal.change_stage', { dealId: done, stageId: s.Won }, 'rina');
    const planId = await c.make('territory.draft', { name: '2027', startsOn: day(0), territories: [{ name: 'Europe', when: { field: 'country', is: 'in', value: ['DE', 'FR'] }, people: [c.people.rina] }, { name: 'Germany', parent: 'Europe', when: { field: 'country', is: '=', value: 'DE' }, people: [c.people.sam] }] }, 'vera');
    expect((await c.ask('territory.preview', { planId }, 'vera')).isReady).toBe(false); expect((await refused(c.act('territory.apply', { planId }, 'vera'))).message).toContain('isn\'t ready yet'); await c.settle();
    const p = await c.ask('territory.preview', { planId }, 'vera'); expect(p).toMatchObject({ isReady: true, total: 1, moves: [{ account: { id: berg, name: 'Berg' }, from: { id: c.people.rina }, to: { id: c.people.sam }, openDeals: 1 }] });
    expect(Object.fromEntries(p.people.map((x: any) => [x.person.id, [x.accounts, x.worth.amount]]))).toEqual({ [c.people.sam!]: [2, '100.00'], [c.people.rina!]: [2, '0.00'] });
    const run = await c.act('territory.apply', { planId }, 'vera'); await c.settle(); const owners = async () => Object.fromEntries((await c.sql('select id, owner_id from app.account union all select id, owner_id from app.deal')).map((r) => [r.id, r.owner_id]));
    const all = { [paris]: c.people.rina, [tokio]: c.people.rina, [stays]: c.people.sam, [done]: c.people.rina }; expect(await owners()).toEqual({ ...all, [berg]: c.people.sam, [open]: c.people.sam });
    expect((await c.sql('select t.name from app.account_territory x join app.territory t on t.id = x.territory_id where x.account_id = $1 and x.to_day is null', [berg]))[0].name).toBe('Germany'); expect((await c.ask('record.get', { type: 'account', id: stays }, 'sam')).record.name).toBe('Stays');
    // A new company finds its place by itself.
    const fresh = await mk('Neu', 'DE', 'rina'); await c.settle(); expect((await c.sql('select t.name from app.account_territory x join app.territory t on t.id = x.territory_id where x.account_id = $1', [fresh]))[0].name).toBe('Germany');
    await c.undo(run.runId, 'vera'); await c.settle(); expect(await owners()).toEqual({ ...all, [berg]: c.people.rina, [open]: c.people.rina, [fresh]: c.people.rina });
    expect((await c.sql('select status from app.territory_plan'))[0].status).toBe('draft'); expect((await c.sql('select count(*)::int as n from app.account_territory where to_day is null'))[0].n).toBe(0);
  });
});

describe('sequences', () => {
  const ALWAYS = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '24:00']]])), NEVER_NOW = () => { const h = new Date().getUTCHours(), a = (h + 3) % 24, b = a === 23 ? '24:00' : `${String(a + 1).padStart(2, '0')}:00`; return Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [[`${String(a).padStart(2, '0')}:00`, b]]])); };
  /** A country where it is daytime while the test runs. */
  const awake = () => { const h = new Date().getUTCHours(); return h >= 8 && h < 20 ? 'GB' : h < 8 ? 'JP' : 'NZ'; };
  let k = 0;
  async function office(steps?: object[], more: object = {}) {
    k += 1; const c = await team(), box = `rina-${k}@sales.example`; await signedIn(w.rt, c.id, await c.make('mailbox.connect', { kind: 'gmail', address: box }, 'rina'));
    const t = (name: string, subject: string, body: string) => c.make('template.save', { channel: 'email', name, language: 'en', subject, body }, 'vera'), one = await t('One', 'Hello {{contact.first_name}}', 'Do you have ten minutes?'), two = await t('Two', 'Again', 'Did you see my email, {{contact.first_name}}?');
    const id = await c.make('sequence.save', { name: 'First contact', steps: steps ?? [{ kind: 'email', waitDays: 0, templateId: one }, { kind: 'email', waitDays: 3, templateId: two }, { kind: 'call', waitDays: 1, words: 'Ask about the demo' }], sendHours: ALWAYS, ...more }, 'vera');
    const lead = async (name: string, yes = true) => { const x = await c.make('lead.create', { name: `${name} Berg`, email: `${name.toLowerCase()}${k}@berg.example`, country: awake() }, 'rina'); if (yes) await c.act('consent.record', { personId: x, channel: 'email', purpose: 'sales', given: true, wording: 'Yes, write to me', place: 'fair' }, 'rina'); return x; };
    const go = async (days = 0) => { if (days) { await c.sql(`update app.sequence_person set next_at = next_at - make_interval(days => $1), last_sent_at = last_sent_at - make_interval(days => $1) where status = 'running'`, [days]); } await duty(c, 'sales: next steps of sequences'); await c.settle(); };
    return { c, id, box, lead, go, one, two, sent: () => post.of(box).sent.map((l) => l.subject), run: async (x: string) => (await c.ask('record.get', { type: 'lead', id: x }, 'rina')).panels.sequences?.[0] };
  }
  it('sends each step on its day, as an answer in the same conversation, and stops at the first answer', async () => {
    const o = await office(), eva = await o.lead('Eva'), tom = await o.lead('Tom'); await o.c.act('sequence.start_people', { sequenceId: o.id, people: [{ type: 'lead', id: eva }, { type: 'lead', id: tom }] }, 'rina'); await o.c.settle(); await o.go();
    expect(o.sent()).toEqual(['Hello Eva', 'Hello Tom']); await o.go(); expect(o.sent()).toHaveLength(2);
    // Tom answers. Nothing more goes to him, and the second email to Eva stands in the first conversation.
    await o.c.act('mail.take', { mailboxId: (await o.c.sql('select id from app.mailbox'))[0].id, outsideId: 'a1', from: `tom${k}@berg.example`, to: [o.box], subject: 'Re: Hello Tom', words: 'Not now', sentAt: new Date().toISOString() }, system()); await o.c.settle();
    expect(await o.run(tom)).toMatchObject({ status: 'answered', why: 'they wrote an email' }); await o.go(3); expect(o.sent()).toEqual(['Hello Eva', 'Hello Tom', 'Again']); expect(post.of(o.box).sent[2]!.inReplyTo).toBe(post.of(o.box).sent[0]!.key);
    await o.go(1); expect((await o.c.sql(`select subject, owner_id from app.activity where kind = 'task'`))).toEqual([{ subject: 'Call Eva Berg: Ask about the demo', owner_id: o.c.people.rina }]); await o.go(2); expect(await o.run(eva)).toMatchObject({ status: 'finished' });
  });
  it('holds back a planned email when a meeting, a no or a stop comes first', async () => {
    const o = await office(), eva = await o.lead('Eva'), tom = await o.lead('Tom'), lea = await o.lead('Lea'); await o.c.act('sequence.start_people', { sequenceId: o.id, people: [eva, tom, lea].map((id) => ({ type: 'lead', id })) }, 'rina'); await o.c.settle();
    // The steps run, and the emails are planned but haven't left yet.
    await duty(o.c, 'sales: next steps of sequences'); expect((await o.c.sql('select status from app.outbound')).map((x) => x.status)).toEqual(['waiting', 'waiting', 'waiting']);
    await o.c.act('consent.record', { personId: eva, channel: 'email', purpose: 'sales', given: false, wording: 'Please stop', place: 'call' }, 'rina'); await o.c.act('sequence.stop_person', { personRunId: (await o.run(tom)).personRunId, why: 'I met him today' }, 'rina'); await o.c.settle();
    expect(o.sent()).toEqual(['Hello Lea']); expect([(await o.run(eva)).status, (await o.run(tom)).status, (await o.run(lea)).status]).toEqual(['unsubscribed', 'stopped', 'running']);
    await o.c.act('user.deactivate', { userId: o.c.people.rina, newOwnerId: o.c.people.sam }); await o.c.settle(); expect((await o.c.sql(`select why from app.sequence_person where person_id = $1`, [lea]))[0].why).toBe('the sender left the company');
  });
  it('never sends outside the reader\'s hours or above the limit of the day, and leaves out whoever can\'t be written to', async () => {
    const o = await office(undefined, { mostADay: 2 }), ids = [await o.lead('A'), await o.lead('B'), await o.lead('D'), await o.lead('E', awake() !== 'JP' && awake() !== 'GB' && awake() !== 'NZ')], none = await o.c.make('lead.create', { name: 'No address', country: 'US' }, 'rina');
    const r = await o.c.act('sequence.start_people', { sequenceId: o.id, people: [...ids, none].map((id) => ({ type: 'lead', id })) }, 'rina'); await o.c.settle();
    const job = (await o.c.sql('select done::int as done, problems from app.job where id = $1', [r.jobId]))[0]; expect(job.done).toBe(3); expect(job.problems.map((p: any) => p.record)).toEqual([ids[3], none]); expect(job.problems[1].why).toBe('has no email address');
    await o.go(); expect(o.sent()).toHaveLength(2); await o.go(); expect(o.sent()).toHaveLength(2); await o.go(1); expect(o.sent()).toHaveLength(3);
    const q = await office(undefined, { sendHours: NEVER_NOW() }), x = await q.lead('Eva'); await q.c.act('sequence.start_people', { sequenceId: q.id, people: [{ type: 'lead', id: x }] }, 'rina'); await q.c.settle(); await q.c.sql('update app.sequence_person set next_at = now()'); await q.go(); expect(q.sent()).toEqual([]); expect((await q.c.sql('select next_at > now() as later from app.sequence_person'))[0].later).toBe(true);
    // Twice in one sequence, or in a second one: no.
    const again = await o.c.act('sequence.start_people', { sequenceId: o.id, people: [{ type: 'lead', id: ids[0] }] }, 'rina'); await o.c.settle(); expect((await o.c.sql('select problems from app.job where id = $1', [again.jobId]))[0].problems[0].why).toBe('is in a sequence already');
    expect((await refused(o.c.act('sequence.save', { name: 'Too much', steps: [{ kind: 'email', waitDays: 0, templateId: o.one }, { kind: 'task', waitDays: 0, words: 'x' }, { kind: 'email', waitDays: 0, templateId: o.two }], sendHours: {} }, 'vera'))).message).toContain('nobody gets two messages on one day');
  });
  it('lets people finish the version that they began with', async () => {
    const o = await office(), eva = await o.lead('Eva'); await o.c.act('sequence.start_people', { sequenceId: o.id, people: [{ type: 'lead', id: eva }] }, 'rina'); await o.c.settle(); await o.go();
    await o.c.act('sequence.save', { sequenceId: o.id, name: 'First contact', steps: [{ kind: 'task', waitDays: 0, words: 'Something else' }], sendHours: ALWAYS }, 'vera'); await o.go(3); expect(o.sent()).toEqual(['Hello Eva', 'Again']);
    const tom = await o.lead('Tom'); await o.c.act('sequence.start_people', { sequenceId: o.id, people: [{ type: 'lead', id: tom }] }, 'rina'); await o.c.settle(); await o.go(); expect((await o.c.sql(`select subject from app.activity where kind = 'task'`)).map((x) => x.subject)).toEqual(['Something else']); expect(o.sent()).toHaveLength(2);
  });
});
