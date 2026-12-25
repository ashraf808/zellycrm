// Help articles: writing them, putting them live, and finding the one that answers a question. SPEC.md 6.7, tasks 12.4 and 12.5.
import { broken, notFound, Refused, wrong } from '../core/action.ts';
import { action, question } from '../core/define.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { addDays } from '../core/zones.ts';
import { articleLink, findArticles, publicName, soundLanguage, type Reader } from './articles.ts';

/** An article is looked at again after half a year, because nothing annoys more than help that is out of date. */
export const CHECK_DAYS = 180;
export const findArticle = question('article.find', {
  description: 'Finds the help articles that fit a question best. words is the question as the customer wrote it, and language is a code such as en. Each article comes with the passage that fits, its address and how sure the match is, from 0 to 1. An empty list means that no article fits: then say so, and hand the question to a person. forWhom says who may read it: an article for our people is never quoted to a customer.',
  async answer(tx, i, _actor, around) {
    if (!i.words.trim()) throw wrong('words', 'needs a question');
    if (i.language && !soundLanguage(i.language)) throw wrong('language', 'needs a code such as en, de or pt-BR');
    const hits = await findArticles(tx, { words: i.words, reader: 'our people', language: i.language, limit: i.limit }), name = await publicName(tx), pages = around.ports?.pages;
    if (!pages) throw broken('the public pages are not set up here, so an article has no address yet');
    return { articles: hits.map((h) => ({ id: h.id, title: h.title, words: h.words, link: articleLink(pages, name, h), sureness: h.sureness, language: h.language, forWhom: h.forWhom, ...(h.owner ? { owner: h.owner } : {}) })) };
  },
});
export const draftArticle = action('article.draft', {
  description: 'Writes a help article in one language, or a new version of one. slug is its short name in the address, such as reset-a-password. Nobody outside sees it before it goes live with article.publish. An article that is live stays as it is until then, and its other languages come along unchanged.',
  touches: () => [],
  async run(w, i) {
    const slug = i.slug.trim().toLowerCase(), language = i.language.trim(), title = i.title.trim(), body = i.body.trim(), site = await w.look('help_site', i.siteId), old = i.articleId ? await w.take('article', i.articleId) : undefined;
    if (!site) throw notFound('help centre');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 100) throw wrong('slug', 'takes small letters, digits and hyphens, such as reset-a-password');
    if (!site.languages.includes(language)) throw wrong('language', `this help centre has ${site.languages.join(', ')}. Add the language with help_site.save first`);
    if (!title) throw wrong('title', 'needs a title'); if (!body) throw wrong('body', 'needs a text'); if (title.length > 300) throw wrong('title', 'takes at most 300 letters'); if (body.length > 200_000) throw wrong('body', 'takes at most 200,000 letters');
    if (await w.row('select 1 from app.article where site_id = $1 and slug = $2 and id is distinct from $3::uuid', [i.siteId, slug, i.articleId ?? null])) throw wrong('slug', 'another article has this address. Give its articleId to write a new version of it');
    if (old && old.live_version !== null && (old.slug !== slug || old.site_id !== i.siteId)) throw broken('the address of a live article stays, because others link to it');
    const id = old ? (old.slug !== slug || old.site_id !== i.siteId ? await w.set('article', old.id, { slug, site_id: i.siteId }) : undefined, old.id) : await w.add('article', { site_id: i.siteId, slug, owner_id: w.by });
    const last = (await w.row<{ n: number }>('select coalesce(max(version_no), 0)::int as n from app.article_version where article_id = $1', [id]))!.n, version_no = last + 1;
    for (const v of await w.rows<Rows['article_version']>('select * from app.article_version where article_id = $1 and version_no = $2 and language <> $3', [id, last, language])) await w.add('article_version', { article_id: id, version_no, language: v.language, title: v.title, body: v.body, made_by: v.made_by, made_at: v.made_at });
    await w.add('article_version', { article_id: id, version_no, language, title, body, made_by: w.actor.id });
    if (!old?.live_version) await callIt(w, id, version_no, site.languages[0]!);
    return { type: 'article', id };
  },
  differences: (i, s) => (s.slug === i.slug.trim().toLowerCase() ? [] : ['slug']),
});
/** What lists and links call an article: its title in the main language of the help centre, else in the first one that it has. */
async function callIt(w: Work, id: string, version: number, main: string): Promise<void> {
  const t = (await w.row<{ title: string }>('select title from app.article_version where article_id = $1 and version_no = $2 order by language = $3 desc, language limit 1', [id, version, main]))?.title;
  if (t && t !== (await w.look('article', id))?.title) await w.set('article', id, { title: t });
}
export const publishArticle = action('article.publish', {
  description: 'Puts one version of an article live, in all of its languages. forWhom is everyone, customers (only people who are signed in to the portal) or our people. A person reads it first: with this yes they answer for what it says. An earlier version can go live again.',
  touches: () => [],
  async run(w, i) {
    const a = await w.take('article', i.articleId), versions = await w.rows<{ language: string; approved_by: string | null; newest: number }>('select language, approved_by, (select max(version_no) from app.article_version x where x.article_id = $1)::int as newest from app.article_version where article_id = $1 and version_no = $2 order by language', [i.articleId, i.version]);
    if (!versions.length) { const n = (await w.row<{ n: number }>('select coalesce(max(version_no), 0)::int as n from app.article_version where article_id = $1', [i.articleId]))!.n; throw new Refused(`there is no version ${i.version} of this article. The newest one is ${n}`, 'changed_meanwhile', { version: n }); }
    const site = (await w.look('help_site', a.site_id))!;
    if (!versions.some((v) => v.language === site.languages[0]) && !a.live_version) throw broken(`write it in ${site.languages[0]} first: that is the main language of this help centre`);
    if (w.by) for (const v of versions) if (v.approved_by !== w.by) await w.set('article_version', { article_id: a.id, version_no: i.version, language: v.language }, { approved_by: w.by });
    await callIt(w, a.id, i.version, site.languages[0]!);
    await w.set('article', a.id, { live_version: i.version, for_whom: i.forWhom as Reader, check_again_on: addDays(await w.today(), CHECK_DAYS), ...(a.owner_id || !w.by ? {} : { owner_id: w.by }) });
    return { type: 'article', id: a.id };
  },
  differences: (i, s) => [...(s.live_version === i.version ? [] : ['live version']), ...(s.for_whom === i.forWhom ? [] : ['for whom'])],
});
