// Everything that waits for a yes. Each card shows what will change, why, what it rests on, and whether it can be put back.
import { ArrowLeft, Check, CircleCheckBig, UserRoundCheck, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ACTIONS } from '../data/actions.gen.ts';
import { act, Trouble, type Change, type Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { ago, time } from '../data/format.ts';
import { nameWords } from '../data/shapes.ts';
import { heard, useAsk } from '../data/store.ts';
import { go, Link, usePlace } from '../route.tsx';
import { Badge, Button, Empty, Face, Shown, wordsOf } from '../ui/base.tsx';
import { say } from '../ui/toast.tsx';
import { plainValue, recordTo, toneOf } from '../ui/value.tsx';
import { Changes, JobLine } from '../ui/work.tsx';
import { useWords } from '../words/index.tsx';

const OfferIn = lazy(async () => ({ default: (await import('./quote.tsx')).OfferIn }));
const ActionForm = lazy(() => import('../shell/action-form.tsx'));
export interface Card { approvalId: string; kind: 'one' | 'batch' | 'request'; status: string; title: string; record?: Ref; changes: (Change & { value?: unknown })[]; askedBy: Ref; why: string; evidence?: Record<string, unknown>[]; canUndo?: boolean; batch?: { batchId: string; calls: number; sample?: number[]; problems?: { call?: number; why: string }[] }; dueAt?: string; seen?: string }
export default function Approvals() {
  const w = useWords(), d = useDefs(), place = usePlace(), done = place.q.get('show') === 'answered', want = place.q.get('card'), r = useAsk<{ waiting: Card[]; next?: string }>('approval.list', { limit: 100, ...(done ? { status: 'decided' } : {}) }, ['approval', 'approval_request']), [away, name] = useState(false), list = useMemo(() => r.value?.waiting ?? [], [r.value]), at = list.findIndex((c) => c.approvalId === want), card = list[at] ?? (matchMedia('(min-width: 861px)').matches ? list[0] : undefined), stack = useRef<HTMLDivElement>(null);
  const open = (c: Card | undefined) => go(`/approvals?${done ? 'show=answered&' : ''}${c ? `card=${c.approvalId}` : ''}`.replace(/[?&]$/, ''), { replace: true });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select, dialog, [role="menu"]')) return;
      const n = list.findIndex((c) => c.approvalId === card?.approvalId), to = e.key === 'j' ? n + 1 : e.key === 'k' ? n - 1 : -1; if (to >= 0 && list[to]) { e.preventDefault(); open(list[to]); requestAnimationFrame(() => stack.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })); }
      if (e.key === 'y' || e.key === 'n') document.getElementById(`answer-${e.key}`)?.click();
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [list, card?.approvalId]);
  // After an answer the next card opens by itself, so a pile is done in one go.
  const next = () => { const n = list.findIndex((c) => c.approvalId === card?.approvalId); open(list[n + 1] ?? list[n - 1]); };
  return <div className="list"><div className="head"><h1>{w.approvals.title}</h1><span className="segments" role="group" aria-label={w.list.view}><button type="button" aria-pressed={!done} onClick={() => go('/approvals', { replace: true })}>{w.approvals.waiting}</button><button type="button" aria-pressed={done} onClick={() => go('/approvals?show=answered', { replace: true })}>{w.approvals.done}</button></span><span className="grow" /><span className="soft small wide-only">{list.length > 1 && !done ? w.approvals.keys : ''}</span>{d.may('approval.delegate') && <Button icon={UserRoundCheck} onClick={() => name(true)}>{w.approvals.away}</Button>}</div>
    <Shown of={r}>{() => (!list.length ? <Empty icon={CircleCheckBig} title={done ? w.state.nothingHere : w.approvals.none}>{done ? undefined : w.approvals.noneHelp}</Empty>
      : <div className="desk" data-open={Boolean(at >= 0)}><div className="stack" ref={stack} role="list" aria-label={w.approvals.title}>{list.map((c) => <div key={c.approvalId} role="listitem"><button type="button" className="pick" aria-current={c.approvalId === card?.approvalId} onClick={() => open(c)}><Face by={c.askedBy} /><span className="col" style={{ gap: 2 }}><strong className="wrap">{c.title}</strong><span className="soft small cut">{done ? <Badge tone={toneOf(c.status)}>{c.status}</Badge> : c.askedBy.name}{c.dueAt && !done ? ` · ${w.approvals.dueIn(ago(c.dueAt))}` : ''}</span></span></button></div>)}</div>
        <div className="leaf">{card ? <TheCard key={card.approvalId} c={card} done={done} next={next} back={() => open(undefined)} /> : <Empty title={w.approvals.pick} />}</div></div>)}</Shown>
    <Suspense>{away && <ActionForm action={ACTIONS.find((a) => a.name === 'approval.delegate')!} onClose={() => name(false)} />}</Suspense></div>;
}
function TheCard({ c, done, next, back }: { c: Card; done: boolean; next(): void; back(): void }) {
  const w = useWords(), d = useDefs(), [note, set] = useState(''), [busy, work] = useState<'' | 'yes' | 'no'>(''), [job, run] = useState<string | undefined>(), [moved, warn] = useState(false), facts = c.kind === 'request';
  const answer = async (yes: boolean) => {
    if (busy) return; work(yes ? 'yes' : 'no');
    try {
      const r = await act('approval.decide', { approvalId: c.approvalId, answer: yes ? 'yes' : 'no', ...(note.trim() ? { note: note.trim() } : {}), ...(c.seen ? { seen: c.seen } : {}) }); if (r.kind !== 'done') return;
      say({ words: yes ? w.approvals.saidYes : w.approvals.saidNo }); heard({ topic: 'approval.decided', type: 'approval', id: c.approvalId }); if (c.record) heard({ topic: 'record.changed', type: c.record.type, id: c.record.id });
      if (yes && c.batch && r.jobId) run(r.jobId); else next();
    } catch (e) { if (e instanceof Trouble && ['changed_meanwhile', 'rule_broken'].includes(e.p.code) && /chang/i.test(e.message)) { warn(true); heard({ topic: 'approval.asked', type: 'approval', id: c.approvalId }); } else say({ words: wordsOf(e), bad: true }); }
    work('');
  };
  const kind = c.record && d.kinds.get(c.record.type)?.label;
  return <article className="in2" aria-labelledby="card-title"><Button className="back" look="plain" icon={ArrowLeft} onClick={back}>{w.common.back}</Button>
    <header className="col" style={{ marginBottom: 16 }}><div className="row"><Face by={c.askedBy} big /><span className="col" style={{ gap: 0 }}><h2 id="card-title" className="wrap" style={{ fontSize: 'var(--t2)' }}>{c.title}</h2><span className="soft">{w.approvals.asks(c.askedBy.name ?? '')}{c.record && <> · {kind} <Link className="in" to={recordTo(c.record.type, c.record.id)}>{c.record.name}</Link></>}</span></span></div><p className="lines">{c.why}</p>
      {moved && <div className="notice" role="alert">{w.approvals.changed}</div>}</header>
    <section><h3>{facts ? w.approvals.look : w.approvals.will}{c.batch && <span className="soft"> · {w.approvals.calls(c.batch.calls)}</span>}</h3>{c.batch && c.batch.sample && c.batch.sample.length < c.batch.calls && <p className="soft small">{w.approvals.sample(c.batch.sample.length, c.batch.calls)}</p>}
      {facts ? <dl className="diff" style={{ gridTemplateColumns: 'minmax(120px, 200px) minmax(0, 1fr)' }}>{c.changes.map((x) => [<dt key={x.field} className="soft">{x.label ?? nameWords(x.field)}</dt>, <dd key={`${x.field}v`} className="strong">{plainValue(w, x.value, c.record && d.field(c.record.type, x.field))}</dd>])}</dl> : <Changes list={c.changes} most={300} />}
      {c.batch?.problems && c.batch.problems.length > 0 && <p className="hot small" style={{ marginTop: 8 }}>{w.list.bulkBad(c.batch.problems.length)}: {c.batch.problems[0]!.why}</p>}</section>
    {facts && c.record?.type === 'quote' && <Suspense><OfferIn id={c.record.id} /></Suspense>}
    {c.evidence && c.evidence.length > 0 && <section style={{ marginTop: 20 }}><h3>{w.approvals.evidence}</h3><ul className="evidence">{c.evidence.map((e, i) => <Proof key={i} e={e} />)}</ul></section>}
    <p className="soft small" style={{ marginTop: 18 }}>{!facts && (c.canUndo ? w.approvals.canUndo : w.approvals.cantUndo)} {c.dueAt && !done && w.approvals.due(time(c.dueAt))}</p>
    {job ? <div style={{ marginTop: 18 }}><JobLine id={job} words={w.list.bulkRuns} onDone={() => undefined} /></div> : !done && <div className="answer"><input className="box" aria-label={w.approvals.note} placeholder={w.approvals.note} value={note} onChange={(e) => set(e.target.value)} /><Button id="answer-n" icon={X} busy={busy === 'no'} onClick={() => void answer(false)}>{w.approvals.no}</Button><Button id="answer-y" look="main" icon={Check} busy={busy === 'yes'} onClick={() => void answer(true)}>{w.approvals.yes}</Button></div>}</article>;
}
/** One thing that the question rests on: a sentence from an email, a record, a page. */
function Proof({ e }: { e: Record<string, unknown> }) {
  const words = String(e.words ?? e.quote ?? e.text ?? e.why ?? ''), rec = (e.record ?? e.source) as Ref | undefined, link = typeof e.link === 'string' ? e.link : undefined, kind = String(e.kind ?? '');
  return <li>{words && <span className="lines">{words}</span>}<span className="soft small">{rec?.id ? <Link className="in" to={recordTo(rec.type, rec.id)}>{rec.name ?? kind}</Link> : link ? <a className="in" href={link} target="_blank" rel="noreferrer noopener">{link}</a> : kind}</span></li>;
}
