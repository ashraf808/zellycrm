// Every list of the app: companies, deals, cases and the kinds that a customer added. The address holds the view, so it can be sent to a colleague, and never a name that somebody typed.
import { ArrowDown, ArrowUp, Columns3, Download, Ellipsis, Kanban, Plus, Save, Search, Table2, Trash2, Upload, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useDefs, useViews } from '../data/defs.tsx';
import { infoFor, type BuiltView } from '../data/kinds.ts';
import { useAsk } from '../data/store.ts';
import { ACTIONS } from '../data/actions.gen.ts';
import { go, Link, usePlace } from '../route.tsx';
import { Button, Empty, Failed, Loading } from '../ui/base.tsx';
import { FilterBar, joined, partsOf, type Filter } from '../ui/filter.tsx';
import { Menu, Opens } from '../ui/float.tsx';
import { Labelled } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { useWords } from '../words/index.tsx';
import { Board, laneField } from './board.tsx';
import { Grid, type Row } from './grid.tsx';

const ActionForm = lazy(() => import('../shell/action-form.tsx')), Bulk = lazy(() => import('./bulk.tsx')), Import = lazy(() => import('./import.tsx')), Export = lazy(() => import('./export.tsx'));
export interface Asked { type: string; filter?: Filter; words?: string; sort?: { field: string; down?: boolean }; columns: string[]; limit: number }
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export default function List({ type }: { type: string }) {
  const w = useWords(), d = useDefs(), act = useDo(), place = usePlace(), kind = d.kinds.get(type), info = infoFor(d, type), saved = useViews(type);
  const id = place.q.get('view') ?? info.views[0]!.id, own = saved.find((v) => v.id === id), built = info.views.find((v) => v.id === id) ?? info.views[0]!, view: { filter?: any; sort?: any; columns?: string[] } = own ?? built;
  const known = (c: string) => d.field(type, c) !== undefined, columns = ((place.kept.columns as string[] | undefined) ?? (own?.columns.length ? own.columns : built.columns ?? info.columns)).filter(known);
  const filter = (place.kept.filter as Filter | undefined) ?? (view.filter as Filter | undefined) ?? {}, sort = (place.kept.sort as { field: string; down?: boolean } | undefined) ?? view.sort ?? info.sort, words = (place.kept.words as string | undefined) ?? '', lane = laneField(d, type), board = Boolean(lane) && place.q.get('as') === 'board';
  const [typed, type_] = useState(words), [picked, pick] = useState<ReadonlyMap<string, Row>>(new Map()), [open, show] = useState<'' | 'add' | 'import' | 'export'>(''), timer = useRef(0);
  const to = (v: string, as = place.q.get('as')) => `/list/${type}?view=${v}${as ? `&as=${as}` : ''}`, keep = (change: object) => go(location.pathname + location.search, { replace: true, kept: { ...place.kept, ...change } });
  useEffect(() => { type_(words); pick(new Map()); }, [type, id, words]);
  const asked: Asked = useMemo(() => ({ type, ...(Object.keys(filter).length ? { filter } : {}), ...(words ? { words } : {}), ...(sort && !words ? { sort } : {}), columns: [...new Set(columns)], limit: 50 }), [JSON.stringify([type, filter, words, sort, columns])]);
  if (!kind) return <Empty title={w.state.noWay}>{w.state.noWayHelp}</Empty>;
  const changed = !same(filter, view.filter ?? {}) || !same(sort, view.sort ?? info.sort) || (place.kept.columns && !same(columns, own?.columns ?? built.columns ?? info.columns)), add = info.add && d.may(info.add) ? info.add : undefined;
  const all = d.fields(type).filter((f) => f.kind !== 'long text'), columnPick = [...all, ...['next_due_at', 'last_reply_at', 'last_activity_at', 'created_at', 'changed_at'].flatMap((n) => (d.field(type, n) ? [d.field(type, n)!] : []))];
  return <div className="list">
    <div className="head"><h1>{type === 'activity' ? w.nav.tasks : kind.label_many}</h1><Count asked={asked} />
      <span className="grow" />
      {lane && <span className="segments" role="group" aria-label={w.list.view}><button type="button" aria-pressed={!board} onClick={() => go(to(id, ''), { kept: place.kept })}><Table2 size={15} aria-hidden /><span className="words">{w.list.table}</span></button><button type="button" aria-pressed={board} onClick={() => go(to(id, 'board'), { kept: place.kept })}><Kanban size={15} aria-hidden /><span className="words">{w.list.board}</span></button></span>}
      <Menu words={w.common.actions} icon={Ellipsis} only end look={undefined} items={[d.may('import.start') && { words: w.list.importIt, icon: Upload, run: () => show('import') }, d.may('export.start') && { words: w.list.exportIt, icon: Download, run: () => show('export') }, own && own.owner_id === d.me.user.id && { words: w.list.deleteView, icon: Trash2, run: () => void act('view.delete', { viewId: own.id }).then((r) => r && go(`/list/${type}`)) }]} />
      {add && <Button look="main" icon={Plus} onClick={() => show('add')}>{w.list.add(type === 'activity' ? w.log.task : kind.label)}</Button>}
    </div>
    <div className="listbar">
      <nav className="views" aria-label={w.list.views}>{info.views.map((v: BuiltView) => <Link key={v.id} to={to(v.id)} aria-current={!own && v.id === built.id}>{w.list.built[v.words]}</Link>)}{saved.map((v) => <Link key={v.id} to={to(v.id)} aria-current={own?.id === v.id}>{v.name}</Link>)}</nav>
      <span className="grow" />
      <span className="within"><Search size={14} aria-hidden /><input className="box" type="search" autoComplete="off" aria-label={w.list.find} placeholder={w.list.find} value={typed} onChange={(e) => { const v = e.target.value; type_(v); clearTimeout(timer.current); timer.current = window.setTimeout(() => keep({ words: v.trim() || undefined }), 220); }} /></span>
      {!board && <span className="wide-only"><Opens look="plain" icon={Columns3} words={w.list.columns} end>{() => <div className="col" style={{ gap: 0, width: 230 }}>{columnPick.map((f) => <label key={f.name} className="tick"><input type="checkbox" checked={columns.includes(f.name)} disabled={columns.length === 1 && columns[0] === f.name} onChange={(e) => keep({ columns: e.target.checked ? [...columns, f.name] : columns.filter((c) => c !== f.name) })} />{f.label}</label>)}</div>}</Opens></span>}
    </div>
    <div className="listbar"><FilterBar type={type} value={filter} onChange={(f) => keep({ filter: f })} />
      {changed && <><Button look="plain" icon={X} onClick={() => go(to(id), { replace: true })}>{w.list.asBefore}</Button><SaveView type={type} filter={filter} columns={columns} sort={sort} own={own && own.owner_id === d.me.user.id ? own : undefined} onSaved={(v) => go(to(v))} /></>}</div>
    {board && lane ? <Board type={type} lane={lane} asked={asked} info={info} /> : <Pages asked={asked} type={type} columns={columns} picked={picked} pick={pick} onSort={(s) => keep({ sort: s })} filtered={Boolean(changed || words)} clear={() => go(`/list/${type}?view=all`)} {...(add ? { add: () => show('add') } : {})} />}
    {picked.size > 0 && !board && <Suspense><Bulk type={type} picked={[...picked.values()]} info={info} clear={() => pick(new Map())} /></Suspense>}
    <Suspense>
      {open === 'add' && add && <ActionForm action={ACTIONS.find((a) => a.name === add)!} title={type === 'activity' ? w.log.saveTask : w.list.add(kind.label)} run={w.common.add} start={{ ...(!kind.is_standard ? { type } : {}), ...(type === 'deal' ? { stageId: d.stages.find((s) => s.kind === 'open')?.id } : type === 'support_case' ? { channel: 'phone' } : {}) }} onClose={() => show('')} onDone={(r) => { if (type !== 'activity') go(`/record/${type}/${r.record.id}`); }} />}
      {open === 'import' && <Import type={type} onClose={() => show('')} />}
      {open === 'export' && <Export type={type} filter={filter} columns={columns} onClose={() => show('')} />}
    </Suspense>
  </div>;
}
function Count({ asked }: { asked: Asked }) { const w = useWords(), r = useAsk<{ count: number; countIsExact: boolean }>('record.find', asked); return r.value ? <span className="soft num" role="status">{r.value.countIsExact ? r.value.count.toLocaleString(w.locale) : w.common.moreThan(r.value.count)}</span> : null; }

/** Page after page, each one asked for by itself, so that a change on one page doesn't load the others again. */
function Pages({ asked, type, columns, picked, pick, onSort, filtered, clear, add }: { asked: Asked; type: string; columns: string[]; picked: ReadonlyMap<string, Row>; pick(m: ReadonlyMap<string, Row>): void; onSort(s: { field: string; down?: boolean }): void; filtered: boolean; clear(): void; add?: () => void }) {
  const w = useWords(), [marks, set] = useState<(string | undefined)[]>([undefined]), key = JSON.stringify(asked);
  useEffect(() => set([undefined]), [key]);
  const pages = marks.length > 40 ? marks.slice(-40) : marks, list = usePages(asked, pages), first = list[0]!, rows = list.flatMap((p) => p.value?.rows ?? []), last = list.at(-1)!;
  if (first.value === undefined) return first.trouble ? <Failed trouble={first.trouble} again={first.again} /> : <Loading rows={10} />;
  if (!rows.length) return filtered ? <Empty title={w.state.noMatch} action={<Button onClick={clear}>{w.state.clear}</Button>}>{w.state.noMatchHelp}</Empty> : <Empty {...(add ? { action: <Button look="main" icon={Plus} onClick={add}>{w.common.add}</Button> } : {})} />;
  return <Grid type={type} columns={columns} rows={rows} sort={asked.sort} onSort={onSort} picked={picked} pick={pick} foot={last.value?.next ? <Button busy={last.isBusy} onClick={() => set((m) => [...m, last.value!.next])}>{w.common.more}</Button> : last.isBusy && !last.value ? w.common.loading : null} />;
}
type Page = { rows: Row[]; next?: string; count: number; countIsExact: boolean };
/** A fixed number of hooks for each page that was opened: pages are only ever added at the end. */
function usePages(asked: Asked, marks: (string | undefined)[]) {
  const all = [];
  // The number of pages can change between two renderings, and hooks can't. So 40 places are always there, and the empty ones ask nothing.
  for (let i = 0; i < 40; i += 1) { const m = marks[i], used = i < marks.length; all.push(useAsk<Page>(used ? 'record.find' : undefined, used ? { ...asked, ...(m ? { after: m } : {}) } : {})); }
  return all.slice(0, marks.length);
}
function SaveView({ type, filter, columns, sort, own, onSaved }: { type: string; filter: Filter; columns: string[]; sort: any; own?: { id: string; name: string } | undefined; onSaved(id: string): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), [name, set] = useState(own?.name ?? '');
  if (!d.may('view.save')) return null;
  const save = async (close: () => void, viewId?: string) => { const r = await act('view.save', { ...(viewId ? { viewId } : {}), type, name: name.trim(), filter: joined(partsOf(filter)), columns, ...(sort ? { sort } : {}) }); if (r) { close(); onSaved(r.record.id); } };
  return <Opens look="plain" icon={Save} words={w.list.saveView}>{(close) => <form className="col gap3" style={{ width: 260 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) void save(close, own?.name === name.trim() ? own.id : undefined); }}><Labelled label={w.list.viewName} needed>{(p) => <input {...p} className="box" autoFocus value={name} maxLength={100} onChange={(e) => set(e.target.value)} />}</Labelled><Button type="submit" look="main" disabled={!name.trim()}>{w.common.save}</Button></form>}</Opens>;
}
export const SortMark = ({ down }: { down?: boolean | undefined }) => (down ? <ArrowDown size={13} aria-hidden /> : <ArrowUp size={13} aria-hidden />);
