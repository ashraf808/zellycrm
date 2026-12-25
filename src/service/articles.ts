// Help articles: finding the right one in the language of whoever asks, and the addresses under which they stand. SPEC.md 6.7.
import type { Ref, Tx } from '../core/action.ts';
import { publicName, type Pages } from '../core/pages.ts';

export type Reader = 'everyone' | 'customers' | 'our people';
/** Whoever may read more may read the rest as well. */
export const MAY_READ: Readonly<Record<Reader, readonly Reader[]>> = { everyone: ['everyone'], customers: ['everyone', 'customers'], 'our people': ['everyone', 'customers', 'our people'] };
export interface Hit { id: string; siteId: string; slug: string; language: string; title: string; words: string; forWhom: Reader; sureness: number; host: string; siteOn: boolean; owner: Ref | null }

/** Languages without spaces between words. There, pairs of letters stand in for words. */
const PAIRS = ['ja', 'zh', 'ko', 'th'];
const base = (language: string): string => language.toLowerCase().split('-')[0]!;
/** "fr-CA" also reads "fr", and "fr" also reads "fr-CA". */
export const sameLanguage = (a: string, b: string): boolean => base(a) === base(b);
export const soundLanguage = (l: string): boolean => /^[a-z]{2}(-[A-Z]{2}|-[A-Z][a-z]{3})?$/.test(l);

interface Row { id: string; site_id: string; slug: string; language: string; title: string; body: string; passage: string | null; for_whom: Reader; host: string; is_on: boolean; owner_id: string | null; found: string[]; in_title: string[] }
/** The articles that fit some words best. Sureness is the part of the words that the article knows, and a rare word counts more than a common one. Nothing fits: the list is empty, and nobody has to pretend. */
export async function findArticles(tx: Tx, q: { words: string; reader: Reader; language?: string | undefined; limit?: number | undefined; siteId?: string | undefined }): Promise<Hit[]> {
  const words = q.words.replace(/https?:\/\/\S+/g, ' ').slice(0, 4000).trim(), may = MAY_READ[q.reader], out: Hit[] = [], most = Math.max(1, Math.min(20, q.limit ?? 5));
  if (!words) return [];
  const live = `app.article a join app.article_version v on v.article_id = a.id and v.version_no = a.live_version join app.help_site s on s.id = a.site_id where a.for_whom = any ($1::text[]) and ($2::uuid is null or a.site_id = $2)`;
  const languages = (await tx.query<{ language: string; n: number }>(`select v.language, count(*)::int as n from ${live} group by v.language order by n desc`, [may, q.siteId ?? null])).rows.filter((l) => !q.language || sameLanguage(l.language, q.language));
  for (const { language, n } of languages) {
    const terms = (await tx.query<{ word: string; there: number }>(`select l.word, (select count(*)::int from ${live} and v.language = $3 and v.words @@ (quote_literal(l.word))::tsquery) as there
      from (select distinct x.lexeme as word from unnest(${PAIRS.includes(base(language)) ? 'app.letter_pairs($4)' : 'to_tsvector(app.words_config($3), $4)'}) x limit 200) l`, [may, q.siteId ?? null, language, words])).rows;
    // A word that no article knows says that the question may be about something else. It counts, but less than one that is found.
    const weight = new Map(terms.map((t) => [t.word, t.there ? Math.log(1 + n / t.there) : 0.35 * Math.log(1 + n)])), all = [...weight.values()].reduce((a, b) => a + b, 0), known = terms.filter((t) => t.there).map((t) => t.word);
    if (!known.length || !all) continue;
    const rows = (await tx.query<Row>(`with ask as (select string_agg(quote_literal(w), ' | ')::tsquery as q from unnest($4::text[]) w)
      select a.id, a.site_id, a.slug, v.language, v.title, left(v.body, 6000) as body, a.for_whom, s.host, s.is_on, a.owner_id, ${PAIRS.includes(base(language)) ? 'null' : `ts_headline(app.words_config($3), left(v.body, 20000), ask.q, 'StartSel="", StopSel="", MaxFragments=2, MaxWords=60, MinWords=25, FragmentDelimiter=" … "')`} as passage,
        array(select x.lexeme from unnest(v.words) x where x.lexeme = any ($4::text[])) as found, array(select x.lexeme from unnest(v.words) x where x.lexeme = any ($4::text[]) and 'A' = any (x.weights)) as in_title
      from ask, ${live} and v.language = $3 and v.words @@ ask.q order by ts_rank_cd(v.words, ask.q, 1) desc, a.id limit 60`, [may, q.siteId ?? null, language, known])).rows;
    const share = (list: readonly string[]) => list.reduce((s, w) => s + (weight.get(w) ?? 0), 0) / all;
    for (const r of rows) {
      const sureness = Math.min(1, share(r.found) * 0.85 + share(r.in_title) * 0.3);
      out.push({ id: r.id, siteId: r.site_id, slug: r.slug, language: r.language, title: r.title, words: (r.passage ?? passageOf(r.body, known)).replace(/\s+/g, ' ').trim(), forWhom: r.for_whom, sureness: Math.round(sureness * 100) / 100, host: r.host, siteOn: r.is_on, owner: r.owner_id ? { type: 'app_user', id: r.owner_id } : null });
    }
  }
  // One article in several languages counts once, in the language where it fits best.
  const best = new Map<string, Hit>();
  for (const h of out.sort((a, b) => b.sureness - a.sureness || (a.id < b.id ? -1 : 1))) if (h.sureness >= 0.1 && !best.has(h.id)) best.set(h.id, h);
  return [...best.values()].slice(0, most);
}
/** The sentences of a text without spaces that share the most pairs of letters with the question. */
function passageOf(body: string, pairs: readonly string[]): string {
  const parts = body.split(/(?<=[。！？!?\n])/).map((s) => s.trim()).filter(Boolean), hits = parts.map((p) => pairs.filter((x) => p.toLowerCase().includes(x)).length), at = hits.indexOf(Math.max(...hits));
  return parts.slice(Math.max(0, at), at + 3).join(' ').slice(0, 400);
}

/** The page of an article: for customers on the public pages, for colleagues inside the app. */
export function articleLink(pages: Pages | undefined, name: string, a: Pick<Hit, 'id' | 'slug' | 'language' | 'forWhom' | 'host' | 'siteOn'>): string {
  if (!pages) return '';
  return a.forWhom === 'our people' || !a.siteOn ? pages.inside(`/article/${a.id}`) : pages.open(a.host || name, `help/${a.language}/${a.slug}`);
}
/** Articles that are live and that this reader may open, in the order in which they were asked for. */
export async function liveArticles(tx: Tx, ids: readonly string[], reader: Reader, language?: string): Promise<Hit[]> {
  if (!ids.length) return [];
  const rows = (await tx.query<Row>(`select a.id, a.site_id, a.slug, v.language, v.title, '' as body, null as passage, a.for_whom, s.host, s.is_on, a.owner_id, '{}'::text[] as found, '{}'::text[] as in_title from app.article a join app.article_version v on v.article_id = a.id and v.version_no = a.live_version join app.help_site s on s.id = a.site_id
    where a.id = any ($1::uuid[]) and a.for_whom = any ($2::text[]) order by a.id, (v.language = $3::text) desc nulls last, array_position(s.languages, v.language) nulls last, v.language`, [ids, MAY_READ[reader], language ?? null])).rows, out: Hit[] = [];
  for (const id of new Set(ids)) { const r = rows.find((x) => x.id === id); if (r) out.push({ id: r.id, siteId: r.site_id, slug: r.slug, language: r.language, title: r.title, words: '', forWhom: r.for_whom, sureness: 1, host: r.host, siteOn: r.is_on, owner: r.owner_id ? { type: 'app_user', id: r.owner_id } : null }); }
  return out;
}
export { publicName };
