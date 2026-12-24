// Who may be contacted, by which way and for what. SPEC.md 6.4 and 6.8. Every message asks this twice: when somebody wants to send it, and again seconds before it goes.
import { createHmac } from 'node:crypto';
import { wrong, type Tx } from '../core/action.ts';
import { phoneNumber } from '../objects/fields.ts';

export const CHANNELS = ['email', 'sms', 'whatsapp', 'chat', 'call'] as const, PURPOSES = ['service', 'contract', 'sales', 'news'] as const;
export type Channel = (typeof CHANNELS)[number]; export type Purpose = (typeof PURPOSES)[number];
const oneOf = <T extends string>(list: readonly T[], field: string, v: string): T => { const x = v.trim().toLowerCase(); if (!list.includes(x as T)) throw wrong(field, `is one of ${list.join(', ')}`); return x as T; };
export const channelOf = (v: string): Channel => oneOf(CHANNELS, 'channel', v);
export const purposeOf = (v: string): Purpose => oneOf(PURPOSES, 'purpose', v);

export const TOPICS = ['email', 'call', 'sms', 'recording', 'ai notice', 'ai voice'] as const;
export type Topic = (typeof TOPICS)[number];
export type Needs = 'yes first' | 'no after' | 'both sides agree' | 'one side agrees' | 'notice' | 'forbidden';
/** What counts where nobody has looked at the law yet, or where the country isn't known. */
export const STRICTEST: Readonly<Record<Topic, Needs>> = { email: 'yes first', sms: 'yes first', call: 'yes first', recording: 'both sides agree', 'ai notice': 'notice', 'ai voice': 'forbidden' };
export interface CountryRule { needs: Needs; note: string; source?: string; checkedOn?: string; clearedOn?: string }
export async function countryRule(tx: Tx, country: string | null, topic: Topic): Promise<CountryRule> {
  const r = country ? (await tx.query<{ needs: Needs; note: string | null; source: string; checked: string; cleared: string | null }>('select needs, note, source, checked_on::text as checked, cleared_on::text as cleared from ref.country_rule where country = $1 and topic = $2', [country, topic])).rows[0] : undefined;
  if (!r) return { needs: STRICTEST[topic], note: country ? 'Nobody has checked this country yet, so the strictest rule applies.' : 'The country is not known, so the strictest rule applies.' };
  // An AI voice stays off until a lawyer has cleared the country, whatever a source says.
  if (topic === 'ai voice' && !r.cleared) return { needs: 'forbidden', note: `No lawyer has cleared this country yet. ${r.note ?? ''}`.trim(), source: r.source, checkedOn: r.checked };
  return { needs: r.needs, note: r.note ?? '', source: r.source, checkedOn: r.checked, ...(r.cleared ? { clearedOn: r.cleared } : {}) };
}

const byPhone = (address: string) => address.replace(/[^\d+]/g, '');
export const addressForm = (channel: Channel, address: string): string => (channel === 'email' ? address.trim().toLowerCase() : byPhone(address) || address.trim().toLowerCase());
/** An address that must not be written to is kept as a fingerprint, so the no stays even after the person was deleted. */
export async function fingerprint(tx: Tx, channel: Channel, address: string): Promise<string> {
  const tenant = (await tx.query<{ t: string }>('select app.tenant()::text as t')).rows[0]!.t;
  return createHmac('sha256', tenant).update(`${channel === 'whatsapp' || channel === 'call' ? 'sms' : channel} ${addressForm(channel, address)}`).digest('hex');
}

export interface Person { type: 'contact' | 'lead'; id: string; name: string; email: string | null; phone: string | null; country: string | null; ownerId: string | null }
const PEOPLE = `select 'contact' as type, c.id, c.name, c.email, c.phone, coalesce(c.country, (select a.country from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = c.id and a.country is not null order by a.id limit 1)) as country, c.owner_id as "ownerId" from app.contact c where c.deleted_at is null
  union all select 'lead', l.id, l.name, l.email, l.phone, l.country, l.owner_id from app.lead l where l.deleted_at is null and l.status <> 'converted'`;
/** One person by number. A lead that became a customer is the contact by now, and so is a record that was merged. */
export async function personBy(tx: Tx, id: string): Promise<Person | undefined> {
  const now = (await tx.query<{ id: string }>(`select coalesce((select r.new_id::text from app.record_redirect r where r.old_id = $1 and r.record_type in ('contact', 'lead') limit 1), (select l.converted_to ->> 'contactId' from app.lead l where l.id = $1 and l.status = 'converted'), $1::text) as id`, [id])).rows[0]!.id;
  return withCountry((await tx.query<Person>(`select * from (${PEOPLE}) p where p.id = $1::uuid`, [now])).rows[0]);
}
/** Everybody with one of these addresses. The same human may be a lead and a contact. */
export async function peopleAt(tx: Tx, addresses: readonly string[]): Promise<Map<string, Person[]>> {
  const mails = addresses.filter((a) => a.includes('@')).map((a) => a.trim().toLowerCase()), phones = addresses.filter((a) => !a.includes('@')).map(byPhone).filter(Boolean), out = new Map<string, Person[]>();
  if (!mails.length && !phones.length) return out;
  for (const p of (await tx.query<Person>(`select * from (${PEOPLE}) p where p.email = any ($1::text[]) or p.phone = any ($2::text[]) order by p.type, p.id`, [mails, phones])).rows) for (const a of [p.email, p.phone]) if (a && (mails.includes(a) || phones.includes(a))) out.set(a, [...(out.get(a) ?? []), withCountry(p)!]);
  return out;
}
const CALLING = new Map<string, string | null>();
/** The country of a phone number, when its first digits belong to one country alone. +1 and +7 don't. */
function countryOfPhone(phone: string): string | null {
  if (!CALLING.size) for (const c of COUNTRIES) { const code = phoneNumber('0555000111', c)?.replace(/0?555000111$/, '').slice(1); if (code) CALLING.set(code, CALLING.has(code) ? null : c); }
  for (const n of [3, 2, 1]) { const c = CALLING.get(phone.slice(1, 1 + n)); if (c !== undefined) return ['1', '7'].includes(phone.slice(1, 1 + n)) ? null : c; }
  return null;
}
const COUNTRIES = 'AE AR AT AU BE BG BR CA CH CL CN CO CZ DE DK EE EG ES FI FR GB GR HK HR HU ID IE IL IN IS IT JP KE KR LT LU LV MA MX MY NG NL NO NZ PE PH PL PT RO RS SA SE SG SI SK TH TR TW UA US VN ZA'.split(' ');
const withCountry = (p: Person | undefined): Person | undefined => p && { ...p, country: p.country?.trim() || (p.phone ? countryOfPhone(p.phone) : null) };

export interface Answer { may: boolean; why: string; basis?: string; consentId?: string; country: string | null }
export interface Asked { channel: Channel; purpose: Purpose; address: string; /** All records of this human. */ people: readonly Person[]; /** They wrote to us in this conversation, and this is the answer. */ answers?: boolean }
const day = (at: string) => at.slice(0, 10);
/** May this person get this message? It never guesses: without a yes on file and without a rule that allows it, the answer is no. */
export async function mayContact(tx: Tx, q: Asked): Promise<Answer> {
  const country = q.people.find((p) => p.country)?.country ?? null, no = (why: string): Answer => ({ may: false, why, country }), yes = (why: string, basis: string, consentId?: string): Answer => ({ may: true, why, basis, country, ...(consentId ? { consentId } : {}) });
  const ids = q.people.map((p) => p.id), last = ids.length ? (await tx.query<{ id: string; purpose: string; given: boolean; wording: string; place: string; at: string }>(`select distinct on (purpose) id, purpose, given, wording, place, at from app.consent where person_id = any ($1::uuid[]) and channel = $2 order by purpose, at desc, id desc`, [ids, q.channel])).rows : [];
  const mine = last.find((c) => c.purpose === q.purpose), stop = (await tx.query<{ why: string; at: string }>('select why, at from app.do_not_contact where channel = $1 and address_hash = $2', [q.channel === 'whatsapp' || q.channel === 'call' ? 'sms' : q.channel, await fingerprint(tx, q.channel, q.address)])).rows[0];
  // A later yes in the person's own words beats an earlier no. An address that doesn't work stays blocked until a message comes from it.
  if (stop && (stop.why === 'bounced' || !(mine?.given && mine.at > stop.at))) {
    if (stop.why === 'bounced') return no(`messages to this address came back on ${day(stop.at)}`);
    if (q.purpose !== 'contract' && (stop.why === 'asked' || q.purpose !== 'service')) return no(`this person said no on ${day(stop.at)} (${stop.why})`);
  }
  if (mine && !mine.given) return no(`this person said no to ${q.purpose} by ${q.channel} on ${day(mine.at)}: "${mine.wording}"`);
  if (mine) return yes(`there is a yes on file from ${day(mine.at)}`, `"${mine.wording}", ${mine.place}, ${day(mine.at)}`, mine.id);
  if (q.answers) return yes('this answers a message from them', 'they wrote first');
  if (q.channel === 'chat') return yes('they opened the chat', 'they wrote first');
  // Text messages and calls need a yes for exactly this way, whatever they are about. For questions of service, a yes for anything counts.
  if (q.channel !== 'email') {
    const any = last.find((c) => c.given);
    return any && (q.purpose === 'service' || q.purpose === 'contract') ? yes(`there is a yes for ${q.channel} on file from ${day(any.at)}`, `"${any.wording}", ${any.place}, ${day(any.at)}`, any.id) : no(`there is no yes for ${q.channel} on file`);
  }
  if (q.purpose === 'service' || q.purpose === 'contract') return yes(q.purpose === 'service' ? 'it is about something that they asked for' : 'it is about their contract', `purpose: ${q.purpose}`);
  const rule = await countryRule(tx, country, 'email');
  if (rule.needs === 'no after') return yes(`${country} allows it until they say no`, `country rule ${country}: ${rule.source ?? ''}`);
  return no(`${country ?? 'an unknown country'} needs a yes before ${q.purpose === 'news' ? 'news' : 'a sales message'} by email, and there is none on file`);
}

const zones = new Map<string, string[]>();
export function zonesOf(country: string | null): string[] {
  if (!country) return [];
  let z = zones.get(country);
  if (!z) { const l = new Intl.Locale(`und-${country}`) as Intl.Locale & { getTimeZones?(): string[] | undefined; timeZones?: string[] }; z = (l.getTimeZones?.() ?? l.timeZones ?? []).filter((x) => !x.startsWith('Antarctica/')); zones.set(country, z); }
  return z;
}
const clocks = new Map<string, Intl.DateTimeFormat>();
/** The day of the week, 0 for Sunday, and the minutes since midnight in one time zone. */
export function clockAt(zone: string, at: Date): { weekday: number; minutes: number; date: string } {
  let f = clocks.get(zone);
  if (!f) { f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); clocks.set(zone, f); }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value])) as Record<string, string>;
  return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!), minutes: Number(p.hour) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}
/** The hours when a message that nobody asked for may arrive. Sundays stay free, and Saturdays are short. */
const HOURS: Readonly<Record<'loud' | 'quiet', (weekday: number) => [number, number] | undefined>> = {
  loud: (d) => (d === 0 ? undefined : d === 6 ? [600, 1020] : [540, 1200]),        // a call or a text message rings
  quiet: () => [420, 1260],                                                          // an email doesn't
};
/** When this message may arrive. null means now. In a country with many time zones it has to be a good hour in all of them. */
export function goodHour(channel: Channel, purpose: Purpose, country: string | null, home: string | null, now: Date): Date | null {
  if (channel === 'chat' || channel === 'whatsapp' || purpose === 'service' || purpose === 'contract') return null;
  const all = zonesOf(country).length ? zonesOf(country) : zonesOf(home).length ? zonesOf(home) : ['UTC'], hours = HOURS[channel === 'email' ? 'quiet' : 'loud'];
  const fits = (at: Date) => all.every((z) => { const c = clockAt(z, at), h = hours(c.weekday); return h !== undefined && c.minutes >= h[0] && c.minutes < h[1]; });
  if (fits(now)) return null;
  for (let at = new Date(Math.ceil(now.getTime() / 900_000) * 900_000), i = 0; i < 4 * 24 * 8; i += 1, at = new Date(at.getTime() + 900_000)) if (fits(at)) return at;
  return new Date(now.getTime() + 8 * 86_400_000);
}
