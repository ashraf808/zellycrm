// Addresses that people outside get: help articles, forms, offers, surveys and the portal. They live in an app of their own, away from the main one. The port hides where that is.
import type { Tx } from './action.ts';

export interface Pages {
  /** A page that everybody may open: https://pages.example.com/brightwell/help/en/reset-a-password */
  open(name: string, path?: string): string;
  /** An address into the main app, for colleagues. */
  inside(path: string): string;
  /** An address that only opens for whoever got it, such as a survey. Nobody can guess another one, and nobody can change it. */
  signed(what: string, tenantId: string, id: string, until?: Date): string;
  /** What a signed address stands for, or nothing when somebody made it up, changed it or came too late. */
  read(what: string, text: string): { tenantId: string; id: string } | undefined;
}
declare module './action.ts' { interface Ports { pages: Pages } }

const short = (id: string): string => Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url');
/** The name of a customer in the address of its public pages. Without a name of its own, a short form of its number does the same. */
export async function publicName(tx: Tx): Promise<string> {
  const r = (await tx.query<{ name: string | null; id: string }>('select ops.my_name() as name, app.tenant()::text as id')).rows[0]!;
  return r.name ?? short(r.id);
}
/** The customer behind such a name. */
export async function whoseName(ask: <R>(sql: string, params: unknown[]) => Promise<R[]>, name: string): Promise<string | undefined> {
  if (/^[\w-]{22}$/.test(name)) { const h = Buffer.from(name, 'base64url').toString('hex'); if (h.length === 32 && short(h) === name) return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; }
  return (await ask<{ id: string | null }>('select ops.whose_name($1)::text as id', [name]))[0]?.id ?? undefined;
}
const plainName = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
/** Names that would look like a part of the product itself. */
const TAKEN = new Set(['admin', 'api', 'app', 'assets', 'health', 'ready', 'static', 'status', 'support', 'www', 'help', 'security', 'login', 'sign-in', 'sign-out', 'survey', 'quote', 'offer', 'unsubscribe', 'booking', 'book', 'meet', 'portal', 'form', 'forms', 'page', 'pages', 'chat', 'files', 'click', 'open', 'robots', 'favicon', 'sitemap', 'well-known']);
/** Is this a name that a customer may ask for? */
export const soundName = (name: string): boolean => /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name) && !/^[\w-]{22}$/.test(name) && !TAKEN.has(name);
export const claimName = async (tx: Tx, name: string): Promise<boolean> => (await tx.query<{ ok: boolean }>('select ops.claim_name($1) as ok', [name])).rows[0]!.ok;
/** The first free name that looks like the company. The second company called Acme becomes acme-2. */
export async function firstName(tx: Tx, company: string): Promise<string | null> {
  const base = plainName(company);
  if (base.length < 3) return null;
  for (let n = 1; n <= 50; n += 1) { const name = n === 1 ? base : `${base}-${n}`; if (soundName(name) && await claimName(tx, name)) return name; }
  return null;
}
