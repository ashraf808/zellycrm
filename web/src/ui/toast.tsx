// Short messages at the lower edge, and the one way in which a screen carries out an action.
import { X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { act, infoOf, signIn, Trouble, type Done, type Outcome } from '../data/api.ts';
import { heard } from '../data/store.ts';
import { go } from '../route.tsx';
import { useWords } from '../words/index.tsx';
import type { Words } from '../words/en.ts';
import { Button, wordsOf } from './base.tsx';

export interface Toast { id: number; words: string; bad?: boolean; run?: string; link?: { words: string; to: string }; seconds: number }
let all: readonly Toast[] = [], count = 0; const ears = new Set<() => void>();
const set = (l: readonly Toast[]): void => { all = l; for (const f of ears) f(); };
export function say(t: Omit<Toast, 'id' | 'seconds'> & { seconds?: number }): void { set([...all.slice(-2), { seconds: t.run || t.link || t.bad ? 10 : 4, ...t, id: (count += 1) }]); }
const drop = (id: number): void => set(all.filter((t) => t.id !== id));

function One({ t }: { t: Toast }) {
  const w = useWords(), [left, tick] = useState(t.seconds), still = useRef(false), [busy, work] = useState(false);
  useEffect(() => { const i = setInterval(() => { if (!still.current) tick((n) => n - 1); }, 1000); return () => clearInterval(i); }, []);
  useEffect(() => { if (left <= 0) drop(t.id); }, [left]);
  const undo = async () => { work(true); try { await act('run.undo', { runId: t.run }); drop(t.id); say({ words: w.done.undone }); } catch (e) { drop(t.id); say({ words: wordsOf(e), bad: true }); } };
  return <div className={`toast ${t.bad ? 'bad' : ''}`} onMouseEnter={() => { still.current = true; }} onMouseLeave={() => { still.current = false; }} onFocus={() => { still.current = true; }} onBlur={() => { still.current = false; }}>
    <span className="grow wrap">{t.words}</span>{t.link && <Button onClick={() => { drop(t.id); go(t.link!.to); }}>{t.link.words}</Button>}{t.run && <Button busy={busy} onClick={() => void undo()}>{w.common.undo}</Button>}{t.run && <span className="left" aria-hidden>{left} s</span>}<Button only look="plain" icon={X} onClick={() => drop(t.id)}>{w.common.close}</Button></div>;
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { ears.add(f); return () => { ears.delete(f); }; }, () => all), box = useRef<HTMLDivElement>(null);
  // The browser keeps what was opened last above an open window, so the box opens again for each new message.
  useEffect(() => { const b = box.current; if (!b) return; if (b.matches(':popover-open')) b.hidePopover(); if (list.length) b.showPopover(); }, [list]);
  return <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">{list.map((t) => <One key={t.id} t={t} />)}</div>;
}

export interface How { /** What the message says when it worked. */ words?: string; /** No message, because the screen shows it itself. */ quiet?: boolean; key?: string; /** The caller shows the trouble itself. */ mine?: boolean }
/** Carries out an action, says what became of it, and offers the way back for ten seconds. undefined means that it didn't happen, or waits for a yes. */
export async function perform(w: Words, name: string, input: object, how: How = {}): Promise<Done | undefined> {
  let r: Outcome;
  try { r = await act(name, input, how.key ? { key: how.key } : {}); } catch (e) {
    if (e instanceof Trouble && e.p.rule === 'passkey again') { signIn(true); return undefined; }
    if (how.mine) throw e;
    say({ words: e instanceof Trouble && e.p.code === 'offline' ? w.state.offline : wordsOf(e), bad: true }); return undefined;
  }
  if (r.kind === 'waits') { say({ words: w.state.waits(r.from === 'admin' ? w.state.admin : w.state.person), link: { words: w.state.seeCard, to: `/approvals?card=${r.approvalId}` } }); return undefined; }
  if (r.kind !== 'done') return undefined;
  // The line to the server says the same in a moment. This is for the people who look right now.
  heard({ topic: `${r.record.type}.changed`, type: r.record.type, id: r.record.id, run: r.run });
  if (!how.quiet) say({ words: r.jobId ? w.done.started : how.words ?? w.done.saved, ...(infoOf(name)?.noUndo ? {} : { run: r.run }) });
  return r;
}
export const useDo = () => { const w = useWords(); return (name: string, input: object, how?: How) => perform(w, name, input, how); };
