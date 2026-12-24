// Who sees a record, and why. Sharing it with one more person is here too.
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import type { Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { useAsk } from '../data/store.ts';
import { Button, Shown } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Choose, Labelled, Picker } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { useWords } from '../words/index.tsx';

interface Why { maySee: boolean; mayChange: boolean; because: { rule: string; through?: Ref }[] }
export default function Access({ about, onClose }: { about: Ref; onClose(): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), [who, pick] = useState<Ref>(d.me.user), [level, set] = useState('read'), [busy, work] = useState(false), me = who.id === d.me.user.id;
  const r = useAsk<Why>('record.explain_access', { type: about.type, id: about.id, ...(me ? {} : { userId: who.id }) }, ['access']), ref = { type: about.type, id: about.id };
  const share = async (on: boolean) => { work(true); await act(on ? 'record.share' : 'record.unshare', { record: ref, userId: who.id, ...(on ? { access: level } : {}) }); r.again(); work(false); };
  return <Dialog title={w.record.whyAccess} onClose={onClose}><div className="col gap4">
    <Labelled label={w.who.person} needed>{(p) => <Picker {...p} type="app_user" value={who.id} name={who.name} onPick={(u) => pick(u ?? d.me.user)} />}</Labelled>
    <Shown of={r} rows={3}>{(v) => <><p className="row"><span className={v.maySee ? 'good' : 'hot'}>{v.maySee ? <Check size={16} aria-hidden /> : <X size={16} aria-hidden />}</span><strong>{v.maySee ? v.mayChange ? w.record.mayChange : w.record.maySee : w.record.mayNot}</strong></p>
      <ul className="items">{v.because.map((b, i) => <li key={i}><span className="grow">{b.rule}{b.through?.name ? <span className="soft"> · {b.through.name}</span> : null}</span></li>)}</ul>
      {!me && d.may('record.share') && <div className="row wraps"><Choose aria-label={w.record.shareWith} style={{ width: 'auto' }} value={level} empty={false} options={[{ value: 'read', words: w.record.read }, { value: 'write', words: w.record.write }]} onChange={(l) => set(l!)} /><Button look="main" busy={busy} onClick={() => void share(true)}>{w.record.shareWith}</Button>{v.maySee && d.may('record.unshare') && <Button busy={busy} onClick={() => void share(false)}>{w.record.stopShare}</Button>}</div>}</>}</Shown>
  </div></Dialog>;
}
