// Sums in the main currency of the customer. An open deal counts at the newest rate. A closed one keeps the rate of the day it closed.
import type { Tx } from '../core/action.ts';

export const mainCurrency = async (tx: Tx): Promise<string> => (await tx.query<{ c: string }>('select reporting_currency::text as c from app.tenant')).rows[0]!.c;
/** The rate of one day, or of the last day before it that has one. */
export async function rateOn(tx: Tx, from: string, to: string, day: string): Promise<string | null> {
  if (from === to) return '1';
  return (await tx.query<{ r: string }>('select rate::text as r from app.fx_rate where from_currency = $1 and to_currency = $2 and day <= $3::date order by day desc limit 1', [from, to, day])).rows[0]?.r ?? null;
}
/** The same inside a query, for the row d and the parameters that hold the main currency and the day. */
export const rateSql = (d: string, currency: string, day: string): string => `(case when ${d}.currency = ${currency} then 1 else (select f.rate from app.fx_rate f where f.from_currency = ${d}.currency and f.to_currency = ${currency} and f.day <= ${day}::date order by f.day desc limit 1) end)`;
