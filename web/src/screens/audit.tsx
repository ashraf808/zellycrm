// Who did what. Nothing here can be changed, and one click checks that nothing was taken out.
import { Download, Link2, ScrollText } from 'lucide-react';
import { useState } from 'react';
import { ACTIONS } from '../data/actions.gen.ts';
import { ask, type Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { time, today } from '../data/format.ts';
import { useAsk } from '../data/store.ts';
import { Link } from '../route.tsx';
import { Badge, Button, Empty, Shown, Who, wordsOf } from '../ui/base.tsx';
import { Choose, Labelled, Picker } from '../ui/inputs.tsx';
import { say } from '../ui/toast.tsx';
import { recordTo } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';

interface Entry { at: string; by: Ref; forUser?: Ref; action: string; record?: Ref; outcome: string }
interface Page { entries: Entry[]; next?: string }
const dayStart = (d: string, plus = 0): string => { const [y, m, t] = d.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, t + plus).toISOString(); }, MOST = 10_000;
const cell = (v: string): string => (/[",\n;]/.test(v) || /^[=+\-@]/.test(v) ? `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"` : v);
export default function Audit() {
  const w = useWords(), d = useDefs(), [from, first] = useState(today(-7)), [to, last] = useState(today()), [who, pick] = useState<Ref | null>(null), [action, choose] = useState<string | null>(null), [more, add] = useState<Page[]>([]), [busy, work] = useState('');
  const input = { from: dayStart(from), to: dayStart(to, 1), limit: 100, ...(who ? { actorId: who.id } : {}), ...(action ? { action } : {}) }, r = useAsk<Page>('audit.search', input), next = (more.at(-1) ?? r.value)?.next, all = [...(r.value?.entries ?? []), ...more.flatMap((p) => p.entries)], again = <T,>(f: (v: T) => void) => (v: T) => { add([]); f(v); };
  const title = (a: string) => w.audit.titles[a] ?? ACTIONS.find((x) => x.name === a)?.title ?? a;
  const go = async () => { work('more'); try { const p = await ask<Page>('audit.search', { ...input, after: next }); add((l) => [...l, p]); } catch (e) { say({ words: wordsOf(e), bad: true }); } work(''); };
  const check = async () => { work('check'); try { const c = await ask<{ isFine: boolean; checked: number; gaps: { from: string; to: string }[] }>('audit.check_chain'); say(c.isFine ? { words: w.audit.fine(c.checked) } : { words: `${w.audit.bad}. ${c.gaps.map((g) => w.audit.gap(time(g.from), time(g.to))).join(', ')}`, bad: true }); } catch (e) { say({ words: wordsOf(e), bad: true }); } work(''); };
  const save = async () => {
    work('save'); try {
      const rows: Entry[] = []; let after: string | undefined; do { const p: Page = await ask<Page>('audit.search', { ...input, limit: 200, ...(after ? { after } : {}) }); rows.push(...p.entries); after = p.next; } while (after && rows.length < MOST);
      const text = [['at', 'by', 'by id', 'for', 'action', 'record kind', 'record id', 'record', 'result'], ...rows.map((e) => [e.at, e.by.name ?? '', e.by.id, e.forUser?.name ?? '', e.action, e.record?.type ?? '', e.record?.id ?? '', e.record?.name ?? '', e.outcome])].map((l) => l.map(cell).join(',')).join('\r\n'), url = URL.createObjectURL(new Blob([`\ufeff${text}`], { type: 'text/csv' })), a = Object.assign(document.createElement('a'), { href: url, download: `audit-${from}-${to}.csv` }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); if (after) say({ words: w.common.moreThan(MOST), bad: true });
    } catch (e) { say({ words: wordsOf(e), bad: true }); } work('');
  };
  return <div className="list"><div className="head"><h1>{w.audit.title}</h1><span className="grow" />{d.may('audit.check_chain') && <Button icon={Link2} busy={busy === 'check'} onClick={() => void check()}>{w.audit.check}</Button>}<Button icon={Download} busy={busy === 'save'} onClick={() => void save()}>{w.common.download}</Button></div>
    <div className="listbar" style={{ alignItems: 'flex-end' }}><Labelled label={w.common.from} needed>{(p) => <input {...p} className="box" type="date" value={from} max={to} onChange={(e) => again(first)(e.target.value || from)} />}</Labelled><Labelled label={w.common.to} needed>{(p) => <input {...p} className="box" type="date" value={to} min={from} onChange={(e) => again(last)(e.target.value || to)} />}</Labelled><Labelled label={w.audit.who}>{(p) => <Picker {...p} type="app_user" value={who?.id ?? null} name={who?.name} onPick={again(pick)} />}</Labelled><Labelled label={w.audit.what}>{(p) => <Choose {...p} value={action} empty={w.common.all} options={ACTIONS.filter((a) => a.risk !== 'read').map((a) => ({ value: a.name, words: a.title })).sort((a, b) => a.words.localeCompare(b.words))} onChange={again(choose)} />}</Labelled></div>
    <div className="gridbox"><Shown of={r} rows={10}>{() => (!all.length ? <Empty icon={ScrollText} title={w.state.noMatch}>{w.state.noMatchHelp}</Empty> : <><table className="sheet2"><thead><tr><th>{w.audit.when}</th><th>{w.audit.who}</th><th>{w.audit.what}</th><th>{w.audit.record}</th><th>{w.audit.result}</th></tr></thead>
      <tbody>{all.map((e, i) => <tr key={i}><td className="num soft">{time(e.at)}</td><td><Who by={e.by} />{e.forUser && <span className="soft small"> {w.audit.forUser(e.forUser.name ?? '')}</span>}</td><td>{title(e.action)}</td><td>{e.record && (d.kinds.has(e.record.type) ? <Link className="in" to={recordTo(e.record.type, e.record.id)}>{e.record.name || d.kinds.get(e.record.type)!.label}</Link> : <span>{e.record.name || <span className="soft">{e.record.type.replaceAll('_', ' ')}</span>}</span>)}</td><td><Badge tone={e.outcome === 'done' ? '' : e.outcome === 'refused' || e.outcome === 'failed' ? 'hot' : 'wait'}>{w.audit.outcome[e.outcome] ?? e.outcome}</Badge></td></tr>)}</tbody></table>{next && <div style={{ padding: 16, textAlign: 'center' }}><Button busy={busy === 'more'} onClick={() => void go()}>{w.common.more}</Button></div>}</>)}</Shown></div></div>;
}
