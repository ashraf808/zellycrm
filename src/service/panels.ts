// What the screens show next to a case, a person, a company and a help article.
import type { Ref, Tx } from '../core/action.ts';
import { whoIs } from '../core/kinds.ts';
import type { Panel } from '../core/runtime.ts';
import type { Rows } from '../core/tables.ts';
import { clause } from '../access/rules.ts';
import { viewerFor } from '../access/reach.ts';
import { publicName } from '../core/pages.ts';
import { wayBack } from './answer.ts';
import { articleLink } from './articles.ts';
import { isDone, type Case } from './cases.ts';
import { usedAt } from './clock.ts';
import { promises } from './clocks.ts';

/** One line of a conversation, whichever way it came. */
interface Line { id: string; kind: 'email' | 'chat' | 'call' | 'message' | 'note'; direction: 'in' | 'out' | 'note'; at: string; by?: Ref; name?: string; subject?: string; words: string; state?: string }
async function conversation(tx: Tx, c: Case, userId: string): Promise<Line[]> {
  const v = await viewerFor(tx, userId, 'record.get'), params: unknown[] = [c.id], may = clause('activity', v, 'read', (x) => `$${params.push(x)}`), out: Line[] = [];
  const rows = (await tx.query<{ id: string; kind: string; subject: string | null; body: string | null; at: string; owner_id: string | null; from_outside: boolean; source: string | null; done_at: string | null; direction: 'in' | 'out' | null; from_name: string | null; from_address: string | null; call: 'in' | 'out' | null; seconds: number | null; blocked: string | null; state: string | null }>(
    `select r.id, r.kind, r.subject, r.body, r.happened_at as at, r.owner_id, r.from_outside, r.source, r.done_at, m.direction, m.from_name, m.from_address, p.direction as call, p.seconds, o.blocked_why as blocked, o.status as state
       from app.activity_link l join app.activity r on r.id = l.activity_id left join app.mail_message m on m.activity_id = r.id left join app.phone_call p on p.activity_id = r.id
       left join lateral (select x.status, x.blocked_why from app.outbound x where x.activity_id = r.id and x.channel = 'email' order by x.id desc limit 1) o on m.direction = 'out'
      where l.record_type = 'support_case' and l.record_id = $1 and r.kind in ('email', 'call', 'message', 'note') and r.source is distinct from 'chat' and ${may} order by r.happened_at desc, r.id desc limit 200`, params)).rows;
  const chats = (await tx.query<{ id: string; n: number; said_by: string; body: string | null; at: string; owner_id: string | null; visitor: string | null; name: string | null }>(`select c.id, m.n, m.said_by, m.body, m.at, c.owner_id, c.visitor, p.name from app.chat c join app.chat_message m on m.chat_id = c.id left join app.contact p on p.id = c.contact_id
      where c.id = $2::uuid or c.activity_id in (select l.activity_id from app.activity_link l where l.record_type = 'support_case' and l.record_id = $1) order by m.at desc, m.n desc limit 300`, [c.id, c.chat_id])).rows;
  const who = await whoIs(tx, [...rows.map((r) => ({ kind: 'person', id: r.owner_id })), ...chats.map((r) => ({ kind: 'person', id: r.owner_id }))]);
  for (const r of rows) {
    const by = r.owner_id ? who.get(r.owner_id) : undefined, base = { id: r.id, at: r.at, words: r.body ?? '', ...(r.subject ? { subject: r.subject } : {}) };
    if (r.kind === 'note') out.push({ ...base, kind: 'note', direction: 'note', ...(by ? { by } : {}) });
    else if (r.kind === 'email') out.push({ ...base, kind: 'email', direction: r.direction ?? 'out', ...(r.direction === 'in' ? { name: r.from_name ?? r.from_address ?? '' } : by ? { by } : {}), ...(r.direction === 'out' ? { state: r.done_at ? 'sent' : r.state === 'blocked' ? `not sent: ${r.blocked ?? 'no reason given'}` : r.state ? 'on its way' : 'draft' } : {}) });
    else if (r.kind === 'call') out.push({ ...base, kind: 'call', direction: r.call ?? (r.from_outside ? 'in' : 'out'), ...(by ? { by } : {}), ...(r.seconds === null ? {} : { state: r.seconds ? `${Math.max(1, Math.round(r.seconds / 60))} min` : 'missed' }) });
    else out.push({ ...base, kind: 'message', direction: r.from_outside ? 'in' : 'out', ...(r.from_outside ? {} : by ? { by } : {}) });
  }
  for (const m of chats) out.push({ id: `${m.id}/${m.n}`, kind: 'chat', at: m.at, words: m.body ?? '', direction: m.said_by === 'visitor' ? 'in' : 'out', ...(m.said_by === 'visitor' ? { name: m.name ?? m.visitor ?? '' } : m.said_by === 'agent' ? { name: 'AI assistant' } : m.owner_id && who.get(m.owner_id) ? { by: who.get(m.owner_id)! } : {}) });
  return out.sort((a, b) => +new Date(a.at) - +new Date(b.at) || (a.id < b.id ? -1 : 1));
}
const line = (r: { id: string; number: string; subject: string; status: string }) => ({ type: 'support_case', id: r.id, name: `${r.number} · ${r.subject}` });

export const panels: Panel[] = [
  { name: 'case', module: 'service', on: ['support_case'], async read(tx, ref, userId, rt) {
    const c = (await tx.query<Case>('select * from app.support_case where id = $1', [ref.id])).rows[0]; if (!c) return undefined;
    const now = new Date(), p = await promises(tx), v = await viewerFor(tx, userId, 'record.find');
    const clocks = (await tx.query<Rows['case_clock']>('select * from app.case_clock where case_id = $1 order by kind', [c.id])).rows.map((k) => {
      const t = p.targets.get(k.target_id), used = t ? usedAt(t.hours, { minutes: k.minutes, used: Number(k.used_minutes), runningSince: k.running_since ? new Date(k.running_since) : null }, now) : Number(k.used_minutes);
      return { kind: k.kind, target: t?.name ?? '', minutes: k.minutes, used: Math.round(used), dueAt: k.due_at, warnAt: k.warn_at, metAt: k.met_at, missedAt: k.missed_at, isPaused: !k.met_at && !k.running_since };
    });
    const near = async (sql: string, more: unknown[] = []) => { const params: unknown[] = [c.id, ...more], may = clause('support_case', v, 'read', (x) => `$${params.push(x)}`); return (await tx.query<{ id: string; number: string; subject: string; status: string; opened_at: string }>(`select r.id, r.number::text, r.subject, r.status, r.opened_at from app.support_case r where r.deleted_at is null and ${sql} and ${may} order by r.opened_at desc limit 10`, params)).rows; };
    const others = c.contact_id || c.account_id ? await near('r.id <> $1 and r.merged_into_id is null and (r.contact_id = $2::uuid or r.account_id = $3::uuid)', [c.contact_id, c.account_id]) : [], joined = await near('r.merged_into_id = $1'), before = c.follows_id ? (await near('r.id = $2::uuid and r.id <> $1', [c.follows_id]))[0] : undefined, after = c.merged_into_id ? (await near('r.id = $2::uuid and r.id <> $1', [c.merged_into_id]))[0] : undefined;
    const articles = (await tx.query<{ id: string; title: string | null; helped: boolean | null; at: string; for_whom: string }>(`select a.id, (select x.title from app.article_version x where x.article_id = a.id and x.version_no = coalesce(a.live_version, x.version_no) order by x.version_no desc, x.language limit 1) as title, u.helped, u.at, a.for_whom from app.article_use u join app.article a on a.id = u.article_id where u.case_id = $1 order by u.at`, [c.id])).rows;
    const survey = (await tx.query<Rows['survey_answer']>('select * from app.survey_answer where case_id = $1', [c.id])).rows[0], asked = (await tx.query<{ at: string }>(`select created_at as at from app.activity where source = 'survey' and source_id = $1`, [c.id])).rows[0];
    const no = c.merged_into_id ? 'this case is part of another one now' : c.status === 'closed' ? 'this case is closed. Open it again first' : await rt.permissions.mayDo(tx, userId, 'case.reply', [{ ...ref, need: 'write' }]) ? 'your role does not answer cases' : null, way = no ? { why: no } : await wayBack(tx, c, userId, now);
    const macros = isDone(c) || no ? [] : (await tx.query<{ id: string; name: string }>('select id, name from app.macro where is_on order by lower(name), id limit 100')).rows;
    // Somebody who isn't in the CRM yet: one click adds them, and the case follows.
    const stranger = !c.contact_id && (c.from_address || c.from_name) ? { ...(c.from_address ? { email: c.from_address } : {}), ...(c.from_name ? { name: c.from_name } : {}) } : undefined;
    return { clocks, conversation: await conversation(tx, c, userId), canReply: 'why' in way ? { why: way.why } : { by: way.by, to: way.to, ...(way.name ? { name: way.name } : {}), ...(way.box ? { from: way.box.address } : {}) }, ...(c.answer_draft ? { answerDraft: c.answer_draft } : {}), macros,
      articles: articles.map((a) => ({ article: { type: 'article', id: a.id, name: a.title ?? '' }, helped: a.helped, forWhom: a.for_whom })), ...(survey ? { survey: { score: survey.score, words: survey.words, at: survey.at } } : asked ? { survey: { askedAt: asked.at } } : {}),
      others: others.map((o) => ({ case: line(o), status: o.status, openedAt: o.opened_at })), ...(joined.length ? { merged: joined.map(line) } : {}), ...(before ? { follows: line(before) } : {}), ...(after ? { mergedInto: line(after) } : {}), ...(stranger ? { addPerson: stranger } : {}), ...(c.escalated_at ? { escalatedAt: c.escalated_at } : {}) };
  } },
  { name: 'cases', module: 'service', on: ['contact', 'account'], async read(tx, ref, userId) {
    const v = await viewerFor(tx, userId, 'record.find'), params: unknown[] = [ref.id], may = clause('support_case', v, 'read', (x) => `$${params.push(x)}`);
    const rows = (await tx.query<{ id: string; number: string; subject: string; status: string; priority: string; opened_at: string; score: number | null }>(`select r.id, r.number::text, r.subject, r.status, r.priority, r.opened_at, s.score from app.support_case r left join app.survey_answer s on s.case_id = r.id where r.${ref.type}_id = $1 and r.deleted_at is null and r.merged_into_id is null and ${may} order by r.status in ('solved', 'closed'), r.opened_at desc limit 25`, params)).rows;
    return rows.length ? rows.map((r) => ({ case: line(r), status: r.status, priority: r.priority, openedAt: r.opened_at, ...(r.score === null ? {} : { score: r.score }) })) : undefined;
  } },
  // Whether this person can sign in to the portal, and since when nobody saw them there.
  { name: 'portal', module: 'service', on: ['contact'], async read(tx, ref) {
    const u = (await tx.query<Rows['portal_user']>('select * from app.portal_user where contact_id = $1 order by id desc limit 1', [ref.id])).rows[0];
    return u ? { portalUserId: u.id, status: u.status, email: u.email, lastSeenAt: u.last_seen_at } : undefined;
  } },
  { name: 'article', module: 'service', on: ['article'], async read(tx, ref, _userId, rt) {
    const a = (await tx.query<Rows['article'] & { site: string; languages: string[]; host: string; site_on: boolean }>('select a.*, a.check_again_on::text as check_again_on, s.name as site, s.languages, s.host, s.is_on as site_on from app.article a join app.help_site s on s.id = a.site_id where a.id = $1', [ref.id])).rows[0]; if (!a) return undefined;
    const versions = (await tx.query<{ version_no: number; language: string; title: string; body: string; made_by: string | null; made_at: string; approved_by: string | null }>('select version_no, language, title, body, made_by, made_at, approved_by from app.article_version where article_id = $1 order by version_no desc, language limit 200', [ref.id])).rows;
    const who = await whoIs(tx, versions.flatMap((x) => [{ kind: 'person', id: x.made_by }, { kind: 'agent', id: x.made_by }, { kind: 'person', id: x.approved_by }])), uses = (await tx.query<{ n: number; yes: number }>('select count(*)::int as n, count(*) filter (where helped)::int as yes from app.article_use where article_id = $1', [ref.id])).rows[0]!;
    const by = (id: string | null) => (id && who.get(id) ? who.get(id) : undefined), numbers = [...new Set(versions.map((x) => x.version_no))];
    const main = versions.find((x) => x.version_no === a.live_version && x.language === a.languages[0]) ?? versions.find((x) => x.version_no === a.live_version), link = main && a.for_whom !== 'our people' && a.site_on && rt.ports.pages ? articleLink(rt.ports.pages, await publicName(tx), { id: a.id, slug: a.slug, language: main.language, forWhom: a.for_whom, host: a.host, siteOn: true }) : undefined;
    return { site: { type: 'help_site', id: a.site_id, name: a.site }, ...(link ? { link } : {}), languages: a.languages, liveVersion: a.live_version, forWhom: a.for_whom, checkAgainOn: a.check_again_on, used: uses.n, helped: uses.yes,
      versions: numbers.map((n) => ({ version: n, isLive: n === a.live_version, texts: versions.filter((x) => x.version_no === n).map((x) => ({ language: x.language, title: x.title, body: x.body, madeAt: x.made_at, ...(by(x.made_by) ? { by: by(x.made_by) } : {}), ...(by(x.approved_by) ? { approvedBy: by(x.approved_by) } : {}) })) })) };
  } },
];
