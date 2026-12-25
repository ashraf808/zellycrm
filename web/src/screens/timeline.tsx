// What happened with a record, newest first, and the place to write down what happens now.
import { CalendarDays, CheckSquare, FileText, Mail, MessageCircle, Pencil, Phone, StickyNote } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ask, type Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { day, today } from '../data/format.ts';
import { Button, Face, When } from '../ui/base.tsx';
import { fromLocal, Labelled, Picker, toLocal } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { plainValue } from '../ui/value.tsx';
import { Link } from '../route.tsx';
import { useWords } from '../words/index.tsx';
import type { Row } from './grid.tsx';

export interface Moment { at: string; kind: string; words: string; by: Ref; source?: Ref; change?: { field: string; label: string; from: unknown; to: unknown } }
/** One change in the words of the person who reads it. */
function Changed({ type, c }: { type: string; c: NonNullable<Moment['change']> }) { const w = useWords(), d = useDefs(), f = d.field(type, c.field); return <>{f?.label ?? c.label}: {plainValue(w, c.from, f)} → {plainValue(w, c.to, f)}</>; }
const PICTURE: Record<string, typeof Mail> = { email: Mail, call: Phone, meeting: CalendarDays, message: MessageCircle, task: CheckSquare, note: StickyNote, file: FileText, change: Pencil };
type Tab = 'note' | 'call' | 'meeting' | 'task' | 'email';
export function Timeline({ about, list, record, links, mail, may, gone, talksAbove }: { about: Ref; list: Moment[]; record: Row; links: Ref[]; mail: number; may(a: string): boolean; gone: boolean; /** Everything that was said stands above already, so this list begins with the changes. */ talksAbove?: boolean }) {
  const w = useWords(), [what, set] = useState<'all' | 'talk' | 'change'>(talksAbove ? 'change' : 'all'), shown = list.filter((m) => what === 'all' || (what === 'change') === (m.kind === 'change')), days = useMemo(() => { const out: { day: string; list: Moment[] }[] = []; for (const m of shown) { const d = toLocal(m.at).slice(0, 10); if (out.at(-1)?.day === d) out.at(-1)!.list.push(m); else out.push({ day: d, list: [m] }); } return out; }, [list, what]);
  return <section aria-label={w.record.timeline}>{!gone && may('activity.log') && about.type !== 'activity' && <Compose about={about} record={record} links={links} mail={mail} may={(a) => may(a) && !(talksAbove && a === 'mail.draft')} />}
    <h2>{w.record.timeline}<span className="segments" role="group" aria-label={w.list.filter}>{(['all', 'talk', 'change'] as const).map((k) => <button key={k} type="button" aria-pressed={what === k} onClick={() => set(k)}>{k === 'all' ? w.record.everything : k === 'talk' ? w.record.talk : w.record.changes}</button>)}</span></h2>
    {!shown.length && <p className="soft">{w.record.noEntries}</p>}
    <ol className="story">{days.map((d) => [<li key={d.day} className="daymark">{d.day === today() ? w.common.today : day(d.day)}</li>, ...d.list.map((m, i) => { const P = PICTURE[m.kind] ?? StickyNote, [first, ...rest] = m.words.split('\n'); return <li key={`${d.day}${i}`} className={m.kind === 'change' ? 'change' : ''}><Face by={m.by} /><div><div className="meta"><P size={13} aria-hidden /><span>{m.by.name}</span><span className="unseen">, {w.log[m.kind as 'note'] ?? m.kind},</span><When at={m.at} /></div><div className="words">{m.change ? <Changed type={about.type} c={m.change} /> : m.kind === 'change' || m.kind === 'file' ? m.words : <>{m.source ? <Link className="strong" to={`/record/${m.source.type}/${m.source.id}`}>{first}</Link> : <span className="strong">{first}</span>}{rest.length > 0 && `\n${rest.join('\n')}`}</>}</div></div></li>; })])}</ol></section>;
}
function Compose({ about, record, links, mail, may }: { about: Ref; record: Row; links: Ref[]; mail: number; may(a: string): boolean }) {
  const w = useWords(), act = useDo(), [tab, pick] = useState<Tab>('note'), [text, set] = useState(''), [subject, title] = useState(''), [to, send] = useState(''), [when, at] = useState(''), [owner, give] = useState<Ref | null>(null), [mine, own] = useState(false), [busy, work] = useState(false), box = useRef<HTMLTextAreaElement>(null), key = useRef(crypto.randomUUID());
  const tabs: Tab[] = ['note', 'call', 'meeting', ...(may('task.create') ? ['task' as const] : []), ...(may('mail.draft') ? ['email' as const] : [])], records = [{ type: about.type, id: about.id }];
  const person = links.find((l) => l.type === 'contact');
  useEffect(() => { if (mail) { pick('email'); box.current?.focus(); } }, [mail]);
  useEffect(() => { if (tab === 'email' && !to) { if (record.email) send(record.email); else if (person) void ask('record.get', { type: 'contact', id: person.id }).then((r) => send((t) => t || r.record.email || ''), () => undefined); } }, [tab]);
  const clear = () => { set(''); title(''); at(''); give(null); own(false); key.current = crypto.randomUUID(); };
  const go = async (e: FormEvent, draftOnly = false) => {
    e.preventDefault(); if (!text.trim() && !subject.trim()) return; work(true); const [first, ...rest] = text.trim().split('\n'); let ok = false;
    if (tab === 'task') ok = Boolean(await act('task.create', { subject: text.trim(), records, ...(when ? { dueAt: fromLocal(when) } : {}), ...(owner ? { ownerId: owner.id } : {}) }, { key: key.current }));
    else if (tab === 'email') { const d = await act('mail.draft', { to: to.split(/[,;\s]+/).filter(Boolean), subject: subject.trim(), body: text, records }, { quiet: !draftOnly, key: key.current }); ok = Boolean(d) && (draftOnly || Boolean(await act('mail.send', { draftId: d!.record.id }, { words: w.mail.planned }))); }
    else ok = Boolean(await act('activity.log', { kind: tab, subject: first!.slice(0, 200), ...(rest.join('\n').trim() || first!.length > 200 ? { body: text.trim() } : {}), happenedAt: when ? fromLocal(when) : new Date().toISOString(), records, ...(mine ? { isPrivate: true } : {}) }, { words: w.log.saved, key: key.current }));
    if (ok) clear(); work(false);
  };
  return <form className="compose" onSubmit={(e) => void go(e)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void go(e as unknown as FormEvent); }}>
    <div role="tablist" aria-label={w.log.what} onKeyDown={(e) => { const i = tabs.indexOf(tab), n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -9; if (n > -9) { const t = tabs[(n + tabs.length) % tabs.length]!; pick(t); (e.currentTarget.children[tabs.indexOf(t)] as HTMLElement).focus(); } }}>{tabs.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} onClick={() => pick(t)}>{w.log[t]}</button>)}</div>
    {tab === 'email' && <><input className="plainbox" aria-label={w.mail.to} placeholder={w.mail.to} value={to} onChange={(e) => send(e.target.value)} /><input className="plainbox" aria-label={w.mail.subject} placeholder={w.mail.subject} value={subject} onChange={(e) => title(e.target.value)} /></>}
    <textarea ref={box} rows={tab === 'email' ? 5 : 1} aria-label={tab === 'task' ? w.log.whatTask : tab === 'call' ? w.log.whatCall : tab === 'email' ? w.mail.body : w.log.what} placeholder={tab === 'task' ? w.log.whatTask : tab === 'call' ? w.log.whatCall : tab === 'email' ? w.mail.body : w.log.what} value={text} onChange={(e) => set(e.target.value)} />
    {(text || subject || tab === 'email') && <div className="foot">{tab === 'task' ? <><Labelled label={w.log.due} hideLabel>{(p) => <input {...p} className="box" type="datetime-local" value={when} onChange={(e) => at(e.target.value)} />}</Labelled><Labelled label={w.list.giveTo} hideLabel>{(p) => <Picker {...p} type="app_user" placeholder={w.list.giveTo} value={owner?.id ?? null} name={owner?.name} onPick={give} />}</Labelled></>
      : tab !== 'email' && <><Labelled label={w.log.when} hideLabel>{(p) => <input {...p} className="box" type="datetime-local" max={toLocal(new Date(Date.now() + 60_000).toISOString())} value={when || toLocal(new Date().toISOString())} onChange={(e) => at(e.target.value)} />}</Labelled><label className="tick small"><input type="checkbox" checked={mine} onChange={(e) => own(e.target.checked)} />{w.log.isPrivate}</label></>}
      <span className="grow" />{tab === 'email' && <Button look="plain" disabled={busy || !to} onClick={(e) => void go(e as unknown as FormEvent, true)}>{w.mail.draft}</Button>}<Button type="submit" look="main" busy={busy} disabled={tab === 'email' ? !to || !subject.trim() || !text.trim() : !text.trim()}>{tab === 'task' ? w.log.saveTask : tab === 'email' ? w.mail.send : w.log.save}</Button></div>}
  </form>;
}
