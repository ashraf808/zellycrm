// The small parts of every screen. They hold all that is needed for keyboards and screen readers, so no screen has to think of it again.
import { CircleAlert, CloudOff, Inbox, LoaderCircle, Lock, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Ref } from '../data/api.ts';
import type { Trouble } from '../data/api.ts';
import { ago, initials, time } from '../data/format.ts';
import { useWords } from '../words/index.tsx';

export type Icon = LucideIcon;
type Look = 'main' | 'plain' | 'risky' | undefined;
export function Button({ look, icon: I, busy, only, children, className = '', ...rest }: { look?: Look; icon?: Icon | undefined; busy?: boolean; /** The words are read out and shown as a hint, and only the picture is seen. */ only?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`btn ${look ?? ''} ${only ? 'only' : ''} ${className}`} disabled={busy || rest.disabled} aria-busy={busy || undefined} {...(only ? { title: String(children) } : {})} {...rest}>
    {busy ? <LoaderCircle size={16} className="turn" aria-hidden /> : I ? <I size={16} aria-hidden /> : null}{only ? <span className="unseen">{children}</span> : children}
  </button>;
}
export const Badge = ({ tone = '', children, title }: { tone?: 'good' | 'hot' | 'wait' | 'info' | ''; children: ReactNode; title?: string }) => <span className={`badge ${tone}`} title={title}>{children}</span>;
export type Doer = 'person' | 'agent' | 'product';
export const doerOf = (by: Ref | undefined): Doer => (!by || by.type === 'system' || by.type === 'automation' ? 'product' : by.type.startsWith('agent') ? 'agent' : 'person');
/** Who did it. The shape says whether it was a person, an agent or the product. */
export function Face({ by, big }: { by: Ref | undefined; big?: boolean }) {
  const w = useWords(), kind = doerOf(by), name = by?.name ?? (kind === 'product' ? w.who.product : kind === 'agent' ? w.who.agent : '?');
  return <span className={`face ${kind} ${big ? 'big' : ''}`} title={`${name}${kind === 'person' ? '' : `, ${w.who[kind]}`}`} aria-hidden><span>{kind === 'product' ? '·' : initials(name)}</span></span>;
}
export function Who({ by, children }: { by: Ref | undefined; children?: ReactNode }) {
  const w = useWords(), kind = doerOf(by); return <span className="who"><Face by={by} /><span className="cut">{by?.name ?? w.who[kind]}{kind === 'agent' && <span className="unseen">, {w.who.agent}</span>}</span>{children}</span>;
}
export const When = ({ at, className }: { at: string; className?: string }) => <time dateTime={at} title={time(at)} className={`num ${className ?? ''}`}>{ago(at)}</time>;

// ---------- the states of a screen ----------
export function Loading({ rows = 6 }: { rows?: number }) {
  const w = useWords();
  return <div role="status" data-loading className="col gap4" style={{ padding: 'var(--s4)' }}><span className="unseen">{w.common.loading}</span>{Array.from({ length: rows }, (_, i) => <span key={i} className="bone" style={{ width: `${[72, 54, 83, 47, 66, 38][i % 6]}%` }} />)}</div>;
}
export function Empty({ icon: I = Inbox, title, children, action }: { icon?: Icon; title?: string; children?: ReactNode; action?: ReactNode }) {
  const w = useWords(); return <div className="state"><I size={28} strokeWidth={1.5} aria-hidden /><h2>{title ?? w.state.nothingHere}</h2>{children && <p>{children}</p>}{action}</div>;
}
/** What the server said no to, with a way on. */
export function Failed({ trouble, again }: { trouble: Trouble; again?: () => void }) {
  const w = useWords(), { p } = trouble, no = ['not_allowed', 'not_found', 'tenant_blocked'].includes(p.code), away = p.code === 'offline';
  return <div className="state" role="alert">{no ? <Lock size={28} strokeWidth={1.5} aria-hidden /> : away ? <CloudOff size={28} strokeWidth={1.5} aria-hidden /> : <CircleAlert size={28} strokeWidth={1.5} aria-hidden />}
    <h2>{no ? w.state.noWay : away ? w.state.offline : w.state.broken}</h2><p>{no ? w.state.noWayHelp : away ? w.state.offlineHelp : p.status >= 500 ? w.state.brokenHelp : wordsOf(trouble)}</p>
    {p.status >= 500 && p.instance && <p className="small">{w.state.call}: <code>{p.instance}</code></p>}{!no && again && <Button onClick={again}>{w.common.again}</Button>}</div>;
}
/** The words of the server, with a capital and a full stop. */
export const wordsOf = (e: unknown): string => { const t = String((e as Error)?.message ?? e), s = t.charAt(0).toUpperCase() + t.slice(1); return /[.!?]$/.test(s) ? s : `${s}.`; };
/** Shows the five states of a question, and the answer when it is there. */
export function Shown<T>({ of, again, rows, children }: { of: { value?: T; trouble?: Trouble; isBusy: boolean; again?(): void }; again?: () => void; rows?: number; children: (value: T) => ReactNode }) {
  if (of.value !== undefined) return <>{children(of.value)}</>;
  return of.trouble ? <Failed trouble={of.trouble} again={again ?? (() => of.again?.())} /> : <Loading rows={rows ?? 6} />;
}
