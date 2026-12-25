// Help articles: all of them as a list, and one of them with its versions and languages. A person reads an article before it goes live.
import { ArrowLeft, BookOpen, CircleCheck, ExternalLink, Hourglass, Pencil, Plus, Search } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { ACTIONS } from '../data/actions.gen.ts';
import type { Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { day, daysTo } from '../data/format.ts';
import { useAsk } from '../data/store.ts';
import { slugOf } from '../data/text.ts';
import { go, Link } from '../route.tsx';
import { Badge, Button, Empty, Shown, When, Who } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Choose, Labelled } from '../ui/inputs.tsx';
import { Text } from '../ui/text.tsx';
import { useDo } from '../ui/toast.tsx';
import { useWords } from '../words/index.tsx';

const ActionForm = lazy(() => import('../shell/action-form.tsx'));
interface Row { id: string; title: string; slug: string; for_whom: string; live_version: number | null; owner_id: string | null; check_again_on: string | null; $names?: Record<string, string> }
interface Written { language: string; title: string; body: string; madeAt: string; by?: Ref; approvedBy?: Ref }
interface Whole { site: Ref & { isOn?: boolean }; languages: string[]; liveVersion: number | null; forWhom: string; checkAgainOn: string | null; used: number; helped: number; link?: string; versions: { version: number; isLive: boolean; texts: Written[] }[] }
interface Site { id: string; name: string; languages: string[] }

export function Articles() {
  const w = useWords(), d = useDefs(), [words, find] = useState(''), [open, set] = useState(false), r = useAsk<{ rows: Row[] }>('record.find', { type: 'article', limit: 200, sort: { field: 'title' }, ...(words.trim() ? { filter: { field: 'title', is: 'has', value: words.trim() } } : {}) }, ['article']), may = d.may('article.draft');
  return <div className="list"><div className="head"><h1>{w.help.title}</h1><span className="grow" /><span className="within"><Search size={14} aria-hidden /><input className="box" type="search" autoComplete="off" aria-label={w.help.find} placeholder={w.help.find} value={words} onChange={(e) => find(e.target.value)} /></span>{may && <Button look="main" icon={Plus} onClick={() => set(true)}>{w.help.write}</Button>}</div>
    <Shown of={r}>{(v) => (v.rows.length ? <div style={{ overflow: 'auto' }}><table className="sheet2"><thead><tr><th>{w.help.heading}</th><th>{w.audit.outcome ? w.setCols.is_on : ''}</th><th>{w.inputs.forWhom}</th><th>{w.help.owner}</th><th>{w.help.check}</th></tr></thead><tbody>{v.rows.map((a) => <tr key={a.id}><td className="strong"><Link className="in" to={`/article/${a.id}`}>{a.title || a.slug}</Link></td><td>{a.live_version ? <Badge tone="good">{w.help.live}</Badge> : <Badge>{w.help.notLive}</Badge>}</td><td>{w.help.forWhom[a.for_whom] ?? a.for_whom}</td><td>{a.owner_id ? <Who by={{ type: 'app_user', id: a.owner_id, name: a.$names?.owner_id ?? '…' }} /> : <span className="soft">–</span>}</td><td className={a.check_again_on && daysTo(a.check_again_on) <= 0 ? 'hot num' : 'num'}>{a.check_again_on ? day(a.check_again_on) : ''}</td></tr>)}</tbody></table></div>
      : words ? <Empty title={w.state.noMatch} /> : <Empty icon={BookOpen} title={w.help.none} action={may ? <Button look="main" icon={Plus} onClick={() => set(true)}>{w.help.write}</Button> : undefined}>{w.help.noneHelp}</Empty>)}</Shown>
    {open && <Write onClose={() => set(false)} onDone={(id) => go(`/article/${id}`)} />}</div>;
}
export default function Article({ id }: { id: string }) {
  const w = useWords(), d = useDefs(), r = useAsk<{ record: Row & { site_id: string }; panels: { article: Whole } }>('record.get', { type: 'article', id }), [pick, set] = useState<number | undefined>(), [lang, speak] = useState(''), [open, show] = useState<'' | 'write' | 'publish'>('');
  return <Shown of={r} rows={10}>{({ record: a, panels: { article: p } }) => {
    const newest = p.versions[0]!, v = p.versions.find((x) => x.version === (pick ?? p.liveVersion ?? newest.version)) ?? newest, t = v.texts.find((x) => x.language === lang) ?? v.texts.find((x) => x.language === p.languages[0]) ?? v.texts[0]!, old = Boolean(p.checkAgainOn && p.liveVersion && daysTo(p.checkAgainOn) <= 0), mayPublish = d.may('article.publish');
    return <div className="record two"><header className="rechead"><div className="top1"><Link to="/articles" className="btn plain only" aria-label={`${w.common.back}: ${w.help.title}`}><ArrowLeft size={16} aria-hidden /></Link><h1><BookOpen size={19} strokeWidth={1.75} aria-hidden className="soft" /><span className="cut">{a.title}</span></h1>{v.isLive ? <Badge tone="good">{w.help.live}</Badge> : <Badge>{w.help.notLive}</Badge>}<span className="soft">{w.help.version(v.version)}</span><span className="grow" />
        {p.link && p.liveVersion && <a className="btn" href={p.link} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden />{w.help.openThere}</a>}{d.may('article.draft') && <Button icon={Pencil} onClick={() => show('write')}>{w.help.change}</Button>}{mayPublish && (!v.isLive || old) && <Button look="main" icon={CircleCheck} onClick={() => show('publish')}>{w.help.publish}</Button>}</div>
        {v.texts.length > 1 && <span className="segments" role="group" aria-label={w.help.language} style={{ margin: '10px 0' }}>{v.texts.map((x) => <button key={x.language} type="button" aria-pressed={x.language === t.language} onClick={() => speak(x.language)}>{nameOfLanguage(x.language, w.locale)}</button>)}</span>}<div style={{ height: 12 }} /></header>
      <div className="pane mid">{old && <div className="notice" style={{ marginBottom: 14 }}><Hourglass size={16} aria-hidden /><span>{w.help.checkNow}</span></div>}{p.liveVersion !== null && newest.version > p.liveVersion && v.isLive && <div className="notice" style={{ marginBottom: 14 }}><Pencil size={16} aria-hidden /><span className="grow">{w.help.newer(newest.version)}</span><Button onClick={() => set(newest.version)}>{w.common.open}</Button></div>}
        <article lang={t.language} dir="auto" className="paper"><h2>{t.title}</h2><Text of={t.body} /></article></div>
      <aside className="pane side2" aria-label={w.record.panel}><section><h2>{w.common.details}</h2><dl className="pairs"><dt>{w.inputs.forWhom}</dt><dd>{w.help.forWhom[p.forWhom] ?? p.forWhom}</dd><dt>{w.help.site}</dt><dd>{p.site.name}</dd><dt>{w.help.slug}</dt><dd><code>{a.slug}</code></dd>{a.owner_id && <><dt>{w.help.owner}</dt><dd><Who by={{ type: 'app_user', id: a.owner_id, name: a.$names?.owner_id ?? '…' }} /></dd></>}<dt>{w.help.used}</dt><dd className="num">{p.used}</dd><dt>{w.help.helped}</dt><dd className="num">{p.helped}</dd>{p.checkAgainOn && <><dt>{w.help.check}</dt><dd className={`num ${old ? 'hot' : ''}`}>{day(p.checkAgainOn)}</dd></>}</dl></section>
        <section><h2>{w.help.versions}</h2><ul className="items">{p.versions.map((x) => <li key={x.version}><span className="grow"><button type="button" className="in" aria-current={x.version === v.version || undefined} onClick={() => set(x.version)}>{w.help.version(x.version)}</button><br /><span className="soft small">{[x.texts[0]?.by?.name && w.help.by(x.texts[0].by.name), x.texts[0]?.approvedBy?.name && w.help.approvedBy(x.texts[0].approvedBy.name)].filter(Boolean).join(', ')}</span></span>{x.isLive ? <Badge tone="good">{w.help.live}</Badge> : <When at={x.texts[0]!.madeAt} className="soft small" />}</li>)}</ul></section></aside>
      {open === 'write' && <Write article={{ id, siteId: a.site_id, slug: a.slug, isLive: p.liveVersion !== null, texts: newest.texts, language: t.language }} onClose={() => show('')} onDone={() => { set(newest.version + 1); r.again(); }} />}
      <Suspense>{open === 'publish' && <ActionForm action={ACTIONS.find((x) => x.name === 'article.publish')!} title={`${w.help.publish}: ${w.help.version(v.version)}`} start={{ articleId: id, version: v.version, forWhom: p.forWhom }} only={['forWhom']} run={w.help.publish} onClose={() => show('')} onDone={() => r.again()} />}</Suspense></div>;
  }}</Shown>;
}
const nameOfLanguage = (code: string, locale: string): string => { try { return new Intl.DisplayNames(locale, { type: 'language' }).of(code) ?? code; } catch { return code; } };
interface Old { id: string; siteId: string; slug: string; isLive: boolean; texts: Written[]; language: string }
/** Writes one language of a new version. The others come along as they are. */
function Write({ article: a, onClose, onDone }: { article?: Old; onClose(): void; onDone(id: string): void }) {
  const w = useWords(), act = useDo(), sites = useAsk<{ rows: Site[] }>('record.find', { type: 'help_site', limit: 50 }), [siteId, at] = useState(a?.siteId ?? ''), site = sites.value?.rows.find((s) => s.id === siteId) ?? sites.value?.rows[0], [language, speak] = useState(a?.language ?? ''), code = language || site?.languages[0] || 'en', was = a?.texts.find((t) => t.language === code);
  const [title, call] = useState(was?.title ?? ''), [slug, name] = useState(a?.slug ?? ''), [body, set] = useState(was?.body ?? ''), [look, see] = useState(false), [busy, work] = useState(false), short = slug || slugOf(title);
  const other = (l: string | null) => { const n = a?.texts.find((t) => t.language === l); speak(l ?? ''); call(n?.title ?? ''); set(n?.body ?? ''); };
  const save = async () => { if (!site) return; work(true); const r = await act('article.draft', { ...(a ? { articleId: a.id } : {}), siteId: site.id, slug: short, language: code, title: title.trim(), body: body.trim() }); work(false); if (r) { onDone(r.record.id); onClose(); } };
  return <Dialog wide title={a ? w.help.change : w.help.write} onClose={onClose} onSubmit={() => void save()} footer={<><label className="tick"><input type="checkbox" checked={look} onChange={(e) => see(e.target.checked)} />{w.help.look}</label><span className="grow" /><Button onClick={onClose}>{w.common.cancel}</Button><Button type="submit" look="main" busy={busy} disabled={!site || !title.trim() || !body.trim() || !short}>{w.common.save}</Button></>}>
    <div className="col gap4">{look ? <article lang={code} dir="auto" className="paper"><h2>{title}</h2><Text of={body} /></article> : <><div className="fields two"><Labelled label={w.help.language} needed>{(p) => <Choose {...p} value={code} empty={false} options={(site?.languages ?? [code]).map((l) => ({ value: l, words: nameOfLanguage(l, w.locale) }))} onChange={other} />}</Labelled>{!a && (sites.value?.rows.length ?? 0) > 1 && <Labelled label={w.help.site} needed>{(p) => <Choose {...p} value={site?.id} empty={false} options={sites.value!.rows.map((s) => ({ value: s.id, words: s.name }))} onChange={(v) => at(v ?? '')} />}</Labelled>}</div>
      <Labelled label={w.help.heading} needed>{(p) => <input {...p} className="box" value={title} onChange={(e) => call(e.target.value)} />}</Labelled>
      {!a?.isLive && <Labelled label={w.help.slug} needed help={w.helps['article.draft.slug']}>{(p) => <input {...p} className="box" value={short} onChange={(e) => name(e.target.value)} />}</Labelled>}
      <Labelled label={w.help.body} needed help={w.help.bodyHelp}>{(p) => <textarea {...p} className="box" style={{ minHeight: 260 }} lang={code} dir="auto" value={body} onChange={(e) => set(e.target.value)} />}</Labelled></>}</div></Dialog>;
}
