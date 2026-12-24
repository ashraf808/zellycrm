// A file becomes records in three steps: choose it, see what would happen, and start. Nothing is saved before the last one.
import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { ask, upload } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { Button, wordsOf } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Choose } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { JobLine } from '../ui/work.tsx';
import { useWords } from '../words/index.tsx';
import { isFixed } from './grid.tsx';

interface Tried { rowsRead: number; wouldAdd: number; wouldChange: number; columns: { column: string; field?: string; sureness: number }[]; problems: { row: number; column: string; why: string }[]; jobId: string; rowsChecked: number }
export default function Import({ type, onClose }: { type: string; onClose(): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), [file, take] = useState<{ uploadId: string; name: string } | undefined>(), [tried, set] = useState<Tried | undefined>(), [map, change] = useState<Record<string, string | null>>({}), [job, run] = useState<string | undefined>(), [busy, work] = useState(false), [bad, say] = useState('');
  const look = async (uploadId: string, mapping?: Record<string, string | null>) => { work(true); say(''); try { const r = await ask<Tried>('import.preview', { uploadId, type, ...(mapping ? { mapping } : {}) }); set(r); change(Object.fromEntries(r.columns.map((c) => [c.column, c.field ?? null]))); } catch (e) { say(wordsOf(e)); } work(false); };
  const pick = async (f: File | undefined) => { if (!f) return; work(true); say(''); try { const u = await upload(f); take(u); await look(u.uploadId); } catch (e) { say(wordsOf(e)); work(false); } };
  const start = async () => { work(true); const r = await act('import.start', { jobId: tried!.jobId }, { quiet: true }); work(false); if (r?.jobId) run(r.jobId); else onClose(); };
  const fields = d.fields(type).filter((f) => !isFixed(f) || f.name === 'stage_id'), dirty = tried && tried.columns.some((c) => (c.field ?? null) !== map[c.column]);
  return <Dialog wide title={w.importing.title} onClose={onClose} footer={job ? <Button look="main" onClick={onClose}>{w.common.close}</Button> : tried ? <><Button onClick={onClose}>{w.common.cancel}</Button>{dirty ? <Button look="main" busy={busy} onClick={() => void look(file!.uploadId, map)}>{w.importing.check}</Button> : <Button look="main" busy={busy} disabled={tried.wouldAdd + tried.wouldChange === 0} onClick={() => void start()}>{w.importing.start}</Button>}</> : <Button onClick={onClose}>{w.common.cancel}</Button>}>
    {job ? <JobLine id={job} /> : <div className="col gap4">
      {!tried && <label className="state" style={{ border: '1px dashed var(--edge)', borderRadius: 'var(--r3)', width: '100%', maxWidth: 'none', cursor: 'pointer' }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}><FileUp size={28} strokeWidth={1.5} aria-hidden /><h3>{busy ? w.common.loading : w.importing.pick}</h3><p>{w.importing.help}</p><input type="file" accept=".csv,.xlsx,text/csv" className="unseen" onChange={(e) => void pick(e.target.files?.[0])} /></label>}
      {bad && <p className="bad" role="alert">{bad}</p>}
      {tried && <><p><strong>{w.importing.would(tried.wouldAdd, tried.wouldChange)}</strong> <span className="soft">{file!.name}, {w.common.records(tried.rowsRead)}</span></p>
        <div className="diff" style={{ gridTemplateColumns: '1fr 1fr' }}><span className="h">{w.importing.column}</span><span className="h">{w.importing.field}</span>{tried.columns.map((c) => [<span key={c.column}>{c.column}</span>, <span key={`${c.column}f`}><Choose aria-label={c.column} value={map[c.column] ?? null} empty={w.importing.leave} options={fields.map((f) => ({ value: f.name, words: f.label }))} onChange={(v) => change((m) => ({ ...m, [c.column]: v }))} /></span>])}</div>
        {tried.problems.length > 0 && <section><h3>{w.importing.problems}</h3><ul className="small">{tried.problems.slice(0, 12).map((p, i) => <li key={i}><span className="soft">{w.importing.row(p.row)}, {p.column}:</span> {p.why}</li>)}</ul>{tried.problems.length > 12 && <p className="soft small">{w.common.moreThan(12)}</p>}</section>}</>}
    </div>}</Dialog>;
}
