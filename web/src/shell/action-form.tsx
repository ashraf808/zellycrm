// The form of any action. It is made from the action's own definition, shows first what would change, and says before a risky step what it means.
import { Info, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ACTIONS, type ActionInfo } from '../data/actions.gen.ts';
import { act, ask, Trouble, type Change, type Done, type Ref } from '../data/api.ts';
import { FORMS } from '../data/forms.gen.ts';
import { iconOf } from '../data/kinds.ts';
import { inputOf, nameWords, OWN, picksVersion, startFor, typeOfId } from '../data/shapes.ts';
import { Button, wordsOf } from '../ui/base.tsx';
import { Answer } from '../ui/answer.tsx';
import { Boxes } from '../ui/boxes.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { perform } from '../ui/toast.tsx';
import { useWords } from '../words/index.tsx';
import { Changes, JobLine, Once } from '../ui/work.tsx';

/** The words of an action name other actions and boxes the way programs do. People read what they are called on the screen. */
const forPeople = (text: string, labels: Record<string, string>): string => text.replace(/(?<![{\w.])[a-z_]+\.[a-z_]+\b(?!\})/g, (n) => { const a = ACTIONS.find((x) => x.name === n); return a ? `"${a.title}"` : n; }).replace(/(?<![{\w.])[a-z]+(?:[A-Z][a-z]+)+\b/g, (n) => `"${nameWords(n, labels)}"`);

export default function ActionForm({ action, about, start, title, names, only, onClose, onDone, run }: { action: Pick<ActionInfo, 'name' | 'title' | 'risk' | 'noUndo'>; about?: Ref; start?: Record<string, unknown>; title?: string; /** Other words for some boxes. */ names?: Record<string, string>; /** Shows just these boxes. */ only?: string[]; onClose(): void; onDone?(d: Done): void; /** The words on the button. */ run?: string }) {
  // What gets saved has no box for itself: a new one has no name yet, and one that is changed was opened from its row.
  const w = useWords(), form = FORMS[action.name], own = action.name.split('.')[0]!, itself = OWN[own] ?? own, shape = useMemo(() => inputOf(action.name).filter(([k, t, needed]) => (!only || only.includes(k)) && !(t === 'id' && !needed && typeOfId(action.name, k, {}) === itself && (action.name.endsWith('.save') || start?.[k]))), [action.name]), [values, set] = useState<Record<string, any>>(() => ({ ...(shape.some(([k, , needed]) => k === 'isOn' && !needed) ? { isOn: true } : {}), ...startFor(action.name, about), ...start })), [bad, wrong] = useState<Record<string, string>>({}), [note, say] = useState(''), [busy, work] = useState<'' | 'try' | 'do'>(''), [seen, look] = useState<Change[] | undefined>(), [done, finish] = useState<Done | undefined>(), [key, fresh] = useState(() => crypto.randomUUID());
  const reads = action.risk === 'read', [answer, tell] = useState<unknown>(), verb = action.name.split('.')[1]!;
  // What the open record gives needs no box. It is named, and somebody who means another one can still choose.
  const given = useMemo(() => (about?.name ? shape.filter(([k, t]) => (t === 'id' || t === 'ref') && startFor(action.name, about)[k] !== undefined).map(([k]) => k) : []), [action.name, about?.id]), [another, choose] = useState(false), Mark = about && iconOf(about.type);
  const versioned = !reads && !picksVersion(action.name) && inputOf(action.name).some(([k]) => k === 'version'), idKey = inputOf(action.name).find(([k, t]) => t === 'id' && k !== 'ownerId')?.[0], id = idKey && values[idKey];
  // Somebody who changes a record says which version they looked at, so nobody's work gets lost.
  useEffect(() => { if (versioned && id) void ask('record.get', { type: itself, id }).then((r) => set((v) => ({ ...v, version: r.version })), () => undefined); }, [id]);
  const change = (v: Record<string, unknown>) => { set(v); look(undefined); fresh(crypto.randomUUID()); };
  const full = () => { const left = Object.fromEntries(shape.filter(([k, t, needed]) => needed && (k !== 'version' || !versioned) && (values[k] === undefined || values[k] === '') && !['filter', 'bool', 'list', 'ids', 'map'].includes(String(t))).map(([k]) => [k, w.form.needed])); wrong(left); return !Object.keys(left).length; };
  // Yes or no that nobody ticked means no, and a condition that nobody wrote means always.
  const input = () => ({ ...Object.fromEntries(shape.filter(([k, t, needed]) => needed && values[k] === undefined).flatMap(([k, t]) => (t === 'bool' ? [[k, false]] : t === 'filter' || t === 'map' ? [[k, {}]] : t === 'list' || t === 'ids' || Array.isArray(t) ? [[k, []]] : []))), ...values });
  const failed = (e: unknown) => { if (e instanceof Trouble && e.p.fields?.length) { wrong(Object.fromEntries(e.p.fields.map((f) => [f.field, f.why]))); const known = new Set(shape.map(([k]) => k)); say(e.p.fields.every((f) => known.has(f.field.split('.')[0]!)) ? '' : wordsOf(e)); } else say(wordsOf(e)); };
  const tryIt = async () => { if (!full()) return; work('try'); say(''); try { const r = await act(action.name, input(), { tryOnly: true }); look(r.kind === 'preview' || r.kind === 'waits' ? r.changes : []); } catch (e) { failed(e); } work(''); };
  // A question needs no yes and no key. Without anything to fill in, it is asked at once.
  const askIt = async () => { if (!full()) return; work('do'); say(''); try { tell(await ask(action.name, input())); } catch (e) { tell(undefined); failed(e); } work(''); };
  useEffect(() => { if (reads && !shape.some(([, , needed]) => needed)) void askIt(); }, []);
  const doIt = async () => { if (reads) { await askIt(); return; } if (!full()) return; work('do'); say(''); try { const r = await perform(w, action.name, input(), { mine: true, key }); if (r) { onDone?.(r); if (r.once || r.jobId) finish(r); else onClose(); } else onClose(); } catch (e) { failed(e); } work(''); };
  // The first sentence says what it does. Everything else is there for whoever wants it.
  const [, about1, more] = /^(.*?[.!?])(?:\s+(.*))?$/s.exec(forPeople(form?.about ?? '', w.inputs)) ?? [undefined, form?.about, ''];
  if (done) return <Dialog title={title ?? action.title} onClose={onClose} footer={<Button look="main" onClick={onClose}>{w.common.close}</Button>}>{done.once && <Once values={done.once} />}{done.jobId && <JobLine id={done.jobId} />}</Dialog>;
  return <Dialog title={title ?? action.title} onClose={onClose} onSubmit={() => void doIt()} wide={reads || shape.some(([, t]) => Array.isArray(t))}
    footer={reads ? <><Button onClick={onClose}>{w.common.close}</Button><Button type="submit" look="main" busy={busy === 'do'}>{w.form.ask}</Button></> : <><Button look="plain" busy={busy === 'try'} onClick={() => void tryIt()}>{w.form.tryIt}</Button><span className="grow" /><Button onClick={onClose}>{w.common.cancel}</Button><Button type="submit" look="main" busy={busy === 'do'}>{run ?? w.form.runs[verb] ?? w.verbs[action.name] ?? w.form.run}</Button></>}>
    <div className="col gap4">
      {about1 && !title && <div className="soft"><p>{about1}</p>{more && <details><summary>{w.form.more}</summary><p>{more}</p></details>}</div>}
      {action.risk === 'external' && <div className="notice"><Info size={16} aria-hidden /><span>{w.form.leaves}{action.noUndo ? ` ${w.form.noUndo}.` : ''}</span></div>}
      {action.risk === 'restricted' && <div className="notice"><TriangleAlert size={16} aria-hidden /><span>{w.form.restricted}{action.noUndo ? ` ${w.form.noUndo}: ${action.noUndo}.` : ''}</span></div>}
      {given.length > 0 && !another && Mark && <div className="row"><Mark size={16} aria-hidden className="soft" /><span className="unseen">{w.form.about}</span><strong className="cut grow">{about!.name}</strong><Button look="plain" onClick={() => choose(true)}>{w.form.other}</Button></div>}
      <Boxes shape={another ? shape : shape.filter(([k]) => !given.includes(k))} value={values} onChange={change} scene={{ action: action.name, values, bad, names: names ?? {} }} />
      {Object.entries(bad).filter(([k]) => !shape.some(([n]) => n === k || k.startsWith(`${n}.`))).map(([k, v]) => <p key={k} className="bad">{nameWords(k)}: {v}</p>)}
      {note && <div className="notice hot" role="alert"><TriangleAlert size={16} aria-hidden /><span>{note}</span></div>}
      {answer !== undefined && <section aria-live="polite"><h3>{w.form.answer}</h3><Answer value={answer} /></section>}
      {seen && <section aria-label={w.form.wouldChange}><h3>{w.form.wouldChange}</h3><Changes list={seen} /></section>}
    </div></Dialog>;
}
