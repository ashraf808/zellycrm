// Changes to many records at once. The product tries them first and shows a sample. One yes starts the work, and one undo takes all of it back.
import { Trash2, UserRound, X } from 'lucide-react';
import { useState } from 'react';
import { act as doAct, ask, type Change } from '../data/api.ts';
import { useDefs, type Field } from '../data/defs.tsx';
import type { KindInfo } from '../data/kinds.ts';
import { Button, wordsOf } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Opens } from '../ui/float.tsx';
import { Choose, FieldInput, Labelled, Picker, titleIn } from '../ui/inputs.tsx';
import { say, useDo } from '../ui/toast.tsx';
import { Changes, JobLine } from '../ui/work.tsx';
import { useWords } from '../words/index.tsx';
import { isFixed, type Row } from './grid.tsx';

interface Card { approvalId: string; seen?: string; changes: (Change & { call?: number })[]; batch?: { calls: number; problems?: { why: string }[] } }
export default function Bulk({ type, picked, info, clear }: { type: string; picked: Row[]; info: KindInfo; clear(): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), [card, show] = useState<Card | undefined>(), [busy, work] = useState(false), [job, run] = useState<string | undefined>(), refs = picked.map((r) => ({ type, id: r.id }));
  const prepare = async (action: string, inputs: object[], close: () => void) => {
    work(true); try { const r = await doAct('batch.prepare', { action, inputs }); if (r.kind === 'done') { const l = await ask<{ waiting: Card[] }>('approval.list', { limit: 200 }), c = l.waiting.find((x) => x.approvalId === r.record.id); if (c) { close(); show(c); } } } catch (e) { say({ words: wordsOf(e), bad: true }); } work(false);
  };
  const yes = async () => { work(true); const r = await act('approval.decide', { approvalId: card!.approvalId, answer: 'yes', ...(card!.seen ? { seen: card!.seen } : {}) }, { quiet: true }); if (r) { const id = r.jobId ?? (r.saved as { batchId?: string; input?: { batchId?: string } }).input?.batchId; if (id) run(id); else { say({ words: w.done.started }); clear(); } } work(false); };
  const no = () => { if (card && !job) void act('approval.decide', { approvalId: card.approvalId, answer: 'no' }, { quiet: true }); show(undefined); if (job) { run(undefined); clear(); } };
  return <div className="bulk" role="region" aria-label={w.common.actions}><strong role="status">{w.list.selected(picked.length)}</strong>
    {info.change && d.may('batch.prepare') && d.may(info.change) && <Opens words={w.list.changeField}>{(close) => <OneField type={type} busy={busy} onSave={(f, value) => void prepare(info.change!, picked.map((r) => ({ [info.key]: r.id, version: r.version, change: { [f.name]: value } })), close)} />}</Opens>}
    {d.may('record.change_owner') && d.field(type, 'owner_id') && <Opens icon={UserRound} words={w.list.giveTo}>{(close) => <div style={{ width: 260 }}><Labelled label={w.list.giveTo} needed>{(p) => <Picker {...p} type="app_user" autoFocus onPick={(u) => { if (u) void act('record.change_owner', { records: refs, ownerId: u.id }).then((r) => { if (r) { close(); clear(); } }); }} />}</Labelled></div>}</Opens>}
    {d.may('batch.prepare') && d.may('record.delete') && <Button look="risky" icon={Trash2} busy={busy} onClick={() => void prepare('record.delete', picked.map((r) => ({ record: { type, id: r.id }, version: r.version })), () => undefined)}>{w.list.del}</Button>}
    <span className="grow" /><Button look="plain" icon={X} onClick={clear}>{w.list.clear}</Button>
    {card && <Dialog wide title={w.list.bulkTitle(card.batch?.calls ?? picked.length)} onClose={no} footer={job ? <Button look="main" onClick={no}>{w.common.close}</Button> : <><Button onClick={no}>{w.common.cancel}</Button><Button look="main" busy={busy} onClick={() => void yes()}>{w.list.bulkGo(card.batch?.calls ?? picked.length)}</Button></>}>
      <div className="col gap4">{job ? <JobLine id={job} words={w.list.bulkRuns} /> : <><p className="soft">{w.list.bulkLook}</p>{(card.batch?.calls ?? 0) > 300 && <p className="soft">{w.list.sample(300, card.batch!.calls)}</p>}{card.batch?.problems?.length ? <p className="hot">{w.list.bulkBad(card.batch.problems.length)}: {card.batch.problems[0]!.why}</p> : null}</>}<Changes list={card.changes.map((c) => ({ ...c, record: { ...c.record, name: c.record.name ?? titleIn(picked.find((p) => p.id === c.record.id) ?? {}) } }))} /></div></Dialog>}</div>;
}
function OneField({ type, onSave, busy }: { type: string; onSave(f: Field, v: unknown): void; busy: boolean }) {
  const w = useWords(), d = useDefs(), all = d.fields(type).filter((f) => !isFixed(f) && f.name !== 'owner_id' && f.name !== 'name'), [name, pick] = useState<string | null>(null), [value, set] = useState<unknown>(null), f = all.find((x) => x.name === name);
  return <form className="col gap3" style={{ width: 280 }} onSubmit={(e) => { e.preventDefault(); if (f) onSave(f, value); }}><Labelled label={w.list.field} needed>{(p) => <Choose {...p} value={name} empty={w.common.choose} options={all.map((x) => ({ value: x.name, words: x.label }))} onChange={(v) => { pick(v); set(null); }} />}</Labelled>
    {f && <Labelled label={w.list.value} help={value === null ? w.list.empties : undefined}>{(p) => <FieldInput {...p} field={f} value={value} onChange={set} />}</Labelled>}<Button type="submit" look="main" busy={busy} disabled={!f}>{w.form.tryIt}</Button></form>;
}
