// Customers of the product: their plan, their limits, their bills and their end.
import { broken, isUs, Refused, wrong, type Ref } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import { readBack } from '../core/kinds.ts';
import { firstName } from '../core/pages.ts';
import { NOW } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { isZone } from '../core/zones.ts';
import { FIRST_LIMITS, MONTH_DAYS, PLANS, UNITS, type Meter } from './plans.ts';
import { areFresh, BLOCKED_COUNTRIES, checkName, type Finding } from './sanctions.ts';

const here = async (w: Work): Promise<Ref> => ({ type: 'tenant', id: (await w.row<{ id: string }>('select app.tenant() as id'))!.id });
const day = (d: Date) => d.toISOString().slice(0, 10);
const plus = (d: string, days: number) => day(new Date(new Date(`${d}T00:00:00Z`).getTime() + days * 86_400_000));

/** Looks a name up in all lists and writes the results down. */
export async function checkCustomer(w: Work, name: string): Promise<Finding['result']> {
  const port = w.around.ports?.sanctions, lists = port ? await port.lists() : [];
  if (!areFresh(lists, await w.now())) throw new Refused('the sanctions lists can\'t be read right now, so no new customer gets access', 'outside_down');
  const found = checkName(name, lists);
  for (const f of found) await w.add('customer_check', { list: f.list, list_day: f.day, result: f.result, note: f.note ?? null }, { quiet: f.result === 'clear' });
  return found.some((f) => f.result === 'blocked') ? 'blocked' : found.some((f) => f.result === 'possible match') ? 'possible match' : 'clear';
}

export const createTenant = action('tenant.create', {
  description: 'Adds a new customer of the product with a region, a plan, a number of seats and a first admin. The name is checked against the sanctions lists first. The customer starts with a complete set-up: roles, fields, stages and a home page.',
  touches: () => [],
  async run(w, i) {
    if (await w.row('select 1 from app.tenant')) throw broken('this customer is there already');
    if (!PLANS[i.plan]) throw wrong('plan', `choose one of ${Object.keys(PLANS).join(', ')}`);
    if (i.seats < 1) throw wrong('seats', 'needs at least one seat');
    if (i.country && BLOCKED_COUNTRIES.has(i.country)) throw broken('customers based in this country can\'t use the product');
    const found = await checkCustomer(w, i.name);
    if (found === 'blocked') throw broken('this name stands on a sanctions list, so this customer gets no access');
    const settings = { name: i.name.trim(), limits: FIRST_LIMITS, ceiling: FIRST_LIMITS, set_up: [...w.around.parts ?? []], ...(i.country ? { country: i.country } : {}), ...(found === 'possible match' ? { blocked_because: 'the name looks like one on a sanctions list. A person has to look at it' } : {}) };
    await w.add('tenant', { plan: i.plan, seats: i.seats, home_region: i.homeRegion, reporting_currency: i.currency ?? 'USD', settings, status: found === 'clear' ? 'active' : 'suspended' });
    const adminId = await w.add('app_user', { email: i.adminEmail.trim().toLowerCase(), name: i.adminName?.trim() || i.adminEmail.split('@')[0]! });
    await w.around.setUp?.(w, { adminId, name: i.name.trim(), currency: i.currency ?? 'USD', country: i.country ?? null });
    if (!w.trying) {
      await w.tx.query('insert into ops.tenant_here (tenant_id) values (app.tenant()) on conflict (tenant_id) do update set gone_at = null');
      await firstName(w.tx, i.name);                                              // the word in the address of its public pages
    }
    return here(w);
  },
  read: (tx, ref) => readBack(tx, ref),
  differences: false,
  afterUndo: async (w) => { await w.tx.query('update ops.tenant_here set gone_at = now() where tenant_id = app.tenant()'); await w.tx.query('select ops.drop_names()'); },
});

export const updateTenant = action('tenant.update', {
  description: 'Changes what the product knows about your own company: its name in emails and on offers, its country, and the time zone of its office. repliesAlone lets your agent answer a customer without a yes in one single case: in the same conversation, and only from help articles that this customer may read. Everything else that it sends still needs a yes.',
  touches: () => [],
  async run(w, i) {
    const t = await w.take('tenant', {}), name = i.name?.trim(), settings: Record<string, unknown> = {};
    if (i.name !== undefined && !name) throw wrong('name', 'needs a name');
    if (name && name !== t.settings.name) {
      // A new name is looked up in the sanctions lists like the first one.
      if (await checkCustomer(w, name) !== 'clear') throw broken('this name looks like one on a sanctions list. Ask us, and a person looks at it');
      settings.name = name;
    }
    if (i.country !== undefined) { if (BLOCKED_COUNTRIES.has(i.country)) throw broken('customers based in this country can\'t use the product'); settings.country = i.country; }
    if (i.timeZone !== undefined) { if (!isZone(i.timeZone)) throw wrong('timeZone', `"${i.timeZone.slice(0, 60)}" is not a time zone. Use a name such as Europe/Berlin`); settings.zone = i.timeZone; }
    if (i.repliesAlone !== undefined) settings.safe_replies = i.repliesAlone;
    if (!Object.entries(settings).some(([k, v]) => t.settings[k] !== v)) throw broken('nothing changes with this');
    await w.set('tenant', {}, { settings }, { into: 'settings' });
    return here(w);
  },
  differences: (i, s) => { const now = s.settings as Record<string, unknown>; return [...(i.name === undefined || now.name === i.name.trim() ? [] : ['name']), ...(i.country === undefined || now.country === i.country ? [] : ['country']), ...(i.timeZone === undefined || now.zone === i.timeZone ? [] : ['time zone']), ...(i.repliesAlone === undefined || now.safe_replies === i.repliesAlone ? [] : ['replies alone'])]; },
});

export const setPlan = action('tenant.set_plan', {
  description: 'Changes the plan, the number of seats or a limit, such as emails a month. A limit of 0 stops that kind of use. There can\'t be fewer seats than active people.',
  touches: () => [],
  async run(w, i) {
    if (i.plan !== undefined && !PLANS[i.plan]) throw wrong('plan', `choose one of ${Object.keys(PLANS).join(', ')}`);
    if (i.seats !== undefined) {
      const used = (await w.row<{ n: number }>(`select count(*)::int as n from app.app_user where status = 'active'`))!.n;
      if (i.seats < Math.max(1, used)) throw broken(`${used} people are active, so ${i.seats} seats are too few. Switch somebody off first`);
    }
    for (const [k, v] of Object.entries(i.limits ?? {})) if (!(k in UNITS)) throw wrong(`limits.${k}`, `choose one of ${Object.keys(UNITS).join(', ')}`); else if (v !== null && (typeof v !== 'number' || v < 0)) throw wrong(`limits.${k}`, 'needs a number, or null for no limit');
    const t = await w.take('tenant', {});
    if (i.plan !== undefined || i.seats !== undefined) await w.set('tenant', {}, { plan: i.plan, seats: i.seats });
    if (i.limits) {
      // Small first limits keep spam out, so a customer's own admin may lower a limit, and only we raise it above what was agreed.
      const agreed = (t.settings.ceiling ?? FIRST_LIMITS) as Record<string, number | null>, us = isUs(w.actor);
      for (const [k, v] of Object.entries(i.limits)) { const most = agreed[k]; if (!us && typeof most === 'number' && (v === null || (v as number) > most)) throw wrong(`limits.${k}`, `can be at most ${most}. Ask us for more`); }
      await w.set('tenant', {}, { settings: { limits: { ...(t.settings.limits ?? {}), ...i.limits }, ...(us ? { ceiling: { ...agreed, ...i.limits } } : {}) } }, { into: 'settings' });
    }
    return here(w);
  },
  differences: false,
});

export const suspendTenant = action('tenant.suspend', {
  description: 'Blocks a customer at once, or opens it again. Nobody can work in it any more, and nothing goes out. The customer can still take its data away.',
  touches: () => [],
  async run(w, i) {
    const t = await w.take('tenant', {});
    if (t.status === 'closing') throw broken('this customer is closing, so it stays blocked');
    if ((t.status === 'suspended') === i.isSuspended) throw broken(i.isSuspended ? 'this customer is blocked already' : 'this customer isn\'t blocked');
    await w.set('tenant', {}, { status: i.isSuspended ? 'suspended' : 'active' });
    await w.set('tenant', {}, { settings: { blocked_because: i.isSuspended ? i.why : null } }, { into: 'settings' });
    // Somebody looked at a near hit on a sanctions list and opened the customer, so their reason stands next to it.
    if (!i.isSuspended) for (const c of await w.rows<{ id: string }>(`select id from app.customer_check where result = 'possible match' and decided_by is null`)) await w.set('customer_check', c.id, { decided_by: w.actor.id, note: i.why });
    return here(w);
  },
  differences: (i, saved) => ((saved.status === 'suspended') === i.isSuspended ? [] : ['status']),
});

export const closeTenant = action('tenant.close', {
  description: 'Ends a customer on a chosen day. Everything is deleted 30 days after that day, with a written proof. Until then the customer can export everything, and the end can be taken back.',
  touches: () => [],
  async run(w, i) {
    const t = await w.take('tenant', {}), today = await w.today();
    if (t.status === 'closing') throw broken('this customer is closing already');
    if (i.lastDay < today) throw wrong('lastDay', 'this day is over');
    await w.set('tenant', {}, { status: 'closing' });
    await w.set('tenant', {}, { settings: { closing: { why: i.why, last_day: i.lastDay, delete_on: plus(i.lastDay, 30), was: t.status } } }, { into: 'settings' });
    return here(w);
  },
  differences: (_i, saved) => (saved.status === 'closing' ? [] : ['status']),
});

export const setFlag = action('tenant.set_flag', {
  description: 'Switches a feature on or off for one customer, for example while it is new. It works within seconds and needs no new version of the product.',
  touches: () => [],
  async run(w, i) {
    if (!/^[a-z][a-z0-9_ -]{1,60}$/.test(i.flag)) throw wrong('flag', 'use small letters, numbers and spaces');
    const by = w.by ?? 'product';
    if (await w.look('tenant_flag', { flag: i.flag })) await w.set('tenant_flag', { flag: i.flag }, { is_on: i.isOn, set_by: by, set_at: NOW }); else await w.add('tenant_flag', { flag: i.flag, is_on: i.isOn, set_by: by });
    return here(w);
  },
  differences: false,
});

/** Hosts that may hear from us. Webhooks, web pages for the agent and the log stream go nowhere else. */
export const allowPlace = action('place.allow', {
  description: 'Allows or forbids an outside address, such as hooks.example.com, for webhooks, for web pages that the agent reads and for the log stream. Nothing of the product sends data to a host that is not on this list.',
  touches: () => [],
  async run(w, i) {
    const host = i.host.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/.*$/, '');
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*(:\d{2,5})?$/.test(host)) throw wrong('host', 'name one host, such as hooks.example.com');
    const t = (await w.row<{ list: string[] | null }>(`select settings -> 'allowed_places' as list from app.tenant`))!, have = new Set(t.list ?? []);
    if (i.isAllowed) have.add(host); else have.delete(host);
    if (have.size > 200) throw broken('200 hosts are the most');
    await w.set('tenant', {}, { settings: { allowed_places: [...have].sort() } }, { into: 'settings' });
    return here(w);
  },
  differences: false,
});

export const getUsage = question('usage.get', {
  description: 'Shows what this customer used in the current month: tasks of the agent, emails, storage, calls and seats, each with its limit.',
  touches: () => [],
  async answer(tx) {
    const t = (await tx.query<{ seats: number; plan: string; limits: Record<string, number | null> | null; people: number }>(`select seats, plan, settings -> 'limits' as limits, (select count(*)::int from app.app_user where status = 'active') as people from app.tenant`)).rows[0]!;
    const used = new Map((await tx.query<{ meter: Meter; n: string }>(
      `select meter, (case when meter = 'storage' then (array_agg(amount order by day desc))[1] else sum(amount) end)::text as n from app.usage_day where day >= date_trunc('month', current_date)::date and meter <> 'seats' group by meter`)).rows.map((r) => [r.meter, Number(r.n)]));
    const plan = PLANS[t.plan], limitOf = (m: Meter): number | undefined => (m === 'seats' ? t.seats : t.limits?.[m] ?? undefined);
    return { meters: (Object.keys(UNITS) as Meter[]).map((m) => {
      const limit = limitOf(m) ?? (m === 'agent tasks' && plan ? plan.tasksForSeat * t.seats : undefined);
      return { meter: m, used: m === 'seats' ? t.people : used.get(m) ?? 0, ...(limit === undefined ? {} : { limit }), unit: UNITS[m] };
    }) };
  },
});

export const prepareBill = action('bill.prepare', {
  description: 'Works out a bill for a period from the plan, the seats and the tasks of the agent. It is only a draft: nothing goes out before somebody sends it.',
  touches: () => [],
  async run(w, i) {
    if (i.period.to < i.period.from) throw wrong('period.to', 'the end lies before the start');
    const twice = await w.row<{ number: string }>(`select number from app.bill where status <> 'cancelled' and daterange(from_day, to_day, '[]') && daterange($1::date, $2::date, '[]')`, [i.period.from, i.period.to]);
    if (twice) throw broken(`bill ${twice.number} already covers some of these days`);
    const t = (await w.look('tenant', {}))!, plan = PLANS[t.plan];
    if (!plan) throw broken(`there is no price for the plan ${t.plan}`);
    const last = (t.settings.closing as { last_day?: string } | undefined)?.last_day, to = last && last < i.period.to ? last : i.period.to;
    if (to < i.period.from) throw broken('this customer ended before this period');
    const days = (new Date(to).getTime() - new Date(i.period.from).getTime()) / 86_400_000 + 1, months = wholeMonths(i.period.from, to) ?? days / MONTH_DAYS;
    const tasks = Number((await w.row<{ n: string }>(`select coalesce(sum(amount), 0)::text as n from app.usage_day where meter = 'agent tasks' and day between $1 and $2`, [i.period.from, to]))!.n);
    const included = Math.round(plan.tasksForSeat * t.seats * months), extra = Math.max(0, tasks - included), lines: { what: string; quantity: number; price: number }[] = [];
    if (plan.once && !(await w.row(`select 1 from app.bill where status <> 'cancelled'`))) lines.push({ what: plan.words, quantity: 1, price: plan.once });
    if (plan.seat) lines.push({ what: `Seats: ${t.seats} for ${round(months, 4)} months, each with ${plan.tasksForSeat} tasks of the agent a month`, quantity: round(t.seats * months, 4), price: plan.seat });
    if (plan.extraTask && extra) lines.push({ what: `Tasks of the agent above the ${included} that are included`, quantity: extra, price: plan.extraTask });
    const nets = lines.map((l) => round(l.quantity * l.price, 2)), year = to.slice(0, 4);
    const n = (await w.row<{ n: number }>(`select count(*)::int + 1 as n from app.bill where number like $1`, [`${year}-%`]))!.n, tenant = (await here(w)).id;
    const billId = await w.add('bill', { number: `${year}-${tenant.slice(-6).toUpperCase()}-${String(n).padStart(4, '0')}`, from_day: i.period.from, to_day: to, currency: 'USD', net: round(nets.reduce((a, b) => a + b, 0), 2) });
    for (const [k, l] of lines.entries()) await w.add('bill_line', { bill_id: billId, n: k + 1, what: l.what, quantity: l.quantity, unit_price: l.price, net: nets[k]! });
    return { type: 'bill', id: billId };
  },
  differences: false,
});
const round = (n: number, digits: number) => Math.round((n + Number.EPSILON) * 10 ** digits) / 10 ** digits;
/** A period from the first to the last day of a month counts as whole months, however long they are. */
function wholeMonths(from: string, to: string): number | undefined {
  const next = plus(to, 1), [fy, fm, fd] = from.split('-').map(Number) as [number, number, number], [ny, nm, nd] = next.split('-').map(Number) as [number, number, number];
  return fd === nd ? (ny - fy) * 12 + nm - fm : undefined;
}

/** Hands bills to the outside product that collects the money and takes care of tax. */
export interface Billing { send(bill: { id: string; number: string; from: string; to: string; currency: string; net: string; customer: string; lines: { what: string; quantity: string; unitPrice: string; net: string }[] }, retryKey: string): Promise<{ id: string }> }
declare module '../core/action.ts' { interface Ports { billing: Billing } }
export const sendBill = action('bill.send', {
  description: 'Sends a finished draft of a bill to the customer. It can\'t be called back. A wrong bill needs a correction with a new number.',
  touches: () => [],
  async run(w, i) {
    const b = await w.take('bill', i.billId);
    if (b.status !== 'draft') throw broken(`this bill is ${b.status}, and only a draft can go out`);
    if (Number(b.net) <= 0) throw broken('this bill is empty, so there is nothing to send');
    const port = w.around.ports?.billing;
    if (!port) throw new Refused('no product for bills is connected', 'outside_down');
    let outside = 'new';
    if (!w.trying) {
      const lines = await w.rows<{ what: string; quantity: string; unit_price: string; net: string }>('select what, quantity, unit_price, net from app.bill_line where bill_id = $1 order by n', [i.billId]), t = (await w.look('tenant', {}))!;
      outside = (await port.send({ id: b.id, number: b.number, from: b.from_day, to: b.to_day, currency: b.currency, net: b.net, customer: String(t.settings.name ?? ''), lines: lines.map((l) => ({ what: l.what, quantity: l.quantity, unitPrice: l.unit_price, net: l.net })) }, `bill-${b.id}`)).id;
    }
    await w.set('bill', i.billId, { status: 'sent', outside_id: outside, sent_at: NOW });
    return { type: 'bill', id: i.billId };
  },
  differences: (_i, saved) => (saved.status === 'sent' ? [] : ['status']),
});

