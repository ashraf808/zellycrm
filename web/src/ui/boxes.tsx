// The boxes of a form that is made from the definition of an action. So a new action gets its form by itself, in the command menu and in the set-up.
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Ref } from '../data/api.ts';
import { useDefs, type Field } from '../data/defs.tsx';
import { COUNTRIES, country, CURRENCIES, today, type Money } from '../data/format.ts';
import type { Mini } from '../data/forms.gen.ts';
import { aboutType, nameWords, typeOfId } from '../data/shapes.ts';
import { useWords } from '../words/index.tsx';
import { Button } from './base.tsx';
import { FilterBar } from './filter.tsx';
import { Rights } from './rights.tsx';
import { Choose, FieldInput, fromLocal, isShare, Labelled, ManyPicker, MoneyBox, NumberBox, Picker, Ticks, toLocal } from './inputs.tsx';

export interface Scene { action: string; values: Record<string, any>; bad: Record<string, string>; names: Record<string, string> }
type Values = Record<string, any>;
const LONG = /^(body|text|note|notes|why|words|instructions|description|summary|help|message|reason|answer|comment|formula)$/;
const isRows = (t: Mini): t is [{ [k: string]: Mini }] => Array.isArray(t);

/** Every field of a shape, below each other or side by side. path: where they stand in the input, so that a trouble finds its box. */
export function Boxes({ shape, value, onChange, scene, path = '', side }: { shape: [string, Mini, boolean][]; value: Values; onChange(v: Values): void; scene: Scene; path?: string; side?: boolean }) {
  return <div className={`fields ${side ? 'two' : ''}`}>{shape.filter(([k]) => k !== 'version').map(([k, t, needed]) => <Box key={k} name={k} type={t} needed={needed} value={value[k]} scene={scene} path={path ? `${path}.${k}` : k} onChange={(v) => { const { [k]: _, ...rest } = value; onChange(v === undefined || v === null || v === '' ? rest : { ...rest, [k]: v }); }} />)}</div>;
}
export const entriesOf = (o: { [k: string]: Mini }): [string, Mini, boolean][] => Object.entries(o).map(([k, t]) => [k.replace('?', ''), t, !k.endsWith('?')]);

function Box({ name, type: t, needed, value, onChange, scene, path }: { name: string; type: Mini; needed: boolean; value: any; onChange(v: unknown): void; scene: Scene; path: string }) {
  const w = useWords(), d = useDefs(), label = scene.names[path] ?? nameWords(name, w.inputs), bad = scene.bad[path], own = aboutType(scene.action, scene.values), wrap = (f: (p: any) => ReactNode, help?: string) => <Labelled label={label} needed={needed} bad={bad} help={help ?? w.helps[`${scene.action}.${path}`]}>{f}</Labelled>;
  const group = (inside: ReactNode) => <fieldset className="field" style={{ gridColumn: '1 / -1' }}><legend className="label">{label}{!needed && <span className="soft"> · {w.common.optional}</span>}</legend>{bad && <span className="bad">{bad}</span>}{inside}</fieldset>;
  if (isRows(t)) return group(<Rows shape={entriesOf(t[0])} value={value ?? []} onChange={onChange} scene={scene} path={path} />);
  if (typeof t === 'object') return group(<div className="inset"><Boxes shape={entriesOf(t)} value={value ?? {}} onChange={(v) => onChange(Object.keys(v).length ? v : undefined)} scene={scene} path={path} side /></div>);
  if (t.includes('|')) { const all = t.split('|').map((x) => x.trim()); return wrap((p) => <Choose {...p} value={value} options={all} empty={needed ? w.common.choose : undefined} onChange={onChange} />); }
  switch (t) {
    case 'filter': return group(<FilterBar type={own} value={value} onChange={(f) => onChange(Object.keys(f).length ? f : needed ? {} : undefined)} addWords={value && Object.keys(value).length ? w.list.addFilter : w.form.when} />);
    case 'fields': return group(<Ticks label={label} value={value ?? []} options={d.fields(own).map((f) => ({ value: f.name, words: f.label }))} onChange={onChange} />);
    case 'field': return wrap((p) => <Choose {...p} value={value} empty={w.common.choose} options={d.fields(own).map((f) => ({ value: f.name, words: f.label }))} onChange={onChange} />);
    case 'kind': return wrap((p) => <KindBox {...p} value={value} onChange={onChange} />);
    case 'who': return wrap((p) => <WhoBox {...p} value={value} onChange={onChange} />);
    case 'people': return wrap((p) => <ManyPicker {...p} type="app_user" value={(value ?? []).map((x: any) => (typeof x === 'string' ? x : x.userId))} onChange={onChange} />);
    case 'hours': return group(<Hours value={value ?? {}} onChange={onChange} />);
    case 'id': { const of = typeOfId(scene.action, name, scene.values); return wrap((p) => (of === 'stage' ? <Choose {...p} value={value} empty={w.common.choose} options={d.stages.map((s) => ({ value: s.id, words: s.name }))} onChange={onChange} /> : <Picker {...p} type={of} value={value} onPick={(r) => onChange(r?.id)} />)); }
    case 'ids': return wrap((p) => <ManyPicker {...p} type={typeOfId(scene.action, name, scene.values)} value={value ?? []} onChange={onChange} />);
    case 'int': case 'number': return wrap((p) => <NumberBox {...p} value={value} percent={isShare({ name: name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), settings: {} })} onChange={(n) => onChange(n === null ? undefined : t === 'int' ? Math.round(n) : n)} />);
    case 'bool': return <div className="field"><label className="tick"><input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />{label}</label>{bad && <span className="bad">{bad}</span>}</div>;
    case 'date': return wrap((p) => <input {...p} className="box" type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />);
    case 'time': return wrap((p) => <input {...p} className="box" type="datetime-local" value={toLocal(value)} onChange={(e) => onChange(fromLocal(e.target.value))} />);
    case 'country': return wrap((p) => <Choose {...p} value={value} options={COUNTRIES.map((c) => ({ value: c, words: country(c) })).sort((a, b) => a.words.localeCompare(b.words))} onChange={onChange} />);
    case 'currency': return wrap((p) => <Choose {...p} value={value} options={CURRENCIES} onChange={onChange} />);
    case 'money': return wrap((p) => <MoneyBox {...p} value={value as Money} currency={d.me.currency} onChange={onChange} />);
    case 'period': return group(<span className="fields two"><Labelled label={w.common.from} needed>{(p) => <input {...p} className="box" type="date" value={value?.from ?? ''} onChange={(e) => onChange({ to: value?.to ?? e.target.value, from: e.target.value })} />}</Labelled><Labelled label={w.common.to} needed>{(p) => <input {...p} className="box" type="date" value={value?.to ?? ''} onChange={(e) => onChange({ from: value?.from ?? today(), to: e.target.value })} />}</Labelled></span>);
    case 'ref': return wrap((p) => <RefBox {...p} value={value} onChange={onChange} own={name === 'giveTo' ? ['queue', 'team', 'app_user'] : name === 'shareWith' ? ['team', 'role', 'app_user'] : undefined} />);
    case 'refs': return group(<Refs value={value ?? []} onChange={onChange} own={name === 'people' ? ['contact', 'lead'] : undefined} />);
    case 'list': return (name === 'actions' || name === 'may') && /^(role|api_client)\./.test(scene.action) ? group(<Rights label={label} value={value ?? []} onChange={onChange} />) : wrap((p) => <Lines {...p} value={value ?? []} onChange={onChange} />, w.form.eachLine);
    case 'sort': return wrap((p) => <span className="pair"><Choose {...p} value={value?.field} options={d.fields(own).map((f) => ({ value: f.name, words: f.label }))} onChange={(f) => onChange(f ? { ...value, field: f } : undefined)} /><Choose value={value?.down ? 'down' : 'up'} empty={false} aria-label={w.list.sort} options={[{ value: 'up', words: '↑' }, { value: 'down', words: '↓' }]} onChange={(v) => value && onChange({ ...value, down: v === 'down' })} /></span>);
    case 'map': case 'maps': return name === 'change' || name === 'custom' || name === 'values' ? group(<OwnFields type={scene.action.startsWith('custom_record.') ? scene.values.type : own} onlyOwn={name === 'custom'} value={value ?? {}} onChange={onChange} />) : group(<Pairs value={value ?? {}} onChange={onChange} />);
    case 'email': case 'phone': case 'address': return wrap((p) => <input {...p} className="box" type={t === 'email' ? 'email' : t === 'phone' ? 'tel' : 'url'} autoComplete="off" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />);
    default:
      if (name === 'type' || name.endsWith('Type')) return wrap((p) => <KindBox {...p} value={value} onChange={onChange} />);
      return wrap((p) => (LONG.test(name) ? <textarea {...p} className="box" value={value ?? ''} onChange={(e) => onChange(e.target.value)} /> : <input {...p} className="box" autoComplete="off" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />));
  }
}
function KindBox({ value, onChange, ...p }: { value: any; onChange(v: unknown): void }) { const d = useDefs(), w = useWords(); return <Choose {...p} value={value} empty={w.common.choose} options={[...d.kinds.values()].map((k) => ({ value: k.name, words: k.label }))} onChange={onChange} />; }
function RefBox({ value, onChange, own, ...p }: { value: Ref | undefined; onChange(v: unknown): void; own?: string[] | undefined }) {
  const d = useDefs(), w = useWords(), kinds = own ?? [...d.kinds.keys()], [type, set] = useState(value?.type ?? kinds[0]!);
  return <span className="pair kind-first"><Choose value={type} empty={false} aria-label={w.form.kindOf} options={kinds.map((k) => ({ value: k, words: d.kinds.get(k)?.label ?? w.setKinds[k] ?? k }))} onChange={(v) => { set(v!); onChange(undefined); }} /><Picker {...p} key={type} type={type} value={value?.id ?? null} name={value?.name} onPick={(r) => onChange(r ? { type, id: r.id } : undefined)} /></span>;
}
function Refs({ value, onChange, own }: { value: Ref[]; onChange(v: unknown): void; own?: string[] | undefined }) {
  const w = useWords(), [n, again] = useState(0);
  return <span className="col">{value.map((r, i) => <span key={r.id} className="row"><span className="grow"><RefBox value={r} own={own} onChange={(v) => onChange(v ? value.map((x, k) => (k === i ? v : x)) : value.filter((_, k) => k !== i))} /></span><Button only look="plain" icon={Trash2} onClick={() => onChange(value.filter((_, k) => k !== i))}>{w.form.removeRow}</Button></span>)}<RefBox key={`${n}${value.length}`} value={undefined} own={own} onChange={(v) => { if (v && !value.some((x) => x.id === (v as Ref).id)) { onChange([...value, v]); again((k) => k + 1); } }} /></span>;
}
/** One entry on each line. */
function Lines({ value, onChange, ...p }: { value: string[]; onChange(v: unknown): void }) { const [text, set] = useState(value.join('\n')); return <textarea {...p} className="box" value={text} onChange={(e) => { set(e.target.value); const l = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); onChange(l.length ? l : undefined); }} />; }
function WhoBox({ value, onChange, ...p }: { value: any; onChange(v: unknown): void }) {
  const w = useWords(), now = value === 'manager' ? 'manager' : value?.manager ? `up${value.manager}` : value?.type ?? '';
  return <span className="col"><Choose {...p} value={now} empty={w.common.choose} options={[{ value: 'manager', words: w.form.manager }, { value: 'up2', words: w.form.manager2 }, { value: 'role', words: w.setKinds.role ?? 'role' }, { value: 'app_user', words: w.setKinds.app_user ?? 'app_user' }]} onChange={(v) => onChange(v === 'manager' ? 'manager' : v?.startsWith('up') ? { manager: Number(v.slice(2)) } : v ? { type: v, id: '' } : undefined)} />{(now === 'role' || now === 'app_user') && <Picker key={now} type={now} value={value.id || null} name={value.name} onPick={(r) => onChange({ type: now, id: r?.id ?? '' })} />}</span>;
}
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
function Hours({ value, onChange }: { value: Record<string, [string, string][]>; onChange(v: unknown): void }) {
  const w = useWords(); return <span className="col">{DAYS.map((d, i) => { const spans = value[d] ?? [], set = (l: [string, string][]) => { const { [d]: _, ...rest } = value; onChange(l.length ? { ...rest, [d]: l } : rest); };
    return <span key={d} className="row wraps"><label className="tick" style={{ width: 130 }}><input type="checkbox" checked={spans.length > 0} onChange={(e) => set(e.target.checked ? [['09:00', '17:00']] : [])} />{w.week[i]}</label>{spans.map((s, n) => <span key={n} className="row"><input className="box" type="time" aria-label={`${w.week[i]} ${w.common.from}`} value={s[0]} onChange={(e) => set(spans.map((x, k) => (k === n ? [e.target.value, x[1]] : x)))} />–<input className="box" type="time" aria-label={`${w.week[i]} ${w.common.to}`} value={s[1]} onChange={(e) => set(spans.map((x, k) => (k === n ? [x[0], e.target.value] : x)))} /></span>)}</span>; })}</span>;
}
/** Names with values, for settings that differ from system to system. Numbers and yes or no are understood. */
function Pairs({ value, onChange }: { value: Values; onChange(v: unknown): void }) {
  const w = useWords(), [rows, set] = useState<[string, string][]>(Object.entries(value).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])), put = (l: [string, string][]) => { set(l); onChange(Object.fromEntries(l.filter(([k]) => k.trim()).map(([k, v]) => { try { return [k.trim(), JSON.parse(v)]; } catch { return [k.trim(), v]; } }))); };
  return <span className="col">{rows.map(([k, v], i) => <span key={i} className="row"><input className="box" aria-label={w.form.nameOf} placeholder={w.form.nameOf} value={k} onChange={(e) => put(rows.map((r, n) => (n === i ? [e.target.value, r[1]] : r)))} /><input className="box" aria-label={w.list.value} placeholder={w.list.value} value={v} onChange={(e) => put(rows.map((r, n) => (n === i ? [r[0], e.target.value] : r)))} /><Button only look="plain" icon={Trash2} onClick={() => put(rows.filter((_, n) => n !== i))}>{w.form.removeRow}</Button></span>)}<span><Button look="plain" icon={Plus} onClick={() => put([...rows, ['', '']])}>{w.form.addRow}</Button></span></span>;
}
/** The fields of a kind of record, for a change of several at once and for the customer's own fields. */
export function OwnFields({ type, onlyOwn, value, onChange }: { type: string; onlyOwn?: boolean; value: Values; onChange(v: Values): void }) {
  const w = useWords(), d = useDefs(), fits = (f: Field) => !['formula', 'roll-up'].includes(f.kind) && (!onlyOwn || f.settings.standard !== true), all = d.fields(type).filter(fits); if (!all.length) return <span className="soft">{w.common.none}</span>;
  const shown = onlyOwn ? all : all.filter((f) => f.name in value), rest = all.filter((f) => !shown.includes(f)), put = (n: string, v: unknown) => onChange({ ...value, [n]: v });
  return <span className="col gap3">{shown.map((f) => <Labelled key={f.name} label={f.label} needed={f.is_needed}>{(p) => <FieldInput {...p} field={f} value={value[f.name]} onChange={(v) => put(f.name, v)} />}</Labelled>)}{!onlyOwn && rest.length > 0 && <Choose value={null} aria-label={w.list.field} empty={w.form.addField} options={rest.map((f) => ({ value: f.name, words: f.label }))} onChange={(n) => n && put(n, null)} />}</span>;
}
function Rows({ shape, value, onChange, scene, path }: { shape: [string, Mini, boolean][]; value: Values[]; onChange(v: unknown): void; scene: Scene; path: string }) {
  const w = useWords();
  return <span className="col gap3">{value.map((row, i) => <div key={i} className="inset row" style={{ alignItems: 'flex-start' }}><span className="soft num" aria-hidden>{i + 1}</span><div className="grow"><Boxes shape={shape} value={row} side scene={scene} path={`${path}.${i}`} onChange={(v) => onChange(value.map((x, n) => (n === i ? v : x)))} /></div><Button only look="plain" icon={Trash2} onClick={() => onChange(value.filter((_, n) => n !== i))}>{w.form.removeRow}</Button></div>)}
    <span><Button icon={Plus} look="plain" onClick={() => onChange([...value, {}])}>{w.form.addRow}</Button></span></span>;
}
