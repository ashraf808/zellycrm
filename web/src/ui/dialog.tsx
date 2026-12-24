import { X } from 'lucide-react';
import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { useWords } from '../words/index.tsx';
import { Button } from './base.tsx';

/** A window that asks for something. Nothing behind it can be reached until it is closed. side: it stands at the edge, so that the record stays in sight. */
export function Dialog({ title, onClose, children, footer, side, wide, onSubmit }: { title: string; onClose(): void; children: ReactNode; footer?: ReactNode; side?: boolean; wide?: boolean; onSubmit?(): void }) {
  const box = useRef<HTMLDialogElement>(null), id = useId(), w = useWords();
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal();
    // People start to type at once, so the first box has the keyboard, not the button that closes.
    if (!d.querySelector('[autofocus], .body :focus')) d.querySelector<HTMLElement>('.body :is(input, select, textarea):not([type="hidden"], [disabled])')?.focus(); return () => { d.close(); }; }, []);
  const inside = <><header><h2 id={id}>{title}</h2><Button only look="plain" icon={X} onClick={onClose}>{w.common.close}</Button></header><div className="body">{children}</div>{footer && <footer>{footer}</footer>}</>;
  return <dialog ref={box} className={`sheet ${side ? 'side' : ''} ${wide ? 'wide' : ''}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === box.current) onClose(); }}>
    {onSubmit ? <form noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); e.stopPropagation(); onSubmit(); }}>{inside}</form> : inside}</dialog>;
}
