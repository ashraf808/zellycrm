// The roles that a new customer starts with. An admin changes them or adds others at any time.
import type { Start } from '../core/runtime.ts';
import type { Work } from '../core/work.ts';

/** What everybody needs to find their way around and to talk with the agent. */
const EVERYBODY = ['me.get', 'record.find', 'record.get', 'record.history', 'record.explain_access', 'value.explain', 'file.get_link', 'job.get', 'job.pause', 'run.get', 'run.undo', 'article.find', 'metric.get', 'report.run', 'view.*', 'conversation.link_channel', 'notice.choose', 'session.end', 'approval.list', 'approval.decide', 'approval.delegate', 'approval.withdraw', 'agent.start', 'agent.stop', 'agent.request_review', 'memory.save', 'memory.delete', 'rule.propose', 'fact.propose', 'decision.find', 'usage.get'];
const RECORDS = ['record.share', 'record.unshare', 'record.restore', 'file.attach', 'link.create', 'link.end', 'account.*', 'contact.*', 'lead.create', 'lead.update', 'lead.convert', 'record.change_owner', 'activity.*', 'task.*', 'custom_record.*', 'duplicate.find', 'import.preview', 'batch.prepare'];
const TALK = ['mail.draft', 'mail.send', 'mail.file', 'meeting.find_times', 'meeting.book', 'meeting.move', 'meeting.cancel', 'consent.check', 'consent.record', 'mailbox.connect', 'mailbox.disconnect', 'thread.assign', 'chat.reply', 'chat.hand_over', 'sms.send', 'call.place', 'call.save_notes', 'meeting_page.save', 'country_rule.get'];
const SELL = ['deal.create', 'deal.update', 'deal.change_stage', 'deal.set_next_step', 'deal.list_stalled', 'deal.set_team', 'deal.set_splits', 'deal.set_products', 'forecast.explain', 'forecast.submit', 'lead.score', 'lead.route', 'assignment.accept', 'sequence.start_people', 'sequence.stop_person', 'playbook.set_step', 'price.work_out', 'quote.create', 'quote.update', 'quote.check', 'quote.submit_for_approval', 'quote.send', 'quote.withdraw', 'approval.request', 'renewal.prepare', 'renewal.open_deal', 'revenue.explain', 'what_if.try', 'what_if.make_real', 'decision.save', 'growth.find', 'bottleneck.find', 'contact.find_way', 'way.compare', 'web.read', 'source.explain', 'report.save'];
const LEAD_SALES = ['record.merge', 'duplicate.dismiss', 'forecast.adjust', 'quota.set', 'sequence.save', 'playbook.save', 'territory.draft', 'territory.preview', 'territory.apply', 'meeting_page.save', 'template.save', 'goal.set', 'goal.plan', 'plan.start', 'play_test.*', 'growth.prove', 'learned_rule.list', 'contract.create', 'contract.amend', 'contract.end', 'dashboard.save', 'delivery.save', 'batch.run', 'export.start', 'import.start', 'user.deactivate', 'automation.test', 'automation.propose', 'automation.list_runs', 'automation.pause', 'automation.retry', 'automation.stop_run', 'sample.judge', 'review.decide'];
const HELP = ['case.*', 'macro.run', 'survey.send', 'article.draft', 'portal_user.invite', 'consent.record'];
const LEAD_SERVICE = ['queue.save', 'service_target.save', 'work_hours.save', 'macro.save', 'help_site.save', 'portal_user.switch_off', 'article.publish', 'template.save', 'dashboard.save', 'delivery.save', 'record.merge', 'duplicate.dismiss', 'export.start', 'automation.test', 'automation.propose', 'automation.list_runs', 'automation.pause', 'automation.retry', 'automation.stop_run', 'sample.judge', 'review.decide'];
const MARKET = ['segment.*', 'campaign.save', 'mailing.*', 'domain.check', 'form.save', 'form.publish', 'page.save', 'page.publish', 'source.explain', 'template.save', 'sequence.save', 'import.start', 'export.start', 'report.save', 'dashboard.save', 'delivery.save', 'web.read', 'play_test.*', 'consent.check', 'country_rule.get'];
/** The agent does the work of its person, so it needs what people need. It never touches roles, keys, limits or its own rules. */
const AGENT = [...EVERYBODY, ...RECORDS, ...TALK, ...SELL, ...LEAD_SALES, ...HELP, ...LEAD_SERVICE, ...MARKET, 'setup.propose', 'setup.apply', 'care.*', 'sync.status', 'sync.resolve', 'sync.pause', 'field_map.propose', 'field_map.save', 'migration.prepare', 'migration.compare', 'field.create', 'field.update', 'object.create', 'object.update', 'layout.update', 'validation_rule.save', 'record.delete', 'automation.*', 'privacy.find', 'privacy.correct', 'audit.search', 'forecast.*', 'product.save', 'price.set', 'price_book.save', 'bundle.save', 'pipeline.update', 'routing_rule.save', 'score_model.publish', 'metric.save', 'tenant.set_flag'];

const unique = (...lists: string[][]) => [...new Set(lists.flat())];
export const ROLES: readonly { name: string; actions: string[]; reach: 'own' | 'team' | 'managed' | 'all'; hidden?: string[] }[] = [
  { name: 'Admin', actions: ['*'], reach: 'all' },
  { name: 'Sales manager', actions: unique(EVERYBODY, RECORDS, TALK, SELL, LEAD_SALES), reach: 'managed' },
  { name: 'Sales', actions: unique(EVERYBODY, RECORDS, TALK, SELL), reach: 'own', hidden: ['product.cost', 'quote.margin'] },
  { name: 'Service manager', actions: unique(EVERYBODY, RECORDS, TALK, HELP, LEAD_SERVICE), reach: 'all', hidden: ['product.cost', 'quote.margin'] },
  { name: 'Service', actions: unique(EVERYBODY, RECORDS, TALK, HELP), reach: 'own', hidden: ['product.cost', 'quote.margin'] },
  { name: 'Marketing', actions: unique(EVERYBODY, RECORDS, MARKET), reach: 'all', hidden: ['product.cost', 'quote.margin'] },
  { name: 'Reader', actions: EVERYBODY.filter((a) => !['agent.start', 'memory.save', 'rule.propose', 'fact.propose'].includes(a)), reach: 'all', hidden: ['product.cost', 'quote.margin'] },
  { name: 'Agent', actions: unique(AGENT), reach: 'own' },
];
export async function setUpAccess(w: Work, start: Start): Promise<void> {
  for (const r of ROLES) {
    const id = await w.add('role', { name: r.name, actions: r.actions, reach: r.reach, hidden_fields: r.hidden ?? [] });
    if (r.name === 'Admin') await w.add('user_role', { user_id: start.adminId, role_id: id });
  }
  await w.add('sign_in_rule', {});
}
