// Every change of a record, run by run. What still can be put back has its button here, for as long as the server allows it.
import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import { ask, type Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { useAsk } from '../data/store.ts';
import { nameWords } from '../data/shapes.ts';
import { Button, Face, Shown, When, wordsOf } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { say, useDo } from '../ui/toast.tsx';
import { Told } from '../ui/work.tsx';
import { useWords } from '../words/index.tsx';

interface Line { at: string; field: string; from?: string; to?: string; by: Ref; runId: string }
interface Page { changes: Line[]; next?: string }
export default function Changed({ about, onClose }: { about: Ref; onClose(): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), r = useAsk<Page>('record.history', { record: { type: about.type, id: about.id }, limit: 100 }), [more, add] = useState<Page[]>([]), [busy, work] = useState('');
  const go = async (after: string) => { work('more'); try { const p = await ask<Page>('record.history', { record: { type: about.type, id: about.id }, limit: 100, after }); add((l) => [...l, p]); } catch (e) { say({ words: wordsOf(e), bad: true }); } work(''); };
  const undo = async (runId: string) => { work(runId); await act('run.undo', { runId }, { words: w.done.undone }); add([]); work(''); };
  return <Dialog side title={`${w.record.history}: ${about.name ?? ''}`} onClose={onClose}><Shown of={r}>{(v) => {
    const all = [...v.changes, ...more.flatMap((p) => p.changes)], next = (more.at(-1) ?? v).next, runs = [...Map.groupBy(all, (c) => c.runId)];
    if (!all.length) return <p className="soft">{w.record.noEntries}</p>;
    return <ol className="col gap4">{runs.map(([run, list]) => <li key={run} className="inset"><div className="row"><Face by={list[0]!.by} /><span className="grow">{list[0]!.by.name}<br /><When at={list[0]!.at} className="soft small" /></span>{d.may('run.undo') && <Button look="plain" icon={Undo2} busy={busy === run} onClick={() => void undo(run)}>{w.common.undo}</Button>}</div>
      <dl style={{ marginTop: 6 }}>{list.map((c, i) => <div key={i} style={{ paddingTop: 4 }}><dt className="soft small">{c.field === 'created' ? w.form.newOne : d.field(about.type, c.field)?.label ?? nameWords(c.field)}</dt>{c.field !== 'created' && <dd className="wrap"><span className="soft"><Told type={about.type} field={c.field} value={c.from} /></span> → <Told type={about.type} field={c.field} value={c.to} /></dd>}</div>)}</dl></li>)}
      {next && <li><Button busy={busy === 'more'} onClick={() => void go(next)}>{w.common.more}</Button></li>}</ol>;
  }}</Shown></Dialog>;
}
