// The text that a browser or another program holds: a few numbers that say where to look, and a secret that proves it.
const short = (id: string): string => Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url');
const long = (s: string): string | undefined => { const h = Buffer.from(s, 'base64url').toString('hex'); return h.length === 32 && short(h) === s ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : undefined; };

export const pack = (ids: readonly string[], secret: string, start = ''): string => `${start}${[...ids.map(short), secret].join('.')}`;
/** The numbers and the secret, or nothing when the text doesn't look like one of ours. */
export function unpack(text: string, n: number, start = ''): { ids: string[]; secret: string } | undefined {
  if (!text.startsWith(start) || text.length > 200) return undefined;
  const parts = text.slice(start.length).split('.');
  if (parts.length !== n + 1 || !/^[\w-]{20,100}$/.test(parts[n]!)) return undefined;
  const ids = parts.slice(0, n).map(long);
  return ids.every((x) => x !== undefined) ? { ids: ids as string[], secret: parts[n]! } : undefined;
}
