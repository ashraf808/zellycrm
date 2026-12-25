// How the product is set up. Each list and each form is made from the settings and from the actions, so nothing here can do what the API can't.
import { CircleOff, Pause, Pencil, Play, Plus, Settings2 } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { ACTIONS } from '../data/actions.gen.ts';
import type { Done } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { country, day, isMoney, lasts, money, number, percent, time } from '../data/format.ts';
import { PARTS, REST, stagesOf, type Part } from '../data/setup.ts';
import { nameWords, startFrom } from '../data/shapes.ts';
import { useAsk } from '../data/store.ts';
import { go, Link, usePlace } from '../route.tsx';
import { Badge, Button, Empty, Loading, Shown, Who } from '../ui/base.tsx';
import { Said, type Filter } from '../ui/filter.tsx';
import { Choose, titleIn } from '../ui/inputs.tsx';
import { useDo } from '../ui/toast.tsx';
import { toneOf } from '../ui/value.tsx';
import { useWords } from '../words/index.tsx';

const ActionForm = lazy(() => import('../shell/action-form.tsx')), Automations = lazy(() => import('./automations.tsx'));
type Row = Record<string, any> & { id: string };
export default function Admin() {
  const w = useWords(), d = useDefs(), place = usePlace(), usable = PARTS.filter((p) => [p.add, p.change, p.end?.[0], ...(p.id === 'stages' ? ['pipeline.update'] : p.id === 'jobs' ? ['job.pause'] : p.id === 'bills' ? ['usage.get'] : [])].some((a) => a && d.may(a)));
  const own = [...(d.may('tenant.update') ? [{ id: 'companyOf' as const, group: 'company' as const }] : []), ...(d.may('automation.propose') || d.may('automation.publish') ? [{ id: 'automations' as const, group: 'company' as const }] : []), ...(d.may('usage.get') ? [{ id: 'usage' as const, group: 'company' as const }] : []), ...(d.may('place.allow') ? [{ id: 'places' as const, group: 'outside' as const }] : [])], all = [...usable, ...own], id = place.parts[1] ?? all[0]?.id, part = usable.find((p) => p.id === id);
  if (!all.length) return <Empty icon={Settings2} title={w.state.noWay}>{w.state.noWayHelp}</Empty>;
  return <div className="list"><div className="head"><h1>{w.admin.title}</h1></div>
    <div className="setup"><nav aria-label={w.nav.admin}>{(Object.keys(w.admin.groups) as (keyof typeof w.admin.groups)[]).map((g) => { const list = all.filter((p) => p.group === g); return list.length ? <div key={g} style={{ display: 'contents' }}><h2>{w.admin.groups[g]}</h2>{list.map((p) => <Link key={p.id} to={`/admin/${p.id}`} {...(p.id === id ? { 'aria-current': 'page' as const } : {})}>{w.admin[p.id] as string}</Link>)}</div> : null; })}</nav>
      <section aria-label={(w.admin as Record<string, unknown>)[id ?? ''] as string}>{id === 'automations' ? <Suspense fallback={<Loading />}><Automations /></Suspense> : id === 'companyOf' ? <Company /> : id === 'usage' ? <Usage /> : id === 'places' ? <Places /> : part ? <List key={part.id} p={part} /> : <Empty title={w.state.noWay}>{w.state.noWayHelp}</Empty>}</section></div></div>;
}
interface Open { action: string; start: Record<string, unknown>; title?: string }
function List({ p }: { p: Part }) {
  const w = useWords(), d = useDefs(), place = usePlace(), act = useDo(), kind = p.byKind ? place.q.get('of') ?? 'deal' : undefined, filter = kind ? { field: 'object_type', is: '=', value: kind } : p.filter, [open, set] = useState<Open | undefined>(), [busy, work] = useState('');
  const r = useAsk<{ rows: Row[]; next?: string }>('record.find', { type: p.type, limit: 200, ...(filter ? { filter } : {}), ...(p.sort ? { sort: p.sort } : {}) }, [p.type, ...(p.also ?? [])]), may = (a: string | undefined): a is string => Boolean(a && d.may(a) && !ACTIONS.find((x) => x.name === a)?.notYet);
  const start = async (action: string, row: Row) => { work(row.id); try { set({ action, start: { ...startFrom(action, row), ...await REST[action]?.(row) } }); } finally { work(''); } }, stages = p.id === 'stages' ? r.value?.rows ?? [] : [], pipelines = [...new Map(stages.map((s) => [s.pipeline_id, s.$names?.pipeline_id as string])).entries()];
  const chosen = open && ACTIONS.find((a) => a.name === open.action), done = (_: Done) => { r.again(); if (['field_def', 'object_type', 'layout', 'stage', 'label'].includes(p.type)) d.again(); };
  /** Somebody who works for this person, or for somebody who does. */
  const below = (all: readonly Row[], row: Row): boolean => { let at: Row | undefined = row; for (let i = 0; at && i < 20; i += 1) { if (at.manager_id === d.me.user.id) return true; const up: unknown = at.manager_id; at = all.find((x) => x.id === up); } return false; };
  const fixed = (row: Row) => (p.type === 'object_type' && row.is_standard) || (p.type === 'field_def' && row.settings?.standard);
  return <><div className="bar"><h2>{w.admin[p.id] as string}</h2>{kind && <Choose aria-label={w.audit.record} style={{ width: 'auto' }} value={kind} empty={false} options={[...d.kinds.values()].map((k) => ({ value: k.name, words: k.label }))} onChange={(k) => go(`/admin/${p.id}?of=${k}`, { replace: true })} />}<span className="grow" />
      {p.id === 'stages' && may('pipeline.update') && pipelines.map(([id, name]) => <Button key={id} icon={Pencil} onClick={() => set({ action: 'pipeline.update', start: { pipelineId: id, name, stages: stagesOf(stages.filter((s) => s.pipeline_id === id)) } })}>{w.common.change}{pipelines.length > 1 ? ` ${name}` : ''}</Button>)}
      {may(p.add) && <Button look="main" icon={Plus} onClick={() => set({ action: p.add!, start: kind ? { type: kind } : {} })}>{ACTIONS.find((a) => a.name === p.add)!.title}</Button>}</div>
    <Shown of={r}>{(v) => (!v.rows.length ? <Empty icon={Settings2} title={w.admin.none} action={p.change === 'sign_in.set_rules' && may(p.change) ? <Button look="main" onClick={() => set({ action: p.change!, start: {} })}>{w.common.change}</Button> : undefined} /> : <table className="sheet2"><thead><tr>{p.columns.map((c) => <th key={c}>{w.setCols[c] ?? nameWords(c)}</th>)}<th><span className="unseen">{w.common.actions}</span></th></tr></thead>
      <tbody>{v.rows.map((row, n) => <tr key={row.id ?? n}>{p.columns.map((c, i) => <td key={c} className={i === 0 ? 'strong' : ''}><Cell p={p} c={c} row={row} /></td>)}<td className="acts">
        {p.id === 'jobs' && ['running', 'waiting', 'paused'].includes(row.state) && d.may('job.pause') && <Button look="plain" icon={row.state === 'paused' ? Play : Pause} onClick={() => void act('job.pause', { jobId: row.id, isPaused: row.state !== 'paused' }).then(() => r.again())}>{row.state === 'paused' ? w.jobs.goOn : w.jobs.pause}</Button>}
        {may(p.change) && !(p.type === 'support_grant' && row.approved_by) && row.status !== 'deactivated' && <Button only look="plain" icon={Pencil} busy={busy === row.id} onClick={() => void start(p.change!, row)}>{`${w.common.change} ${titleIn(row)}`}</Button>}
        {p.end && may(p.end[0]) && !row.ended_at && row.status !== 'deactivated' && !fixed(row) && (p.type !== 'app_user' || d.may('user.update') || below(v.rows, row)) && <Button only look="plain" icon={CircleOff} onClick={() => set({ action: p.end![0], start: { [p.end![1]]: p.end![1] === 'type' ? row.name : row.id }, title: `${ACTIONS.find((a) => a.name === p.end![0])!.title}: ${titleIn(row)}` })}>{`${ACTIONS.find((a) => a.name === p.end![0])!.title}: ${titleIn(row)}`}</Button>}</td></tr>)}</tbody></table>)}</Shown>
    <Suspense>{open && chosen && <ActionForm action={chosen} start={open.start} {...(open.title ? { title: open.title } : {})} onClose={() => set(undefined)} onDone={done} />}</Suspense></>;
}
/** What a list of IDs is called. */
function Names({ type, ids }: { type: string; ids: string[] }) { const r = useAsk<{ rows: Row[] }>('record.find', { type, filter: { field: 'id', is: 'in', value: ids }, limit: 200 }); return <>{r.value?.rows.map(titleIn).join(', ') ?? '…'}</>; }
/** "Monday – Friday 09:00–18:00". Days with the same hours stand together. */
function weekWords(week: Record<string, [string, string][]>, days: readonly string[]): string {
  const said = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => (week[d] ?? []).map(([a, b]) => `${a}–${b}`).join(', ')), out: string[] = [];
  for (let i = 0; i < 7;) { let j = i; while (j < 6 && said[j + 1] === said[i]) j += 1; if (said[i]) out.push(`${days[i]}${j > i ? ` – ${days[j]}` : ''} ${said[i]}`); i = j + 1; }
  return out.join('; ');
}
const DAY = /^\d{4}-\d{2}-\d{2}$/, MOMENT = /^\d{4}-\d{2}-\d{2}T/;
function Cell({ p, c, row }: { p: Part; c: string; row: Row }) {
  const w = useWords(), d = useDefs(), v = row[c], name = row.$names?.[c] as string | undefined, about = row.object_type ?? row.record_type ?? p.about ?? 'account';
  if (v === null || v === undefined || v === '') return <span className="soft">–</span>;
  if (typeof v === 'boolean') return c === 'is_on' || c === 'is_active' || c === 'is_live' ? <Badge tone={v ? 'good' : ''}>{v ? w.admin.isOn : w.admin.isOff}</Badge> : <>{v ? w.common.yes : ''}</>;
  if (c === 'when_true' || c === 'must_be_true') return Object.keys(v).length ? <Said type={about} of={v as Filter} /> : <span className="soft">{w.form.always}</span>;
  if (c === 'object_type' || c === 'record_type') return <>{d.kinds.get(v)?.label ?? nameWords(v)}</>;
  if (c === 'reach') return <>{w.reach[v] ?? v}</>;
  if (c === 'actions' || c === 'may') return <>{v.includes('*') ? w.admin.everything : w.admin.rightsCount(v.length)}</>;
  if (c === 'share_with' || c === 'give_to') { const k = row[`${c}_kind`]; return <><span className="soft">{w.setKinds[k] ?? k}</span> {name ?? ''}</>; }
  if (c === 'highest_discount' || c === 'lowest_margin' || c === 'warn_at') return <>{percent(v)}</>;
  if (c === 'minutes' && p.type === 'service_target') return <>{lasts(v)}</>;
  if (c === 'week') return <>{weekWords(v, w.week)}</>;
  if (c === 'needs_skills') return v.length ? <Names type="skill" ids={v} /> : <span className="soft">–</span>;
  if (c === 'steps' && p.type === 'macro') return <>{(v as { do: string }[]).map((s) => w.form.sorts[s.do] ?? s.do).join(', ')}</>;
  if (c === 'escalate_to' && name) return <Who by={{ type: 'app_user', id: v, name }} />;
  if ((c === 'amount' || c === 'net' || c === 'cost') && row.currency) return <span className="num">{money({ amount: String(v), currency: row.currency })}</span>;
  if (isMoney(v)) return <span className="num">{money(v)}</span>;
  if (c === 'status' || c === 'state') return <Badge tone={toneOf(v)}>{v}</Badge>;
  if (name && (c.endsWith('user_id') || c === 'manager_id' || c === 'acts_as_id' || c === 'approved_by')) return <Who by={{ type: 'app_user', id: v, name }} />;
  if (name) return <>{name}</>;
  if (Array.isArray(v)) return v.length ? <>{v.map((x) => (typeof x === 'object' && x ? x.title ?? x.why ?? x.field ?? x.name ?? '' : d.field(about, String(x))?.label ?? w.setKinds[String(x)] ?? String(x))).filter(Boolean).join(', ') || number(v.length)}</> : <span className="soft">–</span>;
  if (typeof v === 'object') return <span className="small">{Object.entries(v).map(([k, x]) => `${nameWords(k)}: ${String(x)}`).join(', ')}</span>;
  const s = String(v); if (MOMENT.test(s)) return <span className="num">{time(s)}</span>; if (DAY.test(s)) return <span className="num">{day(s)}</span>;
  return typeof v === 'number' || /^-?\d+\.\d+$/.test(s) ? <span className="num">{number(s)}</span> : <span className="wrap">{s}</span>;
}
interface Tenant { plan: string; seats: number; home_region: string; reporting_currency: string; status: string; settings: { name?: string; country?: string; zone?: string; safe_replies?: boolean } }
function Company() {
  const w = useWords(), d = useDefs(), r = useAsk<{ rows: Tenant[] }>('record.find', { type: 'tenant', limit: 1 }, ['tenant']), [open, set] = useState('');
  return <Shown of={r}>{({ rows: [t] }) => { const s = t!.settings; return <><div className="bar"><h2>{w.admin.companyOf}</h2><span className="grow" />{d.may('tenant.set_plan') && <Button onClick={() => set('tenant.set_plan')}>{w.admin.plan}</Button>}<Button look="main" icon={Pencil} onClick={() => set('tenant.update')}>{w.common.change}</Button></div>
    <dl className="pairs" style={{ padding: '0 20px', maxWidth: 620 }}><dt>{w.setCols.name}</dt><dd className="strong">{s.name}</dd><dt>{nameWords('country')}</dt><dd>{s.country ? country(s.country) : '–'}</dd><dt>{w.setCols.time_zone}</dt><dd>{s.zone ?? '–'}</dd><dt>{nameWords('currency')}</dt><dd>{t!.reporting_currency}</dd><dt>{w.record.stage && nameWords('plan')}</dt><dd>{t!.plan}, {number(t!.seats)} {nameWords('seats').toLowerCase()}</dd><dt>{w.inputs.repliesAlone}</dt><dd><Badge tone={s.safe_replies ? 'good' : ''}>{s.safe_replies ? w.admin.isOn : w.admin.isOff}</Badge></dd></dl>
    <Suspense>{open && <ActionForm action={ACTIONS.find((a) => a.name === open)!} start={open === 'tenant.update' ? { name: s.name, country: s.country, timeZone: s.zone, repliesAlone: s.safe_replies === true } : { plan: t!.plan, seats: t!.seats }} onClose={() => set('')} onDone={() => { r.again(); d.again(); }} />}</Suspense></>; }}</Shown>;
}
function Usage() {
  const w = useWords(), r = useAsk<{ meters: { meter: string; used: number; limit?: number; unit: string }[] }>('usage.get');
  return <><div className="bar"><h2>{w.admin.usage}</h2></div><Shown of={r}>{(v) => <table className="sheet2"><thead><tr><th>{w.admin.meter}</th><th>{w.admin.used}</th><th>{w.admin.limit}</th><th style={{ width: '40%' }}><span className="unseen">%</span></th></tr></thead><tbody>{v.meters.map((m) => { const share = m.limit ? m.used / m.limit : 0; return <tr key={m.meter}><td className="strong">{nameWords(m.meter)}</td><td className="num">{number(m.used)} {m.unit}</td><td className="num soft">{m.limit === undefined ? w.admin.noLimit : number(m.limit)}</td><td style={{ paddingInlineEnd: 20, verticalAlign: 'middle' }}>{m.limit !== undefined && <span className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label={nameWords(m.meter)} style={{ display: 'block' }}><i className={share >= 0.95 ? 'full' : ''} style={{ width: `${Math.min(100, share * 100)}%` }} /></span>}</td></tr>; })}</tbody></table>}</Shown></>;
}
function Places() {
  const w = useWords(), act = useDo(), r = useAsk<{ rows: { settings: { allowed_places?: string[] } }[] }>('record.find', { type: 'tenant', limit: 1 }, ['tenant']), [host, set] = useState('');
  return <><div className="bar"><h2>{w.admin.places}</h2></div><div style={{ padding: '0 20px' }} className="col gap4"><p className="soft">{w.admin.placesHelp}</p>
    <form className="row" style={{ maxWidth: 520 }} onSubmit={(e) => { e.preventDefault(); if (host.trim()) void act('place.allow', { host: host.trim(), isAllowed: true }).then((x) => { if (x) { set(''); r.again(); } }); }}><input className="box" aria-label={w.admin.places} placeholder="hooks.example.com" value={host} onChange={(e) => set(e.target.value)} /><Button type="submit" look="main" icon={Plus} disabled={!host.trim()}>{w.common.add}</Button></form>
    <Shown of={r}>{(v) => { const all = v.rows[0]?.settings.allowed_places ?? []; return all.length ? <ul className="items" style={{ maxWidth: 520 }}>{all.map((h) => <li key={h}><span className="grow">{h}</span><Button look="plain" icon={CircleOff} onClick={() => void act('place.allow', { host: h, isAllowed: false }).then(() => r.again())}>{w.common.remove}</Button></li>)}</ul> : <p className="soft">{w.admin.none}</p>; }}</Shown></div></>;
}
