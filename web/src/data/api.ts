// The only way from the screens to the server. Every change goes through act(), under the name of an action, so a screen can do nothing that another program couldn't do.
import { ACTIONS } from './actions.gen.ts';

export interface Ref { type: string; id: string; name?: string }
export interface Change { record: Ref; field: string; from?: unknown; to?: unknown; label?: string }
export interface Problem { status: number; code: string; title: string; detail?: string; instance?: string; rule?: string; why?: string; version?: number; fields?: { field: string; why: string }[] }
/** Something that didn't work, in the words of the server. */
export class Trouble extends Error { readonly p: Problem; constructor(p: Problem) { super(p.detail ?? p.title); this.name = 'Trouble'; this.p = p; } }
export type Done = { kind: 'done'; run: string; record: Ref; version?: number; saved: Record<string, unknown>; repeated: boolean; jobId?: string; once?: Record<string, string> };
export type Outcome = Done | { kind: 'waits'; approvalId: string; from: 'person' | 'admin'; why: string; changes: Change[] } | { kind: 'preview'; changes: Change[] };

const AWAY = new Set([502, 503, 504]), pause = (ms: number) => new Promise((ok) => { setTimeout(ok, ms); });
/** Every page of the app goes to the sign-in by itself when the session is over, and comes back to the same place. */
export const signIn = (again = false): void => { location.assign(`/sign-in?${again ? 'again=1&' : ''}to=${encodeURIComponent(location.pathname + location.search)}`); };

async function post(name: string, body: string | Blob, headers: Record<string, string>, path = `/v1/${name.replace('.', '/')}`): Promise<{ status: number; body: any }> {
  let r: Response;
  try { r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body, credentials: 'same-origin' }); } catch { throw new Trouble({ status: 0, code: 'offline', title: 'offline' }); }
  const x = await r.json().catch(() => ({})) as any;
  if (r.ok) return { status: r.status, body: x };
  const p: Problem = { status: r.status, code: 'broken', title: r.statusText, ...x };
  if (p.code === 'not_signed_in') { signIn(); await new Promise(() => undefined); }
  if (r.status === 429) { const s = Number(r.headers.get('retry-after') ?? 1); if (s <= 5) { await pause(s * 1000); return post(name, body, headers, path); } }
  throw new Trouble(p);
}
/** Asks a question. It never changes anything, so it is simply asked again when the server was away for a moment. */
export async function ask<T = any>(name: string, input: object = {}): Promise<T> {
  for (let n = 0; ; n += 1) try { return (await post(name, JSON.stringify(input), {})).body as T; } catch (e) { if (n < 2 && e instanceof Trouble && (e.p.status === 0 || AWAY.has(e.p.status))) { await pause(400 * 3 ** n); continue; } throw e; }
}
/** Changes something. The same key makes sure that a call which got lost on its way back isn't done twice. */
export async function act(name: string, input: object, o: { key?: string; tryOnly?: boolean } = {}): Promise<Outcome> {
  const key = o.key ?? crypto.randomUUID(), headers = { 'idempotency-key': key, ...(o.tryOnly ? { 'try-only': 'true' } : {}) }, body = JSON.stringify(input);
  for (let n = 0; ; n += 1) try {
    const r = await post(name, body, headers);
    return r.status === 202 ? { kind: 'waits', ...r.body } : o.tryOnly ? { kind: 'preview', ...r.body } : { kind: 'done', ...r.body };
  } catch (e) { if (n < 3 && e instanceof Trouble && (e.p.status === 0 || AWAY.has(e.p.status) || e.p.code === 'still_running')) { await pause(500 * 2 ** n); continue; } throw e; }
}
export async function upload(file: File): Promise<{ uploadId: string; name: string; bytes: number }> {
  return (await post('', file, { 'content-type': 'application/octet-stream', 'file-name': encodeURIComponent(file.name), 'file-type': file.type || 'application/octet-stream' }, '/v1/files')).body;
}
export async function signOut(): Promise<void> { const r = await fetch('/sign-out', { method: 'POST', credentials: 'same-origin' }), x = await r.json().catch(() => ({})) as { to?: string }; location.assign(x.to ?? '/signed-out'); }

export const infoOf = (name: string) => ACTIONS.find((a) => a.name === name);
