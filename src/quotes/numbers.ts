// Numbers of quotes and contracts, such as Q-2027-0042. The admin sets how they look, and they count up without a double.
import type { Work } from '../core/work.ts';

export async function nextNumber(w: Work, type: 'quote' | 'contract'): Promise<string> {
  const format = (await w.row<{ f: string | null }>('select number_format as f from app.object_type where name = $1', [type]))?.f ?? (type === 'quote' ? 'Q-{year}-{0000}' : 'C-{year}-{0000}'), today = await w.today();
  const period = format.replaceAll('{year}', today.slice(0, 4)).replaceAll('{month}', today.slice(5, 7)), zeros = /\{(0+)\}/.exec(period)?.[1] ?? '0000';
  const n = (await w.row<{ n: string }>(`insert into app.number_counter as c (tenant_id, object_type, period, last) values (app.tenant(), $1, $2, 1) on conflict (tenant_id, object_type, period) do update set last = c.last + 1 returning last::text as n`, [type, period]))!.n;
  return period.replace(`{${zeros}}`, n.padStart(zeros.length, '0'));
}
