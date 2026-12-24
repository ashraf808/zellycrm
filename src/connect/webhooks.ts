// Webhooks tell another program that something happened: signed, in order, and again until it got through. They follow Standard Webhooks.
// docs/technical-plan/03-interfaces.md: ten seconds for an answer, three days of trying, and then the address is switched off and an admin hears about it.
import { createHmac, randomBytes } from 'node:crypto';
import { broken, wrong, type Ref, type Tx } from '../core/action.ts';
import { action } from '../core/define.ts';
import { GIVE_UP_AFTER_DAYS, waitAfter, wants } from '../core/events.ts';
import { byItself } from '../core/itself.ts';
import { queue, startJob } from '../core/jobs.ts';
import { changes } from '../core/plan.ts';
import type { Event, Job, Part, Runtime } from '../core/runtime.ts';

interface Secret { secret: string; /** Until then an old one still counts. */ until?: string }
const nameOf = (id: string) => `webhook/${id}`, tenantOf = async (tx: Tx) => (await tx.query<{ id: string }>('select app.tenant() as id')).rows[0]!.id;
const read = async (tx: Tx, ref: Ref) => (await tx.query<Record<string, unknown>>('select id, address, topics, is_on, failing_since from app.webhook where id = $1', [ref.id])).rows[0] ?? { id: ref.id, deleted: true };
const EVENTS = [...new Set(Object.values(changes).map((c) => (c as { event: string }).event))];

export const saveWebhook = action('webhook.save', {
  description: 'Tells another address about events, such as deal.stage_changed, deal.* or * for all of them. The message names the record and holds none of its values. The secret for checking the signature is shown once, in this answer. Saving an address again makes a new secret, and the old one still counts for 24 hours. An admin has to allow the host first with place.allow.',
  touches: () => [], goesTo: (i) => i.address,
  async run(w, i) {
    const topics = [...new Set(i.topics.map((t) => t.trim()).filter(Boolean))], unknown = topics.filter((t) => !EVENTS.some((e) => wants([t], e)));
    if (!topics.length) throw wrong('topics', 'name at least one event, such as deal.*');
    if (unknown.length) throw wrong('topics', `there is no event ${unknown.slice(0, 3).join(', ')}`);
    if (!i.address.startsWith('https://')) throw wrong('address', 'has to begin with https://');
    if (!i.webhookId && (await w.row<{ n: number }>('select count(*)::int as n from app.webhook'))!.n >= 50) throw broken('50 addresses are the most');
    if (i.webhookId) { await w.take('webhook', i.webhookId); await w.set('webhook', i.webhookId, { address: i.address, topics, is_on: true, failing_since: null }); }
    const id = i.webhookId ?? await w.add('webhook', { address: i.address, topics, secret_name: 'later', made_by: w.by });
    if (!i.webhookId) await w.set('webhook', id, { secret_name: nameOf(id) }, { quiet: true });
    if (!w.trying) {
      const vault = w.around.ports?.vault;
      if (!vault) throw broken('there is no vault here for the secret');
      const tenant = await tenantOf(w.tx), old = JSON.parse((await vault.get(tenant, nameOf(id), w.tx)) ?? '[]') as Secret[], secret = `whsec_${randomBytes(24).toString('base64')}`;
      await vault.put(tenant, nameOf(id), JSON.stringify([{ secret }, ...old.filter((s) => !s.until).map((s) => ({ ...s, until: new Date(Date.now() + 86_400_000).toISOString() }))]), w.tx);
      if (w.actor.kind === 'person') w.once = { secret };
      if (i.webhookId) await wake(w.tx, id);
    }
    return { type: 'webhook', id };
  },
  read, differences: (i, saved) => (saved.deleted || saved.address === i.address ? [] : ['address']),
});
export const sendAgain = action('webhook.send_again', {
  description: 'Sends the events since a moment again to one address, in order, for example after the program behind it was down. The other side knows each event by its number, so nothing happens twice there. Events are kept for 30 days.',
  touches: () => [],
  async run(w, i) {
    await w.take('webhook', i.webhookId);
    if (new Date(i.from) > await w.now()) throw wrong('from', 'lies in the future');
    await w.set('webhook', i.webhookId, { is_on: true, failing_since: null }, { quiet: true });
    await startJob(w, 'webhook.again', { webhookId: i.webhookId, from: i.from }, { record: { type: 'webhook', id: i.webhookId } });
    return { type: 'webhook', id: i.webhookId };
  },
  read, differences: false,
});

/** One job for each address sends one message after the other. The lock makes sure that a job which is just ending either sees the new message, or is over before we look. */
const line = async (tx: Tx, webhookId: string): Promise<void> => {
  if (!(await tx.query(`select 1 from app.job where kind = 'webhook.send' and record_id = $1 and state in ('waiting', 'running') for update`, [webhookId])).rows.length) await queue(tx, 'webhook.send', { webhookId }, { record: { type: 'webhook', id: webhookId } });
};
/** Somebody repaired the address, so what waits goes out now and not after the long pause. */
const wake = (tx: Tx, webhookId: string) => tx.query(`update app.job set next_at = now() where kind = 'webhook.send' and record_id = $1 and state in ('waiting', 'running')`, [webhookId]);
/** Puts an event into the line of every address that asked for it. */
export async function tellOthers(tx: Tx, e: Event): Promise<void> {
  const to = (await tx.query<{ id: string }>(`insert into app.webhook_delivery (tenant_id, webhook_id, event_id) select app.tenant(), w.id, $1 from app.webhook w where w.is_on and exists (select 1 from unnest(w.topics) t where t = '*' or t = $2 or (right(t, 2) = '.*' and starts_with($2, left(t, -1)))) on conflict do nothing returning webhook_id as id`, [e.id, e.topic])).rows;
  for (const x of to) await line(tx, x.id);
}
export const signature = (secret: string, id: string, at: number, body: string): string => `v1,${createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${at}.${body}`).digest('base64')}`;

/** Sends what waits for one address, one message after the other. The first one that fails holds up the rest, so the order stays. */
export async function sendWaiting(job: Job, rt: Runtime, tenantId: string): Promise<Part> {
  const { webhookId } = job.input as { webhookId: string };
  const { hook, list } = await rt.for(tenantId, async (tx) => ({
    hook: (await tx.query<{ address: string; is_on: boolean; failing_since: string | null }>('select address, is_on, failing_since from app.webhook where id = $1', [webhookId])).rows[0],
    list: (await tx.query<{ id: string; topic: string; payload: any; at: string; tries: number }>(`select o.id, o.topic, o.payload, to_char(o.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at, d.tries from app.webhook_delivery d join app.outbox o on o.id = d.event_id where d.webhook_id = $1 and d.status = 'waiting' order by o.id limit 20`, [webhookId])).rows,
  }));
  if (!hook?.is_on) return { finished: true };
  if (!list.length) return { finished: async (tx) => !(await tx.query(`select 1 from app.webhook_delivery where webhook_id = $1 and status = 'waiting' limit 1`, [webhookId])).rows.length };
  const secrets = (JSON.parse((await rt.ports.vault?.get(tenantId, nameOf(webhookId))) ?? '[]') as Secret[]).filter((s) => !s.until || new Date(s.until) > new Date());
  let did = 0;
  for (const m of list) {
    const body = JSON.stringify({ id: m.id, topic: m.topic, at: m.at, tenant: tenantId, ...(m.payload.record ? { record: m.payload.record } : {}), run: m.payload.run, by: m.payload.by }), at = Math.floor(Date.now() / 1000);
    let code = 0, why = '';
    try {
      if (!secrets.length) throw new Error('its secret is missing. Save the address again');
      code = (await rt.ports.outward!.ask(hook.address, { method: 'POST', seconds: 10, most: 100_000, body, headers: { 'content-type': 'application/json', 'user-agent': 'crm-webhooks', 'webhook-id': m.id, 'webhook-timestamp': String(at), 'webhook-signature': secrets.map((s) => signature(s.secret, m.id, at, body)).join(' ') } })).status;
      if (code < 200 || code > 299) why = `it answered ${code}`;
    } catch (e) { why = e instanceof Error ? e.message : String(e); }
    if (!why) { await rt.for(tenantId, async (tx) => { await tx.query(`update app.webhook_delivery set status = 'done', done_at = now(), answer_code = $3, tries = tries + 1 where webhook_id = $1 and event_id = $2`, [webhookId, m.id, code]); await tx.query('update app.webhook set failing_since = null where id = $1 and failing_since is not null', [webhookId]); }); did += 1; continue; }
    const wait = waitAfter(m.tries + 1), over = code === 410 || (hook.failing_since !== null && Date.now() - new Date(hook.failing_since).getTime() > GIVE_UP_AFTER_DAYS * 86_400_000);
    await rt.for(tenantId, async (tx) => {
      await tx.query(`update app.webhook_delivery set tries = tries + 1, answer_code = $3, next_try_at = now() + make_interval(secs => $4) where webhook_id = $1 and event_id = $2`, [webhookId, m.id, code || null, wait]);
      await tx.query('update app.webhook set failing_since = coalesce(failing_since, now()) where id = $1', [webhookId]);
      if (over) { await tx.query(`update app.webhook_delivery set status = 'gave up' where webhook_id = $1 and status = 'waiting'`, [webhookId]); await byItself(tx, rt, job.id, async (w) => { await w.set('webhook', webhookId, { is_on: false }); w.tell({ type: 'webhook', id: webhookId }, 'webhook.switched_off'); }); }
    });
    return over ? { finished: true, did, problems: [{ why: `switched off: ${why}` }] } : { did, wait, ...(m.tries ? {} : { problems: [{ why }] }) };
  }
  return { did };
}
/** Puts old events back into the line of one address. */
export async function lineUpAgain(tx: Tx, job: Job): Promise<Part> {
  const { webhookId, from } = job.input as { webhookId: string; from: string };
  const n = (await tx.query(`insert into app.webhook_delivery as d (tenant_id, webhook_id, event_id) select app.tenant(), w.id, o.id from app.webhook w join app.outbox o on o.created_at >= $2 where w.id = $1 and exists (select 1 from unnest(w.topics) t where t = '*' or t = o.topic or (right(t, 2) = '.*' and starts_with(o.topic, left(t, -1))))
    on conflict (tenant_id, webhook_id, event_id) do update set status = 'waiting', tries = 0, next_try_at = now(), done_at = null returning 1`, [webhookId, from])).rows.length;
  if (n) { await line(tx, webhookId); await wake(tx, webhookId); }
  return { finished: true, did: n };
}
