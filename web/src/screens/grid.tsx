// The table of a list. It works like a sheet: arrow keys move, Enter opens or changes a value, Space selects a row.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Trouble } from '../data/api.ts';
import { useDefs, type Field } from '../data/defs.tsx';
import { infoFor } from '../data/kinds.ts';
import { go, Link } from '../route.tsx';
import { patch } from '../data/store.ts';
import { FieldInput, titleIn } from '../ui/inputs.tsx';
import { say, useDo } from '../ui/toast.tsx';
import { recordTo, Value } from '../ui/value.tsx';
import { wordsOf } from '../ui/base.tsx';
import { useWords } from '../words/index.tsx';
import { Clash, type Fight } from './clash.tsx';
import { SortMark } from './list.tsx';

export interface Row { id: string; version?: number; $names?: Record<string, string>; [field: string]: any }
const RIGHT = new Set(['number', 'money', 'roll-up', 'formula']);
export const isFixed = (f: Field): boolean => ['formula', 'roll-up'].includes(f.kind) || f.settings.fixed === true || /_at$/.test(f.id);

export function useSaveField(type: string): (row: Row, field: Field, value: unknown, name?: string) => Promise<'saved' | 'clash' | 'no'> & { fight?: Fight } {
  const d = useDefs(), act = useDo(), info = infoFor(d, type);
  return (async (row: Row, f: Field, value: unknown) => {
    if (f.name === 'stage_id' && type === 'deal') { const r = await act('deal.change_stage', { dealId: row.id, stageId: value, version: row.version }); return r ? 'saved' : 'no'; }
    if (f.name === 'owner_id' && d.may('record.change_owner')) { const r = await act('record.change_owner', { records: [{ type, id: row.id }], ownerId: value }); return r ? 'saved' : 'no'; }
    if (type === 'activity' || !info.change) return 'no';
    const r = await act(info.change, { [info.key]: row.id, version: row.version, change: { [f.name]: value } }, { mine: true });
    if (!r) return 'no';
    patch(type, row.id, (old) => ({ ...old, [f.name]: value, version: r.version ?? old.version })); return 'saved';
  }) as never;
}
export function Grid({ type, columns, rows, sort, onSort, picked, pick, foot }: { type: string; columns: string[]; rows: Row[]; sort: { field: string; down?: boolean } | undefined; onSort(s: { field: string; down?: boolean }): void; picked: ReadonlyMap<string, Row>; pick(m: ReadonlyMap<string, Row>): void; foot?: ReactNode }) {
  const w = useWords(), d = useDefs(), info = infoFor(d, type), box = useRef<HTMLDivElement>(null), save = useSaveField(type), [at, move] = useState<[number, number]>([0, 0]), [edit, change] = useState<{ id: string; field: string; value: unknown } | undefined>(), [busy, work] = useState<ReadonlyMap<string, unknown>>(new Map()), [fight, clash] = useState<Fight | undefined>(), last = useRef(0);
  const fields = columns.map((c) => d.field(type, c)!), title = fields[0]!, may = info.change ? d.may(info.change) : false, canEdit = (f: Field) => (type === 'deal' && f.name === 'stage_id' ? d.may('deal.change_stage') : may && !isFixed(f) && f.kind !== 'long text');
  const cell = (r: number, c: number) => box.current?.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`), focus = useCallback((r: number, c: number) => { const to = () => { const el = cell(r, c); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }; move([r, c]); to(); requestAnimationFrame(to); }, []);   // at once for the next key, and again when a box that was open is gone
  const toggle = (row: Row, n: number, range: boolean) => { const m = new Map(picked), on = !m.has(row.id), list = range ? rows.slice(Math.min(last.current, n), Math.max(last.current, n) + 1) : [row]; for (const x of list) if (on) m.set(x.id, x); else m.delete(x.id); last.current = n; pick(m); };
  const store = async (row: Row, f: Field, value: unknown, back = true) => {
    change(undefined); const [r, c] = at; if (back) focus(r, c); if (JSON.stringify(value ?? null) === JSON.stringify(row[f.name] ?? null)) return;
    const key = `${row.id} ${f.name}`; work((m) => new Map(m).set(key, value));
    try { await save(row, f, value); } catch (e) { if (e instanceof Trouble && e.p.code === 'changed_meanwhile') clash({ type, id: row.id, field: f, mine: value, key: info.key, action: info.change! }); else say({ words: wordsOf(e), bad: true }); }
    work((m) => { const n = new Map(m); n.delete(key); return n; });
  };
  const key = (e: KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-r]'); if (!el || edit) return;
    const r = Number(el.dataset.r), c = Number(el.dataset.c), right = getComputedStyle(el).direction === 'rtl', row = rows[r]!, f = c >= 0 ? fields[c] : undefined, step = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, right ? -1 : 1], ArrowLeft: [0, right ? 1 : -1], PageDown: [12, 0], PageUp: [-12, 0] }[e.key];
    if (step) { e.preventDefault(); focus(Math.max(0, Math.min(rows.length - 1, r + step[0]!)), Math.max(0, Math.min(fields.length - 1, c + step[1]!))); }
    else if (e.key === 'Home') { e.preventDefault(); focus(e.ctrlKey ? 0 : r, 0); } else if (e.key === 'End') { e.preventDefault(); focus(e.ctrlKey ? rows.length - 1 : r, fields.length - 1); }
    else if (e.key === ' ') { e.preventDefault(); toggle(row, r, e.shiftKey); }
    else if (e.key === 'Enter' || e.key === 'F2') { if (c === 0 && e.key === 'Enter') { e.preventDefault(); go(recordTo(type, row.id)); } else if (f && canEdit(f)) { e.preventDefault(); change({ id: row.id, field: f.name, value: row[f.name] }); } else if (f?.kind === 'link' && row[f.name]) { e.preventDefault(); (el.querySelector('a') as HTMLElement | null)?.click(); } }
  };
  const every = rows.length > 0 && rows.every((r) => picked.has(r.id));
  return <div className="gridbox asrows" ref={box}><table className="grid" role="grid" aria-rowcount={rows.length} aria-multiselectable aria-label={d.kinds.get(type)?.label_many} onKeyDown={key}>
    <thead><tr role="row"><th className="tickcell" role="columnheader"><input type="checkbox" aria-label={w.list.selectAll} checked={every} ref={(el) => { if (el) el.indeterminate = !every && picked.size > 0; }} onChange={() => pick(every ? new Map() : new Map(rows.map((r) => [r.id, r])))} /></th>
      {fields.map((f, i) => <th key={f.name} role="columnheader" className={`${i === 0 ? 'first' : ''} ${RIGHT.has(f.kind) ? 'end' : ''}`} aria-sort={sort?.field === f.name ? (sort.down ? 'descending' : 'ascending') : 'none'}><button type="button" onClick={() => onSort({ field: f.name, ...(sort?.field === f.name && !sort.down ? { down: true } : {}) })}>{f.label}{sort?.field === f.name && <SortMark down={sort.down} />}</button></th>)}</tr></thead>
    <tbody>{rows.map((row, r) => <tr key={row.id} role="row" aria-selected={picked.has(row.id)}><td className="tickcell" role="gridcell"><input type="checkbox" tabIndex={-1} aria-label={w.list.selectOne(titleIn(row))} checked={picked.has(row.id)} onChange={() => undefined} onClick={(e) => toggle(row, r, e.shiftKey)} /></td>
      {fields.map((f, c) => {
        const key = `${row.id} ${f.name}`, waits = busy.has(key), value = waits ? busy.get(key) : row[f.name], now = edit?.id === row.id && edit.field === f.name, can = c > 0 && canEdit(f);
        return <td key={f.name} role="gridcell" data-r={r} data-c={c} tabIndex={at[0] === r && at[1] === c ? 0 : -1} aria-readonly={!can || undefined} aria-busy={waits || undefined} onFocus={(e) => { if (e.target === e.currentTarget) move([r, c]); }} onDoubleClick={() => { if (can) { move([r, c]); change({ id: row.id, field: f.name, value: row[f.name] }); } }}
          className={`${c === 0 ? 'first' : ''} ${RIGHT.has(f.kind) ? 'end' : ''} ${now ? 'editing' : ''} ${can ? 'can' : ''} ${c > 4 ? 'late' : ''}`}>
          {now ? <Editor field={f} value={edit.value} name={row.$names?.[f.name]} onSave={(v, back) => void store(row, f, v, back)} onStop={() => { change(undefined); focus(r, c); }} />
            : c === 0 ? <Link to={recordTo(type, row.id)} tabIndex={-1}>{titleIn({ name: row[title.name], ...row }) || '…'}</Link> : <span className={waits ? 'pending' : ''}><Value field={f} value={value} name={waits ? undefined : row.$names?.[f.name]} dense /></span>}</td>;
      })}</tr>)}
      {foot && <tr className="foot"><td colSpan={fields.length + 1}>{foot}</td></tr>}</tbody></table>
    <p className="unseen">{w.list.hint}</p>
    {fight && <Clash fight={fight} onClose={() => clash(undefined)} />}</div>;
}
/** One value, changed in its place. Enter saves, Escape leaves it as it was, and going away saves too. */
export function Editor({ field: f, value, name, onSave, onStop }: { field: Field; value: unknown; name?: string | undefined; onSave(v: unknown, back: boolean): void; onStop(): void }) {
  // A choice made with the mouse is saved at once. With the keyboard each letter moves the choice, so there Enter saves it.
  const [now, set] = useState(value), box = useRef<HTMLDivElement>(null), over = useRef(false), at = useRef(value), keys = useRef(true), quick = ['choice', 'yes or no', 'link'].includes(f.kind) || f.name === 'country';
  useEffect(() => { box.current?.querySelector<HTMLElement>('input, select, textarea')?.focus(); }, []);
  const save = (v: unknown, back: boolean) => { if (over.current) return; over.current = true; if (Number.isNaN(v)) onStop(); else onSave(v, back); };
  return <div ref={box} onPointerDown={() => { keys.current = false; }} onKeyDown={(e) => { keys.current = true; e.stopPropagation(); if (e.key === 'Enter' && f.kind !== 'long text') { e.preventDefault(); save(at.current, true); } else if (e.key === 'Escape') { over.current = true; onStop(); } }} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node | null) && !(e.relatedTarget as HTMLElement | null)?.closest?.('.float')) setTimeout(() => save(at.current, false), 160); }}>
    <FieldInput field={f} value={now} name={name} aria-label={f.label} onChange={(v) => { at.current = v; set(v); if (quick && (f.kind === 'link' ? v !== null : !keys.current)) save(v, true); }} /></div>;
}
