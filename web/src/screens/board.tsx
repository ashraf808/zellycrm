// Records as cards in columns, such as deals in their stages. A card moves with the mouse, with the finger, or with its menu and the keyboard.
import { ArrowRightLeft, CalendarClock } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { useDefs, type Defs, type Field } from '../data/defs.tsx';
import { day, daysTo, isMoney, money, type Money } from '../data/format.ts';
import type { KindInfo } from '../data/kinds.ts';
import { heard, patch, useAsk } from '../data/store.ts';
import { Link } from '../route.tsx';
import { Badge, Button, Face, Failed, Loading } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { joined, partsOf } from '../ui/filter.tsx';
import { Menu } from '../ui/float.tsx';
import { FieldInput, Labelled, titleIn } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { recordTo } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';
import type { Row } from './grid.tsx';
import type { Asked } from './list.tsx';

/** The field that makes the columns: the stage of a deal, or the status of anything that has one. */
export const laneField = (d: Defs, type: string): Field | undefined => (type === 'deal' ? d.field(type, 'stage_id') : ['lead', 'support_case', 'campaign'].includes(type) ? d.field(type, 'status') : d.kinds.get(type)?.is_standard === false ? d.fields(type).find((f) => f.kind === 'choice') : undefined);
interface Lane { id: string; name: string; kind?: string; needs?: string[] }
/** The way of a deal into another stage. When the stage needs fields that are empty, it asks for them first. */
export function useStageMove(): { move(row: Row, stageId: string): Promise<boolean>; asking: React.ReactNode } {
  const d = useDefs(), w = useWords(), act = useDo(), [ask, set] = useState<{ row: Row; stage: string; fields: Field[]; ok(v: boolean): void } | undefined>(), [values, put] = useState<Record<string, unknown>>({}), [busy, work] = useState(false);
  const go = async (row: Row, stageId: string, version = row.version) => { const s = d.stages.find((x) => x.id === stageId)!, was = row.stage_id, name = row.$names?.stage_id; patch('deal', row.id, (r) => ({ ...r, stage_id: stageId, $names: { ...r.$names, stage_id: s.name } })); const r = await act('deal.change_stage', { dealId: row.id, stageId, version }, { words: w.list.movedTo(s.name) }); if (!r) patch('deal', row.id, (x) => ({ ...x, stage_id: was, $names: { ...x.$names, stage_id: name } })); return Boolean(r); };
  return {
    move: (row, stageId) => { const fields = (d.stages.find((s) => s.id === stageId)?.needs_fields ?? []).filter((f) => row[f] === null || row[f] === undefined || row[f] === '').flatMap((f) => { const x = d.field('deal', f); return x ? [x] : []; }); if (!fields.length) return go(row, stageId); put({}); return new Promise((ok) => set({ row, stage: stageId, fields, ok })); },
    asking: ask && <Dialog title={w.list.movedTo(d.stages.find((s) => s.id === ask.stage)!.name)} onClose={() => { ask.ok(false); set(undefined); }} onSubmit={() => { work(true); void act('deal.update', { dealId: ask.row.id, version: ask.row.version, change: values }, { quiet: true }).then(async (r) => { work(false); if (!r) return; set(undefined); ask.ok(await go(ask.row, ask.stage, r.version)); }); }}
      footer={<><Button onClick={() => { ask.ok(false); set(undefined); }}>{w.common.cancel}</Button><Button type="submit" look="main" busy={busy} disabled={ask.fields.some((f) => !values[f.name])}>{w.common.save}</Button></>}>
      <div className="col gap3"><p className="soft">{w.record.needs(ask.fields.map((f) => f.label).join(', '))}</p>{ask.fields.map((f, i) => <Labelled key={f.name} label={f.label} needed>{(p) => <FieldInput {...p} autoFocus={i === 0} field={f} value={values[f.name]} onChange={(v) => put((x) => ({ ...x, [f.name]: v }))} />}</Labelled>)}</div></Dialog>,
  };
}
export function Board({ type, lane, asked, info }: { type: string; lane: Field; asked: Asked; info: KindInfo }) {
  const d = useDefs(), act = useDo(), { move, asking } = useStageMove(), [held, hold] = useState<Row | undefined>(), w = useWords();
  // A list that shows only open deals shows only the open stages.
  const one = partsOf(asked.filter).find((f): f is { field: string; is: string; value: unknown } => 'field' in f && (f as any).field === 'stage.kind'), stages = d.stages.filter((s) => !one || one.is !== '=' || s.kind === one.value);
  const lanes: Lane[] = type === 'deal' ? stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, needs: s.needs_fields })) : d.choices(lane).map((c) => ({ id: c, name: c })), columns = [...new Set([...asked.columns, lane.name, 'last_activity_at', 'owner_id', ...(type === 'deal' ? ['amount', 'close_date', 'account_id', 'next_step', ...new Set(stages.flatMap((s) => s.needs_fields))] : [])])].filter((c) => d.field(type, c));
  const put = async (row: Row, to: string) => {
    hold(undefined); if (row[lane.name] === to) return;
    if (type === 'deal') { if (await move(row, to)) heard({ topic: 'deal.stage_changed', type: 'deal', id: row.id }); return; }
    if (info.change && await act(info.change, { [info.key]: row.id, version: row.version, change: { [lane.name]: to } }, { words: w.list.movedTo(to) })) heard({ topic: `${type}.changed`, type, id: row.id });
  };
  return <div className="board" role="region" aria-label={w.list.board}>{lanes.map((l) => <Column key={l.id} lane={l} lanes={lanes} field={lane} asked={{ ...asked, columns }} type={type} held={held} hold={hold} put={put} />)}{asking}</div>;
}
function Column({ lane: l, lanes, field, asked, type, held, hold, put }: { lane: Lane; lanes: Lane[]; field: Field; asked: Asked; type: string; held: Row | undefined; hold(r: Row | undefined): void; put(r: Row, to: string): Promise<void> }) {
  const w = useWords(), [over, set] = useState(false), [most, more] = useState(25), open = !l.kind || l.kind === 'open';
  const r = useAsk<{ rows: Row[]; next?: string; count: number; countIsExact: boolean }>('record.find', { ...asked, filter: joined([...partsOf(asked.filter), { field: field.name, is: '=', value: l.id }]), limit: Math.min(200, most), ...(type === 'deal' && open ? { sort: { field: 'close_date' } } : {}) });
  const drop = (e: DragEvent) => { e.preventDefault(); set(false); if (held) void put(held, l.id); }, can = held && held[field.name] !== l.id, rows = r.value?.rows.filter((x) => x[field.name] === l.id) ?? [];
  const sum = type === 'deal' && r.value && !r.value.next ? rows.reduce<Record<string, number>>((s, x) => { const m = x.amount as Money | null; return m ? { ...s, [m.currency]: (s[m.currency] ?? 0) + Number(m.amount) } : s; }, {}) : undefined;
  return <section className={`lane ${over && can ? 'over' : ''}`} aria-label={w.list.column(l.name, r.value?.count ?? 0)} onDragOver={(e) => { if (can) { e.preventDefault(); set(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) set(false); }} onDrop={drop}>
    <header><h2 className="cut">{l.name} <span className="soft num">{r.value ? r.value.count : ''}</span></h2>{sum && <span className="soft num small cut">{Object.entries(sum).map(([currency, n]) => money({ amount: String(n), currency }, true)).join(' + ')}</span>}</header>
    <ul>{r.value ? rows.map((x) => <Card key={x.id} row={x} type={type} field={field} lanes={lanes} hold={hold} put={put} isHeld={held?.id === x.id} open={open} />) : r.trouble ? <li><Failed trouble={r.trouble} again={r.again} /></li> : <li><Loading rows={4} /></li>}
      {r.value && !rows.length && <li className="soft small" style={{ padding: 8 }}>{w.list.emptyColumn}</li>}{r.value?.next && most < 200 && <li><Button look="plain" onClick={() => more((n) => n + 50)}>{w.common.more}</Button></li>}</ul></section>;
}
function Card({ row, type, field, lanes, hold, put, isHeld, open }: { row: Row; type: string; field: Field; lanes: Lane[]; hold(r: Row | undefined): void; put(r: Row, to: string): Promise<void>; isHeld: boolean; open: boolean }) {
  const w = useWords(), quiet = open && row.last_activity_at ? -daysTo(row.last_activity_at) : 0, late = open && row.close_date ? daysTo(row.close_date) < 0 : false, lead = row.company ?? row.$names?.account_id;
  return <li className={`card ${isHeld ? 'moved' : ''}`} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', row.id); hold(row); }} onDragEnd={() => hold(undefined)}>
    <h3 className="cut"><Link to={recordTo(type, row.id)} draggable={false}>{titleIn(row)}</Link></h3>{lead && <span className="soft small cut">{lead}</span>}
    <div className="foot">{isMoney(row.amount) && <span className="num strong">{money(row.amount)}</span>}{row.priority && ['high', 'urgent'].includes(row.priority) && <Badge tone={row.priority === 'urgent' ? 'hot' : 'wait'}>{row.priority}</Badge>}{row.close_date && <span className={`num small row ${late ? 'hot' : 'soft'}`} style={{ gap: 4 }} title={w.list.late}><CalendarClock size={13} aria-hidden />{day(row.close_date)}</span>}<span className="grow" />
      {row.owner_id && <Face by={{ type: 'app_user', id: row.owner_id, name: row.$names?.owner_id ?? '' }} />}<Menu words={w.list.moveTo} icon={ArrowRightLeft} only end items={[{ head: w.list.moveTo }, ...lanes.filter((l) => l.id !== row[field.name]).map((l) => ({ words: l.name, run: () => void put(row, l.id) }))]} /></div>
    {type === 'deal' && open && (quiet > 13 ? <span className="hot small">{w.list.quiet(quiet)}</span> : row.next_step ? <span className="small cut">{row.next_step}</span> : <span className="soft small">{w.list.noStep}</span>)}</li>;
}
