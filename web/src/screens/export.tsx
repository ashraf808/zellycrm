import { useState } from 'react';
import { useDefs } from '../data/defs.tsx';
import { Button } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import type { Filter } from '../ui/filter.tsx';
import { Choose, Labelled } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { JobLine } from '../ui/work.tsx';
import { useWords } from '../words/index.tsx';

export default function Export({ type, filter, columns, onClose }: { type: string; filter: Filter; columns: string[]; onClose(): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), [format, set] = useState('csv'), [job, run] = useState<string | undefined>(), [busy, work] = useState(false);
  const start = async () => { work(true); const r = await act('export.start', { type, filter, columns: columns.filter((c) => d.fields(type).some((f) => f.name === c)), format }, { quiet: true }); work(false); if (r?.jobId) run(r.jobId); else onClose(); };
  return <Dialog title={w.exporting.title} onClose={onClose} onSubmit={() => void start()} footer={job ? <Button look="main" onClick={onClose}>{w.common.close}</Button> : <><Button onClick={onClose}>{w.common.cancel}</Button><Button look="main" type="submit" busy={busy}>{w.exporting.start}</Button></>}>
    {job ? <JobLine id={job} /> : <div className="col gap3"><p className="soft">{w.exporting.help}</p><Labelled label={w.exporting.kind} needed>{(p) => <Choose {...p} value={format} empty={false} options={[{ value: 'csv', words: w.exporting.csv }, { value: 'xlsx', words: w.exporting.xlsx }]} onChange={(v) => set(v!)} />}</Labelled></div>}</Dialog>;
}
