// Deals, pipelines and playbooks. SPEC.md 6.5.
import { z } from 'zod';
import { broken, parse, wrong } from '../core/action.ts';
import { action, question, When } from '../core/define.ts';
import { titles } from '../core/kinds.ts';
import { sound } from '../core/where.ts';
import { clause } from '../access/rules.ts';
import { viewerFor } from '../access/reach.ts';
import { text, units } from '../catalog/price.ts';
import { bookFor, workOut } from '../catalog/prices.ts';
import { defOf, fieldsOf } from '../objects/fields.ts';
import { changeRecord, createRecord } from '../objects/save.ts';
import { active, FORECASTS, isClosed, mayLookAt, moveTo, needs, openOnly, stageAt } from './deals.ts';
import { mainCurrency } from './money.ts';

export const createDeal = action('deal.create', {
  description: 'Adds a deal to a company, in a stage that is still open. The stages stand in record.find with the type stage. Without ownerId the deal belongs to the person who asks. Leave the amount out when nobody has named one: never guess it.',
  async run(w, i) {
    const stage = await stageAt(w.tx, i.stageId);
    if (stage.kind !== 'open') throw broken(`a new deal starts in an open stage, and ${stage.name} is the end`);
    const id = await createRecord(w, 'deal', { name: i.name.trim(), account_id: i.accountId, ...(i.amount ? { amount: i.amount } : {}), ...(i.closeDate ? { close_date: i.closeDate } : {}), ...(i.ownerId ? { owner_id: i.ownerId } : {}), ...i.custom }, { columns: { stage_id: stage.id } });
    await needs(w, stage, id);
    await w.add('deal_stage_history', { deal_id: id, to_stage_id: stage.id, by_user: w.by });
    return { type: 'deal', id };
  },
});
export const updateDeal = action('deal.update', {
  description: 'Changes fields of a deal: name, amount, close date, next step, forecast, or one of your own fields. forecast says how sure it is: commit, best case, pipeline or left out. Use deal.change_stage for the stage. A closed deal keeps its amount and its company.',
  async run(w, i) {
    if ('stageId' in i.change || 'stage_id' in i.change) throw wrong('change.stageId', 'use deal.change_stage');
    const d = await w.take('deal', i.dealId, { version: i.version }), defs = await fieldsOf(w.tx, 'deal'), names = Object.keys(i.change).map((k) => defOf(defs, k)?.name);
    if (names.some((n) => n && ['amount', 'account_id', 'forecast'].includes(n))) openOnly(await isClosed(w.tx, d.stage_id), 'its amount and its company');
    await changeRecord(w, 'deal', i.dealId, i.change, { version: i.version });
    return { type: 'deal', id: i.dealId };
  },
});
export const changeStage = action('deal.change_stage', {
  description: 'Moves a deal to another stage of a pipeline, also to won or lost. A stage may ask for fields first, and the answer names them. A deal that is won or lost keeps its amount at the exchange rate of that day. Moving it back opens it again.',
  async run(w, i) { await moveTo(w, i.dealId, i.stageId, i.version); return { type: 'deal', id: i.dealId }; },
});
export const setNextStep = action('deal.set_next_step', {
  description: 'Writes down what happens next in a deal, in one short sentence, such as "Send the offer to Eva by Friday". An empty text takes it out.',
  async run(w, i) { await changeRecord(w, 'deal', i.dealId, { next_step: i.nextStep.trim() || null }, { version: i.version }); return { type: 'deal', id: i.dealId }; },
});
export const listStalled = question('deal.list_stalled', {
  description: 'Lists open deals where nothing happened for a while, with the reason, the largest first. days is 14 when it is not given. An email, a call, a meeting, a note, a finished task or a new stage counts as something. A deal with a meeting ahead of it is not on the list.',
  async answer(tx, i, actor) {
    if (i.ownerId) await mayLookAt(tx, actor.userId, 'deal.list_stalled', i.ownerId);
    const days = i.days ?? 14, v = await viewerFor(tx, actor.userId, 'deal.list_stalled'), params: unknown[] = [Math.max(1, days), i.ownerId ?? null], may = clause('deal', v, 'read', (x) => `$${params.push(x)}`);
    const rows = (await tx.query<{ id: string; name: string; next_step: string | null; amount: string | null; currency: string | null; close_date: string | null; stage: string; quiet: number; in_stage: number; late: boolean; tasks: number }>(`with x as (
        select r.id, r.name, r.next_step, r.amount::text, r.currency::text, r.close_date::text, s.name as stage, r.close_date < current_date as late, r.amount as size,
          coalesce((select max(h.at) from app.deal_stage_history h where h.deal_id = r.id), r.created_at) as moved,
          (select max(least(a.happened_at, now())) from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'deal' and l.record_id = r.id and (a.kind <> 'task' or a.done_at is not null)) as last,
          (select count(*)::int from app.activity_link l join app.activity a on a.id = l.activity_id where l.record_type = 'deal' and l.record_id = r.id and a.kind = 'task' and a.done_at is null and a.due_at < now()) as tasks
        from app.deal r join app.stage s on s.id = r.stage_id where s.kind = 'open' and r.deleted_at is null and r.created_at < now() - make_interval(days => $1) and ($2::uuid is null or r.owner_id = $2) and ${may}
          and not exists (select 1 from app.activity_link l join app.meeting m on m.activity_id = l.activity_id where l.record_type = 'deal' and l.record_id = r.id and m.starts_at > now() and m.status in ('planned', 'moved')))
      select id, name, next_step, amount, currency, close_date, stage, late, tasks, extract(day from now() - greatest(moved, last))::int as quiet, extract(day from now() - moved)::int as in_stage from x where greatest(moved, last) < now() - make_interval(days => $1) order by size desc nulls last, id limit 200`, params)).rows;
    return { deals: rows.map((r) => ({ deal: { type: 'deal', id: r.id, name: r.name }, daysQuiet: r.quiet, ...(r.next_step ? { nextStep: r.next_step } : {}), ...(r.amount !== null ? { amount: { amount: r.amount.replace(/\.?0+$/, ''), currency: r.currency! } } : {}),
      reason: [`Nothing happened for ${r.quiet} days`, `in ${r.stage} for ${r.in_stage} days`, ...(r.next_step ? [] : ['no next step']), ...(r.late ? [`it should have closed on ${r.close_date}`] : []), ...(r.tasks ? [`${r.tasks} ${r.tasks === 1 ? 'task is' : 'tasks are'} late`] : [])].join(', ') })) };
  },
});

const Stage = z.strictObject({ stageId: z.uuid().optional(), name: z.string().trim().min(1).max(100), kind: z.enum(['open', 'won', 'lost']).default('open'), needsFields: z.array(z.string().max(100)).max(30).meta({ is: 'fields' }).default([]), forecast: z.enum(FORECASTS).default('pipeline'), chance: z.number().min(0).max(1).nullish() });
export const updatePipeline = action('pipeline.update', {
  shapes: { stages: z.array(Stage).min(3).max(30) },
  description: 'Sets the stages of a pipeline, in their order. stages is the full new list: a stage with its stageId is kept, one without is new, and one that is missing goes away when it holds no deals. needsFields names the fields that a deal needs before it enters. forecast says how a deal there counts: commit, best case, pipeline or left out. Without pipelineId a new pipeline is added, and it needs a name.',
  touches: () => [],
  async run(w, i) {
    const list = parse(z.array(Stage).min(3).max(30), i.stages, 'stages'), defs = await fieldsOf(w.tx, 'deal');
    for (const [kind, words] of [['open', 'an open stage'], ['won', 'a stage for won deals'], ['lost', 'a stage for lost deals']] as const) if (!list.some((s) => s.kind === kind)) throw wrong('stages', `needs ${words}`);
    if (new Set(list.map((s) => s.name.toLowerCase())).size !== list.length) throw wrong('stages', 'two stages have the same name');
    const fields = list.map((s, n) => s.needsFields.map((f) => { const d = defOf(defs, f); if (!d) throw wrong(`stages.${n}.needsFields`, `a deal has no field called ${f}`); return d.name; }));
    if (!i.pipelineId && !i.name?.trim()) throw wrong('name', 'a new pipeline needs a name');
    const id = i.pipelineId ?? await w.add('pipeline', { name: i.name!.trim() });
    if (i.pipelineId) { await w.take('pipeline', id); if (i.name) await w.set('pipeline', id, { name: i.name.trim() }); }
    const have = await w.rows<{ id: string; name: string; kind: string; position: number; deals: number; used: boolean }>(`select s.id, s.name, s.kind, s.position, (select count(*)::int from app.deal d where d.stage_id = s.id) as deals, exists (select 1 from app.deal_stage_history h where s.id in (h.to_stage_id, h.from_stage_id)) as used from app.stage s where s.pipeline_id = $1 and s.retired_at is null order by s.position for update of s`, [id]);
    const top = (await w.row<{ n: number }>('select coalesce(max(position), 0)::int as n from app.stage where pipeline_id = $1', [id]))!.n;
    for (const h of have.filter((x) => !list.some((s) => s.stageId === x.id))) {
      if (h.deals) throw broken(`${h.name} still holds ${h.deals} ${h.deals === 1 ? 'deal' : 'deals'}. Move them to another stage first`);
      if (h.used) await w.set('stage', h.id, { retired_at: await w.now(), position: top + 1000 + h.position }); else await w.remove('stage', h.id);
    }
    // Two stages never share a place, not even for a moment. So they step aside first.
    for (const h of have.filter((x) => list.some((s) => s.stageId === x.id))) await w.set('stage', h.id, { position: top + 100 + h.position }, { quiet: true });
    for (const [n, s] of list.entries()) {
      const old = have.find((x) => x.id === s.stageId), values = { name: s.name, position: n + 1, kind: s.kind, needs_fields: fields[n]!, forecast: s.forecast, chance: s.chance === undefined || s.chance === null ? null : String(s.chance) };
      if (s.stageId && !old) throw wrong(`stages.${n}.stageId`, 'this pipeline has no such stage');
      if (old && old.kind !== s.kind && old.deals) throw broken(`${old.name} holds ${old.deals} deals, so it can't turn from ${old.kind} into ${s.kind}`);
      if (old) await w.set('stage', old.id, values); else await w.add('stage', { pipeline_id: id, ...values });
    }
    return { type: 'pipeline', id };
  },
  differences: (i, s) => (!i.name || s.name === i.name.trim() ? [] : ['name']),
});

const Member = z.strictObject({ userId: z.uuid(), job: z.string().trim().min(1).max(100), access: z.enum(['read', 'write']).default('read') });
export const setTeam = action('deal.set_team', {
  shapes: { members: z.array(Member).max(50) },
  description: 'Sets who works on a deal besides its owner. members is the full new list, such as [{"userId": "…", "job": "engineer", "access": "read"}]. Everybody on it sees the deal within seconds, and loses it when they are taken off.',
  async run(w, i) {
    const list = parse(z.array(Member).max(50), i.members, 'members'); await active(w.tx, 'members', list.map((m) => m.userId)); await w.take('deal', i.dealId);
    const have = new Map((await w.rows<{ user_id: string }>('select user_id from app.deal_member where deal_id = $1', [i.dealId])).map((m) => [m.user_id, m]));
    for (const id of have.keys()) if (!list.some((m) => m.userId === id)) await w.remove('deal_member', { deal_id: i.dealId, user_id: id });
    for (const m of list) { const key = { deal_id: i.dealId, user_id: m.userId }; if (have.has(m.userId)) await w.set('deal_member', key, { job: m.job, access: m.access }); else await w.add('deal_member', { ...key, job: m.job, access: m.access }); }
    await w.touch('deal', i.dealId);
    return { type: 'deal', id: i.dealId };
  },
  differences: false,
});
const Split = z.strictObject({ userId: z.uuid(), share: z.number().gt(0).max(1), kind: z.enum(['revenue', 'extra']).default('revenue') });
export const setSplits = action('deal.set_splits', {
  shapes: { splits: z.array(Split).max(50) },
  description: 'Shares the value of a deal between people, such as [{"userId": "…", "share": 0.6}, {"userId": "…", "share": 0.4}]. The revenue shares add up to 1. kind extra is a credit on top and doesn\'t count towards that. An empty list gives the whole deal back to its owner. Managers above both people see the deal once.',
  async run(w, i) {
    const list = parse(z.array(Split).max(50), i.splits, 'splits'), d = await w.take('deal', i.dealId), sum = list.filter((s) => s.kind === 'revenue').reduce((n, s) => n + Math.round(s.share * 100_000), 0);
    openOnly(await isClosed(w.tx, d.stage_id), 'its shares');
    for (const kind of ['revenue', 'extra'] as const) await active(w.tx, 'splits', list.filter((s) => s.kind === kind).map((s) => s.userId));
    if (list.some((s) => Math.round(s.share * 100_000) / 100_000 !== s.share)) throw wrong('splits', 'a share has at most five decimals');
    if (sum && sum !== 100_000) throw wrong('splits', `the revenue shares add up to ${sum / 100_000}, not to 1`);
    if (list.length && !sum) throw wrong('splits', 'somebody needs the revenue');
    for (const s of await w.rows<{ user_id: string; kind: string }>('select user_id, kind from app.deal_split where deal_id = $1', [i.dealId])) await w.remove('deal_split', { deal_id: i.dealId, user_id: s.user_id, kind: s.kind });
    for (const s of list) await w.add('deal_split', { deal_id: i.dealId, user_id: s.userId, kind: s.kind, share: String(s.share) });
    await w.touch('deal', i.dealId);
    return { type: 'deal', id: i.dealId };
  },
  differences: false,
});
const Product = z.strictObject({ productId: z.uuid(), quantity: z.coerce.number().positive().max(1e9).default(1), amount: z.coerce.number().min(0).max(1e13).optional(), per: z.enum(['once', 'month', 'year', 'unit']).optional() });
export const setProducts = action('deal.set_products', {
  shapes: { products: z.array(Product).max(200) },
  description: 'Sets what a deal is about. products is the full new list, such as [{"productId": "…", "quantity": 40}]. amount is the price for the whole line and for one per: once, month, year or unit. Without it the price comes from the price list. A deal without an amount gets the value of the first year.',
  async run(w, i) {
    const list = parse(z.array(Product).max(200), i.products, 'products'), d = await w.take('deal', i.dealId);
    openOnly(await isClosed(w.tx, d.stage_id), 'its products');
    const currency = d.currency ?? await mainCurrency(w.tx), day = await w.today(), ask = list.filter((p) => p.amount === undefined), book = ask.length ? await bookFor(w.tx, currency, day) : null;
    if (ask.length && !book) throw broken(`there is no price list in ${currency}. Give an amount for each product`);
    const priced = book ? (await workOut(w.tx, book, ask.map((p) => ({ productId: p.productId, quantity: p.quantity, per: p.per })), { startsOn: day, months: 12 })).lines : [];
    const known = new Set((await w.rows<{ id: string }>('select id from app.product where id = any ($1::uuid[]) and deleted_at is null', [list.map((p) => p.productId)])).map((p) => p.id));
    for (const [n, p] of list.entries()) if (!known.has(p.productId)) throw wrong(`products.${n}.productId`, 'there is no such product');
    let year = 0n; const rows = list.map((p) => {
      if (p.amount !== undefined) { const per = p.per ?? 'once', a = units(p.amount.toFixed(4)); year += per === 'month' ? a * 12n : a; return { product_id: p.productId, quantity: String(p.quantity), amount: text(a, 4), per }; }
      const l = priced[ask.indexOf(p)]!, per = l.per; year += l.net; return { product_id: p.productId, quantity: String(p.quantity), amount: text(per === 'month' ? l.net / 12n : l.net, 4), per };
    });
    for (const r of await w.rows<{ id: string }>('select id from app.deal_product where deal_id = $1', [i.dealId])) await w.remove('deal_product', r.id);
    for (const r of rows) await w.add('deal_product', { deal_id: i.dealId, ...r });
    if (d.amount === null && rows.length) await changeRecord(w, 'deal', i.dealId, { amount: { amount: text(year, 2), currency } }); else await w.touch('deal', i.dealId);
    return { type: 'deal', id: i.dealId };
  },
  differences: false,
});

const Step = z.strictObject({ title: z.string().trim().min(1).max(200), doneWhen: When.default({}), help: z.string().max(2000).optional() });
export const savePlaybook = action('playbook.save', {
  shapes: { steps: z.array(Step).min(1).max(50) },
  description: 'Writes the steps for a type of deal. when says which deals follow it, such as {"field": "amount", "is": ">", "value": 50000}. Each step has a title, and doneWhen is the sign on the deal that it is done. A step without a sign waits until somebody moves on with playbook.set_step.',
  async run(w, i) {
    const steps = parse(z.array(Step).min(1).max(50), i.steps, 'steps'); await sound(w.tx, 'deal', i.when);
    for (const [n, s] of steps.entries()) try { await sound(w.tx, 'deal', s.doneWhen); } catch (e) { throw wrong(`steps.${n}.doneWhen`, (e as Error).message); }
    const values = { name: i.name.trim(), when_true: i.when, is_on: i.isOn ?? true }, id = i.playbookId ?? await w.add('playbook', values);
    if (i.playbookId) { await w.take('playbook', id); await w.set('playbook', id, values); for (const s of await w.rows<{ n: number }>('select n from app.playbook_step where playbook_id = $1', [id])) await w.remove('playbook_step', { playbook_id: id, n: s.n }); }
    for (const [n, s] of steps.entries()) await w.add('playbook_step', { playbook_id: id, n: n + 1, title: s.title, done_when: s.doneWhen, help: s.help ?? null });
    return { type: 'playbook', id };
  },
  differences: (i, s) => (s.name === i.name.trim() ? [] : ['name']),
});
export const setStep = action('playbook.set_step', {
  description: 'Says by hand which step of its playbook a deal is on. One step more than the last means that all of them are done.',
  async run(w, i) {
    const p = await w.look('deal_playbook', i.dealId);
    if (!p) throw broken('no playbook fits this deal');
    const n = (await w.row<{ n: number }>('select count(*)::int as n from app.playbook_step where playbook_id = $1', [p.playbook_id]))!.n;
    if (i.step < 1 || i.step > n + 1) throw wrong('step', `between 1 and ${n + 1}`);
    await w.set('deal_playbook', i.dealId, { step_n: i.step, since: await w.now() });
    return { type: 'deal', id: i.dealId };
  },
  differences: false,
});
export { titles };
