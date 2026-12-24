// What a role or a key may do, module by module. "deal.*" is opened into its actions, so nobody gives away a right that they didn't see.
import { ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ACTIONS } from '../data/actions.gen.ts';
import { useWords } from '../words/index.tsx';
import { Badge } from './base.tsx';

export function Rights({ value, onChange, label }: { value: readonly string[]; onChange(v: string[]): void; label: string }) {
  const w = useWords(), [find, set] = useState(''), [open, fold] = useState<ReadonlySet<string>>(new Set()), every = value.includes('*'), have = useMemo(() => new Set(value.flatMap((v) => (v === '*' ? ACTIONS.map((a) => a.name) : v.endsWith('.*') ? ACTIONS.filter((a) => a.name.startsWith(v.slice(0, -1))).map((a) => a.name) : [v]))), [value.join()]);
  const groups = useMemo(() => [...Map.groupBy(ACTIONS, (a) => a.module)], []), words = find.trim().toLowerCase(), put = (names: string[], on: boolean) => { const n = new Set(have); for (const x of names) if (on) n.add(x); else n.delete(x); onChange([...n].sort()); };
  return <div role="group" aria-label={label} className="col"><label className="tick"><input type="checkbox" checked={every} onChange={(e) => onChange(e.target.checked ? ['*'] : [...have])} /><strong>{w.admin.everything}</strong></label>
    {!every && <><span className="within" style={{ width: '100%' }}><Search size={15} aria-hidden /><input className="box" aria-label={w.common.search} placeholder={w.common.search} value={find} onChange={(e) => set(e.target.value)} /></span>
      <div className="rights">{groups.map(([module, list]) => { const shown = words ? list.filter((a) => `${a.title} ${a.name}`.toLowerCase().includes(words)) : list, n = list.filter((a) => have.has(a.name)).length, name = w.modules[module] ?? module, isOpen = Boolean(words) || open.has(module); if (!shown.length) return null;
        return <section key={module}><div className="row"><label className="square"><input type="checkbox" aria-label={name} checked={n === list.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < list.length; }} onChange={(e) => put(list.map((a) => a.name), e.target.checked)} /></label><button type="button" className="row grow" aria-expanded={isOpen} onClick={() => fold((s) => { const m = new Set(s); if (!m.delete(module)) m.add(module); return m; })}><ChevronRight size={15} aria-hidden /><span className="grow strong">{name}</span><span className="soft small num">{w.admin.rightsOf(n, list.length)}</span></button></div>
          {isOpen && <div className="inside">{shown.map((a) => <label key={a.name} className="tick"><input type="checkbox" checked={have.has(a.name)} onChange={(e) => put([a.name], e.target.checked)} /><span className="grow">{a.title}</span>{(a.risk === 'external' || a.risk === 'restricted') && <Badge tone="wait">{w.admin.risk[a.risk]}</Badge>}</label>)}</div>}</section>; })}</div></>}</div>;
}
