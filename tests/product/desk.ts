// A service desk for tests: people, a shared mailbox, a chat, WhatsApp and a phone line, all of them feeding one queue.
import { randomUUID } from 'node:crypto';
import { system } from '../../src/core/action.ts';
import type { Rows } from '../../src/core/tables.ts';
import { signedIn } from '../../src/messages/module.ts';
import { postOffice, telephone } from './stand-ins.ts';
import { customer, type Customer, type World } from './world.ts';

export type Kase = Rows['support_case'];
export type Clock = Rows['case_clock'];
let n = 0;
export class Desk {
  readonly c: Customer; readonly w: World; readonly post: ReturnType<typeof postOffice>;
  readonly address: string; box = ''; queue = ''; readonly lines: Record<string, string> = {};
  constructor(c: Customer, w: World, post: ReturnType<typeof postOffice>, address: string) { this.c = c; this.w = w; this.post = post; this.address = address; }
  /** An email of a customer. Gives back the case that it stands on now. */
  async mail(from: string, m: { subject?: string; words?: string; sentAt?: string | Date; answers?: string; name?: string; isAutomatic?: boolean; to?: string } = {}): Promise<string | undefined> {
    const id = randomUUID(), r = await this.c.act('mail.take', { mailboxId: this.box, outsideId: `out-${id}`, headerId: `<${id}@there.example>`, from, to: [m.to ?? this.address], subject: m.subject ?? 'A question', words: m.words ?? 'How does this work?', sentAt: (m.sentAt ? new Date(m.sentAt) : new Date()).toISOString(), ...(m.answers ? { inReplyTo: m.answers } : {}), ...(m.name ? { fromName: m.name } : {}), ...(m.isAutomatic ? { isAutomatic: true } : {}) }, system(this.box, 'connection'));
    await this.c.settle(); return this.of(r.record.id);
  }
  /** The case of an entry of the timeline. */
  async of(activityId: string): Promise<string | undefined> { return (await this.c.sql<{ id: string }>(`select record_id as id from app.activity_link where activity_id = $1 and record_type = 'support_case' order by record_id desc limit 1`, [activityId]))[0]?.id; }
  async chat(from: string, text: string, line = 'web chat'): Promise<string> { const r = await this.c.act('chat.take', { channelId: this.lines[line]!, outsideId: `w-${randomUUID()}`, from, text, at: new Date().toISOString() }, system(this.lines[line]!, 'connection')); await this.c.settle(); return r.record.id; }
  async call(from: string, m: { status?: 'began' | 'ended' | 'missed'; minutes?: number; id?: string } = {}): Promise<string> { const r = await this.c.act('call.take', { outsideId: m.id ?? `c-${randomUUID()}`, from, to: '+4930333', status: m.status ?? 'missed', ...(m.minutes ? { minutes: m.minutes } : {}), at: new Date().toISOString() }, system(this.lines.phone!, 'connection')); await this.c.settle(); return r.record.id; }
  async cases(): Promise<Kase[]> { return this.c.sql<Kase>('select * from app.support_case order by number'); }
  async kase(id: string): Promise<Kase> { return (await this.c.sql<Kase>('select * from app.support_case where id = $1', [id]))[0]!; }
  async clock(id: string, kind: 'first answer' | 'solved' = 'first answer'): Promise<Clock | undefined> { return (await this.c.sql<Clock>('select * from app.case_clock where case_id = $1 and kind = $2', [id, kind]))[0]; }
  /** The number of our last email to somebody, so that they can answer it. */
  async lastLetter(): Promise<string> { return (await this.c.sql<{ h: string }>(`select m.header_id as h from app.mail_message m join app.activity a on a.id = m.activity_id where m.direction = 'out' and a.done_at is not null order by a.id desc limit 1`))[0]!.h; }
  /** One line of the promises: the minutes for one priority. */
  async promise(kind: 'first answer' | 'solved', priority: string, minutes: number, more: object = {}): Promise<string> {
    const t = (await this.c.sql<{ id: string; h: string; name: string }>(`select id, work_hours_id as h, name from app.service_target where name = 'Standard' and kind = $1 and priority = $2`, [kind, priority]))[0]!;
    return this.c.make('service_target.save', { targetId: t.id, name: t.name, kind, priority, minutes, workHoursId: t.h, ...more });
  }
  async hours(timeZone: string, week: Record<string, [string, string][]>, holidays: { day: string; name: string }[] = []): Promise<string> { return this.c.make('work_hours.save', { workHoursId: (await this.c.sql<{ id: string }>('select id from app.work_hours order by id limit 1'))[0]!.id, name: 'Office hours', timeZone, week, holidays }); }
}
export const WORKDAYS: Record<string, [string, string][]> = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, [['09:00', '18:00'] as [string, string]]]));
export const ALWAYS: Record<string, [string, string][]> = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '24:00'] as [string, string]]]));
/** Ports for the world of a desk. */
export function outside() { const post = postOffice(), tel = telephone(); return { post, tel, ports: { mailboxes: post.mailboxes, texts: tel.texts, phone: tel.phone } }; }
/** noor leads, ben and kim answer. */
export async function desk(w: World, post: ReturnType<typeof postOffice>, more: { members?: string[] } = {}): Promise<Desk> {
  n += 1; const c = await customer(w, { noor: 'Service manager', ben: { role: 'Service', manager: 'noor' }, kim: { role: 'Service', manager: 'noor' } }), d = new Desk(c, w, post, `help${n}@ours.example`);
  const team = await c.make('team.save', { name: 'Service', memberIds: [c.people.noor!, c.people.ben!, c.people.kim!] });
  d.box = await c.make('mailbox.connect', { kind: 'gmail', address: d.address, teamId: team }); await signedIn(w.rt, c.id, d.box); await c.settle();
  for (const [channel, address] of [['web chat', null], ['whatsapp', '+4930111'], ['sms', '+4930222'], ['phone', '+4930333']] as const) d.lines[channel] = (await c.sql<{ id: string }>(`insert into app.channel_account (tenant_id, channel, name, address, provider, is_on) values (app.tenant(), $1, $1, $2, 'stand-in', true) returning id`, [channel, address]))[0]!.id;
  d.queue = (await c.sql<{ id: string }>('select id from app.queue'))[0]!.id;
  await c.act('queue.save', { queueId: d.queue, name: 'Support', memberIds: (more.members ?? ['ben', 'kim']).map((p) => c.people[p]!), fromMailboxes: [d.box], fromChannels: Object.values(d.lines) });
  // The tests write emails of last week, so the connection has been there for a while.
  await c.sql(`update app.queue_source set since = now() - interval '400 days'`); await c.settle();
  return d;
}
