// Companies, people, leads and what happened with them: the everyday work of everybody in sales and service.
import { z } from 'zod';
import { broken, NOBODY, notFound, Refused, wrong, type Touched } from '../core/action.ts';
import { action, question, type In } from '../core/define.ts';
import type { ChangeName } from '../core/plan.ts';
import { startJob } from '../core/jobs.ts';
import { nameOf } from '../core/names.ts';
import { titles, present } from '../core/kinds.ts';
import { NOW } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { reachOf, viewerFor } from '../access/reach.ts';
import { defOf, domainOf, fieldsOf } from '../objects/fields.ts';
import { kindOf, scope } from '../objects/find.ts';
import { changeRecord, createRecord, forgotten } from '../objects/save.ts';
import { ruleFor, soundRule, twinsOf } from './duplicates.ts';
import { startUndo, matchFor, planFor, readFile, tryRows, type Read } from './imports.ts';
import { cantExport } from './exports.ts';

const Compare = z.object({ field: z.string().meta({ is: 'field' }), how: z.enum(['same', 'similar']), points: z.number().gt(0).max(1) });
const own = <N extends ChangeName>(i: In<N>) => { const { custom, ...rest } = i as Record<string, unknown> & { custom?: Record<string, unknown> }; return { ...custom, ...rest }; };
const pick = (o: Record<string, unknown>, ...names: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !names.includes(k)));

export const createAccount = action('account.create', {
  description: 'Adds a company. Look for it first with record.find, by its name and its web domain, so that it doesn\'t stand there twice. The company belongs to the person who adds it, unless ownerId names somebody else.',
  async run(w, i) { return { type: 'account', id: await createRecord(w, 'account', own<'account.create'>(i)) }; },
  differences: forgotten,
});
export const updateAccount = action('account.update', {
  description: 'Changes fields of a company, such as its name, domain, country or one of the customer\'s own fields. It needs the version that you read, so that nobody overwrites the change of somebody else. The owner changes with record.change_owner.',
  async run(w, i) { await changeRecord(w, 'account', i.accountId, i.change, { version: i.version }); return { type: 'account', id: i.accountId }; },
  differences: forgotten,
});

/** Puts a person at companies. Without a second list nothing is taken away. */
async function atCompanies(w: Work, contactId: string, want: readonly string[], exactly: boolean): Promise<void> {
  const have = (await w.rows<{ id: string }>('select account_id as id from app.account_contact where contact_id = $1', [contactId])).map((r) => r.id);
  for (const id of new Set(want)) if (!have.includes(id)) await w.add('account_contact', { account_id: id, contact_id: contactId });
  if (exactly) for (const id of have) if (!want.includes(id)) await w.remove('account_contact', { account_id: id, contact_id: contactId });
}
export const createContact = action('contact.create', {
  description: 'Adds a person with an email address and a phone number, and puts them at one or more companies. Look for the email address first, so that nobody stands there twice. A phone number needs its country code or the country of the person.',
  async run(w, i) {
    const id = await createRecord(w, 'contact', pick(own<'contact.create'>(i), 'accountIds'));
    await atCompanies(w, id, i.accountIds ?? [], false);
    return { type: 'contact', id };
  },
  differences: (i, s) => forgotten(pick(i as Record<string, unknown>, 'accountIds'), s),
});
export const updateContact = action('contact.update', {
  description: 'Changes fields of a person. It needs the version that you read. accountIds in the change is the full list of companies where the person works.',
  touches: (i) => [{ type: 'contact', id: i.contactId, need: 'write' }, ...companies(i.change).map((id): Touched => ({ type: 'account', id, need: 'read' }))],
  async run(w, i) {
    const rest = pick(i.change, 'accountIds', 'account_ids'), all = i.change.accountIds ?? i.change.account_ids;
    if (Object.keys(rest).length || all === undefined) await changeRecord(w, 'contact', i.contactId, rest, { version: i.version });
    else await w.touch('contact', i.contactId, i.version);
    if (all !== undefined) await atCompanies(w, i.contactId, companies(i.change), true);
    return { type: 'contact', id: i.contactId };
  },
  differences: (i, s) => forgotten({ ...i, change: pick(i.change, 'accountIds', 'account_ids') }, s),
});
const companies = (change: Record<string, unknown>): string[] => { const all = change.accountIds ?? change.account_ids; if (all === undefined || all === null) return []; if (!Array.isArray(all) || all.some((x) => !/^[0-9a-f-]{36}$/i.test(String(x)))) throw wrong('accountIds', 'needs a list of companies'); return all.map(String); };

export const createLead = action('lead.create', {
  description: 'Adds a lead: somebody who may want to buy and isn\'t a customer yet. It is scored and given to the right salesperson within a minute, unless ownerId names one. When no routing rule fits, it stays with the person who added it.',
  async run(w, i) {
    const ref = { type: 'lead', id: await createRecord(w, 'lead', own<'lead.create'>(i)) };
    w.tell(ref); if (!i.ownerId) w.tell(ref, 'lead.needs_owner');
    return ref;
  },
  differences: forgotten,
});
export const updateLead = action('lead.update', {
  description: 'Changes fields of a lead, such as its status, company or source. It needs the version that you read. A lead that turned into a customer can\'t be changed any more: change the company, the person or the deal instead.',
  async run(w, i) {
    const lead = await w.take('lead', i.leadId);
    if (lead.status === 'converted') throw broken('this lead turned into a customer, so it can\'t be changed any more');
    if (String(i.change.status ?? '').toLowerCase() === 'converted') throw wrong('status', 'use lead.convert, so that the company, the person and the deal are added');
    await changeRecord(w, 'lead', i.leadId, i.change, { version: i.version });
    return { type: 'lead', id: i.leadId };
  },
  differences: forgotten,
});
/** Domains where everybody can have an address, so they say nothing about a company. */
const FREE_MAIL = new Set('gmail.com,googlemail.com,outlook.com,hotmail.com,live.com,yahoo.com,icloud.com,me.com,aol.com,gmx.de,gmx.net,web.de,t-online.de,proton.me,protonmail.com,mail.com,yandex.com,qq.com,163.com'.split(','));
export const convertLead = action('lead.convert', {
  description: 'Turns a lead into a person at a company, and into a deal if makeDeal is true. Emails, calls, notes and files of the lead move with it. Give accountId when the company is there already. A person with the same email address is used again and not added twice.',
  async run(w, i) {
    const lead = await w.take('lead', i.leadId);
    if (lead.status === 'converted') throw broken('this lead turned into a customer already');
    const owner = lead.owner_id ?? w.by, name = (lead.company ?? '').trim() || lead.name, domain = lead.email ? domainOf(lead.email.split('@')[1]!) : null;
    const accountId = i.accountId ?? await createRecord(w, 'account', { name, ...(domain && !FREE_MAIL.has(domain) ? { domain } : {}), ...(lead.country ? { country: lead.country } : {}), ...(owner ? { owner_id: owner } : {}) });
    if (!i.accountId) w.tell({ type: 'account', id: accountId }, 'account.created');
    // The same person may be there already. Nobody learns about a person that they can't see: then a new one is added, and the duplicates show the pair to somebody who may.
    const known = lead.email ? (await w.rows<{ id: string }>('select id from app.contact where email = $1 and deleted_at is null order by id limit 5', [lead.email])).map((r) => r.id) : [];
    const mine = known.length && w.by ? await reachOf(w.tx, await viewerFor(w.tx, w.by, 'lead.convert'), known.map((id) => ({ type: 'contact', id }))) : new Map(known.map((id) => [`contact ${id}`, 'write'])), old = known.find((id) => mine.has(`contact ${id}`));
    const contactId = old ?? await createRecord(w, 'contact', { name: lead.name, ...(lead.email ? { email: lead.email } : {}), ...(lead.country ? { country: lead.country } : {}), ...(lead.phone ? { phone: lead.phone } : {}), ...(owner ? { owner_id: owner } : {}) });
    if (!old) w.tell({ type: 'contact', id: contactId }, 'contact.created');
    await atCompanies(w, contactId, [accountId], false);
    let dealId: string | null = null;
    if (i.makeDeal) {
      const stage = await w.row<{ id: string }>(`select s.id from app.stage s join app.pipeline p on p.id = s.pipeline_id where s.kind = 'open' order by p.id, s.position limit 1`);
      if (!stage) throw broken('there is no pipeline yet, so no deal can be added');
      dealId = await createRecord(w, 'deal', { name: i.dealName?.trim() || `${name}: new deal`, account_id: accountId, ...(owner ? { owner_id: owner } : {}) }, { columns: { stage_id: stage.id } });
      w.tell({ type: 'deal', id: dealId }, 'deal.created');
    }
    // What happened with the lead shows on everything that came out of it.
    const to = [{ type: 'contact', id: contactId }, { type: 'account', id: accountId }, ...(dealId ? [{ type: 'deal', id: dealId }] : [])];
    for (const [table, key] of [['activity_link', 'activity_id'], ['file_link', 'file_id']] as const) for (const r of await w.rows<{ id: string }>(`select ${key} as id from app.${table} where record_type = 'lead' and record_id = $1`, [i.leadId])) for (const t of to)
      if (!(await w.row(`select 1 from app.${table} where ${key} = $1 and record_type = $2 and record_id = $3`, [r.id, t.type, t.id]))) await w.add(table, { [key]: r.id, record_type: t.type, record_id: t.id } as never, { quiet: true });
    await w.set('lead', i.leadId, { status: 'converted', converted_to: { accountId, contactId, ...(dealId ? { dealId } : {}) } });
    return { type: 'lead', id: i.leadId };
  },
  differences: (i, s) => { const to = (s.converted_to ?? {}) as { accountId?: string; dealId?: string }; return [...(s.status === 'converted' ? [] : ['status']), ...(!i.accountId || to.accountId === i.accountId ? [] : ['company']), ...(Boolean(to.dealId) === i.makeDeal ? [] : ['deal'])]; },
});

async function linkTo(w: Work, activityId: string, records: readonly { type: string; id: string }[]): Promise<void> { for (const [, r] of new Map(records.map((x) => [`${x.type} ${x.id}`, x]))) await w.add('activity_link', { activity_id: activityId, record_type: await kindOf(w.tx, r.type), record_id: r.id }); }
export const logActivity = action('activity.log', {
  description: 'Writes down an email, a call, a meeting, a message or a note on the timeline of one or more records. Only for things that happened already: a meeting is booked with meeting.book, and work for later is a task. isPrivate hides the text from everybody else.',
  async run(w, i) {
    if (!i.records.length) throw wrong('records', 'needs at least one record');
    if (!i.subject?.trim() && !i.body?.trim()) throw wrong('subject', 'needs a subject or a text');
    const id = await w.add('activity', { kind: i.kind, subject: i.subject?.trim(), body: i.body, happened_at: i.happenedAt, is_private: i.isPrivate ?? false, owner_id: w.by, source: null });
    await linkTo(w, id, i.records);
    return { type: 'activity', id };
  },
});
export const updateActivity = action('activity.update', {
  description: 'Changes the subject or the text of an entry on the timeline, or puts it on other records. records is the full new list. isPrivate hides it from everybody but the person it belongs to. What an email or a message from outside says can\'t be changed, only where it belongs.',
  async run(w, i) {
    const a = await w.take('activity', i.activityId);
    if (a.from_outside && (i.subject !== undefined || i.body !== undefined)) throw broken('this came from somebody outside, so its text stays as it is');
    if (w.by && a.owner_id && a.owner_id !== w.by && (i.subject !== undefined || i.body !== undefined) && a.kind !== 'task') throw new Refused('only the person who wrote this entry can change its text', 'not_allowed', { rule: 'owner' });
    if (i.isPrivate !== undefined && a.owner_id !== w.by) throw new Refused('only the person whose entry this is can hide or show it', 'not_allowed', { rule: 'owner' });
    if (i.subject !== undefined || i.body !== undefined || i.isPrivate !== undefined) await w.set('activity', i.activityId, { subject: i.subject?.trim(), body: i.body, is_private: i.isPrivate });
    if (i.records) {
      if (!i.records.length) throw wrong('records', 'needs at least one record');
      const want = new Set(i.records.map((r) => `${r.type} ${r.id}`)), have = await w.rows<{ record_type: string; record_id: string }>('select record_type, record_id from app.activity_link where activity_id = $1', [i.activityId]);
      for (const h of have) if (!want.has(`${h.record_type} ${h.record_id}`)) await w.remove('activity_link', { activity_id: i.activityId, record_type: h.record_type, record_id: h.record_id });
      await linkTo(w, i.activityId, i.records.filter((r) => !have.some((h) => h.record_type === r.type && h.record_id === r.id)));
    }
    return { type: 'activity', id: i.activityId };
  },
});
export const createTask = action('task.create', {
  description: 'Adds a task for one person, with a due time, and links it to the records that it is about. Without ownerId it belongs to the person who asks. Somebody else is told that they have a new task.',
  async run(w, i) {
    const owner = i.ownerId ?? w.by;
    if (!owner) throw wrong('ownerId', 'a task needs somebody who does it');
    if (i.ownerId && !(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [i.ownerId]))) throw wrong('ownerId', 'there is no such colleague, or this person was switched off');
    const id = await w.add('activity', { kind: 'task', subject: i.subject.trim(), happened_at: NOW as typeof NOW, due_at: i.dueAt, owner_id: owner });
    await linkTo(w, id, i.records ?? []);
    return { type: 'activity', id };
  },
});
export const completeTask = action('task.complete', {
  description: 'Marks a task as done. An undo opens it again.',
  async run(w, i) {
    const a = await w.take('activity', i.taskId);
    if (a.kind !== 'task') throw notFound('task');
    if (a.done_at) throw broken('this task is done already');
    await w.set('activity', i.taskId, { done_at: NOW as typeof NOW });
    return { type: 'activity', id: i.taskId };
  },
  differences: (_i, s) => (s.done_at ? [] : ['done']),
});

export const findDuplicates = question('duplicate.find', {
  description: 'Finds companies, people, leads or other records that stand twice, the surest pair first, with the reasons. Give an id to look for twins of one record only. Merge a pair with record.merge, or say that the two are different with duplicate.dismiss.',
  touches: (i) => (i.id ? [{ type: i.type, id: i.id, need: 'read' }] : []),
  async answer(tx, i, actor) {
    const type = await kindOf(tx, i.type), rule = await ruleFor(tx, type), v = await viewerFor(tx, actor.userId, 'duplicate.find'), most = Math.min(i.limit ?? 50, 200);
    if (!rule) throw broken(`nobody has said yet when two ${nameOf(type)} records count as the same. An admin does that with duplicate_rule.save`);
    if (i.id) {
      const row = (await tx.query<Record<string, unknown>>(`select * from app."${type in { account: 1, contact: 1, lead: 1 } ? type : 'custom_record'}" where id = $1`, [i.id])).rows[0];
      if (!row) throw notFound(nameOf(type));
      const no = new Set((await tx.query<{ x: string }>(`select case when a_id = $2 then b_id else a_id end::text as x from app.duplicate_pair where record_type = $1 and status = 'different' and $2 in (a_id, b_id)`, [type, i.id])).rows.map((r) => r.x));
      const self = present(type, row), twins = (await twinsOf(tx, type, self, rule, v, most)).filter((t) => !no.has(t.id));
      return { pairs: twins.map((t) => ({ first: { type, id: i.id!, name: String(self.name ?? '') }, second: { type, id: t.id, name: String(t.record.name ?? '') }, sureness: t.sureness, because: t.because })) };
    }
    const out: { a: string; b: string; score: number; reasons: string[]; id: string }[] = [];
    // Pairs that this person can't see both sides of are skipped, so the list is read in steps until it is full.
    for (let after = 0; out.length < most && after < 20_000; after += 500) {
      const rows = (await tx.query<{ id: string; a: string; b: string; score: number; reasons: string[] }>(`select p.id, p.a_id as a, p.b_id as b, p.score::float8 as score, p.reasons from app.duplicate_pair p where p.record_type = $1 and p.status = 'open' order by p.score desc, p.id limit 500 offset $2`, [type, after])).rows;
      const may = await reachOf(tx, v, rows.flatMap((r) => [{ type, id: r.a }, { type, id: r.b }]));
      out.push(...rows.filter((r) => may.has(`${type} ${r.a}`) && may.has(`${type} ${r.b}`)));
      if (rows.length < 500) break;
    }
    const page = out.slice(0, most), names = await titles(tx, page.flatMap((r) => [{ type, id: r.a }, { type, id: r.b }])), ref = (id: string) => ({ type, id, name: names.get(`${type} ${id}`) ?? '' });
    return { pairs: page.map((r) => ({ first: ref(r.a), second: ref(r.b), sureness: r.score, because: r.reasons, pairId: r.id })) };
  },
});
export const dismissDuplicate = action('duplicate.dismiss', {
  description: 'Says that two records are different although they look alike. The pair doesn\'t come up again.',
  touches: () => [],
  async run(w, i) {
    const p = await w.look('duplicate_pair', i.pairId);
    if (!p) throw notFound('pair');
    await w.may({ type: p.record_type, id: p.a_id, need: 'read' }, { type: p.record_type, id: p.b_id, need: 'read' });
    if (p.status !== 'open') throw broken(p.status === 'merged' ? 'these two are one record by now' : 'somebody said already that these two are different');
    await w.set('duplicate_pair', i.pairId, { status: 'different', decided_by: w.by, decided_at: NOW as typeof NOW });
    return { type: 'duplicate_pair', id: i.pairId };
  },
  differences: (_i, s) => (s.status === 'different' ? [] : ['status']),
});
export const saveDuplicateRule = action('duplicate_rule.save', {
  shapes: { compare: z.array(Compare).min(1).max(20) },
  description: 'Sets when two records of a kind count as the same. compare lists fields with how (same or similar) and points between 0 and 1. From sureFrom on a pair is sure, and from maybeFrom on a person should look. whichWins says for each field which value a merge keeps: kept, other, newest or longest. "*" stands for all other fields. Then every record is compared again.',
  touches: () => [],
  async run(w, i) {
    const type = await kindOf(w.tx, i.type), s = await soundRule(w.tx, type, i.compare, i.sureFrom, i.maybeFrom, i.whichWins), values = { record_type: type, compare: s.compare as never, sure_from: i.sureFrom, maybe_from: i.maybeFrom, which_wins: s.whichWins };
    const old = i.ruleId ?? (await w.row<{ id: string }>('select id from app.duplicate_rule where record_type = $1 order by id limit 1', [type]))?.id;
    if (old && (await w.take('duplicate_rule', old)).record_type !== type) throw wrong('type', 'a rule stays with its kind of record');
    const id = old ?? await w.add('duplicate_rule', values);
    if (old) await w.set('duplicate_rule', old, values);
    if (!w.trying) await startJob(w, 'duplicates.check', { type });
    return { type: 'duplicate_rule', id };
  },
  differences: false,
});

export const previewImport = question('import.preview', {
  description: 'Reads an uploaded CSV or Excel file, guesses which column fills which field, and tries it without saving anything. It says how many records it would add and change, and what is wrong with which row. Give mapping to correct a guess: the heading of the column and the name of the field, or null to leave a column out. matchOn names the fields that say "this record is there already". Then import.start runs it with the jobId from here.',
  milliseconds: 120_000,
  touches: () => [],
  async fetch(i, actor, around, tenantId) {
    const files = around.ports?.files;
    if (!files) throw new Refused('there is no file store here', 'outside_down');
    const f = await around.look!(async (tx) => (await tx.query<{ name: string; store_key: string; scan: string }>('select name, store_key, scan from app.file where id::text = $1 and deleted_at is null and made_by = $2', [i.uploadId, actor.userId])).rows[0]);
    if (!f) throw wrong('uploadId', 'there is no such upload');
    if (f.scan === 'infected') throw broken('this file holds harmful code, so it was thrown away');
    return readFile(files, tenantId, { key: f.store_key, name: f.name });
  },
  async answer(tx, i, _actor, _around, fetched: Read) {
    const p = await planFor(tx, await kindOf(tx, i.type), fetched, i.mapping);
    return { rowsRead: fetched.total, rowsChecked: 0, wouldAdd: 0, wouldChange: 0, columns: p.columns, problems: [], jobId: NOBODY };
  },
  // The try writes the rows and takes them back, so it needs a transaction that may write.
  async keep(tx, i, answer, actor, fetched: Read) {
    const type = await kindOf(tx, i.type), p = await planFor(tx, type, fetched, i.mapping), match = matchFor(type, p.defs, Object.values(p.mapping.fields), i.matchOn), t = await tryRows(tx, type, fetched.rows, p.mapping, p.defs, match, actor.userId), share = fetched.total / Math.max(1, fetched.rows.length);
    const fileId = fetched.csv ? (await tx.query<{ id: string }>(`insert into app.file (tenant_id, name, media_type, bytes, sha256, store_key, scan, made_by) values (app.tenant(), $1, 'text/csv', $2, $3, $4, 'clean', $5) returning id`, [fetched.name, fetched.csv.bytes, fetched.csv.sha, fetched.csv.key, actor.userId])).rows[0]!.id : i.uploadId;
    const id = (await tx.query<{ id: string }>(`insert into app.import_job (tenant_id, object_type, file_id, mapping, match_on, status, rows_total, started_by) values (app.tenant(), $1, $2, $3, $4, 'ready', $5, $6) returning id`, [type, fileId, JSON.stringify(p.mapping), match, fetched.total, actor.userId])).rows[0]!.id;
    return { ...answer, rowsChecked: fetched.rows.length, wouldAdd: Math.round(t.add * share), wouldChange: Math.round(t.change * share), problems: t.problems, jobId: id };
  },
});
export const startImport = action('import.start', {
  description: 'Runs an import that import.preview has tried. An admin has to say yes. It works as a long job that can be stopped at any moment and goes on where it was. At the end there is a file with the rows that didn\'t work. An undo takes every imported record back that nobody has touched since.',
  touches: () => [],
  async run(w, i) {
    const j = await w.look('import_job', i.jobId);
    if (!j) throw notFound('import');
    if (w.by && j.started_by !== w.by) { const v = await viewerFor(w.tx, w.by, 'import.start'); if (!v.seesAll) throw notFound('import'); }
    if (j.status !== 'ready') throw broken(j.status === 'undone' ? 'this import was taken back. Try the file again first' : 'this import has begun already');
    if (await w.row(`select 1 from app.job where kind = 'import.run' and input ->> 'importId' = $1`, [i.jobId])) throw broken('this import has begun already');
    await startJob(w, 'import.run', { importId: i.jobId }, { record: { type: 'import_job', id: i.jobId }, ...(j.rows_total === null ? {} : { total: j.rows_total }) });
    return { type: 'import_job', id: i.jobId };
  },
  differences: false,
  undoDays: 30,
  async afterUndo(w, changes) { const input = changes.find((c) => c.record.type === 'job' && c.field === 'input')?.to as { importId?: string } | undefined; if (input?.importId) await startUndo(w.tx, input.importId, w.by); },
});
export const startExport = action('export.start', {
  description: 'Writes a list of records into a CSV or Excel file. An admin has to say yes each time, because a file that left can\'t be called back. It holds only the records and the fields that the person who asks can see. The file can be opened for seven days.',
  touches: () => [],
  async run(w, i) {
    const s = await scope(w.tx, w.actor.userId, 'export.start', i.type, i.filter), defs = await fieldsOf(w.tx, s.type);
    if (!i.columns.length) throw wrong('columns', 'needs at least one column');
    if (cantExport(s.type)) throw wrong('type', `a list of ${nameOf(s.type)} records can't be exported`);
    for (const c of i.columns) if (c !== 'id' && c !== 'version') s.column(defOf(defs, c)?.name ?? c, 'columns');
    const id = await w.add('export_job', { what: { type: s.type, filter: i.filter, columns: i.columns.map((c) => defOf(defs, c)?.name ?? c), format: i.format }, asked_by: w.by ?? (() => { throw new Refused('an export belongs to a person', 'not_allowed'); })() });
    if (!w.trying) await startJob(w, 'export.run', { exportId: id }, { record: { type: 'export_job', id } });
    return { type: 'export_job', id };
  },
  differences: false,
});
