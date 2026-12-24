// The answer to any question, without a screen of its own: values as a list, rows as a table, records as links.
import { day, isMoney, money, number, time } from '../data/format.ts';
import { nameWords } from '../data/shapes.ts';
import { useDefs } from '../data/defs.tsx';
import { Link } from '../route.tsx';
import { useWords } from '../words/index.tsx';
import { Who } from './base.tsx';
import { recordTo } from './value.tsx';

const DAY = /^\d{4}-\d{2}-\d{2}$/, MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:/, isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v), isRef = (v: unknown): v is { type: string; id: string; name?: string } => isObject(v) && typeof v.type === 'string' && typeof v.id === 'string';
export function Answer({ value, deep = 0 }: { value: unknown; deep?: number }) {
  const w = useWords(), d = useDefs();
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) return <span className="soft">{w.common.nothing}</span>;
  if (typeof value === 'boolean') return <>{value ? w.common.yes : w.common.no}</>;
  if (typeof value === 'number') return <span className="num">{number(value, 4)}</span>;
  if (typeof value === 'string') return MOMENT.test(value) ? <span className="num">{time(value)}</span> : DAY.test(value) ? <span className="num">{day(value)}</span> : <span className="lines">{value}</span>;
  if (isMoney(value)) return <span className="num">{money(value)}</span>;
  if (isRef(value)) return d.kinds.has(value.type) ? <Link className="in" to={recordTo(value.type, value.id)}>{value.name ?? nameWords(value.type)}</Link> : value.type === 'app_user' ? <Who by={value} /> : <>{value.name ?? nameWords(value.type)}</>;
  if (Array.isArray(value)) {
    if (!value.some(isObject) || value.every((v) => isRef(v) || isMoney(v))) return <ul className="col" style={{ gap: 2 }}>{value.slice(0, 200).map((v, i) => <li key={i}><Answer value={v} deep={deep + 1} /></li>)}</ul>;
    const heads = [...new Set(value.slice(0, 50).flatMap((v) => (isObject(v) ? Object.keys(v).filter((k) => !k.startsWith('$')) : [])))].slice(0, 12);
    return <div style={{ overflowX: 'auto' }}><table className="sheet2 tight"><thead><tr>{heads.map((h) => <th key={h}>{nameWords(h)}</th>)}</tr></thead><tbody>{value.slice(0, 200).map((v, i) => <tr key={i}>{heads.map((h) => <td key={h}><Answer value={isObject(v) ? v[h] : v} deep={deep + 1} /></td>)}</tr>)}</tbody></table>{value.length > 200 && <p className="soft">{w.common.moreThan(200)}</p>}</div>;
  }
  return <dl className={deep ? 'answers small' : 'answers'}>{Object.entries(value as object).filter(([k]) => !k.startsWith('$')).map(([k, v]) => <div key={k}><dt>{nameWords(k)}</dt><dd><Answer value={v} deep={deep + 1} /></dd></div>)}</dl>;
}
