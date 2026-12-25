import { Refused, system, type Tx } from '../core/action.ts';
import { byItself } from '../core/itself.ts';
import { queue } from '../core/jobs.ts';
import type { Module } from '../core/runtime.ts';
import { allowPlace, closeTenant, createTenant, getUsage, prepareBill, sendBill, setFlag, updateTenant, setPlan, suspendTenant } from './actions.ts';
import { areFresh, checkName } from './sanctions.ts';

/** Adds to what a customer used today. Every module that costs something calls this. */
export const use = (tx: Tx, meter: 'agent tasks' | 'model cost' | 'emails' | 'api calls', amount: number): Promise<unknown> =>
  tx.query('insert into app.usage_day as u (tenant_id, day, meter, amount) values (app.tenant(), current_date, $1, $2) on conflict (tenant_id, day, meter) do update set amount = u.amount + excluded.amount', [meter, String(amount)]);
export const setMeter = (tx: Tx, meter: 'storage' | 'seats', amount: number): Promise<unknown> =>
  tx.query('insert into app.usage_day as u (tenant_id, day, meter, amount) values (app.tenant(), current_date, $1, $2) on conflict (tenant_id, day, meter) do update set amount = excluded.amount', [meter, String(amount)]);
/** Has this customer used up what it may use this month? */
export async function isUsedUp(tx: Tx, meter: 'agent tasks' | 'emails' | 'api calls' | 'storage', more = 1): Promise<boolean> {
  const r = (await tx.query<{ most: string | null; used: string }>(
    `select settings -> 'limits' ->> $1 as most, (select coalesce(case when $1 = 'storage' then (array_agg(amount order by day desc))[1] else sum(amount) end, 0)::text from app.usage_day where meter = $1 and day >= date_trunc('month', current_date)::date) as used from app.tenant`, [meter])).rows[0];
  return Boolean(r && r.most !== null && Number(r.used) + more > Number(r.most));
}
const countSeats = async (tx: Tx) => setMeter(tx, 'seats', (await tx.query<{ n: number }>(`select count(*)::int as n from app.app_user where status = 'active'`)).rows[0]!.n);

export const tenants: Module = {
  id: 'tenants',
  actions: [createTenant, updateTenant, setPlan, suspendTenant, closeTenant, setFlag, prepareBill, sendBill, allowPlace],
  questions: [getUsage],
  guards: [{ name: 'tenants: the emails of this month', module: 'tenants', on: ['email.leaves'], async check(w, refs) {
    if (await isUsedUp(w.tx, 'emails', refs.length)) throw new Refused('the emails of this month are used up', 'limit_reached', { why: 'emails of this month' });
    await use(w.tx, 'emails', refs.length);
  } }],
  listeners: [
    { name: 'tenants: count seats', module: 'tenants', on: ['user.changed', 'user.deactivated'], within: 60, run: countSeats },
    { name: 'tenants: book the end', module: 'tenants', on: ['tenant.closing'], within: 60, async run(tx, e) {
      const c = (await tx.query<{ status: string; on: string | null }>(`select status, settings -> 'closing' ->> 'delete_on' as "on" from app.tenant`)).rows[0];
      if (c?.status !== 'closing' || !c.on) return;                          // somebody took the end back in the meantime
      await queue(tx, 'tenant.delete', { day: c.on }, { at: `${c.on}T03:00:00Z`, run: e.run });
      // The last bill covers the days up to the end. After that no bill can be made, because bill.prepare stops at the last day.
      await tx.query(`update app.bill set status = 'cancelled' where status = 'draft' and from_day > (select (settings -> 'closing' ->> 'last_day')::date from app.tenant)`);
    } },
  ],
  duties: [
    { name: 'check the sanctions lists', module: 'tenants', every: 86_400, async outside(rt, tenantId) {
      const lists = await rt.ports.sanctions?.lists() ?? [];
      if (!areFresh(lists, new Date())) throw new Error('the sanctions lists are missing or older than a week');
      const t = await rt.for(tenantId, async (tx) => (await tx.query<{ name: string | null; status: string; today: string; cleared: string[] }>(
        `select settings ->> 'name' as name, status, current_date::text as today, (select coalesce(array_agg(c.list), '{}') from app.customer_check c where c.result = 'possible match' and c.decided_by is not null) as cleared from app.tenant`)).rows[0]);
      if (!t?.name || t.status !== 'active') return;
      // Somebody already looked at a near hit on this list and found that it is another company.
      const bad = checkName(t.name, lists).filter((f) => f.result === 'blocked' || (f.result === 'possible match' && !t.cleared.includes(f.list)));
      if (!bad.length) return;
      await rt.for(tenantId, async (tx) => { for (const f of bad) await tx.query('insert into app.customer_check (tenant_id, list, list_day, result, note) values (app.tenant(), $1, $2, $3, $4)', [f.list, f.day, f.result, f.note ?? null]); });
      await rt.act('tenant.suspend', { tenantId, actor: system(), input: { isSuspended: true, why: `the name looks like one on a sanctions list: ${bad.map((b) => b.list).join(', ')}` }, retryKey: `sanctions-${tenantId}-${t.today}` });
    } },
    { name: 'count seats', module: 'tenants', every: 86_400, run: countSeats },
    // An update may bring a new module. Customers who are here already get what a new customer would start with.
    { name: 'tenants: set up what is new', module: 'tenants', every: 3600, async run(tx, rt) {
      const t = (await tx.query<{ settings: { name?: string; country?: string; set_up?: string[] }; currency: string; status: string }>('select settings, reporting_currency as currency, status from app.tenant for update')).rows[0], had = t?.settings.set_up, parts = had ? rt.around.parts.filter((p) => !had.includes(p)) : [];
      if (!t || !had || !parts.length || !['active', 'suspended'].includes(t.status)) return;
      const admin = (await tx.query<{ id: string }>(`select u.id from app.app_user u join app.user_role ur on ur.user_id = u.id join app.role r on r.id = ur.role_id where u.status = 'active' and '*' = any (r.actions) order by u.id limit 1`)).rows[0];
      if (!admin) return;
      await byItself(tx, rt, 'duty', async (w) => { await rt.around.setUp(w, { adminId: admin.id, name: t.settings.name ?? '', currency: t.currency, country: t.settings.country ?? null }, parts); await w.set('tenant', {}, { settings: { ...t.settings, set_up: [...had, ...parts] } }, { quiet: true }); });
    } },
  ],
};
