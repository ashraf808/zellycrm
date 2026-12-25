// Conditions such as "Amount is above 50,000". The same small language works for lists, sharing, approvals, segments and automations.
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useDefs, type Defs, type Field } from '../data/defs.tsx';
import { useAsk } from '../data/store.ts';
import { useWords } from '../words/index.tsx';
import type { Words } from '../words/en.ts';
import { Button } from './base.tsx';
import { Opens } from './float.tsx';
import { Choose, FieldInput, Labelled, ManyPicker, NumberBox, Ticks, titleIn } from './inputs.tsx';
import { plainValue } from './value.tsx';

export interface Condition { field: string; is: string; value?: unknown }
export type Filter = Condition | { all: Filter[] } | { any: Filter[] } | Record<string, never>;
const isOne = (f: Filter): f is Condition => 'field' in f;
export const partsOf = (f: Filter | null | undefined): Filter[] => (!f || !Object.keys(f).length ? [] : 'all' in f ? (f as { all: Filter[] }).all : [f]);
export const joined = (l: readonly Filter[]): Filter => (l.length === 0 ? {} : l.length === 1 ? l[0]! : { all: [...l] });

const BY_KIND: Record<string, string[]> = {
  number: ['=', '!=', '<', '<=', '>', '>=', 'empty', 'filled'], money: ['>', '>=', '<', '<=', '=', 'empty', 'filled'], date: ['within', '<', '>', 'empty', 'filled'], time: ['within', '<', '>', 'empty', 'filled'], 'yes or no': ['=', 'empty'],
  choice: ['in', '!=', 'empty', 'filled'], choices: ['has', 'empty', 'filled'], link: ['in', '!=', 'empty', 'filled'],
};
const comparisons = (f: Field): string[] => (f.name === 'country' ? ['in', '!=', 'empty', 'filled'] : BY_KIND[f.kind] ?? (f.kind === 'formula' || f.kind === 'roll-up' ? BY_KIND.number! : ['has', '=', 'starts', '!=', 'empty', 'filled']));
/** Fields that a condition can use: those of the record, and the stage's kind for a deal. */
export function filterFields(d: Defs, type: string): Field[] {
  const extra = ['next_due_at', 'last_reply_at', 'last_activity_at', 'created_at', 'changed_at'].flatMap((n) => { const f = d.field(type, n); return f ? [f] : []; });
  return [...d.fields(type).filter((f) => f.kind !== 'long text' && !(f.kind === 'roll-up' && !f.can_filter)), ...extra];
}
export function useNamesOf(type: string | undefined, ids: readonly string[]): Record<string, string> {
  const real = ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)), r = useAsk<{ rows: any[] }>(type && real.length ? 'record.find' : undefined, { type, filter: { field: 'id', is: 'in', value: real }, limit: 200 });
  return Object.fromEntries((r.value?.rows ?? []).map((x) => [x.id, titleIn(x)]));
}
const LISTY = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v === undefined || v === null ? [] : [String(v)]);
export const isWord = (w: Words, f: Field | undefined, is: string): string => ((f?.kind === 'date' || f?.kind === 'time') && w.isDate[is]) || w.is[is] || is;
/** One condition in words. */
export function Said({ type, of }: { type: string; of: Filter }) {
  const w = useWords(), d = useDefs(), one = isOne(of) ? of : undefined, f = one && d.field(type, one.field), values = LISTY(one?.value), names = useNamesOf(f?.kind === 'link' ? f.settings.to : undefined, values);
  if (!one) { const l = 'any' in of ? (of as { any: Filter[] }).any : partsOf(of), join = 'any' in of ? w.common.or : w.common.and; return <>{l.map((x, i) => <span key={i}>{i > 0 && ` ${join} `}<Said type={type} of={x} /></span>)}</>; }
  const stageKind = one.field === 'stage.kind', label = stageKind ? d.field(type, 'stage_id')?.label ?? one.field : f?.label ?? one.field;
  const said = (v: string): string => (v === '@me' ? w.who.me : v === '@my team' ? w.who.myTeam : names[v] ?? w.span[v] ?? plainValue(w, f?.kind === 'yes or no' ? v === 'true' : v, f));
  return <>{label} <span className="soft">{isWord(w, f, one.is)}</span>{one.is === 'empty' || one.is === 'filled' ? '' : <> {one.is === 'within' && typeof one.value === 'object' && one.value ? `${plainValue(w, (one.value as any).from)} – ${plainValue(w, (one.value as any).to)}` : values.map(said).join(', ')}</>}</>;
}
/** The small form for one condition. */
export function ConditionForm({ type, start, onSave, onClose }: { type: string; start?: Condition; onSave(c: Condition): void; onClose(): void }) {
  const w = useWords(), d = useDefs(), fields = filterFields(d, type), [name, setName] = useState(start?.field ?? ''), f = fields.find((x) => x.name === name), all = f ? comparisons(f) : [], [is, setIs] = useState(start?.is ?? ''), now = all.includes(is) ? is : all[0] ?? '', [value, set] = useState<unknown>(start?.value);
  const pick = (n: string | null) => { setName(n ?? ''); setIs(''); set(undefined); };
  const bare = now === 'empty' || now === 'filled', many = now === 'in', people = f?.kind === 'link' && f.settings.to === 'app_user', ready = f && (bare || (value !== undefined && value !== null && value !== '' && (!Array.isArray(value) || value.length > 0)));
  const save = () => { if (f && ready) { onSave({ field: f.name, is: now, ...(bare ? {} : { value }) }); onClose(); } };
  return <form className="col gap3" style={{ width: 300 }} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); save(); }}>
    <Labelled label={w.list.field} needed>{(p) => <Choose {...p} autoFocus value={name} empty={w.common.choose} options={fields.map((x) => ({ value: x.name, words: x.label }))} onChange={pick} />}</Labelled>
    {f && <Labelled label={w.list.compare} needed>{(p) => <Choose {...p} value={now} empty={false} options={all.map((c) => ({ value: c, words: isWord(w, f, c) }))} onChange={(v) => { setIs(v ?? ''); set(undefined); }} />}</Labelled>}
    {f && !bare && <Labelled label={w.list.value} needed>{(p) => (now === 'within' ? <Choose {...p} value={typeof value === 'string' ? value : null} empty={w.common.choose} options={Object.entries(w.span).map(([v, words]) => ({ value: v, words }))} onChange={(v) => set(v ?? undefined)} />
      : many && f.kind === 'choice' ? <Ticks label={f.label} value={LISTY(value)} options={d.choices(f)} onChange={set} />
      : many && f.settings.to === 'stage' ? <Ticks label={f.label} value={LISTY(value)} options={d.stages.map((s) => ({ value: s.id, words: s.name }))} onChange={set} />
      : many && f.kind === 'link' ? <span className="col">{people && <Ticks label={f.label} value={LISTY(value)} options={[{ value: '@me', words: w.who.me }, { value: '@my team', words: w.who.myTeam }]} onChange={set} />}<ManyPicker {...p} type={f.settings.to!} value={LISTY(value).filter((v) => !v.startsWith('@'))} onChange={(v) => set([...LISTY(value).filter((x) => x.startsWith('@')), ...v])} /></span>
      : many ? <FieldInput {...p} field={f} value={LISTY(value)[0]} onChange={(v) => set(v === null ? undefined : [v])} />
      : f.kind === 'money' ? <NumberBox {...p} value={value as number} onChange={(v) => set(v ?? undefined)} />
      : f.kind === 'choices' ? <Choose {...p} value={value as string} options={d.choices(f)} onChange={(v) => set(v ?? undefined)} />
      : <FieldInput {...p} field={f} value={value} onChange={(v) => set(v ?? undefined)} />)}</Labelled>}
    <div className="row" style={{ justifyContent: 'flex-end' }}><Button onClick={onClose}>{w.common.cancel}</Button><Button type="submit" look="main" disabled={!ready}>{w.common.apply}</Button></div>
  </form>;
}
/** All conditions as small cards. Each one can be changed or taken away, and all of them have to be true. */
export function FilterBar({ type, value, onChange, addWords }: { type: string; value: Filter | null | undefined; onChange(f: Filter): void; addWords?: string }) {
  const w = useWords(), parts = partsOf(value), put = (i: number, c?: Condition) => onChange(joined(c ? parts.map((p, n) => (n === i ? c : p)) : parts.filter((_, n) => n !== i)));
  return <span className="row wraps">{parts.map((p, i) => <span key={`${i}${JSON.stringify(p)}`} className="chip">{isOne(p) && filterable(p) ? <Opens look="plain" className="in-chip" words={<Said type={type} of={p} />}>{(close) => <ConditionForm type={type} start={p} onClose={close} onSave={(c) => put(i, c)} />}</Opens> : <span className="cut"><Said type={type} of={p} /></span>}<button type="button" aria-label={w.common.remove} onClick={() => put(i)}><X size={13} aria-hidden /></button></span>)}
    <Opens icon={Plus} look="plain" words={addWords ?? w.list.addFilter}>{(close) => <ConditionForm type={type} onClose={close} onSave={(c) => onChange(joined([...parts, c]))} />}</Opens></span>;
}
const filterable = (c: Condition): boolean => !c.field.includes('.');
