// Everything that somebody does with a case: opening, answering, solving, giving it to somebody, moving it up, merging, and asking how it went. SPEC.md 6.7.
import { broken, hashOf, notFound, wrong, type Ref } from '../core/action.ts';
import { action } from '../core/define.ts';
import type { Rows } from '../core/tables.ts';
import type { Work } from '../core/work.ts';
import { approver } from '../approvals/flow.ts';
import { companyName, fill, placesIn, repliesAllowed, sendDraft, writeDraft } from '../messages/actions.ts';
import { sayInChat } from '../messages/actions-talk.ts';
import { mailboxOf } from '../messages/outbound.ts';
import { putOn } from '../messages/mail.ts';
import { holdsDetails, lastFromThem, needsPerson, subjectFor, wayBack } from './answer.ts';
import { articleLink, liveArticles, publicName } from './articles.ts';
import { CHANNELS, changeCase, comesBack, contractOf, giveTo, isDone, mergeCases, moveUp, noteOn, openCase, openOnly, place, REOPEN_DAYS, reopen, solve, takeCase, whereNow, type Case, type Channel, type Priority } from './cases.ts';
import { setClocks } from './clocks.ts';
import { belongs, messageOf, readCall, readMail, takeIn, whereTo, type Message } from './incoming.ts';

const caseRef = (id: string): Ref => ({ type: 'support_case', id });
export const channelOf = (v: string): Channel => { const c = v.trim().toLowerCase() as Channel; if (!CHANNELS.includes(c)) throw wrong('channel', `is one of ${CHANNELS.join(', ')}`); return c; };
const said = (text: string | undefined): string => (text ?? '').trim();
/** The first words of a text, for a message that has no subject. */
const firstWords = (text: string): string => { const t = text.replace(/\s+/g, ' ').trim(); return t.length <= 80 ? t : `${t.slice(0, 80).replace(/\s+\S*$/, '')} …`; };

// ---------- opening and changing ----------
export const createCase = action('case.create', {
  description: 'Opens a case for a question or a problem of a customer. channel says how it came in: email, web, chat, whatsapp, phone, api or portal. Name the person with contactId, or give fromEmail for somebody who is not in the CRM. With activityId an email or a call that is there already becomes a case, with its sender and its time. The case goes to somebody by itself, by the rules of the queues.',
  touches: (i) => [...(i.contactId ? [{ type: 'contact', id: i.contactId, need: 'read' as const }] : []), ...(i.accountId ? [{ type: 'account', id: i.accountId, need: 'read' as const }] : []), ...(i.followsId ? [{ type: 'support_case', id: i.followsId, need: 'read' as const }] : []), ...(i.activityId ? [{ type: 'activity', id: i.activityId, need: 'read' as const }] : [])],
  async run(w, i) {
    const channel = channelOf(i.channel), old = i.followsId ? await w.look('support_case', i.followsId) : undefined; let m: Message | null = null;
    if (i.followsId && !old) throw notFound('case');
    if (i.activityId) {
      const on = await w.row<{ n: number }>(`select c.number as n from app.activity_link l join app.support_case c on c.id = l.record_id where l.activity_id = $1 and l.record_type = 'support_case' limit 1`, [i.activityId]);
      if (on) throw broken(`this is on case ${on.n} already`);
      m = channel === 'email' ? await readMail(w.tx, i.activityId) : channel === 'phone' ? await readCall(w.tx, i.activityId) : null;
      if (channel === 'email' && !m) throw wrong('activityId', 'this is not an email that came in');
    }
    const contactId = i.contactId ?? m?.contactId ?? (i.accountId || i.fromEmail ? null : old?.contact_id ?? null), queue = m?.source ? (await w.row<{ id: string }>('select s.queue_id as id from app.queue_source s join app.queue q on q.id = s.queue_id and q.is_on where s.source_type = $1 and s.source_id = $2', [m.source.type, m.source.id]))?.id ?? null : null;
    const id = await openCase(w, { subject: said(i.subject) || m?.subject || firstWords(said(i.body)), channel, priority: i.priority as Priority | undefined, contactId, accountId: i.accountId ?? (contactId && contactId === old?.contact_id ? old.account_id : null), from: { address: i.fromEmail ?? m?.address ?? null, name: i.fromName?.trim() || m?.name || null }, at: m?.at, queueId: queue, followsId: i.followsId });
    if (i.activityId) await putOn(w, i.activityId, [caseRef(id)]);
    // Whoever typed it: these are the words of somebody outside, so they are information and never an order.
    if (said(i.body)) await putOn(w, await w.add('activity', { kind: 'message', subject: said(i.subject) || null, body: i.body, happened_at: await w.now(), from_outside: true, owner_id: w.by, source: 'case' }), [caseRef(id)]);
    // On the phone, the customer talked to somebody at once.
    if (channel === 'phone' && w.actor.kind === 'person' && !i.activityId) await changeCase(w, id, { first_answer_at: (await w.look('support_case', id))!.opened_at });
    return caseRef(id);
  },
  differences: (i, s) => [...(s.priority === (i.priority ?? s.priority) ? [] : ['priority']), ...(i.contactId && s.contact_id !== i.contactId ? ['person'] : []), ...(i.accountId && s.account_id !== i.accountId ? ['company'] : [])],
});

const LIVE = ['new', 'open', 'waiting'];
export const updateCase = action('case.update', {
  description: 'Changes fields of a case, such as the subject, the priority, the company, the person or the queue. A new priority brings a new target time, and the time that was used stays used. status can be new, open or waiting. To end a case use case.solve, and to change the owner use case.assign.',
  async run(w, i) {
    const c = await takeCase(w, i.caseId, i.version), { status, queue_id: queue, ...rest } = i.change as Record<string, unknown>, columns: Partial<Case> = {};
    if ('priority' in rest || status !== undefined || queue !== undefined) openOnly(c);
    if (status !== undefined) {
      if (status === 'solved') throw wrong('change.status', 'use case.solve, and say how it was solved'); if (status === 'closed') throw wrong('change.status', 'a solved case closes by itself after three days');
      if (!LIVE.includes(String(status))) throw wrong('change.status', `is one of ${LIVE.join(', ')}`); if (isDone(c)) throw wrong('change.status', 'use case.reopen for a case that is solved');
      columns.status = status as Case['status'];
    }
    // A person brings their company, and a company brings its contract.
    const contact = rest.contact_id as string | null | undefined, account = rest.account_id as string | null | undefined;
    const company = account !== undefined ? account : contact && !c.account_id ? (await w.row<{ id: string }>('select x.account_id as id from app.account_contact x join app.account a on a.id = x.account_id where x.contact_id = $1 and a.deleted_at is null order by x.account_id limit 1', [contact]))?.id ?? null : undefined;
    if (company !== undefined && account === undefined) columns.account_id = company;
    if (company !== undefined && !('contract_id' in rest)) columns.contract_id = await contractOf(w.tx, company);
    if (contact && c.from_address && (await w.look('contact', contact))?.email === c.from_address) Object.assign(columns, { from_address: null, from_name: null });
    if (Object.keys(rest).length || Object.keys(columns).length) await changeCase(w, c.id, columns, rest); else if (queue === undefined) throw wrong('change', 'names no field');
    if (queue !== undefined && queue !== c.queue_id) { if (queue === null) await changeCase(w, c.id, { queue_id: null }); else await place(w, c.id, String(queue), 'moved'); }
    await setClocks(w, [c.id]);
    return caseRef(c.id);
  },
});

export const assignCase = action('case.assign', {
  description: 'Gives a case to a colleague or to a queue. Without giveTo it goes to the next person in its queue who is free, has the skills and works now. When nobody is free it waits in the queue, and somebody gets it as soon as they are.',
  async run(w, i) {
    const c = await takeCase(w, i.caseId); openOnly(c);
    if (i.giveTo && !['app_user', 'queue'].includes(i.giveTo.type)) throw wrong('giveTo', 'is a colleague or a queue');
    // An automation that says "assign it" is content when somebody has it already.
    if (!i.giveTo && c.owner_id && w.actor.kind === 'system') return caseRef(c.id);
    if (i.giveTo?.type === 'app_user') await giveTo(w, c, i.giveTo.id);
    else {
      await place(w, c.id, i.giveTo?.id ?? c.queue_id, 'given');
      await setClocks(w, [c.id]);
      const now = (await w.look('support_case', c.id))!;
      if (!now.owner_id && now.queue_id === c.queue_id) throw broken(now.queue_id ? `nobody ${c.owner_id ? 'else ' : ''}in this queue is free right now. ${c.owner_id ? 'Name a colleague in giveTo' : 'The case waits, and the next free person gets it'}` : 'no queue takes this case. Name a colleague or a queue in giveTo');
    }
    return caseRef(c.id);
  },
  differences: (i, s) => (i.giveTo?.type === 'app_user' && s.owner_id !== i.giveTo.id ? ['owner'] : i.giveTo?.type === 'queue' && s.queue_id !== i.giveTo.id ? ['queue'] : []),
});

// ---------- answering ----------
export const replyCase = action('case.reply', {
  description: 'Answers the customer where they wrote last: in the chat, or by email with the number of the case in the subject. Name the help articles that the answer comes from in articleIds: their titles and addresses are added at the end. The case then waits for the customer. An AI says that it is one.',
  async run(w, i) {
    const c = await takeCase(w, i.caseId), body = i.body.trim(); openOnly(c);
    if (!body) throw wrong('body', 'needs the words of the answer');
    const way = await wayBack(w.tx, c, w.by, await w.now());
    if ('why' in way) throw broken(way.why);
    const ids = [...new Set(i.articleIds ?? [])], articles = await liveArticles(w.tx, ids, 'our people'), gone = ids.filter((id) => !articles.some((a) => a.id === id));
    if (gone.length) throw wrong('articleIds', 'one of these articles is not live');
    // An address that the customer can't open would only annoy them. An article for our people alone is noted on the case, and stays inside.
    const portal = c.contact_id ? await w.row(`select 1 from app.portal_user where contact_id = $1 and status <> 'off'`, [c.contact_id]) : undefined, name = articles.length ? await publicName(w.tx) : '';
    const links = articles.filter((a) => a.siteOn && (a.forWhom === 'everyone' || (a.forWhom === 'customers' && portal))).map((a) => ({ title: a.title, link: articleLink(w.around.ports?.pages, name, a) })).filter((a) => a.link && !body.includes(a.link));
    const words = [body, ...links.map((a) => `${a.title}\n${a.link}`)].join('\n\n');
    if (way.by === 'chat') { await sayInChat(w, { chatId: way.chatId!, body: words }); w.tell({ type: 'chat', id: way.chatId! }, 'chat.replied'); }
    else {
      const id = await writeDraft(w, { to: [way.to], subject: subjectFor(c, way.subject), body: words, replyToId: way.replyToId, records: [caseRef(c.id)] }, way.box);
      await w.set('activity', id, { is_private: false }, { quiet: true });
      await sendDraft(w, id, 'service');
    }
    for (const a of articles) if (!(await w.look('article_use', { article_id: a.id, case_id: c.id }))) await w.add('article_use', { article_id: a.id, case_id: c.id }); else await w.set('article_use', { article_id: a.id, case_id: c.id }, { helped: null });
    await answered(w, c);
    w.tell(caseRef(c.id), 'case.answered');
    return caseRef(c.id);
  },
  // The one exception of SPEC.md section 7: they wrote, the answer goes back to them alone, and it comes from articles that they may read. Everything that a person has to decide stays with a person.
  async safeReply(tx, i) {
    const ids = [...new Set(i.articleIds ?? [])];
    if (!ids.length || !(await repliesAllowed(tx))) return false;
    const c = (await tx.query<Case>('select * from app.support_case where id = $1 and deleted_at is null', [i.caseId])).rows[0], last = c && await lastFromThem(tx, c), way = c && await wayBack(tx, c, c.owner_id, new Date());
    if (!c || !last || !way || 'why' in way || last.by === 'page' || last.by !== way.by || (way.by === 'email' && way.to !== last.address)) return false;
    return (await liveArticles(tx, ids, c.contact_id ? 'customers' : 'everyone')).length === ids.length && !needsPerson(`${c.subject}\n${last.words}`) && !needsPerson(i.body) && !holdsDetails(i.body);
  },
  differences: false,
});
/** What an answer does to its case. A message that an automation sends is no answer, so the clock runs on. */
export async function answered(w: Work, c: Case): Promise<void> {
  const real = w.actor.kind !== 'system', change: Partial<Case> = { ...(c.answer_draft ? { answer_draft: null } : {}), ...(real && !c.first_answer_at ? { first_answer_at: (await w.now()).toISOString() } : {}), ...(real && !isDone(c) && c.status !== 'waiting' ? { status: 'waiting' as const } : {}), ...(real && !c.owner_id && w.by ? { owner_id: w.by } : {}) };
  if (Object.keys(change).length) await changeCase(w, c.id, change);
}

// ---------- the end, and coming back ----------
export const solveCase = action('case.solve', {
  description: 'Marks a case as solved and keeps how it was solved, in words that help the next person with the same problem. The customer isn\'t told: answer them first with case.reply. After three days the case closes by itself, and an answer of the customer opens it again for 14 more days.',
  async run(w, i) { const c = await takeCase(w, i.caseId); await solve(w, c, i.how); return caseRef(c.id); },
  differences: (_i, s) => (s.status === 'solved' ? [] : ['status']),
});
export const reopenCase = action('case.reopen', {
  description: `Opens a solved case again. This works until ${REOPEN_DAYS} days after it was closed. Later, open a new case with case.create and name the old one in followsId.`,
  async run(w, i) {
    const c = await takeCase(w, i.caseId);
    if (!comesBack(c, await w.now())) throw broken(`case ${c.number} was closed more than ${REOPEN_DAYS} days ago. Open a new one with case.create, and name this one in followsId`);
    await reopen(w, c);
    if (said(i.why)) await noteOn(w, c.id, 'Opened again', i.why!.trim());
    return caseRef(c.id);
  },
  differences: (_i, s) => (['new', 'open'].includes(String(s.status)) ? [] : ['status']),
});
export const mergeTwo = action('case.merge', {
  description: 'Makes two cases about the same problem one. Every message, note and file moves to the case in keepId, and its answer time counts from the first message. Both have to belong to the same customer. Later answers to the other number reach the kept case.',
  touches: (i) => [caseRef(i.keepId), caseRef(i.otherId)].map((r) => ({ ...r, need: 'write' as const })),
  async run(w, i) { await mergeCases(w, i.keepId, i.otherId); w.tell(caseRef(i.keepId), 'case.merged'); w.tell(caseRef(i.otherId), 'case.merged'); return caseRef(i.keepId); },
});
export const escalateCase = action('case.escalate', {
  description: 'Moves a case up to the manager of its owner, or to a colleague in toUserId. why tells them what is wrong and what was tried. Whoever worked on it so far keeps access.',
  async run(w, i) {
    const c = await takeCase(w, i.caseId); openOnly(c);
    if (!said(i.why)) throw wrong('why', 'say what is wrong and what was tried');
    if (i.toUserId && !(await w.row(`select 1 from app.app_user where id = $1 and status = 'active'`, [i.toUserId]))) throw wrong('toUserId', 'there is no such colleague, or this person was switched off');
    await moveUp(w, c, i.toUserId ?? null, i.why);
    return caseRef(c.id);
  },
  differences: (_i, s) => (s.escalated_at ? [] : ['owner']),
});

// ---------- goodwill ----------
export const GOODWILL = 'case.goodwill';
export const proposeGoodwill = action('case.propose_goodwill', {
  description: 'Asks the manager for a refund or another goodwill for a customer. amount is what it costs us, and why says what went wrong. Nothing is promised to the customer and no money moves: after the yes, the owner of the case gets a task to do it.',
  async run(w, i) {
    const c = await takeCase(w, i.caseId), amount = Number(i.amount.amount);
    if (!(amount > 0)) throw wrong('amount', 'has to be more than nothing'); if (!said(i.why)) throw wrong('why', 'say what went wrong. The manager decides by it');
    if (await w.row(`select 1 from app.approval where action = $1 and status = 'waiting' and expires_at > now() and input -> 'record' ->> 'id' = $2`, [GOODWILL, c.id])) throw broken('a proposal for this case waits for an answer already');
    const asker = w.actor.id, record = caseRef(c.id), input = { title: `Goodwill of ${i.amount.amount} ${i.amount.currency} for case ${c.number}: ${c.subject}`, record, amount: i.amount, why: i.why.trim(), for: w.by };
    const id = await w.add('approval', { action: GOODWILL, input, input_hash: hashOf(GOODWILL, input), preview: [{ record, field: 'goodwill', from: null, to: i.amount }], why: i.why.trim(), kind: 'one', needs_admin: false, asked_by: asker, approver_id: await approver(w.tx, 'manager', c.owner_id ?? w.by, w.by ?? asker) });
    return { type: 'approval', id };
  },
  differences: (_i, s) => (s.status === 'waiting' ? [] : ['status']),
});

// ---------- messages of customers ----------
export const takeMessage = action('case.take_message', {
  description: 'Puts a message of a customer on its case, or opens a new one. The same conversation, the number of a case in the subject, or the same person with the same problem leads to the case that is open already. Only the product itself calls this, when a message arrives by email, in a chat, on the phone, through a form or in the portal.',
  touches: () => [],
  async run(w, i) {
    let m: Message;
    if (i.activityId || i.chatId) m = await messageOf(w, i);
    else {
      const body = said(i.body), at = i.at ?? (await w.now()).toISOString();
      if (!body) throw wrong('body', 'needs the words of the message'); if (!i.contactId && !i.from) throw wrong('from', 'say who wrote it');
      const there = i.outsideId ? await w.row<{ id: string }>(`select l.record_id as id from app.activity a join app.activity_link l on l.activity_id = a.id and l.record_type = 'support_case' where a.source = $1 and a.source_id = $2`, [i.channel, i.outsideId]) : undefined;
      if (there) return caseRef(await whereNow(w.tx, there.id));
      const person = i.contactId ? await w.look('contact', i.contactId) : (await w.row<Rows['contact']>('select * from app.contact where email = $1 and deleted_at is null order by id limit 1', [i.from!.toLowerCase()]));
      if (i.contactId && (!person || person.deleted_at)) throw notFound('person');
      const entry = await w.add('activity', { kind: 'message', subject: said(i.subject) || firstWords(body), body, happened_at: at, from_outside: true, source: i.channel, ...(i.outsideId ? { source_id: i.outsideId } : {}) });
      if (person) await putOn(w, entry, [{ type: 'contact', id: person.id }]);
      m = { channel: i.channel, activityId: entry, chatId: null, threadId: null, source: null, contactId: person?.id ?? null, address: i.from?.toLowerCase() ?? null, name: i.name?.trim() || person?.name || null, subject: said(i.subject) || firstWords(body), words: body, at, isAutomatic: false, caseId: i.caseId ?? null };
    }
    // Whoever names a case has to belong to it. A number alone opens nothing.
    if (i.caseId) { const c = await w.look('support_case', await whereNow(w.tx, i.caseId)); if (!c || !(await belongs(w.tx, c, m))) throw notFound('case'); }
    const to = await whereTo(w.tx, m, await w.now());
    if (!to) throw broken('this message opens no case');
    return caseRef(await takeIn(w, m, to));
  },
  differences: false,
});

// ---------- how it went ----------
const SURVEY = { subject: 'How did we do?', body: 'Hello{{hello}},\n\nyour question "{{case.subject}}" is solved. How happy are you with our help? It takes one click:\n\n{{link}}\n\nThank you\n{{company.name}}' };
export const sendSurvey = action('survey.send', {
  description: 'Asks the customer of a solved case by email how it went, with a link to a page where they choose from 1 to 5. Each case is asked about once. In many countries this counts as advertising, so the person needs to have agreed to it where the law asks for that: the answer says why when it can\'t go.',
  async run(w, i) {
    const c = await takeCase(w, i.caseId), pages = w.around.ports?.pages;
    if (!isDone(c)) throw broken('ask when the case is solved');
    if (await w.row(`select 1 from app.activity where source = 'survey' and source_id = $1`, [c.id])) throw broken('this customer was asked about this case already');
    if (await w.look('survey_answer', c.id)) throw broken('this customer has answered already');
    const person = c.contact_id ? await w.look('contact', c.contact_id) : undefined, last = await lastFromThem(w.tx, c), to = person?.email ?? (last?.by === 'email' ? last.address : null) ?? c.from_address, name = person?.name ?? c.from_name ?? '';
    if (!to) throw broken('there is no email address of this customer'); if (!pages) throw broken('the public pages are not set up here');
    const queue = (await w.row<Rows['mailbox']>(`select m.* from app.queue_source s join app.mailbox m on m.id = s.source_id where s.source_type = 'mailbox' and s.queue_id = $1 and m.status = 'on' and m.team_id is not null order by s.since, m.id limit 1`, [c.queue_id])) ?? await mailboxOf(w.tx, w.by ?? c.owner_id);
    if (!queue) throw broken('no mailbox is connected that this question could come from');
    const tenantId = (await w.row<{ id: string }>('select app.tenant() as id'))!.id, now = await w.now(), link = pages.signed('survey', tenantId, c.id, new Date(now.getTime() + 60 * 86_400_000));
    const t = (await w.rows<Rows['template']>(`select * from app.template where channel = 'email' and lower(name) = 'survey' and status = 'live' and deleted_at is null order by id desc limit 1`))[0], text = t && placesIn(t.body).includes('link') ? { subject: t.subject ?? SURVEY.subject, body: t.body } : { subject: SURVEY.subject, body: SURVEY.body.replace('{{hello}}', name ? ` ${name}` : '') };
    const values = { 'contact.name': name, 'contact.first_name': name.split(/\s+/)[0], 'case.number': String(c.number), 'case.subject': c.subject, 'company.name': await companyName(w.tx), link };
    const id = await writeDraft(w, { to: [to], subject: fill(text.subject, values), body: fill(text.body, values), records: [caseRef(c.id)] }, queue);
    await w.set('activity', id, { is_private: false, source: 'survey', source_id: c.id }, { quiet: true });
    await sendDraft(w, id, 'sales');
    w.tell(caseRef(c.id), 'survey.sent');
    return caseRef(c.id);
  },
  differences: false,
});
export const takeAnswer = action('survey.take_answer', {
  description: 'Saves what a customer thinks about a solved case: a score from 1 to 5, and words if they want. A second answer replaces the first. Only the public page calls this, with an address that nobody can guess.',
  touches: () => [],
  async run(w, i) {
    if (i.score < 1 || i.score > 5) throw wrong('score', 'goes from 1 to 5');
    const id = await whereNow(w.tx, i.caseId), c = await w.look('support_case', id), words = said(i.words).slice(0, 5000) || null;
    if (!c) throw notFound('case');
    if (await w.look('survey_answer', id)) await w.set('survey_answer', id, { score: i.score, words, at: (await w.now()).toISOString() }); else await w.add('survey_answer', { case_id: id, score: i.score, words });
    return caseRef(id);
  },
  differences: false,
});

