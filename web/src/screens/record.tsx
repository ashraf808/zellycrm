// One record on one screen: its head, its form, what happened, and what belongs to it. Nobody has to scroll to understand where it stands.
import { ArchiveRestore, ArrowLeft, ArrowUpNarrowWide, BadgeEuro, CircleCheckBig, Ellipsis, FileSignature, GitMerge, History, Mail, MessageSquarePlus, RotateCcw, Share2, Trash2, UserRoundCheck, Workflow } from 'lucide-react';
import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import type { Ref } from '../data/api.ts';
import { ACTIONS } from '../data/actions.gen.ts';
import { useDefs, type Field } from '../data/defs.tsx';
import { daysTo, isMoney } from '../data/format.ts';
import { iconOf, infoFor } from '../data/kinds.ts';
import { useAsk } from '../data/store.ts';
import { go, Link } from '../route.tsx';
import { Badge, Button, Shown } from '../ui/base.tsx';
import { Menu, type Items } from '../ui/float.tsx';
import { titleIn } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { toneOf } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';
import { useStageMove } from './board.tsx';
import type { Row } from './grid.tsx';
import { FieldValue, Form } from './record-form.tsx';
import { Side } from './record-side.tsx';
import { Timeline, type Moment } from './timeline.tsx';

const ActionForm = lazy(() => import('../shell/action-form.tsx')), Changed = lazy(() => import('./history.tsx')), Access = lazy(() => import('./access.tsx')), Offer = lazy(() => import('./quote.tsx')), Desk = lazy(() => import('./case.tsx'));
export interface Whole { record: Row; version: number; timeline: Moment[]; links: Ref[]; mayChange: string[]; panels: Record<string, any> }
/** What may be done with a kind of record, beside changing its fields. The main one is a button of its own. */
const MORE: Record<string, [string, typeof Mail][]> = {
  deal: [['quote.create', BadgeEuro], ['deal.set_team', UserRoundCheck], ['deal.set_products', Workflow], ['deal.set_splits', Workflow], ['approval.request', UserRoundCheck]], account: [['deal.create', BadgeEuro], ['contact.create', UserRoundCheck], ['case.create', MessageSquarePlus]], lead: [['lead.convert', UserRoundCheck], ['lead.route', Workflow], ['lead.score', Workflow], ['sequence.start_people', Workflow]],
  contact: [['meeting.book', MessageSquarePlus], ['consent.record', UserRoundCheck], ['sequence.start_people', Workflow], ['sms.send', MessageSquarePlus], ['call.place', MessageSquarePlus], ['case.create', MessageSquarePlus]], quote: [['quote.submit_for_approval', UserRoundCheck], ['quote.send', FileSignature], ['quote.withdraw', Trash2], ['contract.create', FileSignature]],
  contract: [['renewal.open_deal', BadgeEuro], ['renewal.prepare', Workflow], ['contract.amend', FileSignature], ['contract.end', Trash2]], support_case: [['case.solve', CircleCheckBig], ['case.reopen', RotateCcw], ['case.assign', UserRoundCheck], ['case.escalate', ArrowUpNarrowWide], ['case.propose_goodwill', BadgeEuro], ['survey.send', MessageSquarePlus], ['case.merge', GitMerge]], activity: [['task.complete', UserRoundCheck]], campaign: [['mailing.prepare', Mail]], product: [['price.set', BadgeEuro]],
};
export default function RecordScreen({ type, id }: { type: string; id: string }) {
  const r = useAsk<Whole>('record.get', { type, id });
  return <Shown of={r} rows={12}>{(v) => <Whole key={id} type={type} id={id} v={v} again={r.again} />}</Shown>;
}
function Whole({ type, id, v, again }: { type: string; id: string; v: Whole; again(): void }) {
  const w = useWords(), d = useDefs(), act = useDo(), info = infoFor(d, type), kind = d.kinds.get(type), x = v.record, ref: Ref = { type, id, name: titleIn(x) }, [show, set] = useState<'mid' | 'form' | 'side'>('mid'), [open, run_] = useState<string>(''), [given, give] = useState<Record<string, unknown> | undefined>(), run = (name: string, start?: Record<string, unknown>) => { give(start); run_(name); }, [write, mail] = useState(0), { move, asking } = useStageMove(), box = useRef<HTMLDivElement>(null);
  const Icon = iconOf(type), can = new Set(v.mayChange), gone = Boolean(x.deleted_at), head = (info.head ?? []).flatMap((n) => { const f = d.field(type, n); return f && n !== 'stage_id' && n !== 'status' ? [f] : []; }), title = ref.name || kind?.label;
  const stages = v.panels.stages as { id: string; name: string; kind: string; isNow: boolean; needsFields: string[] }[] | undefined, at = stages?.findIndex((s) => s.isNow) ?? -1, quiet = type === 'deal' && stages?.[at]?.kind === 'open' && x.last_activity_at ? -daysTo(x.last_activity_at) : 0;
  const acts = (MORE[type] ?? []).filter(([n]) => d.may(n) && fits(type, n, x)), main = acts[0], chosen = ACTIONS.find((a) => a.name === open);
  const items: Items = [...acts.slice(1).map(([n, icon]) => ({ words: w.verbs[n] ?? ACTIONS.find((a) => a.name === n)!.title, icon, run: () => run(n) })), acts.length > 1 && '-', d.may('record.share') && { words: w.record.shareIt, icon: Share2, run: () => run('share') }, { words: w.record.history, icon: History, run: () => run('history') }, d.may('record.merge') && ['account', 'contact', 'lead'].includes(type) && { words: w.record.merge, icon: GitMerge, run: () => run('record.merge') }, d.may('record.delete') && '-', d.may('record.delete') && !gone && { words: w.record.del, icon: Trash2, risky: true, run: () => void act('record.delete', { record: { type, id }, version: v.version }).then((r) => { if (r) go(`/list/${type}`); }) }];
  return <div className="record" data-show={show} ref={box}>
    <header className="rechead">
      <div className="top1"><Link to={`/list/${type}`} className="btn plain only" aria-label={`${w.common.back}: ${kind?.label_many}`}><ArrowLeft size={16} aria-hidden /></Link><h1><Icon size={19} strokeWidth={1.75} aria-label={kind?.label} className="soft" /><span className="cut">{title}</span></h1>{type === 'support_case' && <span className="soft num">#{x.number}</span>}
        {x.status && <Badge tone={toneOf(x.status)}>{x.status}</Badge>}{x.account_id && type !== 'account' && <Link className="in soft cut" to={`/record/account/${x.account_id}`}>{x.$names?.account_id}</Link>}{quiet > 13 && <Badge tone="hot">{w.record.quietFor(quiet)}</Badge>}
        <span className="grow" />
        <span className="segments switch" role="group" aria-label={w.common.details}><button type="button" className="forphone" aria-pressed={show === 'form'} onClick={() => set('form')}>{w.record.form}</button><button type="button" aria-pressed={show === 'mid'} onClick={() => set('mid')}>{w.record.timeline}</button><button type="button" aria-pressed={show === 'side'} onClick={() => set('side')}>{w.record.panel}</button></span>
        {d.may('mail.draft') && ['contact', 'lead', 'deal', 'account'].includes(type) && !gone && <Button icon={Mail} onClick={() => { set('mid'); mail((n) => n + 1); }}>{w.log.email}</Button>}
        {main && !gone && <Button look="main" icon={main[1]} onClick={() => run(main[0])}>{w.verbs[main[0]] ?? ACTIONS.find((a) => a.name === main[0])!.title}</Button>}
        <Menu words={w.record.moreActions} icon={Ellipsis} only end look={undefined} items={items} /></div>
      {gone && <div className="notice hot" style={{ margin: '10px 0' }}><Trash2 size={16} aria-hidden /><span className="grow">{w.record.deleted}</span>{d.may('record.restore') && <Button icon={ArchiveRestore} onClick={() => void act('record.restore', { record: { type, id } }).then((r) => { if (r) again(); })}>{w.record.restore}</Button>}</div>}
      <dl className="facts">{head.map((f) => <div key={f.name}><dt>{f.label}</dt><dd className={isMoney(x[f.name]) ? 'bignum' : ''}><FieldValue type={type} row={x} field={f} can={can.has(f.name) || (f.name === 'owner_id' && d.may('record.change_owner'))} /></dd></div>)}{type === 'deal' && <NextStep row={x} may={d.may('deal.set_next_step')} field={d.field('deal', 'next_step')} />}</dl>
      {stages && at >= 0 && <ol className="track" aria-label={w.record.stage}>{stages.filter((s) => s.kind === 'open' || s.isNow || stages[at]!.kind === 'open').map((s) => { const n = stages.indexOf(s), past = stages[at]!.kind === 'open' ? n < at : s.kind === 'open' && stages[at]!.kind === 'won'; return <li key={s.id} className={s.isNow ? `now ${s.kind}` : past ? 'past' : ''}><button type="button" disabled={s.isNow || gone || !d.may('deal.change_stage')} aria-current={s.isNow ? 'step' : undefined} title={s.needsFields.length ? w.record.needs(s.needsFields.map((f) => d.field('deal', f)?.label ?? f).join(', ')) : undefined} onClick={() => void move({ ...x, id } as Row, s.id).then((ok) => { if (ok) again(); })}>{s.name}</button></li>; })}</ol>}
    </header>
    <div className="pane form"><Form type={type} row={x} can={can} /></div>
    <div className="pane mid">{(type === 'quote' || type === 'contract') && <Suspense><Offer type={type} row={x} panels={v.panels} may={(n) => d.may(n) && !gone} open={run} /></Suspense>}{type === 'support_case' && v.panels.case && <Suspense><Desk row={x} c={v.panels.case} may={(n) => d.may(n) && !gone} open={run} /></Suspense>}<Timeline about={ref} list={v.timeline} record={x} links={v.links} mail={write} may={d.may} gone={gone} talksAbove={type === 'support_case'} /></div>
    <aside className="pane side2" aria-label={w.record.panel}><Side about={ref} v={v} gone={gone} open={run} /></aside>
    <Suspense>{open === 'history' ? <Changed about={ref} onClose={() => run('')} /> : open === 'share' ? <Access about={ref} onClose={() => run('')} /> : chosen && <ActionForm action={chosen} about={ref} start={given ?? startOf(open, type, x)} onClose={() => run('')} onDone={(r) => { again(); if (['quote.create', 'deal.create', 'contact.create', 'case.create', 'renewal.open_deal', 'lead.convert'].includes(open) && d.kinds.has(r.record.type) && r.record.id !== id) go(`/record/${r.record.type}/${r.record.id}`); }} />}</Suspense>{asking}</div>;
}
/** Actions that make no sense right now stay out of the way. */
function fits(type: string, action: string, x: Row): boolean {
  if (type === 'quote') return action === 'quote.submit_for_approval' ? x.status === 'draft' : action === 'quote.send' ? x.status === 'approved' || x.status === 'draft' : action === 'quote.withdraw' ? ['sent', 'approved', 'in approval'].includes(x.status) : x.status === 'signed' && !x.contract_id;
  if (type === 'support_case') return x.merged_into_id ? false : action === 'case.reopen' || action === 'survey.send' ? ['solved', 'closed'].includes(x.status) : !['solved', 'closed'].includes(x.status);
  if (type === 'lead') return action !== 'lead.convert' || x.status !== 'converted';
  if (type === 'activity') return x.kind === 'task' && !x.done_at;
  if (type === 'contract') return action !== 'contract.end' || x.status === 'active';
  return true;
}
function startOf(action: string, type: string, x: Row): Record<string, unknown> {
  if (action === 'deal.create') return { accountId: x.id }; if (action === 'contact.create') return { accountIds: [x.id] };
  if (action === 'lead.convert') return { makeDeal: true, ...(x.company ? { dealName: x.company } : {}) };
  if (action === 'meeting.book') return { guests: x.email ? [x.email] : [], records: [{ type, id: x.id }], minutes: 30 };
  if (action === 'record.merge') return { type, keepId: x.id }; if (action === 'case.create') return { channel: 'phone', ...(type === 'contact' ? { contactId: x.id } : { accountId: x.id }) }; if (action === 'case.merge') return { keepId: x.id };
  if (action === 'price.set') return { productId: x.id };
  return {};
}
/** The next step is a sentence, and everybody in the deal sees it. */
function NextStep({ row, may, field }: { row: Row; may: boolean; field: Field | undefined }): ReactNode {
  return field ? <div><dt>{field.label}</dt><dd><FieldValue type="deal" row={row} field={field} can={may} /></dd></div> : null;
}
