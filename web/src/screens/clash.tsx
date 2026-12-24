// Two people changed the same value. Both stand next to each other, and the person decides.
import { useState } from 'react';
import { ask } from '../data/api.ts';
import type { Field } from '../data/defs.tsx';
import { useAsk } from '../data/store.ts';
import { Button, Shown, Who, When } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { useDo } from '../ui/toast.tsx';
import { Value } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';

export interface Fight { type: string; id: string; field: Field; mine: unknown; action: string; key: string }
export function Clash({ fight: f, onClose }: { fight: Fight; onClose(): void }) {
  const w = useWords(), act = useDo(), now = useAsk('record.get', { type: f.type, id: f.id }), last = useAsk('record.history', { record: { type: f.type, id: f.id }, field: f.field.name, limit: 1 }).value?.changes[0], [busy, work] = useState(false);
  const mine = async () => { work(true); const r = await ask('record.get', { type: f.type, id: f.id }); if (await act(f.action, { [f.key]: f.id, version: r.version, change: { [f.field.name]: f.mine } })) onClose(); work(false); };
  return <Dialog title={w.clash.title} onClose={onClose} footer={<><Button onClick={() => { now.again(); onClose(); }}>{w.clash.keepTheirs}</Button><Button look="main" busy={busy} onClick={() => void mine()}>{w.clash.takeMine}</Button></>}>
    <Shown of={now} rows={2}>{(v: any) => <div className="col gap4"><p>{w.clash.text}</p><dl className="fields two"><div className="col"><dt className="soft">{w.clash.theirs}</dt><dd className="strong"><Value field={f.field} value={v.record[f.field.name]} name={v.record.$names?.[f.field.name]} /></dd>{last && <dd className="small row"><Who by={last.by} /><When at={last.at} className="soft" /></dd>}</div><div className="col"><dt className="soft">{w.clash.mine}</dt><dd className="strong"><Value field={f.field} value={f.mine} /></dd></div></dl></div>}</Shown></Dialog>;
}
