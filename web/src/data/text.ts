// The simple way in which people write help articles, as parts that a page can show: paragraphs, headings, lists, bold words and links. Nothing else is possible, so a text can never bring code of its own.
export type Piece = string | { bold: string } | { words: string; to: string };
export type Block = { kind: 'heading' | 'text'; pieces: Piece[] } | { kind: 'list' | 'steps'; items: Piece[][] };

const INSIDE = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https:\/\/[^\s)]+|mailto:[^\s)@]+@[^\s)]+)\)|(https:\/\/[^\s<>"')]+[^\s<>"').,;:!?])/g;
export function piecesOf(line: string): Piece[] {
  const out: Piece[] = []; let at = 0;
  for (const m of line.matchAll(INSIDE)) { if (m.index > at) out.push(line.slice(at, m.index)); out.push(m[1] ? { bold: m[1] } : m[2] ? { words: m[2], to: m[3]! } : { words: m[4]!, to: m[4]! }); at = m.index + m[0].length; }
  if (at < line.length) out.push(line.slice(at));
  return out;
}
export function blocksOf(text: string): Block[] {
  const out: Block[] = []; let open: Block | undefined;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim(), h = /^#{1,3}\s+(.+)$/.exec(line), l = /^[-*•]\s+(.+)$/.exec(line), s = /^\d{1,3}[.)]\s+(.+)$/.exec(line);
    if (!line) open = undefined;
    else if (h) { out.push({ kind: 'heading', pieces: piecesOf(h[1]!) }); open = undefined; }
    else if (l || s) { const kind = l ? 'list' as const : 'steps' as const, item = piecesOf((l ?? s)![1]!); if (open?.kind === kind) open.items.push(item); else { open = { kind, items: [item] }; out.push(open); } }
    else if (open?.kind === 'text') open.pieces.push('\n', ...piecesOf(line));
    // A line below a point of a list goes on with this point.
    else if (open && (open.kind === 'list' || open.kind === 'steps') && /^\s{2,}/.test(raw)) open.items.at(-1)!.push(' ', ...piecesOf(line));
    else { open = { kind: 'text', pieces: piecesOf(line) }; out.push(open); }
  }
  return out;
}
/** The same words without the marks, for a line in a list. */
export const plainText = (text: string): string => text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/(^|\s)#{1,3}\s+/g, '$1').replaceAll('**', '');
/** "How to reset a password" becomes "how-to-reset-a-password". Letters of other scripts have no place in an address, so such a title leaves it empty. */
export const slugOf = (title: string): string => title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll('ß', 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
