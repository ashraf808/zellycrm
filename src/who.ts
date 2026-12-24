// Who stands behind a request: a person in a browser, a program with a key, or a program that a person signed in to.
// All three end as one person. A program never gets more than this person, and a key can allow less.
import { placesOf, sessionOf, wayIn, type SessionOf } from './access/sessions.ts';
import { keyOf } from './connect/keys.ts';
import { Refused, type Actor } from './core/action.ts';
import type { Runtime } from './core/runtime.ts';
import type { SignIn } from './identity.ts';
import { Short } from './memory.ts';

export interface Caller { tenantId: string; actor: Actor; /** What the limits count: one session, one key or one program of one person. */ line: string; aMinute: number; /** A program, not a person at a screen. */ program: boolean; session?: SessionOf; token?: string }
export interface Asked { cookie?: string | undefined; bearer?: string | undefined; customer?: string | undefined; network?: string | undefined; phone?: boolean | undefined }
/** A change of rights has to count within a minute. These seconds only save the database from asking the same thing for each picture of a screen. */
const SECONDS = 5;
const none = () => new Refused('sign in first', 'not_signed_in');
/** What a program may do that a person signed in to. Without the word for changes, it only reads. */
const WRITE = 'crm.write';

export function callers(rt: Runtime, plain: <R>(sql: string, params?: unknown[]) => Promise<R[]>, identity: SignIn, reads: () => readonly string[]) {
  const known = new Short<Caller>(SECONDS);
  const find = async (a: Asked): Promise<Caller> => {
    if (a.bearer?.startsWith('crm_')) {
      const k = await keyOf(rt, a.bearer, a.network); if (!k) throw none();
      return { tenantId: k.tenantId, actor: k.actor, line: `key ${k.clientId}`, aMinute: k.callsAMinute, program: true };
    }
    if (a.bearer) {
      const t = await identity.token(a.bearer); if (!t) throw none();
      const all = await placesOf(plain, t.shown), want = a.customer ?? t.customer, at = want ? all.filter((p) => p.tenantId === want) : all;
      if (at.length > 1) throw new Refused('you work for several customers. Name one of them in the header Customer', 'input_wrong', { fields: [{ field: 'Customer', why: 'is missing' }] });
      const p = at[0]; if (!p) throw none();
      const no = await rt.for(p.tenantId, (tx) => wayIn(tx, p.userId, t.shown, a.network)); if (no) throw new Refused(no.no, 'not_allowed', { rule: no.rule });
      return { tenantId: p.tenantId, actor: { kind: 'person', id: p.userId, userId: p.userId, via: 'api', ...(t.scopes.includes(WRITE) ? {} : { may: reads() }) }, line: `token ${t.client} ${p.userId}`, aMinute: 600, program: true };
    }
    const s = a.cookie ? await sessionOf(rt, a.cookie, a.network) : undefined; if (!s) throw none();
    return { tenantId: s.tenantId, actor: { kind: 'person', id: s.userId, userId: s.userId, via: a.phone ? 'phone' : 'web' }, line: `session ${s.sessionId}`, aMinute: 1200, program: false, session: s, token: a.cookie! };
  };
  return {
    async who(a: Asked): Promise<Caller> { const key = [a.bearer ?? '', a.bearer ? '' : a.cookie ?? '', a.customer ?? '', a.network ?? '', a.phone ? 'p' : ''].join('\n'); return known.get(key) ?? known.set(key, await find(a)); },
    /** Somebody signed out, or showed again who they are. This process forgets what it knew at once, and every other one within seconds. */
    forget(sessionId: string): void { known.dropWhere((c) => c.session?.sessionId === sessionId); },
    forgetPerson(tenantId: string, userId?: string): void { known.dropWhere((c) => c.tenantId === tenantId && (userId === undefined || c.actor.userId === userId)); },
  };
}
export type Callers = ReturnType<typeof callers>;
