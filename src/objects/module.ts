// The module that every kind of record shares: its actions, and the work that follows a change.
import { system, tell, type Change, type Ref, type Tx } from '../core/action.ts';
import { changesOf } from '../core/events.ts';
import { drop, queue } from '../core/jobs.ts';
import { KINDS } from '../core/kinds.ts';
import { isCustom, tableOf } from '../core/names.ts';
import type { Event, Job, Module, Part, Runtime } from '../core/runtime.ts';
import { tables } from '../core/tables.ts';
import { alive } from '../core/where.ts';
import { attachFile, changeOwner, createCustom, createLink, deleteFile, deleteRecord, deleteView, endLink, explainValue, findRecords, getRecord, historyOf, linkToFile, mergeRecords, restoreRecord, saveView, updateCustom } from './actions.ts';
import { createField, createLayout, createLinkType, createObject, deleteField, deleteObject, deleteRule, saveLabel, saveRule, setLabel, updateField, updateLayout, updateObject } from './actions-setup.ts';
import { fieldsOf, formulaOf } from './fields.ts';
import { scanFile, throwAway } from './files.ts';
import { changeRecord, createRecord, index, linkSql, recalculate, rememberUndo, saved, uniqueForm } from './save.ts';
import { canBeFound, refreshEntries } from './search.ts';
import { setUpObjects } from './setup.ts';

/** The records of one event: its own one, and everything else that the same run changed. */
export async function touched(tx: Tx, e: Event): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>(), put = (r: Ref) => { if (/^[0-9a-f-]{36}$/i.test(r.id)) out.set(r.type, (out.get(r.type) ?? new Set()).add(r.id)); };
  if (e.record) put(e.record);
  for (const c of await changesOf(tx, e.run)) if (c.record.type in KINDS || isCustom(c.record.type) || c.record.type === 'article') put(c.record);
  return out;
}
const MOST_AT_ONCE = 5000;
/** The names of companies stand behind their deals, cases, quotes and contracts. When one changes, their entries change too. */
async function followNames(tx: Tx, ids: readonly string[]): Promise<void> {
  for (const type of ['deal', 'support_case', 'quote', 'contract']) await refreshEntries(tx, type, { sql: `r.account_id = any ($1::uuid[]) and r.id in (select x.id from app."${type}" x where x.account_id = any ($1::uuid[]) limit ${MOST_AT_ONCE})`, params: [ids] });
}
async function searchFollows(tx: Tx, e: Event): Promise<void> {
  const all = await touched(tx, e), changes = await changesOf(tx, e.run), renamed = changes.filter((c) => c.record.type === 'account' && c.field === 'name' && c.from !== null).map((c) => c.record.id);
  for (const [type, ids] of all) if (canBeFound(type) && tables[tableOf(type)].key.includes('id')) await refreshEntries(tx, type, [...ids]);
  if (renamed.length) await followNames(tx, renamed);
  // The owner of a quote or a contract is the owner of its deal or company.
  const moved = (t: string) => changes.filter((c) => c.record.type === t && c.field === 'owner_id' && c.from !== null).map((c) => c.record.id), deals = moved('deal'), accounts = moved('account');
  if (deals.length) await refreshEntries(tx, 'quote', { sql: 'r.deal_id = any ($1::uuid[])', params: [deals] });
  if (accounts.length) await refreshEntries(tx, 'contract', { sql: 'r.account_id = any ($1::uuid[])', params: [accounts] });
}

const CHANGED: Readonly<Record<string, string>> = { account: 'account.changed', contact: 'contact.changed', lead: 'lead.changed', deal: 'deal.changed', support_case: 'case.changed' };
/** Adds up the roll-ups of every record above the ones that changed. A parent whose sum changed can have parents of its own, up to five levels. */
export async function rollUps(tx: Tx, start: ReadonlyMap<string, ReadonlySet<string>>, changes: readonly Change[], run: string): Promise<void> {
  const ups = (await tx.query<{ type: string; of: string; via: string; to: string }>(`select object_type as type, settings ->> 'of' as of, settings ->> 'via' as via, object_type as to from app.field_def where kind = 'roll-up' and deleted_at is null`)).rows;
  if (!ups.length) return;
  let level: ReadonlyMap<string, ReadonlySet<string>> = start, first = true;
  for (let deep = 0; deep < 5 && level.size; deep += 1) {
    const parents = new Map<string, Set<string>>();
    for (const u of ups) {
      const ids = level.get(u.of);
      if (!ids?.size) continue;
      const into = parents.get(u.type) ?? new Set<string>(); parents.set(u.type, into);
      for (const r of (await tx.query<{ up: string | null }>(`select distinct ${linkSql(u.of, u.via)} as up from app."${tableOf(u.of)}" r where r.id = any ($1::uuid[])`, [[...ids]])).rows) if (r.up) into.add(r.up);
      // The parent that it left has to be added up as well.
      if (first) for (const c of changes) if (c.record.type === u.of && (c.field === u.via || c.field === `custom.${u.via}`) && typeof c.from === 'string') into.add(c.from);
    }
    first = false;
    const next = new Map<string, Set<string>>();
    for (const [type, ids] of parents) {
      if (!ids.size) continue;
      const list = [...ids], before = await customOf(tx, type, list);
      await recalculate(tx, type, list, new Date());
      const after = await customOf(tx, type, list), different = list.filter((id) => before.get(id) !== after.get(id));
      if (!different.length) continue;
      next.set(type, new Set(different));
      for (const id of different) await tell(tx, system(), CHANGED[type] ?? 'record.changed', { type, id }, run);
    }
    level = next;
  }
}
const customOf = async (tx: Tx, type: string, ids: string[]) => new Map((await tx.query<{ id: string; custom: string }>(`select id, custom::text as custom from app."${tableOf(type)}" where id = any ($1::uuid[])`, [ids])).rows.map((r) => [r.id, r.custom]));

interface Fill { fieldId: string }
/** Goes through all records of a kind once: works out a formula or a roll-up, fills the index of a field, and finds values that stand twice. */
async function fill(tx: Tx, job: Job): Promise<Part> {
  const { fieldId } = job.input as Fill, at = (job.cursor as { after?: string }).after ?? '00000000-0000-0000-0000-000000000000';
  const f = (await tx.query<{ object_type: string; name: string; can_filter: boolean; is_unique: boolean; gone: boolean }>('select object_type, name, can_filter, is_unique, deleted_at is not null as gone from app.field_def where id = $1', [fieldId])).rows[0];
  if (!f || f.gone) return { finished: true };
  const type = f.object_type, d = (await fieldsOf(tx, type)).get(f.name)!, worked = d.kind === 'formula' || d.kind === 'roll-up';
  if (!f.can_filter && !f.is_unique && !worked) { await tx.query('delete from app.field_value where field_id = $1', [fieldId]); return { finished: true }; }
  const rows = (await tx.query<{ id: string; v: unknown }>(`select r.id, r.custom -> $2 as v from app."${tableOf(type)}" r where r.id > $1 and ${alive(type)} order by r.id limit 1000 for update`, [at, f.name])).rows, problems: { record: string; why: string }[] = [];
  if (!rows.length) {
    if (f.can_filter) await tx.query(`update app.field_def set settings = settings || '{"indexed": true}' where id = $1`, [fieldId]);
    return { finished: true };
  }
  if (worked) await recalculate(tx, type, rows.map((r) => r.id), new Date());
  const values = worked ? new Map((await tx.query<{ id: string; v: unknown }>(`select id, custom -> $2 as v from app."${tableOf(type)}" where id = any ($1::uuid[])`, [rows.map((r) => r.id), f.name])).rows.map((r) => [r.id, r.v])) : new Map(rows.map((r) => [r.id, r.v]));
  for (const [id, v] of values) {
    if (f.can_filter) await index(tx, d, id, v);
    if (f.is_unique && v !== null && v !== undefined) {
      const put = (await tx.query<{ id: string }>('insert into app.unique_value (tenant_id, field_id, value, record_id) values (app.tenant(), $1, $2, $3) on conflict (tenant_id, field_id, value) do nothing returning record_id as id', [fieldId, uniqueForm(v), id]).catch(() => ({ rows: [] }))).rows[0];
      if (!put && !(await tx.query('select 1 from app.unique_value where field_id = $1 and record_id = $2', [fieldId, id])).rows.length) problems.push({ record: id, why: `another record has the value ${uniqueForm(v).slice(0, 100)} as well` });
    }
  }
  return { did: rows.length, cursor: { after: rows.at(-1)!.id }, problems };
}

export const objects: Module = {
  id: 'objects',
  setUp: setUpObjects,
  guards: [{ name: 'objects: an undo stands in the history', module: 'objects', on: ['run.undo'], check: rememberUndo }],
  actions: [saveView, attachFile, changeOwner, deleteRecord, restoreRecord, mergeRecords, createObject, updateObject, deleteObject, createField, updateField, deleteField, createLayout, updateLayout, createLinkType, createLink, endLink, saveLabel, setLabel, saveRule, deleteRule, createCustom, updateCustom, deleteView, deleteFile],
  questions: [findRecords, getRecord, explainValue, historyOf, linkToFile],
  listeners: [
    { name: 'objects: keep the search up to date', module: 'objects', on: ['account.*', 'contact.*', 'lead.*', 'deal.*', 'case.*', 'quote.*', 'contract.*', 'activity.*', 'task.*', 'record.*', 'catalog.changed', 'campaign.*', 'article.published', 'run.undone'], within: 5, run: searchFollows },
    { name: 'objects: add up roll-ups', module: 'objects', on: ['account.*', 'contact.*', 'lead.*', 'deal.*', 'case.*', 'quote.*', 'contract.*', 'activity.*', 'task.*', 'record.*', 'run.undone'], within: 5, async run(tx, e) { if (e.by !== 'system' || e.record === undefined || (await changesOf(tx, e.run)).length) await rollUps(tx, await touched(tx, e), await changesOf(tx, e.run), e.run); } },
    { name: 'objects: add up money at the new rates', module: 'objects', on: ['fx_rate.loaded'], within: 3600, async run(tx, e) {
      for (const f of (await tx.query<{ id: string }>(`select f.id from app.field_def f where f.kind = 'roll-up' and f.deleted_at is null and f.settings ->> 'how' <> 'count' and exists (select 1 from app.field_def x where x.object_type = f.settings ->> 'of' and x.name = f.settings ->> 'field' and x.kind = 'money')
          and not exists (select 1 from app.job j where j.kind = 'field.fill' and j.record_id = f.id and j.state = 'waiting')`)).rows) await queue(tx, 'field.fill', { fieldId: f.id }, { record: { type: 'field_def', id: f.id }, run: e.run });
    } },
    { name: 'objects: look at new files', module: 'objects', on: ['file.attached'], within: 60, async run(tx, e) { if (e.record) await queue(tx, 'file.scan', { fileId: e.record.id }, { record: e.record, run: e.run }); } },
    { name: 'objects: fill the index of a field', module: 'objects', on: ['field.changed', 'object.changed'], within: 60, async run(tx, e) {
      if (e.record?.type !== 'field_def') return;
      const f = (await tx.query<{ kind: string; can_filter: boolean; is_unique: boolean; indexed: boolean; has: boolean }>(`select kind, can_filter, is_unique, coalesce((settings ->> 'indexed')::boolean, false) as indexed, exists (select 1 from app.field_value v where v.field_id = f.id) as has from app.field_def f where id = $1 and deleted_at is null and not coalesce((settings ->> 'standard')::boolean, false)`, [e.record.id])).rows[0];
      if (!f) return;
      const worked = f.kind === 'formula' || f.kind === 'roll-up';
      if (worked || f.is_unique || (f.can_filter && !f.indexed) || (!f.can_filter && f.has)) { await drop(tx, 'field.fill', e.record); await queue(tx, 'field.fill', { fieldId: e.record.id }, { record: e.record, run: e.run }); }
    } },
    { name: 'objects: forget a person', module: 'objects', on: ['person.forgotten'], within: 60, async run(tx, e) {
      if (!e.record) return;
      for (const type of ['contact', 'lead']) await tx.query('delete from app.search_entry where record_type = $1 and record_id = $2', [type, e.record.id]);
      await tx.query(`update app.file f set deleted_at = now() - interval '31 days' where f.id in (select l.file_id from app.file_link l where l.record_type in ('contact', 'lead') and l.record_id = $1) and not exists (select 1 from app.file_link o where o.file_id = f.id and o.record_id <> $1)`, [e.record.id]);
      const all = await touched(tx, e);
      for (const [type, ids] of all) if (canBeFound(type)) await refreshEntries(tx, type, [...ids]);
      await queue(tx, 'files.throw_away', {});
    } },
    { name: 'objects: delete the files of a customer who left', module: 'objects', on: ['tenant.closing', 'run.undone', 'tenant.changed'], within: 60, async run(tx, e) {
      const t = (await tx.query<{ status: string }>('select status from app.tenant')).rows[0];
      await drop(tx, 'files.delete_all');
      if (t?.status !== 'closing' || !e.record) return;
      const at = (await tx.query<{ at: string }>(`select next_at as at from app.job where kind = 'tenant.delete' and state = 'waiting' order by next_at desc limit 1`)).rows[0]?.at;
      await queue(tx, 'files.delete_all', {}, { at: at ?? new Date(Date.now() + 30 * 86_400_000), run: e.run });
    } },
  ],
  jobs: [
    { kind: 'field.fill', module: 'objects', part: fill },
    { kind: 'file.scan', module: 'objects', async outside(job, rt, tenantId) { const { fileId } = job.input as { fileId: string }; return { finished: true, did: 1, result: { scan: await scanFile(rt, tenantId, fileId) } }; } },
    { kind: 'files.throw_away', module: 'objects', async outside(_job, rt, tenantId) { const n = await throwAway(rt, tenantId); return n ? { did: n } : { finished: true }; } },
    { kind: 'files.delete_all', module: 'objects', async outside(_job, rt, tenantId) {
      const closing = await rt.for(tenantId, async (tx) => (await tx.query('select 1 from app.tenant where status = $1', ['closing'])).rows.length);
      if (!closing || !rt.ports.files) return { finished: true };
      await rt.for(tenantId, (tx) => tx.query(`update app.file set deleted_at = now() - interval '31 days' where deleted_at is null or deleted_at > now() - interval '30 days'`));
      const n = await throwAway(rt, tenantId);
      return n ? { did: n } : { finished: true };
    } },
    { kind: 'search.rebuild', module: 'objects', async part(tx, job) {
      const { type } = job.input as { type: string }, after = (job.cursor as { after?: string }).after ?? '00000000-0000-0000-0000-000000000000';
      const ids = (await tx.query<{ id: string }>(`select r.id from app."${tableOf(type)}" r where r.id > $1 and ${alive(type)} order by r.id limit 5000`, [after])).rows.map((r) => r.id);
      if (!ids.length) return { finished: true };
      await refreshEntries(tx, type, ids);
      return { did: ids.length, cursor: { after: ids.at(-1) } };
    } },
  ],
  duties: [
    { name: 'objects: formulas that count days', module: 'objects', every: 86_400, async run(tx) {
      for (const f of (await tx.query<{ id: string; type: string; formula: string }>(`select id, object_type as type, settings ->> 'formula' as formula from app.field_def where kind = 'formula' and deleted_at is null`)).rows) {
        const d = (await fieldsOf(tx, f.type)).values();
        for (const x of d) if (x.id === f.id && formulaOf(x).daily) await queue(tx, 'field.fill', { fieldId: f.id }, { record: { type: 'field_def', id: f.id } });
      }
    } },
    { name: 'objects: throw old files away', module: 'objects', every: 86_400, outside: async (rt: Runtime, tenantId: string) => { while (await throwAway(rt, tenantId) >= 200) { /* the next 200 */ } } },
  ],
};
export { changeRecord, createRecord, saved };
