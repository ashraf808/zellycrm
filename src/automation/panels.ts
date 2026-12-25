// What stands next to an automation and next to one of its runs, in plain words.
import { reachOf, viewerFor } from '../access/reach.ts';
import { titles, whoIs } from '../core/kinds.ts';
import type { Panel } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { startsOf } from './actions.ts';
import { typeOf } from './check.ts';
import { aroundOf } from './start.ts';
import type { Step } from './steps.ts';
import { Speaker } from './words.ts';

const VERSIONS = 10, STEPS = 300;
export const panels: Panel[] = [
  { name: 'automation', module: 'automation', on: ['automation'], async read(tx, ref, _userId, rt) {
    const a = (await tx.query<Rows['automation']>('select * from app.automation where id = $1', [ref.id])).rows[0]; if (!a) return undefined;
    const list = (await tx.query<Rows['automation_version'] & { all: number }>('select *, count(*) over ()::int as all from app.automation_version where automation_id = $1 order by version_no desc limit $2', [a.id, VERSIONS])).rows, live = list.find((v) => v.version_no === a.live_version) ?? (a.live_version ? (await tx.query<Rows['automation_version'] & { all: number }>('select *, 0 as all from app.automation_version where automation_id = $1 and version_no = $2', [a.id, a.live_version])).rows[0] : undefined);
    const who = await whoIs(tx, list.map((v) => ({ kind: 'person', id: v.made_by }))), counts = (await tx.query<{ status: string; n: number }>('select status, count(*)::int as n from app.automation_run where automation_id = $1 and not is_test group by status', [a.id])).rows, versions: unknown[] = [];
    for (const v of live && !list.includes(live) ? [...list, live] : list) {
      const starts = startsOf(v), steps = v.steps as Step[], s = await new Speaker(tx, aroundOf(rt), typeOf(starts)).learn(starts, steps);
      versions.push({ version: v.version_no, words: v.words, ...(typeOf(starts) ? { about: typeOf(starts) } : {}), starts: await s.starts(starts), steps: await s.lines(steps), at: v.made_at, ...(v.made_by && who.get(v.made_by) ? { by: who.get(v.made_by) } : {}), byAgent: v.made_by_agent, ...(v.tested_at ? { testedAt: v.tested_at } : {}), isLive: v.version_no === a.live_version });
    }
    const tenant = (await tx.query<{ id: string }>('select app.tenant() as id')).rows[0]!.id;
    return { versions, more: Math.max(0, (list[0]?.all ?? 0) - list.length), runs: Object.fromEntries(counts.map((c) => [c.status, c.n])), ...(a.is_on && a.next_at ? { nextAt: a.next_at } : {}), ...(live && startsOf(live).on === 'webhook' ? { path: `/hooks/automation/${tenant}/${a.id}` } : {}) };
  } },
  // Inputs and outputs can hold values of records. So only the person whose rights the automation has, and those who put automations live, see them.
  { name: 'steps', module: 'automation', on: ['automation_run'], async read(tx, ref, userId, rt) {
    const r = (await tx.query<Rows['automation_run'] & { name: string; owner_id: string }>('select r.*, a.name, a.owner_id from app.automation_run r join app.automation a on a.id = r.automation_id where r.id = $1', [ref.id])).rows[0]; if (!r) return undefined;
    const about = r.record_type && r.record_id ? { type: r.record_type, id: r.record_id } : undefined, sees = !about || (await reachOf(tx, await viewerFor(tx, userId, 'record.get'), [about])).has(`${about.type} ${about.id}`);
    const inside = sees && (r.owner_id === userId || !(await rt.permissions.mayDo(tx, userId, 'automation.publish', [])));
    const rows = (await tx.query<Rows['automation_step']>('select * from app.automation_step where run_id = $1 order by n limit $2', [ref.id, STEPS])).rows, name = about && sees ? (await titles(tx, [about])).get(`${about.type} ${about.id}`) : undefined;
    return { automation: { type: 'automation', id: r.automation_id, name: r.name }, ...(about ? { record: { ...about, name: name ?? `a ${about.type.replaceAll('_', ' ')} you can't see` } } : {}), showsValues: inside,
      steps: rows.map((s) => ({ n: s.n, words: s.step, state: s.status, at: s.at, ...(inside && s.input !== null ? { input: s.input } : {}), ...(inside && s.output !== null ? { output: s.output } : {}), ...(!inside && s.status === 'failed' && sees ? { output: { why: (s.output as { why?: string } | null)?.why ?? '' } } : {}), ...(s.action_run_id ? { runId: s.action_run_id } : {}) })) };
  } },
];
