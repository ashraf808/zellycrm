// Everything that works the same for every kind of record: find, open, hand over, delete, merge, link, files, views and history.
import { reachOf, hiderFor, viewerFor } from '../access/reach.ts';
import { ruleOf } from '../access/rules.ts';
import { broken, NOBODY, notFound, Refused, wrong, type Ref } from '../core/action.ts';
import { action, pageAfter, pageFrom, pageSize, question } from '../core/define.ts';
import { fieldsOf as named, type MaybeFilter } from '../core/filter.ts';
import { KINDS, present, titles, whoIs } from '../core/kinds.ts';
import { isCustom, nameOf, tableOf } from '../core/names.ts';
import { NOW, tables, type TableName } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { fieldsOf, formulaOf } from './fields.ts';
import { cleanName, LINK_SECONDS } from './files.ts';
import { changesWith, find, follow, kindOf, neighbours, scope, timeline, withMerged } from './find.ts';
import { CAN_MERGE, cantMerge, merge } from './merge.ts';
import { changeRecord, createRecord, remember, saved, uniqueForm } from './save.ts';
import { forgetUses, useFields } from './uses.ts';

const as = (type: string) => (isCustom(type) ? { as: type } : {});
const setRow = (w: Work, type: string, id: string, values: Record<string, unknown>, version?: number) => w.set(tableOf(type), id, values as never, { version, ...as(type) });

export const findRecords = question('record.find', {
  description: 'Finds records of one kind: account, contact, lead, deal, support_case, activity, quote, contract, product, campaign, or one of the customer\'s own kinds. Give words to search by name, email, phone or number, or a filter such as {"field": "amount", "is": ">", "value": 10000}. "@me" as a value means the person who asks, and account.country reads a field of the linked company. With type "any" and words it looks at every kind at once. It gives at most 200 rows a call: pass next as after to go on.',
  touches: () => [],
  answer: (tx, i, actor) => find(tx, actor.userId, i),
});

export const getRecord = question('record.get', {
  description: 'Opens one record with all fields this person may see, its timeline of emails, calls, meetings, tasks, notes and changes, the records that belong to it, and the fields this person may change. panels holds what belongs to its kind, such as the score of a lead or the steps of a deal. A record that was merged away answers with the one it went into. Use it before you change a record, because a change needs its version.',
  touches: () => [],
  async answer(tx, i, actor, around) {
    const ref = await follow(tx, { type: await kindOf(tx, i.type), id: i.id }), no = await around.permissions.mayDo(tx, actor.userId, 'record.get', [{ ...ref, need: 'read' }], actor);
    if (no) throw no instanceof Refused ? no : new Refused(no);
    const table = tableOf(ref.type), t = tables[table], row = (await tx.query<Record<string, unknown>>(`select * from app."${table}" where "${t.key[0]}" = $1`, [ref.id])).rows[0];
    if (!row) throw notFound(nameOf(ref.type));
    const full = present(ref.type, row), hide = await hiderFor(tx, actor.userId, [ref]), v = await viewerFor(tx, actor.userId, 'record.get'), record: Record<string, unknown> = Object.fromEntries(Object.entries(full).filter(([f]) => !hide(ref, f)));
    const links = await neighbours(tx, v, ref, record), names = await titles(tx, links), defs = await fieldsOf(tx, ref.type), known: Record<string, string> = {}, people: Ref[] = [];
    for (const d of defs.values()) if (d.kind === 'link' && d.to && typeof record[d.name] === 'string') { const n = names.get(`${d.to} ${record[d.name] as string}`); if (n) known[d.name] = n; else people.push({ type: d.to, id: record[d.name] as string }); }
    const reach = await reachOf(tx, v, people), more = await titles(tx, people.filter((p) => reach.has(`${p.type} ${p.id}`)));
    for (const d of defs.values()) if (d.to && typeof record[d.name] === 'string' && !(d.name in known)) { const n = more.get(`${d.to} ${record[d.name] as string}`); if (n) known[d.name] = n; }
    if (Object.keys(known).length) record.$names = known;
    const change = changesWith(ref.type), mine = change && !full.deleted ? (await reachOf(tx, await viewerFor(tx, actor.userId, change), [ref])).get(`${ref.type} ${ref.id}`) === 'write' && (v.can?.(change) ?? v.seesAll) && (!actor.may || actor.may.some((m) => m === '*' || m === change || m === `${change.split('.')[0]}.*`)) : false;
    const mayChange = mine ? [...defs.values()].filter((d) => !d.fixed && !hide(ref, d.name) && (d.name !== 'owner_id' || (v.can?.('record.change_owner') ?? v.seesAll))).map((d) => d.name) : [];
    return { record, version: typeof full.version === 'number' ? full.version : 1, timeline: await timeline(tx, actor.userId, ref), links, mayChange, panels: (await around.panels?.(tx, ref, actor.userId)) ?? {} };
  },
});

export const changeOwner = action('record.change_owner', {
  description: 'Gives up to 1,000 records to another colleague. The new owner is told, and people who saw the records only because of the old owner lose them within seconds. Use it when somebody takes over an account, a deal, a case or a task.',
  touches: (i) => i.records.map((r) => ({ ...r, need: 'write' as const })),
  async run(w, i) {
    const to = await w.look('app_user', i.ownerId);
    if (!to) throw notFound('colleague');
    if (to.status !== 'active') throw wrong('ownerId', 'this person was switched off');
    if (!i.records.length) throw wrong('records', 'needs at least one record');
    await w.ask('record.change_owner', ...i.records);
    for (const r of i.records) {
      const table = tableOf(r.type), rule = ruleOf(r.type);
      if (!('owner_id' in tables[table].columns) || table === 'what_if') throw wrong('records', `a ${nameOf(r.type)} has no owner`);
      if (rule?.by === 'everybody' || rule?.by === 'right') { const v = w.by ? await viewerFor(w.tx, w.actor.userId, 'record.change_owner') : undefined; if (v && !(v.can?.('user.deactivate') ?? false)) throw new Refused(`only an admin gives a ${nameOf(r.type)} to somebody else`, 'not_allowed', { rule: 'role' }); }
      const row = await w.take(table, r.id, { gone: true, ...as(r.type) }) as Record<string, unknown>;
      if (row.owner_id === i.ownerId) continue;
      await w.set(table, r.id, { owner_id: i.ownerId } as never, { gone: true, ...as(r.type) });
      if (tables[table].version) await remember(w, r.type, r.id, 'owner_id', row.owner_id ?? null, i.ownerId);
      w.tell(r);
    }
    const first = i.records[0]!;
    return { type: first.type, id: first.id };
  },
  differences: (i, s) => (s.owner_id === i.ownerId ? [] : ['owner']),
});

/** What makes it wrong to delete a record: work that is still open on it. */
const OPEN: Readonly<Record<string, readonly { kind: string; column: string; when: string; words: string }[]>> = {
  account: [
    { kind: 'deal', column: 'account_id', when: `exists (select 1 from app.stage s where s.id = r.stage_id and s.kind = 'open')`, words: 'open deal' },
    { kind: 'contract', column: 'account_id', when: `r.status = 'active'`, words: 'active contract' }, { kind: 'support_case', column: 'account_id', when: `r.status not in ('solved', 'closed')`, words: 'open case' }],
  contact: [{ kind: 'support_case', column: 'contact_id', when: `r.status not in ('solved', 'closed')`, words: 'open case' }],
  deal: [{ kind: 'quote', column: 'deal_id', when: `r.status in ('in approval', 'approved', 'sent')`, words: 'open quote' }],
  quote: [{ kind: 'contract', column: 'quote_id', when: `r.status = 'active'`, words: 'active contract' }],
};
export const deleteRecord = action('record.delete', {
  description: 'Moves one record to the recycle bin. An admin has to say yes each time. It is refused while open deals, active contracts, open cases or a legal hold hang on the record. record.restore or an undo brings it back.',
  touches: (i) => [{ ...i.record, need: 'write' }],
  async run(w, i) {
    const { type, id } = i.record, table = tableOf(type);
    if (!tables[table].bin) throw wrong('record', `a ${nameOf(type)} can't be deleted this way`);
    if ((type === 'quote' || type === 'contract') && (await w.take(type, id)).status !== 'draft') throw broken(`only a draft can be deleted, and this ${nameOf(type)} isn't one any more`);
    await w.ask('record.delete', i.record);
    const open: string[] = [];
    for (const o of OPEN[type] ?? []) { const n = (await w.row<{ n: number }>(`select count(*)::int as n from app."${o.kind}" r where r."${o.column}" = $1 and r.deleted_at is null and ${o.when}`, [id]))!.n; if (n) open.push(`${n} ${o.words}${n === 1 ? '' : 's'}`); }
    if (open.length) throw broken(`this ${nameOf(type)} still has ${open.join(' and ')}`);
    for (const u of await w.rows<{ field_id: string; value: string }>('select field_id, value from app.unique_value where record_id = $1', [id])) await w.remove('unique_value', u, { quiet: true });
    await w.remove(table, id, { version: i.version, ...as(type) });
    return { type, id };
  },
  differences: (_i, s) => (s.deleted ? [] : ['deleted']),
});
export const restoreRecord = action('record.restore', {
  description: 'Takes a record out of the recycle bin again, with all its values and everything that hangs on it.',
  touches: (i) => [{ ...i.record, need: 'write' }],
  async run(w, i) {
    const { type, id } = i.record;
    if (await w.look('record_redirect', { record_type: type, old_id: id })) throw broken('this record was merged into another one. Undo the merge instead');
    await w.restore(tableOf(type), id, as(type));
    const row = await saved(w.tx, type, id);
    for (const d of (await fieldsOf(w.tx, type)).values()) if (d.id && d.unique && row[d.name] !== null && row[d.name] !== undefined) {
      const value = uniqueForm(row[d.name]);
      if (await w.look('unique_value', { field_id: d.id, value })) throw broken(`${d.label}: another ${nameOf(type)} has this value now`, [{ field: d.name, why: 'this value is taken' }]);
      await w.add('unique_value', { field_id: d.id, value, record_id: id }, { quiet: true });
    }
    return { type, id };
  },
  differences: (_i, s) => (s.deleted ? ['restored'] : []),
});
export const mergeRecords = action('record.merge', {
  description: 'Merges two companies, two people or two leads into one. Everything that hangs on the second one moves to the first one: deals, cases, emails, files, notes and links. Empty fields are filled from the second one, and values decides the rest. The second one goes to the recycle bin, and an undo within 30 days brings both back.',
  touches: (i) => [{ type: i.type, id: i.keepId, need: 'write' }, { type: i.type, id: i.otherId, need: 'write' }],
  async run(w, i) {
    if (!CAN_MERGE.has(i.type) && !isCustom(i.type)) throw wrong('type', cantMerge(i.type));
    await merge(w, i.type, i.keepId, i.otherId, i.values);
    return { type: i.type, id: i.keepId };
  },
  differences: false,
  undoDays: 30,
});

export const historyOf = question('record.history', {
  description: 'Shows each change of a record, newest first: the field, the old and the new value, who changed it, and the number of the run, which run.undo takes back. Give a field to see only that one.',
  async answer(tx, i, actor) {
    const at = await follow(tx, i.record), limit = pageSize(i.limit), after = pageFrom<string>(i.after) ?? null, hide = await hiderFor(tx, actor.userId, [at]);
    const rows = (await tx.query<{ id: string; at: string; field: string; was: unknown; is_now: unknown; by_kind: string; by_id: string | null; action_run_id: string | null }>(
      'select id, uuid_extract_timestamp(id) as at, field, was, is_now, by_kind, by_id, action_run_id from app.field_change where record_type = $1 and record_id = any ($2::uuid[]) and ($3::text is null or field = $3) and ($4::uuid is null or id < $4) order by id desc limit $5', [at.type, await withMerged(tx, at), i.field ?? null, after, limit + 1])).rows;
    const page = rows.slice(0, limit), open = page.filter((r) => !hide(at, r.field)), who = await whoIs(tx, open.map((r) => ({ kind: r.by_kind, id: r.by_id }))), text = (v: unknown) => (v === null || v === undefined ? undefined : typeof v === 'string' ? v : JSON.stringify(v));
    return { changes: open.map((r) => { const from = text(r.was), to = text(r.is_now); return { at: r.at, field: r.field, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }), by: (r.by_id && who.get(r.by_id)) || { type: 'system', id: NOBODY, name: 'The product' }, runId: r.action_run_id ?? NOBODY }; }), ...(rows.length > limit ? { next: pageAfter(page.at(-1)!.id) } : {}) };
  },
});
export const explainValue = question('value.explain', {
  description: 'Shows where one value of a record comes from: the system or the person that set it and when, the formula or the records behind it, and its older values.',
  async answer(tx, i, actor) {
    const at = await follow(tx, i.record), hide = await hiderFor(tx, actor.userId, [at]), defs = await fieldsOf(tx, at.type), d = defs.get(i.field);
    if (!d || hide(at, i.field)) throw wrong('field', 'there is no such field here');
    const row = (await tx.query<Record<string, unknown>>(`select * from app."${tableOf(at.type)}" where id = $1`, [at.id])).rows[0];
    if (!row) throw notFound(nameOf(at.type));
    const record = present(at.type, row), text = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));
    const changes = (await tx.query<{ at: string; was: unknown; is_now: unknown; by_kind: string; by_id: string | null; run: string | null }>('select uuid_extract_timestamp(id) as at, was, is_now, by_kind, by_id, action_run_id as run from app.field_change where record_type = $1 and record_id = $2 and field = $3 order by id desc limit 20', [at.type, at.id, i.field])).rows;
    const from = (await tx.query<{ source: string; source_id: string | null; seen_at: string }>('select source, source_id, seen_at from app.value_source where record_type = $1 and record_id = $2 and field = $3', [at.type, at.id, i.field])).rows[0];
    const who = await whoIs(tx, [...changes.map((c) => ({ kind: c.by_kind, id: c.by_id })), { kind: 'person', id: (row.created_by as string | null) ?? null }]), nobody: Ref = { type: 'system', id: NOBODY, name: 'The product' }, by = (id: string | null | undefined) => (id && who.get(id)) || nobody;
    const last = changes[0], sources: { kind: string; words?: string; link?: string }[] = [];
    if (from) sources.push({ kind: 'system', words: `${from.source}${from.source_id ? ` ${from.source_id}` : ''}, seen ${from.seen_at.slice(0, 16).replace('T', ' ')}` });
    if (d.kind === 'formula') sources.push({ kind: 'formula', words: `${String(d.settings.formula)}, from ${formulaOf(d).fields.map((f) => defs.get(f.replace(/\.(amount|currency)$/, ''))?.label ?? f).join(', ') || 'no field'}` });
    if (d.kind === 'roll-up') sources.push({ kind: 'roll-up', words: `${String(d.settings.how)} of ${d.settings.field ? `${String(d.settings.field)} of ` : ''}${String(d.settings.of)}` });
    if (last?.by_kind === 'agent' && last.run) { const run = (await tx.query<{ goal: string }>('select r.goal from app.action_run a join app.agent_run r on r.id = a.agent_run_id where a.id = $1', [last.run])).rows[0]; sources.push({ kind: 'agent', words: run ? `The agent set it while it worked on: ${run.goal.slice(0, 300)}` : 'The agent set it' }); }
    if (!sources.length) sources.push({ kind: last || row.created_by ? 'person' : 'system', words: last ? 'Typed in' : 'Set when the record was added' });
    return { value: text(record[i.field]), by: by(last ? last.by_id : (row.created_by as string | null)), at: last?.at ?? new Date(String(row.created_at)).toISOString(), sources, older: changes.map((c) => ({ value: text(c.was), by: by(c.by_id), at: c.at })) };
  },
});

export const saveView = action('view.save', {
  description: 'Saves a list with its filter, columns and order under a name, for oneself or for teams, roles and colleagues. "@me" and "@my team" in the filter mean whoever opens the view.',
  async run(w, i) {
    const type = await kindOf(w.tx, i.type), s = await scope(w.tx, w.actor.userId, 'record.find', type, i.filter);
    for (const c of i.columns) s.column(c, 'columns');
    if (i.sort) s.column(i.sort.field, 'sort');
    const groups = i.sharedWith ?? [];
    if (groups.length) { const n = (await w.row<{ n: number }>('select count(*)::int as n from (select id from app.app_user union all select id from app.team union all select id from app.role union all select id from app.territory) x where id = any ($1::uuid[])', [groups]))!.n; if (n !== new Set(groups).size) throw wrong('sharedWith', 'share with people, teams, roles or territories'); }
    const values = { object_type: type, name: i.name.trim(), filter: i.filter, columns: i.columns, sort: i.sort ? [i.sort] : [], shared_with: groups };
    const id = i.viewId ?? (w.by ? undefined : NOBODY);
    if (id === NOBODY) throw new Refused('a view belongs to a person', 'not_allowed');
    if (id) { await w.take('saved_view', id); await w.set('saved_view', id, values); await useFields(w, { kind: 'view', id, name: values.name }, type, [...named(i.filter as MaybeFilter), ...(i.sort ? [i.sort.field] : [])]); return { type: 'saved_view', id }; }
    const made = await w.add('saved_view', { ...values, owner_id: w.by! });
    await useFields(w, { kind: 'view', id: made, name: values.name }, type, [...named(i.filter as MaybeFilter), ...(i.sort ? [i.sort.field] : [])]);
    return { type: 'saved_view', id: made };
  },
  differences: false,
});
export const deleteView = action('view.delete', {
  description: 'Removes a saved list view. The records in it stay as they are.',
  async run(w, i) { await w.take('saved_view', i.viewId); await forgetUses(w, { kind: 'view', id: i.viewId }); await w.remove('saved_view', i.viewId); return { type: 'saved_view', id: i.viewId }; },
  differences: (_i, s) => (s.deleted ? [] : ['deleted']),
});

export const attachFile = action('file.attach', {
  description: 'Puts an uploaded file on a record. Upload the file first: that gives the uploadId. Nobody can open the file before the virus scan has passed it.',
  touches: (i) => [{ ...i.record, need: 'write' }],
  async run(w, i) {
    const f = /^[0-9a-f-]{36}$/i.test(i.uploadId) ? await w.look('file', i.uploadId) : undefined;
    if (!f || f.deleted_at || (w.by && f.made_by !== w.by)) throw wrong('uploadId', 'there is no such upload');
    if (f.scan === 'infected') throw broken('this file holds harmful code, so it was thrown away');
    await w.set('file', i.uploadId, { name: cleanName(i.name) });
    await w.add('file_link', { file_id: i.uploadId, record_type: i.record.type, record_id: i.record.id });
    return { type: 'file', id: i.uploadId };
  },
  differences: false,
});
export const linkToFile = question('file.get_link', {
  description: 'Gives an address that opens one file for the next five minutes. A file that is still being checked for harmful code has none yet.',
  async answer(tx, i, _actor, around) {
    const f = (await tx.query<{ name: string; bytes: number; media_type: string; store_key: string; scan: string; at: string }>(`select name, bytes, media_type, store_key, scan, to_char(now() + make_interval(secs => ${LINK_SECONDS}), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at from app.file where id = $1 and deleted_at is null`, [i.fileId])).rows[0];
    if (!f) throw notFound('file');
    if (f.scan === 'waiting') throw new Refused('this file is still being checked for harmful code', 'still_running', { retryAfter: 5 });
    if (f.scan === 'infected') throw broken('this file holds harmful code, so nobody can open it');
    if (!around.ports?.files) throw new Refused('there is no file store here', 'outside_down');
    return { link: await around.ports.files.link(f.store_key, f.name, f.media_type, LINK_SECONDS), endsAt: f.at, name: f.name, bytes: Number(f.bytes) };
  },
});
export const deleteFile = action('file.delete', {
  description: 'Moves a file to the recycle bin. After 30 days its content is gone for good. Until then an undo brings it back.',
  async run(w, i) {
    const f = await w.look('file', i.fileId);
    if (!f || f.deleted_at) throw notFound('file');
    await w.ask('file.delete', { type: 'file', id: i.fileId });
    await w.set('file', i.fileId, { deleted_at: NOW as typeof NOW });
    return { type: 'file', id: i.fileId };
  },
  differences: (_i, s) => (s.deleted ? [] : ['deleted']),
});

export const createLink = action('link.create', {
  description: 'Links two records with one of the kinds of link that an admin added, such as "pays for" between two companies. The link then shows on both records.',
  touches: () => [],
  async run(w, i) {
    const t = await w.look('link_type', { name: i.linkType });
    if (!t) throw notFound('kind of link');
    if (i.fromId === i.toId) throw wrong('toId', 'a record can\'t be linked with itself');
    await w.may({ type: t.from_type, id: i.fromId, need: 'write' }, { type: t.to_type, id: i.toId, need: 'read' });
    const old = await w.row<{ id: string; ended_at: string | null }>('select id, ended_at from app.link where link_type = $1 and from_id = $2 and to_id = $3', [i.linkType, i.fromId, i.toId]);
    if (old && !old.ended_at) throw broken('these two records are linked this way already');
    if (old) { await w.set('link', old.id, { ended_at: null, started_at: NOW as typeof NOW }); return { type: 'link', id: old.id }; }
    return { type: 'link', id: await w.add('link', { link_type: i.linkType, from_id: i.fromId, to_id: i.toId, source: 'person' }) };
  },
});
export const endLink = action('link.end', {
  description: 'Ends the link between two records. The history keeps that they were linked, and from when to when.',
  touches: () => [],
  async run(w, i) {
    const l = await w.look('link', i.linkId), t = l && await w.look('link_type', { name: l.link_type });
    if (!l || !t || l.ended_at) throw notFound('link');
    await w.may({ type: t.from_type, id: l.from_id, need: 'write' }, { type: t.to_type, id: l.to_id, need: 'read' });
    await w.set('link', i.linkId, { ended_at: NOW as typeof NOW });
    return { type: 'link', id: i.linkId };
  },
  differences: (_i, s) => (s.ended_at ? [] : ['ended']),
});

export const createCustom = action('custom_record.create', {
  description: 'Adds a record of one of the customer\'s own kinds. Give the name of the kind, such as project, and its fields in custom.',
  touches: () => [],
  async run(w, i) {
    if (!isCustom(i.type) || !(await w.look('object_type', { name: i.type }))) throw wrong('type', `the customer has no kind of record called ${i.type.slice(0, 60)}`);
    return { type: i.type, id: await createRecord(w, i.type, { ...i.custom, name: i.name, ...(i.ownerId ? { owner_id: i.ownerId } : {}) }) };
  },
});
export const updateCustom = action('custom_record.update', {
  description: 'Changes fields of a record of one of the customer\'s own kinds. It needs the version that you read, so that nobody overwrites the change of somebody else.',
  touches: () => [],
  async run(w, i) {
    const type = (await w.row<{ t: string }>('select object_type as t from app.custom_record where id = $1', [i.recordId]))?.t;
    if (!type) throw notFound('record');
    await w.may({ type, id: i.recordId, need: 'write' });
    await changeRecord(w, type, i.recordId, i.change, { version: i.version });
    return { type, id: i.recordId };
  },
});
export { setRow, KINDS, type TableName };
