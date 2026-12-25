// The standard kinds of record with their fields. Forms, lists, imports, the sync and the agent all read this, so a field has one name everywhere.
// Each customer gets a copy of it in app.object_type and app.field_def, where an admin adds fields and changes labels.
import type { Actor, Ref, Tx } from './action.ts';
import { isCustom, tableOf } from './names.ts';
import { tables, type TableName } from './tables.ts';
import { tidy } from './work.ts';

export type FieldKind = 'text' | 'long text' | 'number' | 'money' | 'date' | 'time' | 'yes or no' | 'choice' | 'choices' | 'link' | 'email' | 'phone' | 'web address' | 'formula' | 'roll-up';
export interface Field {
  name: string; label: string; kind: FieldKind;
  /** The columns that hold it. A sum of money needs two: the amount and the currency. */
  columns?: readonly string[];
  /** The kind of record that a link points at. */
  to?: string;
  choices?: readonly string[];
  needed?: true; personal?: true;
  /** The product writes it itself, so nobody changes it by hand. */
  fixed?: true;
}
export interface Kind { label: string; many: string; /** The column that people know the record by. */ title: string; fields: readonly Field[] }
const f = (name: string, label: string, kind: FieldKind, more: Partial<Field> = {}): Field => ({ name, label, kind, ...more });
const owner = f('owner_id', 'Owner', 'link', { to: 'app_user' });

export const KINDS: Readonly<Record<string, Kind>> = {
  account: { label: 'Company', many: 'Companies', title: 'name', fields: [f('name', 'Name', 'text', { needed: true }), f('domain', 'Web domain', 'text'), f('country', 'Country', 'text'), f('parent_id', 'Belongs to', 'link', { to: 'account' }), owner] },
  contact: { label: 'Person', many: 'People', title: 'name', fields: [f('name', 'Name', 'text', { needed: true, personal: true }), f('email', 'Email', 'email', { personal: true }), f('phone', 'Phone', 'phone', { personal: true }), f('country', 'Country', 'text'), owner] },
  lead: { label: 'Lead', many: 'Leads', title: 'name', fields: [f('name', 'Name', 'text', { needed: true, personal: true }), f('email', 'Email', 'email', { personal: true }), f('phone', 'Phone', 'phone', { personal: true }), f('country', 'Country', 'text'), f('company', 'Company', 'text'), f('source', 'Source', 'text'), f('status', 'Status', 'choice', { choices: ['new', 'working', 'qualified', 'converted', 'not a fit'] }), owner] },
  deal: { label: 'Deal', many: 'Deals', title: 'name', fields: [f('name', 'Name', 'text', { needed: true }), f('account_id', 'Company', 'link', { to: 'account', needed: true }), f('stage_id', 'Stage', 'link', { to: 'stage', needed: true, fixed: true }), f('amount', 'Amount', 'money', { columns: ['amount', 'currency'] }), f('close_date', 'Expected close', 'date'), f('closed_on', 'Closed on', 'date', { fixed: true }), f('next_step', 'Next step', 'text'), f('forecast', 'Forecast', 'choice', { choices: ['commit', 'best case', 'pipeline', 'left out'] }), owner] },
  support_case: { label: 'Case', many: 'Cases', title: 'subject', fields: [f('number', 'Number', 'number', { fixed: true }), f('subject', 'Subject', 'text', { needed: true }), f('status', 'Status', 'choice', { choices: ['new', 'open', 'waiting', 'solved', 'closed'], fixed: true }), f('priority', 'Priority', 'choice', { choices: ['low', 'normal', 'high', 'urgent'] }), f('channel', 'Came in by', 'choice', { choices: ['email', 'web', 'chat', 'whatsapp', 'phone', 'api', 'portal'], fixed: true }), f('account_id', 'Company', 'link', { to: 'account' }), f('contact_id', 'Person', 'link', { to: 'contact' }), f('contract_id', 'Contract', 'link', { to: 'contract' }), f('queue_id', 'Queue', 'link', { to: 'queue' }), f('opened_at', 'Opened', 'time', { fixed: true }), f('first_answer_at', 'First answer', 'time', { fixed: true }), f('solved_at', 'Solved', 'time', { fixed: true }), f('closed_at', 'Closed', 'time', { fixed: true }), f('escalated_at', 'Moved up', 'time', { fixed: true }), f('from_name', 'Written by', 'text', { fixed: true, personal: true }), f('from_address', 'Written from', 'text', { fixed: true, personal: true }), f('follows_id', 'Follows case', 'link', { to: 'support_case', fixed: true }), f('merged_into_id', 'Is part of case', 'link', { to: 'support_case', fixed: true }), owner] },
  quote: { label: 'Quote', many: 'Quotes', title: 'number', fields: [f('number', 'Number', 'text', { fixed: true }), f('deal_id', 'Deal', 'link', { to: 'deal', fixed: true }), f('account_id', 'Company', 'link', { to: 'account', fixed: true }), f('status', 'Status', 'choice', { choices: ['draft', 'in approval', 'approved', 'sent', 'signed', 'withdrawn', 'ended'], fixed: true }), f('version_no', 'Version', 'number', { fixed: true }), f('net_total', 'Total', 'money', { columns: ['net_total', 'currency'], fixed: true }), f('discount', 'Highest discount', 'number', { fixed: true }), f('margin', 'Margin', 'number', { fixed: true }), f('months', 'Months', 'number', { fixed: true }), f('starts_on', 'Starts', 'date', { fixed: true }), f('valid_until', 'Valid until', 'date'), f('contract_id', 'Changes contract', 'link', { to: 'contract', fixed: true }), f('prices_changed', 'Prices have changed', 'yes or no', { fixed: true }), f('why', 'Why it ended or came back', 'text', { fixed: true })] },
  contract: { label: 'Contract', many: 'Contracts', title: 'number', fields: [f('number', 'Number', 'text', { fixed: true }), f('account_id', 'Company', 'link', { to: 'account', fixed: true }), f('quote_id', 'Quote', 'link', { to: 'quote', fixed: true }), f('status', 'Status', 'choice', { choices: ['draft', 'active', 'ended', 'stopped'], fixed: true }), f('from_day', 'Starts', 'date', { fixed: true }), f('to_day', 'Ends', 'date', { fixed: true }), f('renews', 'Renews', 'choice', { choices: ['by itself', 'by order', 'no'] }), f('notice_days', 'Notice in days', 'number'), f('currency', 'Currency', 'text', { fixed: true }), f('follows_id', 'Follows contract', 'link', { to: 'contract', fixed: true }), f('service_level', 'Service level', 'text', { fixed: true }), f('ended_why', 'Why it ended', 'text', { fixed: true })] },
  product: { label: 'Product', many: 'Products', title: 'name', fields: [f('code', 'Code', 'text', { needed: true }), f('name', 'Name', 'text', { needed: true }), f('kind', 'Kind', 'choice', { choices: ['once', 'recurring', 'usage'] }), f('unit', 'Unit', 'text'), f('description', 'Description', 'long text'), f('is_active', 'For sale', 'yes or no')] },
  campaign: { label: 'Campaign', many: 'Campaigns', title: 'name', fields: [f('name', 'Name', 'text', { needed: true }), f('kind', 'Kind', 'text'), f('status', 'Status', 'choice', { choices: ['plan', 'running', 'ended'] }), f('budget', 'Budget', 'money', { columns: ['budget', 'currency'] }), f('from_day', 'Starts', 'date'), f('to_day', 'Ends', 'date'), f('parent_id', 'Belongs to', 'link', { to: 'campaign' })] },
  activity: { label: 'Entry', many: 'Entries', title: 'subject', fields: [f('kind', 'Kind', 'choice', { choices: ['email', 'call', 'meeting', 'message', 'task', 'note'], fixed: true }), f('subject', 'Subject', 'text'), f('body', 'Text', 'long text', { personal: true }), f('happened_at', 'When', 'time'), f('due_at', 'Due', 'time'), f('done_at', 'Done', 'time', { fixed: true }), f('is_private', 'Private', 'yes or no'), owner] },
};
/** The kinds that can hold fields of the customer's own. */
export const takesFields = (type: string): boolean => isCustom(type) || 'custom' in tables[tableOf(type)].columns;
export const columnsOf = (x: Field): readonly string[] => x.columns ?? [x.name];

/** Never leaves the database, whoever asks. */
const LOCKED = new Set(['tenant_id', 'key_hash', 'secret_hash', 'wrapped', 'wrapped_key', 'secret_name', 'sealed', 'store_key', 'push_key']);
/** One row as everybody sees it: sums of money in one piece, the customer's own fields next to the standard ones, and nothing that is locked. */
export function present(type: string, row: Record<string, unknown>): Record<string, unknown> {
  const table = tableOf(type), t = tables[table], out: Record<string, unknown> = {}, money = (KINDS[type]?.fields ?? []).filter((x) => x.kind === 'money');
  for (const [k, v] of Object.entries(row)) if (!LOCKED.has(k) && t.columns[k] !== 'tsvector' && k !== 'custom' && k !== t.version && k !== 'deleted_at' && !money.some((m) => columnsOf(m).includes(k))) out[k] = t.columns[k] ? tidy(t.columns[k], v) : v;
  for (const m of money) { const [a, c] = columnsOf(m) as [string, string]; if (a in row) out[m.name] = row[a] === null || row[a] === undefined ? null : { amount: tidy(t.columns[a]!, row[a]), currency: row[c] }; }
  Object.assign(out, row.custom ?? {});
  if (t.version) out.version = row[t.version];
  if (row.deleted_at) out.deleted = true;
  return out;
}
/** Reads one record back from the database, the way present() shows it. */
export async function readBack(tx: Tx, ref: Ref): Promise<Record<string, unknown>> {
  const table = tableOf(ref.type), t = tables[table], params: unknown[] = [];
  const parts = ref.id.split('/').map(decodeURIComponent), key = t.key.map((k, i) => `"${k}" = $${params.push(parts[i])}::${t.columns[k]}`).join(' and ') || 'true';
  const row = (await tx.query(`select * from app."${table}" where ${key}`, params)).rows[0];
  return row ? present(ref.type, row) : { id: ref.id, deleted: true };
}
/** What a record is called. Lists of links show this and nothing else. */
export async function titles(tx: Tx, refs: readonly Ref[]): Promise<Map<string, string>> {
  const out = new Map<string, string>(), by = new Map<string, Set<string>>();
  for (const r of refs) by.set(r.type, (by.get(r.type) ?? new Set()).add(r.id));
  for (const [type, ids] of by) {
    const table = tableOf(type), t = tables[table], col = isCustom(type) ? 'name' : KINDS[type]?.title ?? (['name', 'title', 'subject', 'number', 'email'].find((c) => c in t.columns) ?? null);
    if (!col || !t.key.includes('id')) continue;
    for (const row of (await tx.query<{ id: string; name: string | null }>(`select id, "${col}"::text as name from app."${table as TableName}" where id = any ($1::uuid[])`, [[...ids]])).rows) out.set(`${type} ${row.id}`, row.name ?? '');
  }
  return out;
}
export const named = async (tx: Tx, refs: readonly Ref[]): Promise<Ref[]> => { const t = await titles(tx, refs); return refs.map((r) => { const name = t.get(`${r.type} ${r.id}`); return { type: r.type, id: r.id, ...(name ? { name } : {}) }; }); };
/** Who did something, with a name that people know. */
export async function whoIs(tx: Tx, who: readonly { kind: string; id: string | null }[]): Promise<Map<string, Ref>> {
  const ids = [...new Set(who.flatMap((w) => w.id ?? []))], out = new Map<string, Ref>();
  for (const r of (await tx.query<{ type: string; id: string; name: string }>(`select 'app_user' as type, id, name from app.app_user where id = any ($1::uuid[]) union all select 'agent', id, name from app.agent where id = any ($1::uuid[]) union all select 'api_client', id, name from app.api_client where id = any ($1::uuid[]) union all select 'automation', id, name from app.automation where id = any ($1::uuid[])`, [ids])).rows) out.set(r.id, r);
  for (const w of who) if (w.id && !out.has(w.id)) out.set(w.id, { type: w.kind === 'person' ? 'app_user' : w.kind === 'agent' ? 'agent' : 'system', id: w.id, name: w.kind === 'system' ? 'The product' : 'Somebody who left' });
  return out;
}
export const actorRef = (a: Actor): Ref => ({ type: a.kind === 'person' ? 'app_user' : a.kind, id: a.id });
