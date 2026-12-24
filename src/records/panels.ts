// What stands next to every record: the tasks that are still open, and its files.
import { clause } from '../access/rules.ts';
import { viewerFor } from '../access/reach.ts';
import { whoIs } from '../core/kinds.ts';
import type { Panel } from '../core/runtime.ts';

const MOST = 50;
export const panels: Panel[] = [
  { name: 'tasks', module: 'records', on: ['*'], async read(tx, ref, userId) {
    if (ref.type === 'activity') return undefined;
    const v = await viewerFor(tx, userId, 'record.find'), params: unknown[] = [ref.type, ref.id], may = clause('activity', v, 'read', (x) => `$${params.push(x)}`);
    const rows = (await tx.query<{ id: string; subject: string | null; due_at: string | null; owner_id: string | null; version: number }>(`select r.id, r.subject, r.due_at, r.owner_id, r.version from app.activity_link l join app.activity r on r.id = l.activity_id where l.record_type = $1 and l.record_id = $2 and r.kind = 'task' and r.done_at is null and ${may} order by r.due_at nulls last, r.id limit ${MOST}`, params)).rows;
    if (!rows.length) return undefined;
    const who = await whoIs(tx, rows.map((r) => ({ kind: 'person', id: r.owner_id })));
    return rows.map((r) => ({ task: { type: 'activity', id: r.id, name: r.subject ?? '' }, dueAt: r.due_at, version: r.version, ...(r.owner_id && who.get(r.owner_id) ? { owner: who.get(r.owner_id) } : {}) }));
  } },
  // Whoever may open the record may open its files. A file that is still being checked is on the list, and it can't be opened yet.
  { name: 'files', module: 'records', on: ['*'], async read(tx, ref) {
    const rows = (await tx.query<{ id: string; name: string; bytes: string; media_type: string; scan: string; made_at: string; made_by: string | null }>(`select f.id, f.name, f.bytes::text, f.media_type, f.scan, f.made_at, f.made_by from app.file_link l join app.file f on f.id = l.file_id where l.record_type = $1 and l.record_id = $2 and f.deleted_at is null order by f.made_at desc limit ${MOST}`, [ref.type, ref.id])).rows;
    if (!rows.length) return undefined;
    const who = await whoIs(tx, rows.map((r) => ({ kind: 'person', id: r.made_by })));
    return rows.map((r) => ({ file: { type: 'file', id: r.id, name: r.name }, bytes: Number(r.bytes), mediaType: r.media_type, check: r.scan, at: r.made_at, ...(r.made_by && who.get(r.made_by) ? { by: who.get(r.made_by) } : {}) }));
  } },
];
