// What an action did or would do: values before and after, long work that runs, and values that are shown only once.
import { Copy, Download, KeyRound, Pause, Play, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ask, type Change } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { allAgain, useAsk } from '../data/store.ts';
import { nameWords } from '../data/shapes.ts';
import { useWords } from '../words/index.tsx';
import { Button } from './base.tsx';
import { say, useDo } from './toast.tsx';
import { useNamesOf } from './filter.tsx';
import { plainValue } from './value.tsx';

const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v);
/** The value of a field in words. A linked record shows its name. */
export function Told({ type, field, value }: { type: string; field: string; value: unknown }) {
  const w = useWords(), d = useDefs(), f = d.field(type, field), names = useNamesOf(isId(value) ? f?.settings.to ?? undefined : undefined, isId(value) ? [value] : []);
  if (f?.settings.to === 'stage' && isId(value)) return <>{d.stages.find((s) => s.id === value)?.name ?? '…'}</>;
  return <>{isId(value) ? names[value] ?? '…' : plainValue(w, value, f)}</>;
}
/** Values before and after, record by record. */
export function Changes({ list, most = 60 }: { list: readonly Change[]; most?: number }) {
  const w = useWords(), d = useDefs(), shown = list.filter((c) => c.from !== c.to).slice(0, most), of = new Map<string, Change[]>();
  if (!shown.length) return <p className="soft">{w.form.nothingChanges}</p>;
  for (const c of shown) { const k = `${c.record.type} ${c.record.id}`; of.set(k, [...(of.get(k) ?? []), c]); }
  return <div className="col gap4">{[...of.values()].map((l, n) => { const r = l[0]!.record, kind = d.kinds.get(r.type)?.label ?? nameWords(r.type); return <div key={n}><p className="small soft">{kind}{r.name ? ` · ${r.name}` : ''}</p><div className="diff" role="table" aria-label={kind}><span className="h" role="columnheader">{w.audit.what}</span><span className="h" role="columnheader">{w.approvals.now}</span><span className="h" role="columnheader">{w.approvals.then}</span>
    {l.map((c, i) => <Row key={i} c={c} type={r.type} />)}</div></div>; })}{list.length > most && <p className="soft">{w.common.moreThan(most)}</p>}</div>;
}
function Row({ c, type }: { c: Change; type: string }) {
  const d = useDefs(), w = useWords(), made = c.field === 'created';
  return <><span role="cell">{made ? w.form.newOne : c.label ?? d.field(type, c.field)?.label ?? nameWords(c.field)}</span><span role="cell" className="old">{made ? '' : <Told type={type} field={c.field} value={c.from} />}</span><span role="cell" className="new">{made ? '' : <Told type={type} field={c.field} value={c.to} />}</span></>;
}
export function Once({ values }: { values: Record<string, string> }) {
  const w = useWords();
  return <div className="col gap3"><div className="notice"><KeyRound size={16} aria-hidden /><span>{w.form.key}</span></div>{Object.entries(values).map(([k, v]) => <div key={k} className="field"><span className="label">{nameWords(k)}</span><span className="row"><code className="box wrap grow">{v}</code><Button icon={Copy} onClick={() => void navigator.clipboard.writeText(v).then(() => say({ words: w.common.copied }))}>{w.common.copy}</Button></span></div>)}</div>;
}
export interface Job { state: 'waiting' | 'running' | 'paused' | 'done' | 'failed'; done: number; all?: number; problems: number; fileId?: string; why?: string; undoRunId?: string }
/** A file opens through a link that is only good for a few minutes. */
export async function openFile(fileId: string): Promise<void> { const f = await ask<{ link: string }>('file.get_link', { fileId }); window.open(f.link, '_blank', 'noopener'); }
/** Long work, as it goes on. */
export function JobLine({ id, words, onDone }: { id: string; words?: string; onDone?(j: Job): void }) {
  const w = useWords(), act = useDo(), [back, put] = useState(false), r = useAsk<Job>('job.get', { jobId: id }), j = r.value, over = j && (j.state === 'done' || j.state === 'failed');
  useEffect(() => { if (over) { onDone?.(j); return; } const t = setInterval(() => r.again(), 1500); return () => clearInterval(t); }, [over, id]);
  if (!j) return <p className="soft" role="status">{w.common.loading}</p>;
  const share = j.all ? Math.min(1, j.done / j.all) : over ? 1 : 0;
  return <div className="col" role="status"><span className="row wide"><strong>{words && !over ? words : w.jobs[j.state]}</strong><span className="soft num">{j.all ? w.jobs.of(j.done, j.all) : j.done || ''}</span></span><span className="meter"><i style={{ width: `${share * 100}%` }} className={j.state === 'failed' ? 'full' : ''} /></span>
    {j.why && <span className="bad">{j.why}</span>}{j.problems > 0 && <span className="hot small">{w.jobs.problems(j.problems)}</span>}
    <span className="row">{!over && <Button icon={j.state === 'paused' ? Play : Pause} onClick={() => void act('job.pause', { jobId: id, isPaused: j.state !== 'paused' }, { quiet: true }).then(() => r.again())}>{j.state === 'paused' ? w.jobs.goOn : w.jobs.pause}</Button>}{j.fileId && <Button icon={Download} look="main" onClick={() => void openFile(j.fileId!)}>{w.jobs.download}</Button>}{j.undoRunId && !back && <Button icon={Undo2} onClick={() => void act('run.undo', { runId: j.undoRunId }, { words: w.common.undone }).then((x) => { if (x) { put(true); allAgain(); } })}>{w.common.undo}</Button>}{back && <span className="soft">{w.common.undone}</span>}</span></div>;
}
