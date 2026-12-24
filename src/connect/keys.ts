// Keys for other programs. A key acts for one person, does only what it was made for, and ends by itself after a year at the latest.
import { randomBytes } from 'node:crypto';
import { broken, notFound, Refused, wrong, type Actor, type Ref, type Tx } from '../core/action.ts';
import { fingerprint, fits } from '../access/sessions.ts';
import { action } from '../core/define.ts';
import { changes, reads } from '../core/plan.ts';
import type { Runtime } from '../core/runtime.ts';
import { NOW } from '../core/tables.ts';
import { pack, unpack } from '../core/token.ts';

const START = 'crm_', YEAR = 366 * 86_400_000;
const groups = new Set([...Object.keys(changes), ...Object.keys(reads)].map((n) => n.split('.')[0]!));
const read = async (tx: Tx, ref: Ref) => (await tx.query<Record<string, unknown>>('select c.id, c.name, c.acts_as_id, u.name as acts_as, c.may, c.calls_a_minute, c.last_used_at, c.ends_at, c.ended_at from app.api_client c join app.app_user u on u.id = c.acts_as_id where c.id = $1', [ref.id])).rows[0] ?? { id: ref.id, deleted: true };

export const createClient = action('api_client.create', {
  description: 'Gives another program a key. The program acts for one person, and can do only the named actions, such as deal.update or deal.*, and never more than this person. The key is shown once, in this answer. It ends on the day that you name, after a year at the latest.',
  touches: () => [],
  async run(w, i) {
    if (w.actor.kind !== 'person') throw new Refused('a new key is shown to a person only, so a person has to do this', 'not_allowed', { rule: 'keys' });
    const u = await w.look('app_user', i.actsAsId);
    if (!u) throw notFound('colleague');
    if (u.status !== 'active') throw wrong('actsAsId', 'this person was switched off');
    const may = [...new Set(i.may.map((x) => x.trim()))], unknown = may.filter((x) => !(x in changes) && !(x in reads) && !(x.endsWith('.*') && groups.has(x.slice(0, -2))));
    if (!may.length) throw wrong('may', 'name at least one action');
    if (unknown.length) throw wrong('may', `there is no ${unknown.slice(0, 3).join(', ')}`);
    const end = new Date(i.endsAt).getTime(), now = (await w.now()).getTime();
    if (end <= now || end > now + YEAR) throw wrong('endsAt', 'name a day within the next year');
    const secret = randomBytes(32).toString('base64url'), tenant = (await w.row<{ id: string }>('select app.tenant() as id'))!.id;
    const id = await w.add('api_client', { name: i.name.trim(), acts_as_id: i.actsAsId, may, key_hash: fingerprint(secret), ends_at: i.endsAt, made_by: w.by! });
    w.once = { key: pack([tenant, id], secret, START) };
    return { type: 'api_client', id };
  },
  read, differences: (i, saved) => (saved.deleted || saved.acts_as_id === i.actsAsId ? [] : ['acts as']),
});
export const endClient = action('api_client.end', {
  description: 'Takes the key of another program back. The next call with it is refused. A key that ended can\'t come back, so make a new one instead.',
  touches: () => [],
  async run(w, i) {
    const c = await w.take('api_client', i.clientId);
    if (c.ended_at) throw broken('this key ended already');
    await w.set('api_client', i.clientId, { ended_at: NOW });
    return { type: 'api_client', id: i.clientId };
  },
  read, differences: (_i, saved) => (saved.ended_at ? [] : ['ended']),
});

export interface KeyOf { tenantId: string; clientId: string; actor: Actor; callsAMinute: number }
/** Who stands behind a key, or nothing. The permission service still asks about the person at every call. */
export async function keyOf(rt: Runtime, key: string, network?: string): Promise<KeyOf | undefined> {
  const t = unpack(key, 2, START);
  if (!t) return undefined;
  const [tenantId, clientId] = t.ids as [string, string];
  return rt.for(tenantId, async (tx) => {
    const c = (await tx.query<{ acts_as_id: string; may: string[]; key_hash: string; calls_a_minute: number; open: boolean; quiet: boolean; here: boolean }>(`select c.acts_as_id, c.may, c.key_hash, c.calls_a_minute, c.ended_at is null and c.ends_at > now() as open, coalesce(c.last_used_at < now() - interval '1 minute', true) as quiet,
      coalesce((select cardinality(r.networks) = 0 or coalesce($2::inet <<= any (r.networks), false) from app.sign_in_rule r), true) as here from app.api_client c where c.id = $1`, [clientId, network ?? null])).rows[0];
    if (!c?.open || !c.here || !fits(t.secret, c.key_hash)) return undefined;
    if (c.quiet) await tx.query('update app.api_client set last_used_at = now() where id = $1', [clientId]);
    return { tenantId, clientId, callsAMinute: c.calls_a_minute, actor: { kind: 'person', id: c.acts_as_id, userId: c.acts_as_id, via: 'api', may: c.may } };
  });
}
