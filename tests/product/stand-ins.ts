// Stand-ins for outside systems: they behave like the real ones as far as the product can tell, and a test can break them.
import { createHmac, randomUUID } from 'node:crypto';
import type { Identity, Provider } from '../../src/access/identity.ts';
import type { Outward } from '../../src/core/outward.ts';
import { NotTaken, type Signatures } from '../../src/quotes/signatures.ts';
import { Declined, SignInNeeded, type Box, type CalendarChange, type Came, type Invitation, type Letter, type Mailboxes, type Phone, type Span, type Texts } from '../../src/messages/ports.ts';

export interface PostBox { drafts: Map<string, Letter>; sent: Letter[]; inbox: Came[]; busy: Span[]; meetings: Map<string, Invitation & { cancelled?: boolean }>; changes: CalendarChange[]; expired: boolean; oldest: number; watched: number; closed: boolean }
/** Mailboxes in memory. The cursor is the number of the next email, as Gmail counts its history. */
export function postOffice() {
  const boxes = new Map<string, PostBox>(), trouble = { beforeSend: 0, afterSend: 0, declines: new Set<string>(), down: false, page: 50, calls: 0 };
  const of = (address: string): PostBox => { let b = boxes.get(address); if (!b) { b = { drafts: new Map(), sent: [], inbox: [], busy: [], meetings: new Map(), changes: [], expired: false, oldest: 0, watched: 0, closed: false }; boxes.set(address, b); } return b; };
  const open = (box: Box): PostBox => { trouble.calls += 1; const b = of(box.address); if (trouble.down) throw new Error('the line is down'); if (b.expired) throw new SignInNeeded('sign in again'); return b; };
  const mailboxes: Mailboxes = {
    async draft(box, letter) { const b = open(box), old = [...b.drafts].find(([, l]) => l.key === letter.key); if (old) return old[0]; const id = `draft-${randomUUID()}`; b.drafts.set(id, letter); return id; },
    async send(box, draftId, letter) {
      const b = open(box);
      if (trouble.beforeSend > 0) { trouble.beforeSend -= 1; throw new Error('the line broke before it was sent'); }
      if (letter.to.some((a) => trouble.declines.has(a))) throw new Declined('no such mailbox');
      const d = b.drafts.get(draftId); if (!d) throw new Error('no such draft');
      b.drafts.delete(draftId); b.sent.push(d);
      if (trouble.afterSend > 0) { trouble.afterSend -= 1; throw new Error('the line broke after it was sent'); }
      return `sent-${b.sent.length}-${box.address}`;
    },
    async state(box, draftId, key) { const b = open(box); if (b.sent.some((l) => l.key === key)) return 'sent'; return draftId && b.drafts.has(draftId) ? 'waiting' : 'unknown'; },
    async read(box, from) {
      // "page 7" is a place in a long list, and "7" a place in the history. Only the history gets too old.
      const b = open(box), paging = from.cursor?.startsWith('page ') ?? false; let at = from.cursor === null ? NaN : Number(from.cursor.replace('page ', ''));
      if (Number.isNaN(at) || (!paging && at < b.oldest)) { at = b.inbox.findIndex((m) => m.sentAt >= from.since); if (at < 0) at = b.inbox.length; }
      const letters = b.inbox.slice(at, at + trouble.page), next = at + letters.length, more = next < b.inbox.length; return { letters, cursor: more ? `page ${next}` : String(next), more };
    },
    async watch(box) { open(box).watched += 1; return new Date(Date.now() + 7 * 86_400_000).toISOString(); },
    async close(box) { of(box.address).closed = true; },
    async settings() { return { timeZone: 'Europe/Berlin' }; },
    async busy(box) { return open(box).busy; },
    async invite(box, m) { const b = open(box), id = m.outsideId ?? [...b.meetings].find(([, x]) => x.key === m.key)?.[0] ?? `cal-${randomUUID()}`; b.meetings.set(id, { ...m, outsideId: id }); return id; },
    async callOff(box, m) { const b = open(box), x = b.meetings.get(m.outsideId ?? ''); if (x) x.cancelled = true; },
    async meetings(box, from) { const b = open(box), at = Number(from.cursor ?? 0); return { changes: b.changes.slice(at), cursor: String(b.changes.length), more: false }; },
  };
  const letter = (m: Partial<Came> & { from: string; to: string[] }): Came => { const id = randomUUID(); return { outsideId: `out-${id}`, headerId: `<${id}@there.example>`, cc: [], subject: 'Hello', words: 'Some words', sentAt: new Date().toISOString(), inReplyTo: null, isPrivate: false, ...m }; };
  return { boxes, trouble, of, mailboxes, letter, /** An email arrives in one or more mailboxes. */ arrives(into: string[], m: Partial<Came> & { from: string; to: string[] }): Came { const l = letter(m); for (const [i, a] of into.entries()) of(a).inbox.push(i ? { ...l, outsideId: `out-${randomUUID()}` } : l); return l; } };
}
/** Providers of text messages and phone lines. */
export function telephone() {
  const texts: { to: string; text: string; template?: { outsideId: string; language: string }; key: string }[] = [], calls: { to: string; goal: string; opening: string; key: string }[] = [], trouble = { afterSend: 0 };
  const port: Texts = {
    async send(_line, m) { texts.push(m); if (trouble.afterSend > 0) { trouble.afterSend -= 1; throw new Error('the line broke'); } return `text-${texts.length}`; },
    async state(_line, key) { return texts.some((t) => t.key === key) ? 'sent' : 'waiting'; },
    async submit(_line, t) { return { outsideId: `wa-${t.name}`, approved: !t.name.includes('slow') }; },
  };
  const phone: Phone = { async call(_line, c) { calls.push(c); return `call-${calls.length}`; }, async state(_line, key) { return calls.some((c) => c.key === key) ? 'sent' : 'waiting'; } };
  return { sent: texts, calls, trouble, texts: port, phone };
}
/** A signature service. It keeps files by our number, so the same offer never stands there twice, and it lets an old link sign, as a slow service would. */
export function signService() {
  interface Doc { id: string; key: string; title: string; file: Uint8Array; signer: { name: string; email: string }; status: 'sent' | 'seen' | 'signed' | 'refused' | 'stopped'; why?: string; gone?: boolean }
  const docs = new Map<string, Doc>(), trouble = { afterSend: 0, refuses: new Set<string>(), calls: 0 }, ended: string[] = [];
  const get = (id: string): Doc => { const d = docs.get(id); if (!d) throw new Error('no such file'); return d; };
  const signatures: Signatures = {
    name: 'stand-in',
    async send(_t, s) {
      trouble.calls += 1;
      if (trouble.refuses.has(s.signer.email)) throw new NotTaken('this address does not exist');
      let d = [...docs.values()].find((x) => x.key === s.key);
      if (!d) { d = { id: `sign-${docs.size + 1}`, key: s.key, title: s.title, file: s.file.bytes, signer: s.signer, status: 'sent' }; docs.set(d.id, d); }
      if (trouble.afterSend > 0) { trouble.afterSend -= 1; throw new Error('the line broke after it was taken'); }
      return d.id;
    },
    async state(_t, id) { return { status: get(id).status }; },
    async file(_t, id) { return new Uint8Array([...get(id).file, ...new TextEncoder().encode('\n% signed')]); },
    async stop(_t, id, why) { const d = get(id); if (d.status !== 'signed') d.status = 'stopped'; d.why = why; },
    async forget(_t, id) { get(id).gone = true; },
    async end(t) { ended.push(t); },
  };
  return { docs, trouble, ended, signatures, last: (): Doc => [...docs.values()].at(-1)! };
}
/** Programs of other companies that listen to our webhooks. They check the signature as Standard Webhooks says. */
export function receivers() {
  interface Got { host: string; path: string; id: string; at: number; body: any; text: string; signatures: string[] }
  const got: Got[] = [], trouble = { down: new Set<string>(), answers: new Map<string, number>(), calls: 0 };
  const outward: Outward = { async ask(address, ask = {}) {
    const u = new URL(address), h = ask.headers ?? {}; trouble.calls += 1;
    if (trouble.down.has(u.host)) throw new Error(`${u.host} can't be reached`);
    const status = trouble.answers.get(u.host) ?? 204;
    if (status < 300) got.push({ host: u.host, path: u.pathname, id: h['webhook-id']!, at: Number(h['webhook-timestamp']), text: String(ask.body), body: JSON.parse(String(ask.body)), signatures: h['webhook-signature']!.split(' ') });
    return { status, headers: {}, body: new Uint8Array() };
  } };
  const fits = (g: Got, secret: string): boolean => g.signatures.includes(`v1,${createHmac('sha256', Buffer.from(secret.slice('whsec_'.length), 'base64')).update(`${g.id}.${g.at}.${g.text}`).digest('base64')}`);
  return { got, trouble, outward, fits };
}
/** An identity server and the DNS, as far as the product talks to them. */
export function identityServer() {
  const invited: { email: string; name: string; to?: string }[] = [], connected = new Map<string, Provider>(), entries = new Map<string, string[]>();
  const identity: Identity = {
    async invite(p) { if (!invited.some((x) => x.email === p.email)) invited.push(p); },
    async forget(p) { const at = invited.findIndex((x) => x.email === p.email); if (at >= 0) invited.splice(at, 1); },
    async connect(p) { connected.set(p.providerId, p); },
    async disconnect(p) { connected.delete(p.providerId); },
  };
  return { invited, connected, entries, identity, names: { txt: async (name: string) => entries.get(name) ?? [] } };
}
