// Who is signed in. The identity server checks the person, and this file keeps the session of one device.
// The browser holds two numbers and a secret. The table holds only the fingerprint of the secret, so nobody can sign in with a copy of the table.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { audit, Refused, type Actor, type Tx } from '../core/action.ts';
import type { Runtime } from '../core/runtime.ts';
import { pack, unpack } from '../core/token.ts';

export interface SessionOf { tenantId: string; userId: string; sessionId: string; hasPasskey: boolean; /** Seconds since this person last showed who they are. */ proof: number; needsPasskey: boolean; endsAt: string; via: 'web' | 'phone' | 'portal' }
export interface Device { device: string; network?: string | undefined; via?: 'web' | 'phone' }
/** What the identity server said about a person. provider: the sign-in system of their company, when they came through one. */
export interface Shown { email: string; hasPasskey: boolean; provider?: { tenantId: string; providerId: string } | undefined }

export const fingerprint = (secret: string): string => createHash('sha256').update(secret).digest('hex');
export const fits = (secret: string, hash: string | null): boolean => { if (!hash) return false; const a = Buffer.from(fingerprint(secret)), b = Buffer.from(hash); return a.length === b.length && timingSafeEqual(a, b); };
const person = (userId: string, via: NonNullable<Actor['via']>): Actor => ({ kind: 'person', id: userId, userId, via });

/** Where this address may sign in. Only the system of a company may speak for the addresses of its own domains. */
export async function placesOf(plain: <R>(sql: string, params?: unknown[]) => Promise<R[]>, shown: Shown): Promise<{ tenantId: string; userId: string }[]> {
  const all = (await plain<{ tenant_id: string; user_id: string }>('select tenant_id, user_id from ops.where_is($1)', [shown.email.trim().toLowerCase()])).map((r) => ({ tenantId: r.tenant_id, userId: r.user_id }));
  if (!shown.provider) return all;
  const owner = (await plain<{ tenant_id: string; provider_id: string }>('select tenant_id, provider_id from ops.provider_of($1)', [shown.email.split('@')[1] ?? '']))[0];
  return owner?.tenant_id === shown.provider.tenantId && owner.provider_id === shown.provider.providerId ? all.filter((p) => p.tenantId === shown.provider!.tenantId) : [];
}

/** Opens a session, or says why not. Both stand in the log. */
export async function startSession(rt: Runtime, who: { tenantId: string; userId: string }, shown: Shown, d: Device): Promise<{ token: string; endsAt: string; sessionId: string }> {
  const secret = randomBytes(32).toString('base64url'), via = d.via ?? 'web';
  const r = await rt.for(who.tenantId, async (tx): Promise<{ id: string; endsAt: string } | { no: string; rule: string }> => {
    const no = await wayIn(tx, who.userId, shown, d.network);
    if (no) return no;
    const rule = await ruleOf(tx, d.network), s = (await tx.query<{ id: string; ends_at: string }>(`insert into app.user_session (tenant_id, user_id, device, network, ends_at, secret_hash, via, has_passkey, provider_id) values (app.tenant(), $1, $2, $3::inet, now() + make_interval(mins => $4), $5, $6, $7, $8) returning id, ends_at`,
      [who.userId, d.device.slice(0, 200), d.network ?? null, rule.session_minutes, fingerprint(secret), via, shown.hasPasskey, shown.provider?.providerId ?? null])).rows[0]!;
    await audit(tx, person(who.userId, via), 'session.start', 'done', { type: 'user_session', id: s.id }, undefined, { passkey: shown.hasPasskey, ...(shown.provider ? { provider: shown.provider.providerId } : {}) });
    return { id: s.id, endsAt: s.ends_at };
  });
  if ('no' in r) {
    await rt.for(who.tenantId, (tx) => audit(tx, person(who.userId, via), 'session.start', 'refused', undefined, undefined, { why: r.no, rule: r.rule }));
    throw new Refused(r.no, 'not_allowed', { rule: r.rule });
  }
  return { token: pack([who.tenantId, r.id], secret), endsAt: r.endsAt, sessionId: r.id };
}
/** Which rule of the company keeps this person out, or nothing. A session and a token of another program ask the same. */
export async function wayIn(tx: Tx, userId: string, shown: Shown, network: string | undefined): Promise<{ no: string; rule: string } | undefined> {
  const u = (await tx.query<{ status: string }>('select status from app.app_user where id = $1', [userId])).rows[0];
  if (u?.status !== 'active') return { no: 'this person was switched off', rule: 'switched off' };
  const rule = await ruleOf(tx, network);
  if (!rule.here) return { no: 'this company allows sign-in only from its own networks', rule: 'networks' };
  if (rule.needs_passkey && !shown.hasPasskey) return { no: 'this company allows sign-in only with a passkey', rule: 'passkey' };
  const only = (await tx.query<{ id: string }>('select id from app.sign_in_provider where is_on and is_the_only_way and $1 = any (domains)', [shown.email.split('@')[1]?.toLowerCase() ?? ''])).rows;
  if (only.length && !only.some((p) => p.id === shown.provider?.providerId)) return { no: 'this company allows sign-in only through its own system', rule: 'provider' };
  return undefined;
}
async function ruleOf(tx: Tx, network: string | undefined) {
  return (await tx.query<{ session_minutes: number; idle_minutes: number; needs_passkey: boolean; here: boolean }>(`select coalesce(r.session_minutes, 720) as session_minutes, coalesce(r.idle_minutes, 60) as idle_minutes, coalesce(r.needs_passkey, false) as needs_passkey,
    coalesce(cardinality(r.networks), 0) = 0 or coalesce($1::inet <<= any (r.networks), false) as here from (select 1) x left join app.sign_in_rule r on true`, [network ?? null])).rows[0]!;
}

/** The session behind a cookie, or nothing. A session that was quiet for too long, or that comes from a wrong network, is over. */
export async function sessionOf(rt: Runtime, token: string, network?: string): Promise<SessionOf | undefined> {
  const t = unpack(token, 2);
  if (!t) return undefined;
  const [tenantId, sessionId] = t.ids as [string, string];
  return rt.for(tenantId, async (tx) => {
    const s = (await tx.query<{ user_id: string; secret_hash: string | null; has_passkey: boolean; ends_at: string; via: SessionOf['via']; proof: number; quiet: number; open: boolean }>(
      `select s.user_id, s.secret_hash, s.has_passkey, s.ends_at, s.via, extract(epoch from now() - s.proved_at)::float8 as proof, extract(epoch from now() - s.last_seen_at)::float8 as quiet, s.ended_at is null and s.ends_at > now() and u.status = 'active' as open from app.user_session s join app.app_user u on u.id = s.user_id where s.id = $1`, [sessionId])).rows[0];
    if (!s?.open || !fits(t.secret, s.secret_hash)) return undefined;
    const rule = await ruleOf(tx, network);
    if (!rule.here || s.quiet > rule.idle_minutes * 60) { await tx.query('update app.user_session set ended_at = now() where id = $1 and ended_at is null', [sessionId]); return undefined; }
    if (s.quiet > 60) await tx.query('update app.user_session set last_seen_at = now() where id = $1', [sessionId]);
    return { tenantId, userId: s.user_id, sessionId, hasPasskey: s.has_passkey, proof: s.proof, needsPasskey: rule.needs_passkey, endsAt: s.ends_at, via: s.via };
  });
}
/** The same person showed again who they are, for an action with a high risk. */
export const proveAgain = (rt: Runtime, s: SessionOf, shown: Shown): Promise<unknown> => rt.for(s.tenantId, async (tx) => {
  const u = (await tx.query<{ email: string }>('select email from app.app_user where id = $1', [s.userId])).rows[0];
  if (u?.email !== shown.email.trim().toLowerCase()) throw new Refused('somebody else is signed in here', 'not_allowed', { rule: 'other person' });
  await tx.query('update app.user_session set proved_at = now(), has_passkey = $2 where id = $1', [s.sessionId, shown.hasPasskey]);
  await audit(tx, person(s.userId, s.via === 'portal' ? 'public' : s.via), 'session.prove', 'done', { type: 'user_session', id: s.sessionId }, undefined, { passkey: shown.hasPasskey });
});
