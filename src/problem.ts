// How every answer of the API looks, good or bad. docs/technical-plan/03-interfaces.md. Errors follow RFC 9457.
import { NotSaved, Refused, type Outcome } from './core/action.ts';
import { errors, type ErrorCode } from './core/plan.ts';

export interface Problem { type: string; title: string; status: number; code: ErrorCode; detail?: string; instance: string; fields?: { field: string; why: string }[]; rule?: string; why?: string; version?: number }
/** What went wrong, in the words of plan/errors.json. An error that nobody expected shows nothing of its inside, only the number that finds it in the log. */
export function problem(e: unknown, instance: string): { body: Problem; retryAfter?: number; ours: boolean } {
  const ok = e instanceof Refused || e instanceof NotSaved, code: ErrorCode = ok ? e.code : 'broken', known = errors[code], d = e instanceof Refused ? e.details : {};
  const retryAfter = d.retryAfter ?? (code === 'read_only' ? 30 : code === 'still_running' ? 2 : undefined);
  return {
    body: { type: `https://example.com/errors/${code}`, title: known.title, status: known.status, code, ...(e instanceof Refused ? { detail: e.message } : {}), instance, ...(d.fields ? { fields: d.fields } : {}), ...(d.rule ? { rule: d.rule } : {}), ...(d.why ? { why: d.why } : {}), ...(d.version === undefined ? {} : { version: d.version }) },
    ...(retryAfter === undefined ? {} : { retryAfter }), ours: known.status >= 500,
  };
}
/** The answer to a change. 202 means that a person has to say yes first. */
export function answerOf(r: Outcome<any>): { status: number; body: object } {
  switch (r.status) {
    case 'preview': case 'suggestion': return { status: 200, body: { changes: r.changes } };
    case 'needs a yes': return { status: 202, body: { approvalId: r.approvalId, from: r.from, why: r.why, changes: r.changes } };
    case 'done': return { status: 200, body: { run: r.runId, record: { type: r.record.type, id: r.record.id, ...(r.record.name ? { name: r.record.name } : {}) }, ...(r.version === undefined ? {} : { version: r.version }), ...(r.jobId ? { jobId: r.jobId } : {}), saved: r.result, repeated: r.repeated } };
  }
}
