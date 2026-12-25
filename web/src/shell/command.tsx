// One key opens this menu, and it reaches every record, every screen and every action that the person may use. The actions come from the same list as the API.
import { CircleHelp, Search, Zap } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ACTIONS, type ActionInfo } from '../data/actions.gen.ts';
import { ask, type Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { iconOf } from '../data/kinds.ts';
import { useAsk } from '../data/store.ts';
import { go, usePlace } from '../route.tsx';
import type { Icon } from '../ui/base.tsx';
import { titleIn } from '../ui/inputs.tsx';
import { recordTo } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';
import { usePlaces } from './shell.tsx';

const ActionForm = lazy(() => import('./action-form.tsx'));
interface Hit { key: string; group: string; words: string; more?: string; icon: Icon; run(): void }
/** Words that hold every part of what was typed come first when they begin with it. */
const score = (words: string, parts: readonly string[]): number => { const l = words.toLowerCase(); let s = 0; for (const p of parts) { const i = l.indexOf(p); if (i < 0) return 0; s += i === 0 ? 3 : l[i - 1] === ' ' ? 2 : 1; } return s; };
export default function Command({ onClose }: { onClose(): void }) {
  const w = useWords(), d = useDefs(), place = usePlace(), { screens, records } = usePlaces(), box = useRef<HTMLDialogElement>(null), [text, set] = useState(''), [found, setFound] = useState<Ref[]>([]), [at, move] = useState(0), [action, pick] = useState<ActionInfo | undefined>(), id = useId(), round = useRef(0);
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => { const n = (round.current += 1), words = text.trim(); if (words.length < 2) { setFound([]); return; } const t = setTimeout(() => { ask<{ rows: Ref[] }>('record.find', { type: 'any', words, limit: 8 }).then((r) => { if (n === round.current) setFound(r.rows); }, () => undefined); }, 120); return () => clearTimeout(t); }, [text]);
  const here: Ref | undefined = place.parts[0] === 'record' && place.parts[2] ? { type: place.parts[1]!, id: place.parts[2] } : undefined;
  // The record on the screen behind the menu is loaded already, so its name costs no question.
  const open = useAsk<{ record: Record<string, unknown> }>(here && 'record.get', here ? { type: here.type, id: here.id } : {}).value?.record;
  const hits = useMemo<Hit[]>(() => {
    const parts = text.toLowerCase().split(/\s+/).filter(Boolean), sorted = <T,>(l: readonly T[], words: (x: T) => string, most: number): T[] => (parts.length ? l.map((x) => ({ x, s: score(words(x), parts) })).filter((h) => h.s).sort((a, b) => b.s - a.s).map((h) => h.x) : [...l]).slice(0, most);
    const may = ACTIONS.filter((a) => d.may(a.name)), hit = (list: ActionInfo[], group: string, icon: Icon, most: number): Hit[] => sorted(list, (a) => `${a.title} ${a.name.replace(/[._]/g, ' ')}`, most).map((a) => ({ key: a.name, group, words: a.title, more: a.name, icon, run: () => pick(a) }));
    // The group with the best hit comes first, so a record that arrives late never takes the place of what somebody typed.
    const best = (l: Hit[]) => Math.max(0, ...l.map((h) => (parts.length ? score(h.words, parts) : 0))), groups: Hit[][] = [
      found.map((r) => ({ key: r.id, group: w.command.records, words: r.name ?? '', more: d.kinds.get(r.type)?.label ?? r.type, icon: iconOf(r.type), run: () => { onClose(); go(recordTo(r.type, r.id)); } })), sorted([...screens, ...records], (s) => s.words, parts.length ? 5 : 4).map((s) => ({ key: s.to, group: w.command.screens, words: s.words, icon: s.icon, run: () => { onClose(); go(s.to); } })),
      hit(may.filter((a) => a.risk !== 'read'), w.command.actions, Zap, parts.length ? 14 : 8), hit(may.filter((a) => a.risk === 'read'), w.command.questions, CircleHelp, parts.length ? 8 : 0),
    ];
    return parts.length ? groups.map((g) => ({ g, s: best(g) })).sort((a, b) => b.s - a.s).flatMap((x) => x.g) : groups.flat();
  }, [text, found, w]);
  // What is marked stays marked when more records arrive.
  const marked = useRef(''); useEffect(() => { marked.current = ''; move(0); }, [text]); useEffect(() => { const i = hits.findIndex((h) => h.key === marked.current); if (i >= 0) move(i); }, [hits]);
  useEffect(() => { document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const key = (e: KeyboardEvent) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const to = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length); marked.current = hits[to]?.key ?? ''; move(to); } else if (e.key === 'Enter') { e.preventDefault(); hits[at]?.run(); } };
  if (action) return <Suspense><ActionForm action={action} {...(here ? { about: open ? { ...here, name: titleIn(open) } : here } : {})} onClose={onClose} /></Suspense>;
  return <dialog ref={box} className="command" aria-label={w.command.title} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === box.current) onClose(); }}>
    <div className="ask"><Search size={18} aria-hidden className="soft" /><input role="combobox" aria-expanded aria-controls={id} aria-label={w.command.title} {...(hits[at] ? { 'aria-activedescendant': `${id}-${at}` } : {})} autoFocus autoComplete="off" spellCheck={false} placeholder={w.command.placeholder} value={text} onChange={(e) => set(e.target.value)} onKeyDown={key} /></div>
    <ul id={id} className="found" role="listbox" aria-label={w.command.title}>{hits.map((h, i) => <li key={h.key} role="none">{h.group !== hits[i - 1]?.group && <div className="menu-head" role="presentation">{h.group}</div>}<div id={`${id}-${i}`} role="option" aria-selected={i === at} className="menu-item" onMouseMove={() => move(i)} onClick={() => h.run()}><h.icon size={16} aria-hidden className="soft" /><span className="cut">{h.words}</span>{h.more && <span className="soft small cut" style={{ marginInlineStart: 'auto' }}>{h.more}</span>}</div></li>)}{!hits.length && <li className="menu-item soft" role="option" aria-selected={false}>{w.command.none}</li>}</ul>
    <div className="foot">{w.command.hint}</div></dialog>;
}
