// The outside systems of this module: mailboxes with their calendars, providers of text messages, and phone lines.
// Each one is an adapter in src/adapters.ts, or a stand-in in a test. Nothing here ever holds a password: an adapter fetches it from the vault by its name.
export interface Box { tenantId: string; id: string; kind: 'gmail' | 'microsoft' | 'forwarding'; address: string; secret: string | null }
/** key is the Message-ID. It is fixed before anything leaves, so the same email is recognised everywhere. */
export interface Letter { key: string; from: { address: string; name: string }; to: string[]; cc: string[]; subject: string; text: string; inReplyTo: string | null; /** Where a no goes: the List-Unsubscribe line. */ unsubscribe?: string }
export interface Came { outsideId: string; headerId: string; /** "Eva Berg <eva@acme.example>" or the address alone. */ from: string; to: string[]; cc: string[]; subject: string; words: string; sentAt: string; inReplyTo: string | null; isPrivate: boolean; /** A machine wrote it, such as "I am out of the office": it carries the line Auto-Submitted or Precedence. */ isAutomatic?: boolean }
export interface Invitation { key: string; outsideId: string | null; subject: string; startsAt: string; endsAt: string; timeZone: string; place: string | null; guests: string[] }
export interface CalendarChange { outsideId: string; status: 'planned' | 'cancelled'; startsAt?: string; minutes?: number; subject?: string; place?: string; guests?: string[] }
export interface Span { from: string; to: string }
export type OpenHours = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', [string, string][]>>;

export interface Mailboxes {
  /** Puts a draft into the mailbox and gives back its number. With the same key it is the same draft. */
  draft(box: Box, letter: Letter): Promise<string>;
  /** Sends this draft. The answer is the number of the sent message. */
  send(box: Box, draftId: string, letter: Letter): Promise<string>;
  /** What became of it. A draft that is gone went out. */
  state(box: Box, draftId: string | null, key: string): Promise<'waiting' | 'sent' | 'unknown'>;
  /** What is new since the cursor. Without a cursor, or with one that is too old, it goes back to the moment since. */
  read(box: Box, from: { cursor: string | null; since: string }): Promise<{ letters: Came[]; cursor: string; more: boolean }>;
  /** Asks to be told about changes, and says until when. */
  watch(box: Box): Promise<string | null>;
  close(box: Box): Promise<void>;
  settings(box: Box): Promise<{ timeZone: string; openHours?: OpenHours } | null>;
  busy(box: Box, span: Span): Promise<Span[]>;
  /** Adds or moves a meeting and tells the guests. With the same key it is the same meeting. */
  invite(box: Box, m: Invitation): Promise<string>;
  callOff(box: Box, m: Invitation, note: string | null): Promise<void>;
  meetings(box: Box, from: { cursor: string | null; since: string }): Promise<{ changes: CalendarChange[]; cursor: string; more: boolean }>;
}
/** One number or web chat of the customer. */
export interface Line { tenantId: string; id: string; channel: 'whatsapp' | 'sms' | 'web chat' | 'phone'; provider: string; address: string | null; secret: string | null }
export interface Texts {
  send(line: Line, m: { key: string; to: string; text: string; template?: { outsideId: string; language: string } }): Promise<string>;
  state(line: Line, key: string): Promise<'waiting' | 'sent' | 'unknown'>;
  /** WhatsApp looks at every template before it may be used. */
  submit?(line: Line, t: { name: string; language: string; body: string }): Promise<{ outsideId: string; approved: boolean }>;
}
export interface Phone {
  call(line: Line, c: { key: string; to: string; goal: string; opening: string }): Promise<string>;
  state(line: Line, key: string): Promise<'waiting' | 'sent' | 'unknown'>;
}
/** The other side said no for good, such as an address that doesn't exist. Trying again makes no sense. */
export class Declined extends Error {}
/** The key to the mailbox is no longer valid. A person has to sign in again. */
export class SignInNeeded extends Error {}
declare module '../core/action.ts' { interface Ports { mailboxes: Mailboxes; texts: Texts; phone: Phone } }
