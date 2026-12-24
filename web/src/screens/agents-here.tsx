// What agents do on this record: what they work on now, what they finished, and what they remember. This is what an ordinary CRM doesn't have.
import { Bot, CircleStop, Trash2, Undo2 } from 'lucide-react';
import type { Ref } from '../data/api.ts';
import { useDefs } from '../data/defs.tsx';
import { ago } from '../data/format.ts';
import { Link } from '../route.tsx';
import { Button, Face } from '../ui/base.tsx';
import { useDo } from '../ui/toast.tsx';
import { useWords } from '../words/index.tsx';

export interface Here {
  working: { runId: string; words: string; by: Ref; at: string; steps: number }[]; done: { runId: string; words: string; by: Ref; at: string; undoRunId?: string }[];
  remembers: { id: string; words: string; source: string; at: string; mayDelete: boolean }[];
}
export function AgentsHere({ here }: { here: Here | undefined }) {
  const w = useWords(), d = useDefs(), act = useDo(); if (!here) return null;
  const { working, done, remembers } = here;
  return <section aria-label={w.record.agents}><h2><span className="row"><Bot size={16} aria-hidden />{w.record.agents}</span></h2>
    {!working.length && !done.length && !remembers.length && <p className="soft">{w.record.noAgent}</p>}
    {working.length > 0 && <><h3 className="soft small">{w.record.workingNow}</h3><ul className="items">{working.map((r) => <li key={r.runId}><Face by={r.by} /><span className="grow"><Link className="in" to={`/agents/${r.runId}`}>{r.words}</Link><br /><span className="soft small">{r.by.name} · {ago(r.at)}</span></span>{d.may('agent.stop') && <Button only look="plain" icon={CircleStop} onClick={() => void act('agent.stop', { runId: r.runId })}>{w.record.stop}</Button>}</li>)}</ul></>}
    {done.length > 0 && <><h3 className="soft small">{w.record.doneHere}</h3><ul className="items">{done.map((r) => <li key={r.runId}><Face by={r.by} /><span className="grow"><Link className="in" to={`/agents/${r.runId}`}>{r.words}</Link><br /><span className="soft small">{r.by.name} · {ago(r.at)}</span></span>{r.undoRunId && <Button only look="plain" icon={Undo2} onClick={() => void act('run.undo', { runId: r.undoRunId }, { words: w.done.undone })}>{w.common.undo}</Button>}</li>)}</ul></>}
    {remembers.length > 0 && <><h3 className="soft small">{w.record.remembers}</h3><ul className="items">{remembers.map((m) => <li key={m.id}><span className="grow">{m.words}<br /><span className="soft small">{m.source} · {ago(m.at)}</span></span>{m.mayDelete && <Button only look="plain" icon={Trash2} onClick={() => void act('memory.delete', { memoryId: m.id })}>{w.common.remove}</Button>}</li>)}</ul></>}</section>;
}
