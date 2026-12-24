// One box for each kind of field. Every form of the app is made of these, whether it belongs to a record, to an action or to a setting.
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { ask, type Ref } from '../data/api.ts';
import type { Field } from '../data/defs.tsx';
import { useDefs } from '../data/defs.tsx';
import { COUNTRIES, country, CURRENCIES, nowLocale, type Money } from '../data/format.ts';
import { useWords } from '../words/index.tsx';
import { Float } from './float.tsx';

export function Labelled({ label, needed, help, bad, children, hideLabel }: { label: string; needed?: boolean; help?: string | null | undefined; bad?: string | undefined; hideLabel?: boolean; children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; 'aria-required'?: boolean }) => ReactNode }) {
  const id = useId(), w = useWords(), about = [bad && `${id}b`, help && `${id}h`].filter(Boolean).join(' ');
  return <div className="field"><label htmlFor={id} className={hideLabel ? 'unseen' : ''}>{label}{!needed && !hideLabel && <span className="soft"> · {w.common.optional}</span>}</label>
    {children({ id, ...(about ? { 'aria-describedby': about } : {}), ...(bad ? { 'aria-invalid': true } : {}), ...(needed ? { 'aria-required': true } : {}) })}{bad && <span id={`${id}b`} className="bad">{bad}</span>}{help && <span id={`${id}h`} className="help">{help}</span>}</div>;
}
/** "1.234,5" and "1,234.5" are the same number, each in its own country. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/[\s'’]/g, ''); if (!t) return null;
  const point = new Intl.NumberFormat(nowLocale()).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.', other = point === '.' ? ',' : '.';
  // A single mark with three digits behind it separates thousands in this country. Anything else is meant as the decimal mark.
  const clean = t.includes(point) ? t.replaceAll(other, '').replace(point, '.') : /^-?\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, '') : t.replace(other, '.'), n = Number(clean);
  return Number.isFinite(n) ? n : NaN;
}
type Common = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>;
export function NumberBox({ value, onChange, percent, ...rest }: { value: number | string | null | undefined; onChange(v: number | null): void; percent?: boolean } & Common) {
  const shown = value === null || value === undefined || value === '' ? '' : new Intl.NumberFormat(nowLocale(), { maximumFractionDigits: 6, useGrouping: false }).format(Number(value) * (percent ? 100 : 1)), [text, set] = useState(shown), was = useRef(value);
  useEffect(() => { if (was.current !== value) { was.current = value; set(shown); } }, [value]);
  return <input className="box end num" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => { set(e.target.value); const n = parseNumber(e.target.value), v = n === null ? null : percent ? Number((n / 100).toFixed(8)) : n; was.current = v; onChange(v); }} {...rest} />;
}
export function MoneyBox({ value, onChange, currency, ...rest }: { value: Money | null | undefined; onChange(v: Money | null): void; currency: string } & Common) {
  const [cur, set] = useState(value?.currency ?? currency), w = useWords(), amount = value?.amount ?? null;
  useEffect(() => { if (value?.currency) set(value.currency); }, [value?.currency]);
  return <span className="pair"><NumberBox {...rest} value={amount} onChange={(n) => onChange(n === null ? null : { amount: String(n), currency: cur })} /><select className="box" aria-label={w.common.choose} value={cur} onChange={(e) => { set(e.target.value); if (amount !== null) onChange({ amount: String(amount), currency: e.target.value }); }}>{[...new Set([cur, currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</select></span>;
}
export const toLocal = (iso: string | null | undefined): string => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
export const fromLocal = (t: string): string | null => (t ? new Date(t).toISOString() : null);

/** Finds a record by its name while somebody types. Arrow keys and Enter pick one. */
export function Picker({ type, value, name, onPick, placeholder, autoFocus, filter, keep, ...rest }: { type: string; value?: string | null; name?: string | undefined; onPick(r: Ref | null): void; placeholder?: string | undefined; autoFocus?: boolean | undefined; filter?: object | undefined; /** It stays empty after a pick, for a list that grows. */ keep?: boolean } & Common) {
  const w = useWords(), [text, set] = useState(name ?? ''), [open, show] = useState(false), [found, setFound] = useState<Ref[]>([]), [at, move] = useState(0), box = useRef<HTMLInputElement>(null), list = useId(), typed = useRef(false), round = useRef(0);
  useEffect(() => { if (!typed.current) set(name ?? ''); }, [name, value]);
  useEffect(() => {
    if (value && !name) void ask<{ rows: { id: string; name?: string; [k: string]: unknown }[] }>('record.find', { type, filter: { field: 'id', is: '=', value }, limit: 1 }).then((r) => { const x = r.rows[0]; if (x && !typed.current) set(titleIn(x)); }, () => undefined);
  }, [value]);
  const look = (words: string) => { const n = (round.current += 1); window.setTimeout(() => { if (n !== round.current) return; ask<{ rows: any[] }>('record.find', { type, ...(words ? { words } : {}), ...(filter ? { filter } : {}), limit: 8 }).then((r) => { if (n === round.current) { setFound(r.rows.map((x) => ({ type: x.type ?? type, id: x.id, name: titleIn(x) }))); move(0); } }, () => setFound([])); }, words ? 140 : 0); };
  const pick = (r: Ref) => { typed.current = false; set(keep ? '' : r.name ?? ''); show(false); onPick(r); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) { show(true); look(''); return; } move((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(1, found.length)); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); e.stopPropagation(); if (found[at]) pick(found[at]); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); show(false); }
  };
  return <><input ref={box} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" {...(open && found[at] ? { 'aria-activedescendant': `${list}-${at}` } : {})} className="box" autoComplete="off" spellCheck={false} placeholder={placeholder ?? w.form.search} value={text} {...rest} {...(autoFocus ? { autoFocus } : {})}
    onFocus={(e) => { e.target.select(); }} onClick={() => { if (!open) { show(true); look(''); } }} onChange={(e) => { typed.current = true; set(e.target.value); show(true); look(e.target.value.trim()); if (!e.target.value) { onPick(null); typed.current = false; } }} onKeyDown={key} onBlur={() => { window.setTimeout(() => { if (typed.current) { typed.current = false; set(keep ? '' : value ? name ?? text : ''); } show(false); }, 150); }} />
    <Float anchor={box} open={open} onClose={() => show(false)} same label={w.common.choose} role="presentation"><ul id={list} role="listbox" aria-label={w.common.choose}>{found.map((r, i) => <li key={r.id} id={`${list}-${i}`} role="option" aria-selected={i === at} className="menu-item" onMouseDown={(e) => { e.preventDefault(); pick(r); }} onMouseMove={() => move(i)}><span className="cut">{r.name}</span></li>)}{!found.length && <li className="menu-item soft" role="option" aria-selected={false} aria-disabled>{w.form.nobody}</li>}</ul></Float></>;
}
export const titleIn = (x: any): string => String(x?.name ?? x?.subject ?? x?.title ?? x?.number ?? x?.label ?? x?.code ?? x?.email ?? x?.slug ?? x?.id ?? '');
/** Several records, each as a small card with a way to take it out again. */
export function ManyPicker({ type, value, onChange, names, ...rest }: { type: string; value: readonly string[]; onChange(ids: string[]): void; names?: Record<string, string> } & Common) {
  const w = useWords(), [known, learn] = useState<Record<string, string>>(names ?? {});
  useEffect(() => { const open = value.filter((v) => !known[v]); if (open.length) void ask<{ rows: any[] }>('record.find', { type, filter: { field: 'id', is: 'in', value: open }, limit: 200 }).then((r) => learn((k) => ({ ...k, ...Object.fromEntries(r.rows.map((x) => [x.id, titleIn(x)])) })), () => undefined); }, [value.join()]);
  return <span className="col">{value.length > 0 && <span className="row wraps">{value.map((v) => <span key={v} className="chip"><span className="cut">{known[v] ?? '…'}</span><button type="button" aria-label={`${w.common.remove} ${known[v] ?? ''}`} onClick={() => onChange(value.filter((x) => x !== v))}><X size={13} aria-hidden /></button></span>)}</span>}
    <Picker {...rest} type={type} keep onPick={(r) => { if (r && !value.includes(r.id)) { learn((k) => ({ ...k, [r.id]: r.name ?? '' })); onChange([...value, r.id]); } }} /></span>;
}
export function Choose({ value, options, onChange, empty, ...rest }: { value: string | null | undefined; options: readonly (string | { value: string; words: string })[]; onChange(v: string | null): void; empty?: string | false } & Omit<Common, 'list'>) {
  const w = useWords(), all = useMemo(() => options.map((o) => (typeof o === 'string' ? { value: o, words: o } : o)), [options]);
  return <select className="box" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest as object}>{empty !== false && <option value="">{empty ?? w.common.none}</option>}{value && !all.some((o) => o.value === value) && <option>{value}</option>}{all.map((o) => <option key={o.value} value={o.value}>{o.words}</option>)}</select>;
}
export function Ticks({ value, options, onChange, label }: { value: readonly string[]; options: readonly (string | { value: string; words: string })[]; onChange(v: string[]): void; label: string }) {
  return <span className="ticks" role="group" aria-label={label}>{options.map((o) => { const v = typeof o === 'string' ? o : o.value; return <label key={v} className="tick"><input type="checkbox" checked={value.includes(v)} onChange={(e) => onChange(e.target.checked ? [...value, v] : value.filter((x) => x !== v))} />{typeof o === 'string' ? o : o.words}</label>; })}</span>;
}

/** The right box for a field of a record. name: the title of the linked record that is there now. */
export function FieldInput({ field: f, value, name, onChange, ...rest }: { field: Field; value: any; name?: string | undefined; onChange(v: unknown): void } & Common) {
  const w = useWords(), d = useDefs(), text = (type: string, mode?: 'email' | 'tel' | 'url') => <input className="box" type={type} {...(mode ? { inputMode: mode } : {})} autoComplete="off" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)} {...rest} />;
  if (f.name === 'country') return <Choose {...rest} value={value} options={COUNTRIES.map((c) => ({ value: c, words: country(c) })).sort((a, b) => a.words.localeCompare(b.words))} onChange={onChange} />;
  switch (f.kind) {
    case 'long text': return <textarea className="box" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest as object} />;
    case 'number': return <NumberBox {...rest} value={value} percent={isShare(f)} onChange={onChange} />;
    case 'money': return <MoneyBox {...rest} value={value} currency={f.settings.currency ?? d.me.currency} onChange={onChange} />;
    case 'date': return <input className="box" type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest} />;
    case 'time': return <input className="box" type="datetime-local" value={toLocal(value)} onChange={(e) => onChange(fromLocal(e.target.value))} {...rest} />;
    case 'yes or no': return <Choose {...rest} value={value === null || value === undefined ? null : value ? 'yes' : 'no'} options={[{ value: 'yes', words: w.common.yes }, { value: 'no', words: w.common.no }]} onChange={(v) => onChange(v === null ? null : v === 'yes')} />;
    case 'choice': return <Choose {...rest} value={value} options={d.choices(f)} onChange={onChange} />;
    case 'choices': return <Ticks label={f.label} value={value ?? []} options={d.choices(f)} onChange={onChange} />;
    case 'link': return <Picker {...rest} type={f.settings.to ?? 'account'} value={value} name={name} onPick={(r) => onChange(r?.id ?? null)} />;
    case 'email': return text('email', 'email');
    case 'phone': return text('tel', 'tel');
    case 'web address': return text('url', 'url');
    default: return text('text');
  }
}
/** Numbers between 0 and 1 that people know as per cent. */
export const isShare = (f: Pick<Field, 'name' | 'settings'>): boolean => Boolean(f.settings.percent) || ['discount', 'margin', 'highest_discount', 'lowest_margin', 'share'].includes(f.name);
