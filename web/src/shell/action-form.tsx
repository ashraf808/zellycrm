// The form of any action. It is made from the action's own definition, shows first what would change, and says before a risky step what it means.
import { Info, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ActionInfo } from '../data/actions.gen.ts';
import { act, ask, Trouble, type Change, type Done, type Ref } from '../data/api.ts';
import { FORMS } from '../data/forms.gen.ts';
import { inputOf, nameWords, OWN, startFor } from '../data/shapes.ts';
import { Button, wordsOf } from '../ui/base.tsx';
import { Answer } from '../ui/answer.tsx';
import { Boxes } from '../ui/boxes.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { perform } from '../ui/toast.tsx';
import { useWords } from '../words/index.tsx';
import { Changes, JobLine, Once } from '../ui/work.tsx';

export default function ActionForm({ action, about, start, title, names, only, onClose, onDone, run }: { action: Pick<ActionInfo, 'name' | 'title' | 'risk' | 'noUndo'>; about?: Ref; start?: Record<string, unknown>; title?: string; /** Other words for some boxes. */ names?: Record<string, string>; /** Shows just these boxes. */ only?: string[]; onClose(): void; onDone?(d: Done): void; /** The words on the button. */ run?: string }) {
  const w = useWords(), form = FORMS[action.name], shape = useMemo(() => inputOf(action.name).filter(([k]) => !only || only.includes(k)), [action.name]), [values, set] = useState<Record<string, any>>(() => ({ ...startFor(action.name, about), ...start })), [bad, wrong] = useState<Record<string, string>>({}), [note, say] = useState(''), [busy, work] = useState<'' | 'try' | 'do'>(''), [seen, look] = useState<Change[] | undefined>(), [done, finish] = useState<Done | undefined>(), [key, fresh] = useState(() => crypto.randomUUID());
  const reads = action.risk === 'read', [answer, tell] = useState<unknown>();
  const versioned = !reads && inputOf(action.name).some(([k]) => k === 'version'), own = action.name.split('.')[0]!, idKey = inputOf(action.name).find(([k, t]) => t === 'id' && k !== 'ownerId')?.[0], id = idKey && values[idKey];
  // Somebody who changes a record says which version they looked at, so nobody's work gets lost.
  useEffect(() => { if (versioned && id) void ask('record.get', { type: OWN[own] ?? own, id }).then((r) => set((v) => ({ ...v, version: r.version })), () => undefined); }, [id]);
  const change = (v: Record<string, unknown>) => { set(v); look(undefined); fresh(crypto.randomUUID()); };
  const full = () => { const left = Object.fromEntries(shape.filter(([k, t, needed]) => needed && k !== 'version' && (values[k] === undefined || values[k] === '') && !['filter', 'bool', 'list', 'ids', 'map'].includes(String(t))).map(([k]) => [k, w.form.needed])); wrong(left); return !Object.keys(left).length; };
  // Yes or no that nobody ticked means no, and a condition that nobody wrote means always.
  const input = () => ({ ...Object.fromEntries(shape.filter(([k, t, needed]) => needed && values[k] === undefined).flatMap(([k, t]) => (t === 'bool' ? [[k, false]] : t === 'filter' || t === 'map' ? [[k, {}]] : t === 'list' || t === 'ids' || Array.isArray(t) ? [[k, []]] : []))), ...values });
  const failed = (e: unknown) => { if (e instanceof Trouble && e.p.fields?.length) { wrong(Object.fromEntries(e.p.fields.map((f) => [f.field, f.why]))); const known = new Set(shape.map(([k]) => k)); say(e.p.fields.every((f) => known.has(f.field.split('.')[0]!)) ? '' : wordsOf(e)); } else say(wordsOf(e)); };
  const tryIt = async () => { if (!full()) return; work('try'); say(''); try { const r = await act(action.name, input(), { tryOnly: true }); look(r.kind === 'preview' || r.kind === 'waits' ? r.changes : []); } catch (e) { failed(e); } work(''); };
  // A question needs no yes and no key. Without anything to fill in, it is asked at once.
  const askIt = async () => { if (!full()) return; work('do'); say(''); try { tell(await ask(action.name, input())); } catch (e) { tell(undefined); failed(e); } work(''); };
  useEffect(() => { if (reads && !shape.some(([, , needed]) => needed)) void askIt(); }, []);
  const doIt = async () => { if (reads) { await askIt(); return; } if (!full()) return; work('do'); say(''); try { const r = await perform(w, action.name, input(), { mine: true, key }); if (r) { onDone?.(r); if (r.once || r.jobId) finish(r); else onClose(); } else onClose(); } catch (e) { failed(e); } work(''); };
  if (done) return <Dialog title={title ?? action.title} onClose={onClose} footer={<Button look="main" onClick={onClose}>{w.common.close}</Button>}>{done.once && <Once values={done.once} />}{done.jobId && <JobLine id={done.jobId} />}</Dialog>;
  return <Dialog title={title ?? action.title} onClose={onClose} onSubmit={() => void doIt()} wide={reads || shape.some(([, t]) => Array.isArray(t))}
    footer={reads ? <><Button onClick={onClose}>{w.common.close}</Button><Button type="submit" look="main" busy={busy === 'do'}>{w.form.ask}</Button></> : <><Button look="plain" busy={busy === 'try'} onClick={() => void tryIt()}>{w.form.tryIt}</Button><span className="grow" /><Button onClick={onClose}>{w.common.cancel}</Button><Button type="submit" look="main" busy={busy === 'do'}>{run ?? w.form.run}</Button></>}>
    <div className="col gap4">
      {form?.about && !title && <p className="soft">{form.about}</p>}
      {action.risk === 'external' && <div className="notice"><Info size={16} aria-hidden /><span>{w.form.leaves}{action.noUndo ? ` ${w.form.noUndo}.` : ''}</span></div>}
      {action.risk === 'restricted' && <div className="notice"><TriangleAlert size={16} aria-hidden /><span>{w.form.restricted}{action.noUndo ? ` ${w.form.noUndo}: ${action.noUndo}.` : ''}</span></div>}
      <Boxes shape={shape} value={values} onChange={change} scene={{ action: action.name, values, bad, names: names ?? {} }} />
      {Object.entries(bad).filter(([k]) => !shape.some(([n]) => n === k || k.startsWith(`${n}.`))).map(([k, v]) => <p key={k} className="bad">{nameWords(k)}: {v}</p>)}
      {note && <div className="notice hot" role="alert"><TriangleAlert size={16} aria-hidden /><span>{note}</span></div>}
      {answer !== undefined && <section aria-live="polite"><h3>{w.form.answer}</h3><Answer value={answer} /></section>}
      {seen && <section aria-label={w.form.wouldChange}><h3>{w.form.wouldChange}</h3><Changes list={seen} /></section>}
    </div></Dialog>;
}
