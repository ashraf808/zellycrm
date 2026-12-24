// Menus and small windows beside a button. The browser itself closes them with Escape or a click outside, and keeps them above everything else.
import { Check } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { go } from '../route.tsx';
import { Button, type Icon } from './base.tsx';

/** Puts a window below its button, or above it when there is no room, and never beyond the edge. */
export function usePlaceBeside(anchor: RefObject<HTMLElement | null>, box: RefObject<HTMLElement | null>, open: boolean, o: { end?: boolean; same?: boolean } = {}): void {
  useLayoutEffect(() => {
    if (!open || !anchor.current || !box.current) return;
    const set = () => {
      const a = anchor.current?.getBoundingClientRect(), b = box.current; if (!a || !b) return;
      if (o.same) b.style.width = `${Math.max(a.width, 240)}px`;
      const h = b.offsetHeight, wide = b.offsetWidth, right = getComputedStyle(b).direction === 'rtl', atEnd = Boolean(o.end) !== right, below = a.bottom + 4 + h <= innerHeight - 8 || a.top < h + 12;
      b.style.top = `${below ? Math.min(a.bottom + 4, Math.max(8, innerHeight - h - 8)) : a.top - h - 4}px`; b.style.left = `${Math.max(8, Math.min(innerWidth - wide - 8, atEnd ? a.right - wide : a.left))}px`;
    };
    set(); addEventListener('resize', set); addEventListener('scroll', set, true); const seen = new ResizeObserver(set); seen.observe(box.current);
    return () => { removeEventListener('resize', set); removeEventListener('scroll', set, true); seen.disconnect(); };
  }, [open]);
}
export function Float({ anchor, open, onClose, end, same, pad, label, children, role = 'dialog' }: { anchor: RefObject<HTMLElement | null>; open: boolean; onClose(): void; end?: boolean; same?: boolean; pad?: boolean; label: string; children: ReactNode; role?: string }) {
  const box = useRef<HTMLDivElement>(null); usePlaceBeside(anchor, box, open, { ...(end ? { end } : {}), ...(same ? { same } : {}) });
  useLayoutEffect(() => { const b = box.current; if (!b || !open) return; if (!b.matches(':popover-open')) b.showPopover(); const f = (e: Event) => { if ((e as ToggleEvent).newState === 'closed') onClose(); }; b.addEventListener('toggle', f); return () => b.removeEventListener('toggle', f); }, [open]);
  return open ? <div ref={box} popover="auto" role={role} aria-label={label} className={`float ${pad ? 'pad' : ''}`}>{children}</div> : null;
}
/** A button that opens a small window with anything in it. */
export function Opens({ words, icon, end, pad = true, look, only, className, children, disabled }: { words: ReactNode; icon?: Icon; end?: boolean; pad?: boolean; look?: 'main' | 'plain'; only?: boolean; className?: string; disabled?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, set] = useState(false), at = useRef<HTMLSpanElement>(null), close = useCallback(() => set(false), []);
  return <span ref={at} className="row"><Button {...(look ? { look } : {})} {...(icon ? { icon } : {})} {...(only ? { only } : {})} {...(className ? { className } : {})} {...(disabled ? { disabled } : {})} aria-haspopup="dialog" aria-expanded={open} onClick={() => set((o) => !o)}>{words}</Button><Float anchor={at} open={open} onClose={close} {...(end ? { end } : {})} pad={pad} label={typeof words === 'string' ? words : ''}>{children(close)}</Float></span>;
}

export interface Item { words: string; icon?: Icon; to?: string; run?(): void; risky?: boolean; off?: boolean; on?: boolean; hint?: string }
export type Items = (Item | '-' | { head: string } | false | undefined)[];
export function Menu({ words, icon, items, end, look = 'plain', only, face, className }: { words: string; icon?: Icon; items: Items; end?: boolean; look?: 'main' | 'plain' | undefined; only?: boolean; face?: ReactNode; className?: string }) {
  const [open, set] = useState(false), at = useRef<HTMLSpanElement>(null), id = useId(), typed = useRef({ text: '', at: 0 });
  const list = () => [...(document.getElementById(id)?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])], close = () => set(false);
  useEffect(() => { if (open) list()[0]?.focus(); }, [open]);
  const key = (e: KeyboardEvent) => {
    const all = list(), i = all.indexOf(document.activeElement as HTMLElement), to = e.key === 'ArrowDown' ? (i + 1) % all.length : e.key === 'ArrowUp' ? (i - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); all[to]?.focus(); return; }
    if (e.key === 'Tab') { close(); return; }
    if (e.key.length === 1 && e.key !== ' ') { const t = typed.current, now = Date.now(); t.text = now - t.at < 700 ? t.text + e.key.toLowerCase() : e.key.toLowerCase(); t.at = now; all.find((x) => x.textContent?.toLowerCase().startsWith(t.text))?.focus(); }
  };
  return <span ref={at} className={`row ${className ?? ''}`}>
    <Button {...(look ? { look } : {})} {...(icon ? { icon } : {})} {...(face ? { className: only ? 'only' : '', title: words } : only ? { only } : {})} aria-haspopup="menu" aria-expanded={open} onClick={() => set((o) => !o)} onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); set(true); } }}>{face ?? words}</Button>
    <Float anchor={at} open={open} onClose={close} {...(end ? { end } : {})} label={words} role="presentation"><div id={id} role="menu" aria-label={words} onKeyDown={key}>
      {items.map((x, i) => (!x ? null : x === '-' ? <div key={i} role="separator" className="menu-line" /> : 'head' in x ? <div key={i} className="menu-head" role="presentation">{x.head}</div>
        : <button key={i} type="button" tabIndex={-1} role={x.on === undefined ? 'menuitem' : 'menuitemradio'} {...(x.on === undefined ? {} : { 'aria-checked': x.on })} aria-disabled={x.off || undefined} className={`menu-item ${x.risky ? 'risky' : ''}`} onClick={() => { if (x.off) return; close(); if (x.to) go(x.to); x.run?.(); }}>{x.icon && <x.icon size={16} aria-hidden />}<span className="grow cut">{x.words}</span>{x.on && <Check size={15} aria-hidden />}{x.hint && <span className="soft small">{x.hint}</span>}</button>))}
    </div></Float></span>;
}
