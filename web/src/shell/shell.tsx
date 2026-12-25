// The frame around every screen: where to go on the left, find and do at the top, and the screen itself.
import { BookOpen, Bot, ChartNoAxesColumn, CircleCheckBig, CloudOff, ListTodo, LogOut, Menu as Lines, MessageSquareText, ScrollText, Search, Settings2, Sprout } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { signOut } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { iconOf, ORDER } from '../data/kinds.ts';
import { useAsk } from '../data/store.ts';
import { Link, usePlace } from '../route.tsx';
import { Face, type Icon } from '../ui/base.tsx';
import { Menu, type Items } from '../ui/float.tsx';
import { LANGUAGES, useLanguage, useWords } from '../words/index.tsx';

const Command = lazy(() => import('./command.tsx')), DAILY = new Set(['/ask', '/growth', '/approvals', '/list/activity']);
export type Theme = 'light' | 'dark' | 'system';
export const theme = { now: (): Theme => (localStorage.getItem('theme') as Theme | null) ?? 'system', set(t: Theme): void { localStorage.setItem('theme', t); theme.show(); }, show(): void { const t = theme.now(); document.documentElement.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t; } };
export const useWaiting = (): number => useAsk<{ waiting: unknown[] }>('approval.list', { limit: 100 }, ['approval', 'approval_request']).value?.waiting.length ?? 0;
/** Where this person can go. A kind of record that the role never shows isn't in the list. */
export function usePlaces(): { screens: { to: string; words: string; icon: Icon; count?: number }[]; records: { to: string; words: string; icon: Icon }[]; admin: boolean } {
  const w = useWords(), d = useDefs(), waiting = useWaiting(), can = (l: string[]) => l.some((a) => d.may(a)), admin = can(['user.invite', 'field.create', 'role.update', 'price.set', 'routing_rule.save', 'team.save', 'webhook.save', 'queue.save', 'macro.save', 'work_hours.save']);
  const kinds = [...ORDER.filter((k) => d.kinds.has(k)), ...[...d.kinds.values()].filter((k) => !k.is_standard).map((k) => k.name)];
  return {
    screens: [...(d.may('agent.start') ? [{ to: '/ask', words: w.nav.conversation, icon: MessageSquareText }] : []), ...(d.may('goal.plan') ? [{ to: '/growth', words: w.nav.growth, icon: Sprout }] : []), { to: '/approvals', words: w.nav.approvals, icon: CircleCheckBig, count: waiting }, { to: '/list/activity', words: w.nav.tasks, icon: ListTodo }, ...(d.may('report.run') ? [{ to: '/reports', words: w.nav.reports, icon: ChartNoAxesColumn }] : []), ...(d.may('run.get') ? [{ to: '/agents', words: w.nav.agents, icon: Bot }] : []), ...(d.may('audit.search') ? [{ to: '/audit', words: w.nav.audit, icon: ScrollText }] : []), ...(admin ? [{ to: '/admin', words: w.nav.admin, icon: Settings2 }] : [])],
    records: [...kinds.map((k) => ({ to: `/list/${k}`, words: d.kinds.get(k)!.label_many, icon: iconOf(k) })), ...(d.may('article.draft') ? [{ to: '/articles', words: w.help.title, icon: BookOpen }] : [])], admin,
  };
}
export function Shell({ children }: { children: ReactNode }) {
  const w = useWords(), d = useDefs(), { language, choose } = useLanguage(), place = usePlace(), { screens, records } = usePlaces(), [find, open] = useState(false), [look, setLook] = useState(theme.now()), [off, away] = useState(!navigator.onLine);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open((o) => !o); } else if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) { e.preventDefault(); open(true); } };
    const net = () => away(!navigator.onLine); addEventListener('keydown', key); addEventListener('online', net); addEventListener('offline', net);
    const m = matchMedia('(prefers-color-scheme: dark)'); m.addEventListener('change', theme.show);
    return () => { removeEventListener('keydown', key); removeEventListener('online', net); removeEventListener('offline', net); m.removeEventListener('change', theme.show); };
  }, []);
  // Somebody who opens the menu starts to type at once, so it has to be there before they need it.
  useEffect(() => { const t = setTimeout(() => void import('./command.tsx').then(() => import('./action-form.tsx')), 1500); return () => clearTimeout(t); }, []);
  const at = place.parts[0] === 'record' ? `/list/${place.parts[1]}` : place.parts[0] === 'article' ? '/articles' : `/${place.parts.slice(0, place.parts[0] === 'list' ? 2 : 1).join('/')}`, here = (to: string) => (at === to ? { 'aria-current': 'page' as const } : {});
  useEffect(() => { const f = [...screens, ...records].find((s) => s.to === at); document.title = `${f ? `${f.words} · ` : ''}${d.me.tenant}`; }, [at]);
  const colours = (['light', 'dark', 'system'] as const).map((t) => ({ words: w.top[t], on: look === t, run: () => { theme.set(t); setLook(t); } })), person: Items = [{ head: `${d.me.user.name} · ${d.me.email}` }, '-', { head: w.top.theme }, ...colours, '-', { head: w.top.language }, ...Object.entries(LANGUAGES).map(([k, l]) => ({ words: l.name, on: k === language, run: () => choose(k) })), '-', { words: w.top.signOut, icon: LogOut, run: () => void signOut() }];
  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent), item = (s: { to: string; words: string; icon: Icon; count?: number }) => <Link key={s.to} to={s.to} {...here(s.to)}><s.icon size={17} strokeWidth={1.75} aria-hidden /><span className="cut">{s.words}</span>{s.count ? <span className="count" aria-label={w.nav.waiting(s.count)}>{s.count}</span> : null}</Link>;
  const phone = [...screens.filter((s) => s.to === '/ask'), ...records.slice(0, 2), ...screens.filter((s) => s.to === '/approvals')];
  return <div className="shell">
    <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{w.nav.skip}</a>
    <header className="top">
      <Link to="/" className="brand" aria-label={d.me.tenant}><img src="/mark.svg" alt="" /><span className="cut">{d.me.tenant}</span></Link>
      <div className="row" style={{ paddingInline: 8 }}><button type="button" className="finder" onClick={() => open(true)}><Search size={16} aria-hidden /><span className="cut">{w.top.find}</span><kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd></button></div>
      <div className="right"><Menu words={w.top.person} end only items={person} face={<><Face by={d.me.user} big /><span className="unseen">{w.top.person}</span></>} /></div>
    </header>
    <nav className="side" aria-label={w.nav.screens}>{screens.filter((s) => DAILY.has(s.to)).map(item)}<div className="label">{w.nav.records}</div>{records.map(item)}{screens.some((s) => !DAILY.has(s.to)) && <div className="label">{w.nav.more}</div>}{screens.filter((s) => !DAILY.has(s.to)).map(item)}</nav>
    <main id="main" className="screen" tabIndex={-1}>{off && <div className="notice" role="status" style={{ borderRadius: 0 }}><CloudOff size={16} aria-hidden />{w.top.offline}</div>}{children}</main>
    <nav className="tabs" aria-label={w.nav.screens}>{phone.map(item)}<Menu words={w.nav.more} end items={[...records.slice(2).map((s) => ({ words: s.words, icon: s.icon, to: s.to })), '-', ...screens.filter((s) => !phone.includes(s)).map((s) => ({ words: s.words, icon: s.icon, to: s.to }))]} face={<><Lines size={17} aria-hidden />{w.nav.more}</>} /></nav>
    {find && <Suspense><Command onClose={() => open(false)} /></Suspense>}
  </div>;
}
