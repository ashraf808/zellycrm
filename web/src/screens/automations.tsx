// Automations: say in plain words what should happen, look at the steps, try them on a real record, and only then put them live. Each run can be opened, step by step.
import { ArrowLeft, CirclePlay, CircleStop, Copy, KeyRound, Pause, Pencil, Play, Plus, RotateCcw, Workflow, Zap } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { ask, type Done, type Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { time } from '../data/format.ts';
import { useAsk } from '../data/store.ts';
import { go, Link, usePlace } from '../route.tsx';
import { Answer } from '../ui/answer.tsx';
import { Badge, Button, Empty, Shown, When, Who, wordsOf } from '../ui/base.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Choose, Labelled, Picker } from '../ui/inputs.tsx';
import { say, useDo } from '../ui/toast.tsx';
import { recordTo } from '../ui/value.tsx';
import { Once } from '../ui/work.tsx';
import type { Words } from '../words/en.ts';
import { useWords } from '../words/index.tsx';

interface Row { id: string; name: string; words: string; is_on: boolean; live_version: number | null; owner_id: string; next_at: string | null; $names?: Record<string, string> }
interface Version { version: number; words: string; about?: string; starts: string; steps: { words: string; deep: number }[]; at: string; by?: Ref; byAgent?: boolean; testedAt?: string; isLive: boolean }
interface Whole { record: Row; version: number; panels: { automation: { versions: Version[]; more: number; runs: Record<string, number>; nextAt?: string; path?: string } } }
interface Tried { version: number; isFine: boolean; wouldRun: number; steps: { step: string; wouldDo: string; problem?: string }[] }
type State = 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
interface Run { runId: string; automation: Ref; version: number; startedAt: string; endedAt?: string; state: State; record?: Ref; failedAt?: string; why?: string; waitsUntil?: string }
const TONE: Record<State, 'good' | 'hot' | 'wait' | 'info' | ''> = { running: 'info', waiting: 'wait', done: 'good', failed: 'hot', stopped: '' };
const isOn = (w: Words, r: Pick<Row, 'is_on' | 'live_version'>) => <Badge tone={r.is_on ? 'good' : r.live_version ? 'wait' : ''}>{r.is_on ? w.auto.live : r.live_version ? w.auto.paused : w.auto.draft}</Badge>;

export default function Automations() { const id = usePlace().parts[2]; return id ? <One key={id} id={id} /> : <All />; }

/** One box for the words. The server reads them, and says plainly which part it didn't understand. */
function Sentence({ start = '', id, onDone, onClose }: { start?: string; id?: string; onDone(d: Done): void; onClose(): void }) {
  const w = useWords(), act = useDo(), [words, set] = useState(start), [bad, tell] = useState(''), [busy, work] = useState(false);
  const save = async () => { if (!words.trim()) { tell(w.form.needed); return; } work(true); tell(''); try { const d = await act('automation.propose', { words: words.trim(), ...(id ? { automationId: id } : {}) }, { quiet: true, mine: true }); if (d) onDone(d); } catch (e) { tell(wordsOf(e)); } work(false); };
  return <Dialog title={id ? w.auto.change : w.auto.build} wide onClose={onClose} onSubmit={() => void save()} footer={<><Button onClick={onClose}>{w.common.cancel}</Button><Button type="submit" look="main" busy={busy}>{id ? w.auto.newVersion : w.auto.build}</Button></>}>
    <div className="col gap4"><Labelled label={w.auto.what} needed help={w.auto.help} bad={bad}>{(p) => <textarea {...p} className="box" rows={4} value={words} onChange={(e) => set(e.target.value)} />}</Labelled>
      {!id && <div className="col"><span className="soft small">{w.auto.examples}</span>{w.auto.example.map((x) => <button key={x} type="button" className="menu-item wrap" onClick={() => { set(x); tell(''); }}><Zap size={15} aria-hidden className="soft" /><span>{x}</span></button>)}</div>}</div></Dialog>;
}

function All() {
  const w = useWords(), d = useDefs(), r = useAsk<{ rows: Row[] }>('record.find', { type: 'automation', limit: 200, sort: { field: 'name' } }, ['automation']), [build, open] = useState(false), may = d.may('automation.propose'), add = <Button look="main" icon={Plus} onClick={() => open(true)}>{w.auto.build}</Button>;
  return <><div className="bar"><h2>{w.admin.automations}</h2><span className="grow" />{may && add}</div>
    <Shown of={r}>{(v) => (!v.rows.length ? <Empty icon={Workflow} title={w.auto.none} action={may ? add : undefined}>{w.auto.noneHelp}</Empty>
      : <table className="sheet2"><thead><tr><th>{w.setCols.name}</th><th>{w.setCols.is_on}</th><th>{w.auto.keeper}</th><th>{w.auto.nextStart}</th></tr></thead><tbody>{v.rows.map((a) => <tr key={a.id}><td className="strong"><Link className="in" to={`/admin/automations/${a.id}`}>{a.name}</Link><br /><span className="soft small wrap">{a.words}</span></td><td>{isOn(w, a)}</td><td><Who by={{ type: 'app_user', id: a.owner_id, name: a.$names?.owner_id ?? '' }} /></td><td className="num">{a.is_on && a.next_at ? time(a.next_at) : ''}</td></tr>)}</tbody></table>)}</Shown>
    {build && <Sentence onClose={() => open(false)} onDone={(x) => { open(false); go(`/admin/automations/${x.record.id}`); }} />}</>;
}

/** The steps as sentences. A step inside a condition or a loop stands further in. */
const Steps = ({ of: v }: { of: Version }) => <ol className="plan"><li className="soft">{v.starts}</li>{v.steps.map((s, i) => <li key={i} style={{ '--deep': s.deep } as CSSProperties}>{s.words}</li>)}</ol>;

function One({ id }: { id: string }) {
  const w = useWords(), d = useDefs(), act = useDo(), r = useAsk<Whole>('record.get', { type: 'automation', id }, ['automation', 'automation_run']), [tried, show] = useState<Tried | undefined>(), [on, pick] = useState<Ref | null>(null), [busy, work] = useState(''), [change, edit] = useState(false), [secret, once] = useState<Record<string, string> | undefined>();
  const run = async (name: string, input: object, words?: string) => { work(name); const x = await act(name, { automationId: id, ...input }, words ? { words } : {}); work(''); if (x) { r.again(); if (x.once) once(x.once); } return x; };
  const test = async () => { work('test'); try { show(await ask<Tried>('automation.test', { automationId: id, ...(on ? { record: { type: on.type, id: on.id } } : {}) })); r.again(); } catch (e) { say({ words: wordsOf(e), bad: true }); } work(''); };
  return <Shown of={r}>{({ record: a, panels }) => {
    const p = panels.automation, now = p.versions[0]!, live = p.versions.find((v) => v.isLive), fresh = !now.isLive, fine = Boolean(now.testedAt), result = tried?.version === now.version ? tried : undefined;
    return <article className="in3"><Link className="in row" to="/admin/automations"><ArrowLeft size={15} aria-hidden />{w.admin.automations}</Link>
      <header className="row wraps"><h2 className="grow wrap">{a.name}</h2>{isOn(w, a)}{live && d.may('automation.pause') && <Button icon={a.is_on ? Pause : Play} busy={busy === 'automation.pause'} onClick={() => void run('automation.pause', { isPaused: a.is_on })}>{a.is_on ? w.jobs.pause : w.jobs.goOn}</Button>}{d.may('automation.propose') && <Button icon={Pencil} onClick={() => edit(true)}>{w.common.change}</Button>}</header>
      <p className="soft">{w.auto.keptBy(a.$names?.owner_id ?? '')}{p.nextAt ? ` ${w.auto.nextAt(time(p.nextAt))}` : ''}</p>
      {p.path && <Address path={p.path} renew={d.may('automation.new_secret') ? () => void run('automation.new_secret', {}) : undefined} />}
      <section className="col gap3"><h3>{fresh ? w.auto.newOne(now.version) : w.auto.runsNow(now.version)}</h3><p className="lines">{now.words}</p><Steps of={now} />
        {(fresh || result) && d.may('automation.test') && <div className="col gap3 inset"><div className="row wraps">{now.about && d.kinds.has(now.about) && <span style={{ minWidth: 220 }} className="grow"><Picker type={now.about} aria-label={w.auto.tryOn} placeholder={w.auto.tryNewest} value={on?.id ?? null} name={on?.name} onPick={pick} /></span>}<Button icon={CirclePlay} look={fine ? undefined : 'main'} busy={busy === 'test'} onClick={() => void test()}>{w.auto.try}</Button>
          {fresh && d.may('automation.publish') && <Button icon={Zap} look={fine ? 'main' : undefined} disabled={!fine} busy={busy === 'automation.publish'} onClick={() => void run('automation.publish', { version: now.version }, w.auto.isLive)}>{w.auto.publish}</Button>}</div>
          {!result && <p className="soft small">{fine ? w.auto.wasTried(time(now.testedAt!)) : w.auto.tryHelp}</p>}{result && <Result of={result} />}</div>}</section>
      {fresh && live && <section className="col gap3"><h3>{w.auto.runsNow(live.version)}</h3><p className="lines">{live.words}</p><Steps of={live} /></section>}
      <Runs id={id} counts={p.runs} on={a.is_on} />
      {p.versions.length > 1 && <section className="col gap3"><h3>{w.auto.versions}</h3><ul className="items">{p.versions.map((v) => <li key={v.version}><span className="num">{v.version}</span><span className="grow wrap">{v.words}<br /><span className="soft small">{v.by?.name}{v.byAgent ? `, ${w.auto.byAgent}` : ''} · <When at={v.at} /></span></span>{v.isLive ? <Badge tone={a.is_on ? 'good' : 'wait'}>{w.auto.live}</Badge> : v.testedAt && v !== now && d.may('automation.publish') ? <Button look="plain" icon={RotateCcw} onClick={() => void run('automation.publish', { version: v.version }, w.auto.isLive)}>{w.auto.liveAgain}</Button> : null}</li>)}</ul></section>}
      {change && <Sentence id={id} start={a.words} onClose={() => edit(false)} onDone={() => { edit(false); show(undefined); r.again(); }} />}
      {secret && <Dialog title={w.auto.secret} onClose={() => once(undefined)}><div className="col gap4"><Once values={secret} /><p className="soft small">{w.auto.secretHelp}</p></div></Dialog>}</article>;
  }}</Shown>;
}
const Result = ({ of: t }: { of: Tried }) => { const w = useWords(); return <div role="status" className="col gap3"><p><Badge tone={t.isFine ? 'good' : 'hot'}>{t.isFine ? w.auto.fine : w.auto.notFine}</Badge> {w.auto.would(t.wouldRun)}</p><ol className="col gap3">{t.steps.map((s, i) => <li key={i}><span className="soft small">{s.step}</span><br /><span className="wrap">{s.wouldDo}</span>{s.problem && <p className="bad">{s.problem}</p>}</li>)}</ol></div>; };
function Address({ path, renew }: { path: string; renew: (() => void) | undefined }) {
  const w = useWords(), whole = `${location.origin}${path}`;
  return <div className="field"><span className="label">{w.auto.address}</span><span className="row wraps"><code className="box wrap grow">{whole}</code><Button only icon={Copy} onClick={() => void navigator.clipboard.writeText(whole).then(() => say({ words: w.common.copied }))}>{w.common.copy}</Button>{renew && <Button icon={KeyRound} onClick={renew}>{w.auto.newSecret}</Button>}</span></div>;
}

function Runs({ id, counts, on }: { id: string; counts: Record<string, number>; on: boolean }) {
  const w = useWords(), d = useDefs(), act = useDo(), [state, set] = useState<string | null>(null), [open, look] = useState<Run | undefined>(), may = d.may('automation.list_runs'), r = useAsk<{ runs: Run[]; next?: string }>(may ? 'automation.list_runs' : undefined, { automationId: id, limit: 50, ...(state ? { state } : {}) }, ['automation_run', 'automation']);
  // A run begins and waits without an event, so this list looks again by itself while somebody watches it.
  useEffect(() => { if (!may) return; const t = setInterval(() => { if (!document.hidden) r.again(); }, 10_000); return () => clearInterval(t); }, [may, id, state]);
  if (!may) return null;
  const go = async (name: string, runId: string) => { if (await act(name, { runId })) r.again(); };
  return <section className="col gap3"><div className="row wraps"><h3 className="grow">{w.auto.runs}</h3><Choose aria-label={w.setCols.is_on} style={{ width: 'auto' }} value={state} empty={w.common.all} options={(Object.keys(TONE) as State[]).map((s) => ({ value: s, words: `${w.auto.state[s]}${counts[s] ? ` (${counts[s]})` : ''}` }))} onChange={set} /></div>
    <Shown of={r} rows={3}>{(v) => (!v.runs.length ? <p className="soft">{w.auto.noRuns}</p> : <ul className="items">{v.runs.map((x) => <li key={x.runId}><Badge tone={TONE[x.state]}>{w.auto.state[x.state]}</Badge><span className="grow wrap">{x.record ? <Link className="in" to={recordTo(x.record.type, x.record.id)}>{x.record.name}</Link> : w.auto.noRecord}<br /><span className="soft small"><When at={x.startedAt} />{x.failedAt ? ` · ${x.failedAt}` : ''}{x.why ? ` · ${x.why}` : ''}{x.waitsUntil ? ` · ${w.auto.until(time(x.waitsUntil))}` : ''}</span></span>
      {on && ['failed', 'stopped'].includes(x.state) && d.may('automation.retry') && <Button look="plain" icon={RotateCcw} onClick={() => void go('automation.retry', x.runId)}>{w.auto.retry}</Button>}{['running', 'waiting'].includes(x.state) && d.may('automation.stop_run') && <Button look="plain" icon={CircleStop} onClick={() => void go('automation.stop_run', x.runId)}>{w.auto.stop}</Button>}<Button look="plain" onClick={() => look(x)}>{w.common.open}</Button></li>)}</ul>)}</Shown>
    {open && <OneRun of={open} onClose={() => look(undefined)} />}</section>;
}
const Is = ({ state }: { state: string }) => { const w = useWords(); return <Badge tone={TONE[state as State] ?? ''}>{w.auto.state[state] ?? state}</Badge>; };
interface Did { n: number; words: string; state: string; at: string; input?: unknown; output?: unknown }
function OneRun({ of: x, onClose }: { of: Run; onClose(): void }) {
  const w = useWords(), r = useAsk<{ panels: { steps: { showsValues: boolean; steps: Did[] } } }>('record.get', { type: 'automation_run', id: x.runId }, ['automation_run']);
  return <Dialog side title={x.record?.name ?? w.auto.runs} onClose={onClose}><Shown of={r}>{({ panels: { steps: p } }) => <><p className="soft small">{w.auto.versionNo(x.version)} · {time(x.startedAt)}</p>{!p.showsValues && <p className="soft small">{w.auto.hidden}</p>}<ol className="col gap4" style={{ marginTop: 12 }}>{p.steps.map((s) => <li key={s.n} className="inset"><div className="row"><span className="grow wrap">{s.n ? `${s.n}. ` : ''}{s.words}</span><Is state={x.state === 'waiting' && s.state === 'running' ? 'waiting' : s.state} /></div>
    <When at={s.at} className="soft small" />{([['input', w.auto.input], ['output', w.auto.output]] as const).map(([k, words]) => (s[k] === undefined || s[k] === null ? null : <details key={k}><summary className="soft small">{words}</summary><Answer value={s[k]} /></details>))}</li>)}</ol></>}</Shown></Dialog>;
}
