// The form of a record. A click on a value changes it in its place, and one more click says where the value came from.
import { Info } from 'lucide-react';
import { useState } from 'react';
import { Trouble } from '../data/api.ts';
import { useDefs, type Field } from '../data/defs.tsx';
import { infoFor } from '../data/kinds.ts';
import { useAsk } from '../data/store.ts';
import { Shown, When, Who, wordsOf } from '../ui/base.tsx';
import { partsOf, type Filter } from '../ui/filter.tsx';
import { Opens } from '../ui/float.tsx';
import { say } from '../ui/toast.tsx';
import { Value } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';
import { Clash, type Fight } from './clash.tsx';
import { Editor, useSaveField, type Row } from './grid.tsx';

export function FieldValue({ type, row, field: f, can }: { type: string; row: Row; field: Field; can: boolean }) {
  const w = useWords(), d = useDefs(), info = infoFor(d, type), save = useSaveField(type), [on, edit] = useState(false), [busy, work] = useState<{ v: unknown } | undefined>(), [fight, clash] = useState<Fight | undefined>(), name = row.$names?.[f.name];
  const store = async (v: unknown) => {
    edit(false); if (JSON.stringify(v ?? null) === JSON.stringify(row[f.name] ?? null)) return; work({ v });
    try { await save(row, f, v); } catch (e) { if (e instanceof Trouble && e.p.code === 'changed_meanwhile') clash({ type, id: row.id, field: f, mine: v, key: info.key, action: info.change! }); else say({ words: wordsOf(e), bad: true }); } work(undefined);
  };
  if (on) return <Editor field={f} value={row[f.name]} name={name} onSave={(v) => void store(v)} onStop={() => edit(false)} />;
  const value = busy ? busy.v : row[f.name], empty = value === null || value === undefined || value === '', shown = <span className={busy ? 'pending' : ''}>{can && empty ? <span className="soft add">{w.record.addValue}</span> : <Value field={f} value={value} name={busy ? undefined : name} />}</span>, linked = !empty && ['link', 'email', 'phone', 'web address'].includes(f.kind);
  return <>{can ? (linked ? <span className="edit can" role="group" aria-label={f.label} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) edit(true); }}>{shown}<button type="button" className="unseen" onClick={() => edit(true)}>{w.record.edit(f.label)}</button></span> : <button type="button" className="edit" onClick={() => edit(true)}><span className="unseen">{w.record.edit(f.label)} </span>{shown}</button>) : <span className="edit">{shown}</span>}{fight && <Clash fight={fight} onClose={() => clash(undefined)} />}</>;
}
/** Does this section show for these values? The same conditions as everywhere, looked at in the browser, because the form changes while somebody types. */
function meets(f: Filter | undefined, row: Row): boolean {
  if (!f || !Object.keys(f).length) return true;
  if ('any' in f) return (f as { any: Filter[] }).any.some((x) => meets(x, row));
  if ('all' in f) return partsOf(f).every((x) => meets(x, row));
  const c = f as { field: string; is: string; value: any }, raw = row[c.field], v = raw && typeof raw === 'object' && 'amount' in raw ? Number(raw.amount) : raw, list = Array.isArray(c.value) ? c.value : [c.value], low = (x: unknown) => String(x ?? '').toLowerCase(), none = v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
  switch (c.is) { case 'empty': return none; case 'filled': return !none; case '=': return low(v) === low(c.value); case '!=': return low(v) !== low(c.value); case 'in': return list.some((x) => low(x) === low(v)); case 'has': return Array.isArray(v) ? v.some((x) => low(x) === low(c.value)) : low(v).includes(low(c.value)); case 'starts': return low(v).startsWith(low(c.value)); case '<': return !none && (typeof v === 'number' ? v < Number(c.value) : v < c.value); case '<=': return !none && (typeof v === 'number' ? v <= Number(c.value) : v <= c.value); case '>': return !none && (typeof v === 'number' ? v > Number(c.value) : v > c.value); case '>=': return !none && (typeof v === 'number' ? v >= Number(c.value) : v >= c.value); default: return true; }
}
export function Form({ type, row, can }: { type: string; row: Row; can: ReadonlySet<string> }) {
  const d = useDefs(), w = useWords(), sections = d.layout(type)?.sections ?? [{ title: w.record.form, fields: d.fields(type).map((f) => f.name) }];
  return <div className="form">{sections.filter((s) => meets(s.showWhen as Filter | undefined, row)).map((s) => <section key={s.title}><h2>{s.title}</h2><dl>{s.fields.flatMap((n) => d.field(type, n) ?? []).map((f) => <div key={f.name} className="line"><dt title={f.help ?? undefined}>{f.label}</dt><dd><FieldValue type={type} row={row} field={f} can={can.has(f.name) || (f.name === 'owner_id' && d.may('record.change_owner'))} /><span className="why"><Opens only look="plain" icon={Info} words={`${w.record.explain} ${f.label}`} end>{() => <Explained type={type} id={row.id} field={f} />}</Opens></span></dd></div>)}</dl></section>)}</div>;
}
interface Origin { value: string; by: any; at: string; sources: { kind: string; words?: string; link?: string }[]; older: { value: string; by: any; at: string }[] }
function Explained({ type, id, field }: { type: string; id: string; field: Field }) {
  const w = useWords(), r = useAsk<Origin>('value.explain', { record: { type, id }, field: field.name });
  return <div className="col gap3" style={{ width: 300 }}><h3>{field.label}</h3><Shown of={r} rows={2}>{(v) => <><p className="row wraps"><Who by={v.by} /><When at={v.at} className="soft small" /></p>{v.sources.length > 0 && <ul className="col">{v.sources.map((s, i) => <li key={i} className="small">{s.link ? <a className="in" href={s.link} target="_blank" rel="noreferrer noopener">{s.kind}</a> : <span className="soft">{s.kind}</span>}{s.words && <span className="lines"> “{s.words}”</span>}</li>)}</ul>}
    {v.older.length > 0 && <div><p className="soft small">{w.record.older}</p><ul className="items">{v.older.slice(0, 6).map((o, i) => <li key={i} className="small"><span className="grow">{o.value || w.common.nothing}</span><When at={o.at} className="soft" /></li>)}</ul></div>}</>}</Shown></div>;
}
