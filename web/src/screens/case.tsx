// A case: how long there is left for the answer, everything that was said, and the box for the next answer.
import { BookOpen, Check, CirclePause, Clock, Hourglass, Mail, MessageCircle, Phone, Plus, Send, StickyNote, UserRoundPlus, Workflow, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Ref } from '../data/api.ts';
import { ago, lasts, percent, time } from '../data/format.ts';
import { useAsk } from '../data/store.ts';
import { plainText } from '../data/text.ts';
import { Link } from '../route.tsx';
import { Badge, Button, Face, When } from '../ui/base.tsx';
import { Menu, Opens } from '../ui/float.tsx';
import { useDo } from '../ui/toast.tsx';
import { recordTo } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';
import type { Row } from './grid.tsx';

interface Clocked { kind: 'first answer' | 'solved'; target: string; minutes: number; used: number; dueAt: string | null; warnAt: string | null; metAt: string | null; missedAt: string | null; isPaused: boolean }
interface Said { id: string; kind: 'email' | 'chat' | 'call' | 'message' | 'note'; direction: 'in' | 'out' | 'note'; at: string; by?: Ref; name?: string; subject?: string; words: string; state?: string }
interface Way { why?: string; by?: 'email' | 'chat'; to?: string; name?: string; from?: string }
export interface CaseOf {
  clocks: Clocked[]; conversation: Said[]; canReply: Way; answerDraft?: string; macros: { id: string; name: string }[]; articles: { article: Ref; helped: boolean | null; forWhom: string }[]; survey?: { score?: number; words?: string | null; at?: string; askedAt?: string };
  others: { case: Ref; status: string; openedAt: string }[]; merged?: Ref[]; follows?: Ref; mergedInto?: Ref; addPerson?: { email?: string; name?: string }; escalatedAt?: string;
}
const PICTURE = { email: Mail, chat: MessageCircle, call: Phone, message: MessageCircle, note: StickyNote };

export default function Desk({ row, c, may, open }: { row: Row; c: CaseOf; may(a: string): boolean; open(action: string, start?: Record<string, unknown>): void }) {
  const w = useWords(), [older, show] = useState(false), list = older ? c.conversation : c.conversation.slice(-6), left = c.conversation.length - list.length, last = c.conversation.findLast((s) => s.direction === 'in');
  return <div className="casework">
    {c.mergedInto && <div className="notice"><Workflow size={16} aria-hidden /><Link className="in" to={recordTo('support_case', c.mergedInto.id)}>{w.desk.merged(c.mergedInto.name ?? '')}</Link></div>}
    {c.addPerson && may('contact.create') && <div className="notice"><UserRoundPlus size={16} aria-hidden /><span className="grow">{w.desk.addPerson(c.addPerson.name || c.addPerson.email || '')}</span><Button onClick={() => open('contact.create', { name: c.addPerson!.name ?? c.addPerson!.email ?? '', ...(c.addPerson!.email ? { email: c.addPerson!.email } : {}), ...(row.account_id ? { accountIds: [row.account_id] } : {}) })}>{w.desk.add}</Button></div>}
    {c.clocks.length > 0 ? <div className="clocks">{c.clocks.map((k) => <Left key={k.kind} k={k} />)}</div> : !['solved', 'closed'].includes(row.status) && <p className="soft small">{w.desk.noTarget}</p>}
    <section aria-label={w.desk.talk}><h2>{w.desk.talk}</h2>
      {left > 0 && <Button look="plain" onClick={() => show(true)}>{w.desk.earlier(left)}</Button>}
      {!list.length && <p className="soft">{w.desk.noTalk}</p>}
      <ol className="talks">{list.map((s, i) => <Line key={s.id} s={s} shown={s.subject && ![same(list[i - 1]?.subject), same(row.subject)].includes(same(s.subject)) ? s.subject : ''} />)}</ol></section>
    {c.canReply.why ? <p className="soft small">{c.canReply.why.charAt(0).toUpperCase() + c.canReply.why.slice(1)}.</p> : <Reply key={row.id} row={row} c={c} may={may} question={last ? `${row.subject}\n${last.words}` : String(row.subject)} />}
  </div>;
}
/** "Re: The import stops [its number]" is the same subject as "The import stops". */
const same = (s: string | undefined): string => (s ?? '').replace(/\[#\d+\]/g, '').replace(/^(\s*(re|aw|wg|fwd?|sv|vs|tr|rv)\s*:)+/i, '').trim().toLowerCase();
/** What is left of one answer time. A bar and words say the same, so nobody has to see the colour. */
function Left({ k }: { k: Clocked }) {
  const w = useWords(), [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const late = !k.metAt && k.dueAt !== null && new Date(k.dueAt) <= new Date(), near = !k.metAt && !late && k.warnAt !== null && new Date(k.warnAt) <= new Date(), I = k.metAt ? Check : k.isPaused ? CirclePause : late || near ? Hourglass : Clock, share = Math.min(1, k.used / Math.max(1, k.minutes));
  return <div className={`clock ${k.metAt ? (k.missedAt ? 'hot' : 'good') : late ? 'hot' : near ? 'wait' : ''}`}><I size={16} aria-hidden /><div className="grow"><div className="row wide"><span className="strong">{k.kind === 'solved' ? w.desk.solved : w.desk.first}</span><span className="soft small">{k.target} · {lasts(k.minutes)}</span></div>
    <span className="meter" aria-hidden><i className={share >= 1 && !k.metAt ? 'full' : ''} style={{ width: `${share * 100}%` }} /></span>
    <span className="small" {...(k.dueAt ? { title: time(k.dueAt) } : {})}>{k.metAt ? `${k.missedAt ? w.desk.doneLate : w.desk.done} · ${ago(k.metAt)}` : k.isPaused || !k.dueAt ? `${w.desk.stands} · ${w.desk.left(lasts(k.minutes - k.used))}` : late ? w.desk.over(ago(k.dueAt)) : `${w.desk.due(ago(k.dueAt))} · ${w.desk.left(lasts(k.minutes - k.used))}`}</span></div></div>;
}
function Line({ s, shown }: { s: Said; shown: string }) {
  const w = useWords(), [full, open] = useState(false), I = PICTURE[s.kind], by = s.by ?? (s.direction === 'in' ? { type: 'contact', id: '', name: s.name || '?' } : s.name ? { type: 'agent', id: '', name: s.name } : undefined), long = s.words.length > 900 || s.words.split('\n').length > 14, words = full || !long ? s.words : `${s.words.split('\n').slice(0, 14).join('\n').slice(0, 900).trimEnd()} …`, stopped = s.state?.startsWith('not sent');
  return <li className={s.direction}><Face by={by} /><div><div className="meta"><I size={13} aria-hidden /><span className="strong">{by?.name ?? w.who.product}</span><span className="unseen">, {w.log[s.kind === 'chat' ? 'message' : s.kind]},</span><When at={s.at} className="soft" />{s.state && s.state !== 'sent' && <Badge tone={stopped ? 'hot' : ''}>{stopped ? w.desk.notSent : s.state === 'on its way' ? w.desk.onItsWay : s.state === 'missed' ? w.desk.missed : s.state}</Badge>}</div>
    {shown && <div className="strong small">{shown}</div>}{words && <div className="said">{words}{long && !full && <><br /><button type="button" className="in" onClick={() => open(true)}>{w.desk.all}</button></>}</div>}{stopped && <div className="hot small">{s.state!.replace(/^not sent: /, '')}</div>}</div></li>;
}
/** Below this, an article shares only a few everyday words with the question. */
const FITS = 0.3;
interface Hit { id: string; title: string; words: string; link: string; sureness: number; language: string; forWhom: string }
function Reply({ row, c, may, question }: { row: Row; c: CaseOf; may(a: string): boolean; question: string }) {
  const w = useWords(), act = useDo(), [text, set] = useState(c.answerDraft ?? ''), [added, put] = useState<Hit[]>([]), [busy, work] = useState(false), before = useRef(c.answerDraft ?? ''), key = useRef(crypto.randomUUID()), way = c.canReply;
  const [asked, look] = useState(''), hits = useAsk<{ articles: Hit[] }>(may('article.find') && question.trim() ? 'article.find' : undefined, { words: question.slice(0, 2000), limit: 3 }, ['article']), found = useAsk<{ articles: Hit[] }>(asked ? 'article.find' : undefined, { words: asked, limit: 8 });
  const fits = (hits.value?.articles ?? []).filter((h) => h.sureness >= FITS);
  // A macro or a colleague prepared an answer. It goes into the box, unless somebody has started to write there.
  useEffect(() => { const now = c.answerDraft ?? ''; if (now !== before.current) { if (!text.trim() || text === before.current) set(now); before.current = now; } }, [c.answerDraft]);
  const send = async () => { if (!text.trim() || busy) return; work(true); const r = await act('case.reply', { caseId: row.id, body: text.trim(), ...(added.length ? { articleIds: added.map((a) => a.id) } : {}) }, { words: way.by === 'email' ? w.desk.sent : w.done.saved, key: key.current }); if (r) { set(''); before.current = ''; put([]); key.current = crypto.randomUUID(); } work(false); };
  const add = (h: Hit) => put((l) => (l.some((x) => x.id === h.id) ? l : [...l, h])), one = (h: Hit) => <li key={h.id}><BookOpen size={15} aria-hidden className="soft" /><span className="grow"><Link className="in" to={`/article/${h.id}`}>{h.title}</Link>{h.forWhom === 'our people' && <> <Badge tone="wait">{w.desk.inside}</Badge></>} <span className="soft small">{w.desk.sure(percent(h.sureness))}</span><br /><span className="soft small two-lines">{plainText(h.words)}</span></span>{!added.some((a) => a.id === h.id) && <Button only look="plain" icon={Plus} onClick={() => add(h)}>{w.desk.addArticle(h.title)}</Button>}</li>;
  return <form className="compose reply" onSubmit={(e) => { e.preventDefault(); void send(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); }}>
    <div className="row wraps soft small" style={{ padding: '8px 12px 0' }}><span className="strong">{w.desk.to(way.name || way.to || '')}</span><span>{w.desk.by[way.by ?? 'email']}</span>{way.from && <span>{w.desk.fromBox(way.from)}</span>}</div>
    <textarea rows={4} aria-label={w.desk.reply} placeholder={w.desk.reply} value={text} onChange={(e) => set(e.target.value)} />
    {c.answerDraft && text === c.answerDraft && <p className="soft small" style={{ padding: '0 12px 6px' }}>{w.desk.prepared}</p>}
    {added.length > 0 && <div className="row wraps" style={{ padding: '0 12px 8px' }}>{added.map((a) => <span key={a.id} className="chip"><BookOpen size={13} aria-hidden /><span className="cut">{a.title}</span><button type="button" aria-label={`${w.common.remove} ${a.title}`} onClick={() => put((l) => l.filter((x) => x.id !== a.id))}><X size={13} aria-hidden /></button></span>)}</div>}
    <div className="foot">{c.macros.length > 0 && may('macro.run') && <Menu words={w.desk.macros} icon={Workflow} items={c.macros.map((m) => ({ words: m.name, run: () => void act('macro.run', { macroId: m.id, caseId: row.id }) }))} />}
      {may('article.find') && <Opens look="plain" icon={BookOpen} words={w.desk.findArticle}>{() => <div className="col" style={{ width: 'min(360px, 80vw)' }}><input className="box" type="search" autoFocus aria-label={w.desk.findArticle} placeholder={w.desk.findArticle} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); look(e.currentTarget.value.trim()); } }} />{asked && found.value && (found.value.articles.length ? <ul className="items">{found.value.articles.map(one)}</ul> : <p className="soft">{w.desk.noFit}</p>)}</div>}</Opens>}
      <span className="grow" /><Button type="submit" look="main" icon={Send} busy={busy} disabled={!text.trim()}>{w.desk.send}</Button></div>
    {fits.length > 0 && row.status !== 'solved' && <div className="fits"><h3>{w.desk.fits}</h3><ul className="items">{fits.map(one)}</ul></div>}
  </form>;
}
