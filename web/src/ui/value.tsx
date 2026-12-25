// How a value looks when nobody is changing it.
import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDefs, type Field } from '../data/defs.tsx';
import { ago, country, day, isMoney, money, number, percent, time } from '../data/format.ts';
import { Link } from '../route.tsx';
import { useWords } from '../words/index.tsx';
import type { Words } from '../words/en.ts';
import { Badge, Who } from './base.tsx';
import { isShare } from './inputs.tsx';

export const recordTo = (type: string, id: string): string => `/record/${type === 'case' ? 'support_case' : type === 'task' ? 'activity' : type}/${id}`;
const TONES: Record<string, 'good' | 'hot' | 'wait' | 'info'> = { won: 'good', signed: 'good', active: 'good', solved: 'good', approved: 'good', qualified: 'good', done: 'good', on: 'good', converted: 'good', running: 'info', sent: 'info', working: 'info', open: 'info', 'in approval': 'wait', waiting: 'wait', asked: 'wait', suspended: 'hot', paused: 'wait', high: 'wait', urgent: 'hot', lost: 'hot', failed: 'hot', refused: 'hot', withdrawn: 'hot', stopped: 'hot', expired: 'hot' };
export const toneOf = (v: string) => TONES[v.toLowerCase()] ?? '';

/** A value as plain words, for places where nothing can be clicked, such as before and after. */
export function plainValue(w: Words, v: unknown, f?: Pick<Field, 'kind' | 'name' | 'settings'>): string {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return w.common.nothing;
  if (isMoney(v)) return money(v);
  if (typeof v === 'boolean') return v ? w.common.yes : w.common.no;
  if (Array.isArray(v)) return v.map((x) => plainValue(w, x, f)).join(', ');
  if (typeof v === 'object') return 'name' in v ? String(v.name) : Object.keys(v).join() === 'type' ? w.common.unseen : JSON.stringify(v);
  const s = String(v);
  if (f?.name === 'country' && /^[A-Z]{2}$/.test(s)) return country(s);
  if (f && isShare(f) && Number.isFinite(Number(s))) return percent(s);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return time(s);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return day(s);
  if (f?.name === 'number') return s;                                            // the number of a case or a quote is a name and no amount
  if (/^-?\d+(\.\d+)?$/.test(s) && (typeof v === 'number' || f?.kind === 'number' || f?.kind === 'money')) return number(s);
  return s;
}
export function Value({ field: f, value: v, name, dense }: { field: Field; value: any; name?: string | undefined; dense?: boolean }): ReactNode {
  const w = useWords(), d = useDefs();
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return <span className="soft">{dense ? '' : '–'}</span>;
  switch (f.kind) {
    case 'money': case 'roll-up': return isMoney(v) ? <span className="num">{money(v)}</span> : <span className="num">{plainValue(w, v, f)}</span>;
    case 'date': return <span className="num">{day(v)}</span>;
    case 'time': return <time dateTime={v} title={time(v)} className={f.name === 'next_due_at' && new Date(v) <= new Date() ? 'num hot' : 'num'}>{ago(v)}</time>;
    case 'choice': return toneOf(v) || dense ? <Badge tone={toneOf(v)}>{v}</Badge> : v;
    case 'choices': return <span className="row wraps">{(v as string[]).map((x) => <Badge key={x}>{x}</Badge>)}</span>;
    case 'link': { const to = f.settings.to ?? '', words = name ?? '…'; return to === 'app_user' ? <Who by={{ type: 'app_user', id: v, name: words }} /> : d.kinds.has(to) ? <Link className="in cut" to={recordTo(to, v)}>{words}</Link> : <span className="cut">{words}</span>; }
    case 'email': return <a className="in cut" href={`mailto:${v}`}>{v}</a>;
    case 'phone': return <a className="in num" href={`tel:${v}`}>{v}</a>;
    case 'web address': return /^https?:\/\//.test(v) ? <a className="in cut row" href={v} target="_blank" rel="noreferrer noopener">{v.replace(/^https?:\/\//, '')}<ExternalLink size={12} aria-hidden /></a> : v;
    case 'long text': return <span className={dense ? 'cut' : 'lines'}>{v}</span>;
    default: return <span className={dense ? 'cut' : 'wrap'}>{plainValue(w, v, f)}</span>;
  }
}
