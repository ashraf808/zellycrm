// One rule for each kind of record: who reaches it, and who may change it. Both questions of the permission service read this list, so a list and a single record always say the same.
import { isCustom, tableOf } from '../core/names.ts';
import { tables, type TableName } from '../core/tables.ts';
import type { Viewer } from './lists.ts';

export type Level = 'read' | 'write';
export type Rule =
  /** Its owner, everybody whose records reach includes the owner, and whoever got it by a rule, a team, a territory or by hand. */
  | { by: 'owner' }
  /** Like the record that it belongs to. */
  | { by: 'parent'; column: string; to: string }
  /** Like any of the records that it hangs on, or its own person. */
  | { by: 'links'; table: TableName; column: string; person: string; hidden?: string }
  /** Two columns say which record it belongs to: record_type and record_id. */
  | { by: 'record'; type?: string; id?: string }
  /** A link between two records: whoever reaches both. Changing it needs the record where it begins. */
  | { by: 'ends' }
  /** One person keeps it and may share it. */
  | { by: 'shared' }
  /** Only for this person, or for somebody with the right. */
  | { by: 'self'; column: string; right?: string }
  /** Only for somebody who may use this action. */
  | { by: 'right'; right: string }
  /** Settings that everybody has to see, such as stages and products. Changing them needs the right action anyway. */
  | { by: 'everybody' };

const parent = (column: string, to: string): Rule => ({ by: 'parent', column, to }), right = (name: string): Rule => ({ by: 'right', right: name }), all: Rule = { by: 'everybody' }, owner: Rule = { by: 'owner' };
export const RULES: Readonly<Partial<Record<TableName, Rule>>> = {
  account: owner, contact: owner, lead: owner, deal: owner, support_case: owner, custom_record: owner,
  quote: parent('deal_id', 'deal'), quote_version: parent('quote_id', 'quote'), quote_line: parent('quote_id', 'quote'), signature: parent('quote_id', 'quote'), contract: parent('account_id', 'account'), subscription: parent('contract_id', 'contract'), revenue_change: parent('account_id', 'account'), renewal: parent('contract_id', 'contract'),
  deal_stage_history: parent('deal_id', 'deal'), deal_product: parent('deal_id', 'deal'), deal_member: parent('deal_id', 'deal'), deal_split: parent('deal_id', 'deal'), deal_playbook: parent('deal_id', 'deal'), deal_credit: parent('deal_id', 'deal'), pipeline_snapshot: parent('deal_id', 'deal'),
  account_contact: parent('account_id', 'account'), account_territory: parent('account_id', 'account'), outside_object: parent('account_id', 'account'), case_clock: parent('case_id', 'support_case'), survey_answer: parent('case_id', 'support_case'), article_use: parent('case_id', 'support_case'),
  activity: { by: 'links', table: 'activity_link', column: 'activity_id', person: 'owner_id', hidden: 'is_private' }, activity_link: parent('activity_id', 'activity'), file: { by: 'links', table: 'file_link', column: 'file_id', person: 'made_by' }, file_link: parent('file_id', 'file'),
  outbound: parent('activity_id', 'activity'), meeting: parent('activity_id', 'activity'), meeting_guest: parent('activity_id', 'activity'), mail_message: parent('activity_id', 'activity'), phone_call: parent('activity_id', 'activity'), chat_message: parent('chat_id', 'chat'),
  link: { by: 'ends' }, value_source: { by: 'record' }, value_label: { by: 'record' }, record_share: { by: 'record' }, field_change: { by: 'record' }, record_score: { by: 'record' }, memory: { by: 'record' },
  report: { by: 'shared' }, dashboard: { by: 'shared' }, saved_view: { by: 'shared' }, dashboard_tile: parent('dashboard_id', 'dashboard'), report_delivery: right('delivery.save'),
  what_if: { by: 'self', column: 'owner_id' }, conversation: { by: 'self', column: 'user_id' }, message: parent('conversation_id', 'conversation'), notice: { by: 'self', column: 'user_id' }, notice_choice: { by: 'self', column: 'user_id' }, device: { by: 'self', column: 'user_id' }, channel_identity: { by: 'self', column: 'user_id' },
  agent_run: { by: 'self', column: 'for_user_id', right: 'agent.save' }, agent_step: parent('run_id', 'agent_run'), job: { by: 'self', column: 'for_user_id', right: 'audit.search' }, user_session: { by: 'self', column: 'user_id', right: 'user.update' }, assignment: { by: 'self', column: 'user_id', right: 'lead.route' }, mailbox: { by: 'self', column: 'user_id', right: 'mailbox.connect' },
  stand_in: { by: 'self', column: 'user_id', right: 'user.update' }, forecast: { by: 'self', column: 'user_id', right: 'forecast.adjust' }, quota: { by: 'self', column: 'user_id', right: 'quota.set' }, growth_move: right('plan.start'),
  app_user: all, team: all, role: all, user_role: all, pipeline: all, stage: all, product: all, bundle_item: all, price_book: all, price: all, price_tier: all, label: all, link_type: all, object_type: all, field_def: all, layout: all, validation_rule: all, queue: all, queue_member: all, queue_source: all, macro: all, skill: all, user_skill: all,
  template: all, campaign: all, segment: all, sequence: all, sequence_step: all, playbook: all, playbook_step: all, help_site: all, article: all, article_version: all, metric: all, meeting_page: all, service_target: all, work_hours: all, holiday: all, goal: all, growth_plan: all, territory_plan: all, territory: all, territory_member: all, fx_rate: all, score_model: all,
  routing_rule: all, approval_policy: all, discount_rule: all, agent: all, agent_level: all, agent_version: all, tenant: all, tenant_flag: all, decision: all, form: all, form_version: all, landing_page: all, automation: all, automation_version: all, play_test: all, learned_rule: all, sending_domain: all, instruction: all, mailing: all, mailing_version: all, duplicate_rule: all,
  automation_run: right('automation.list_runs'), automation_step: right('automation.list_runs'), form_entry: right('form.save'), mailing_person: right('mailing.prepare'), segment_person: right('segment.save'), sequence_person: right('sequence.start_people'),
  sharing_rule: right('sharing_rule.save'), sign_in_provider: right('sign_in.set_provider'), sign_in_rule: right('sign_in.set_rules'), directory_group: right('directory.map_group'), directory_member: right('directory.map_group'), support_grant: right('support.allow'), bill: right('usage.get'), bill_line: right('usage.get'), customer_check: right('tenant.suspend'), usage_day: right('usage.get'),
  api_client: right('api_client.create'), webhook: right('webhook.save'), webhook_delivery: right('webhook.save'), connection: right('sync.status'), connection_use: right('sync.status'), crm_link: right('sync.status'), sync_change: right('sync.status'), field_map: right('sync.status'), sync_cursor: right('sync.status'), migration: right('migration.run'), migration_check: right('migration.run'),
  legal_hold: right('hold.place'), privacy_request: right('privacy.find'), retention_rule: right('retention.set'), sandbox: right('sandbox.create'), release: right('release.compare'), tenant_key: right('key.change'), log_stream: right('log_stream.save'), restore_job: right('tenant.restore'), tenant_export: right('tenant.export_all'),
  change_sample: right('sample.judge'), model_call: right('agent.save'), correction: right('agent.save'), agent_test: right('agent.test'), agent_test_run: right('agent.test'), review_request: { by: 'self', column: 'reviewer_id', right: 'agent.save' }, web_page: right('web.read'), sharing_agreement: right('learning.share'), care_run: right('care.report'), care_report: right('care.report'), update_ring: right('update.move_ring'), setup_answer: right('setup.answer'),
  import_job: { by: 'self', column: 'made_by', right: 'audit.search' }, import_row: right('import.start'), export_job: { by: 'self', column: 'made_by', right: 'audit.search' }, duplicate_pair: right('duplicate.find'), listener_try: right('audit.search'), portal_user: right('portal_user.invite'), consent: { by: 'parent', column: 'person_id', to: 'person' }, do_not_contact: right('consent.record'),
  approval: right('approval.list'), approval_request: { by: 'record' }, approval_step: parent('request_id', 'approval_request'), chat: { by: 'owner' }, mail_thread: right('mail.file'), touch: right('source.explain'), account_without: right('growth.prove'), way_belief: right('way.compare'), play_result: right('growth.prove'),
};
/** Kinds with an owner whose reach is worked out ahead in app.record_access. */
export const REACHED: ReadonlySet<string> = new Set(['account', 'contact', 'lead', 'deal', 'support_case']);
/** Kinds that follow their deal or company, and that can also be shown to one more person by themselves, such as somebody whose yes they need. */
export const ALSO_GIVEN: ReadonlySet<string> = new Set(['quote', 'contract']);
const safe = (name: string) => { if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`not a name: ${name}`); return name; };
export const ruleOf = (type: string): Rule | undefined => RULES[tableOf(type)];

/** The rule as a condition over one row. p puts a value into the list of parameters and gives back its place. */
export function clause(type: string, v: Viewer, level: Level, p: (x: unknown) => string, row = 'r', deep = 0): string {
  const may = reachClause(type, v, level, p, row, deep);
  // A label on the whole record, such as confidential, hides it from everybody whose roles are not on the list.
  return !v.labels || may === 'false' || !tables[tableOf(type)].key.includes('id') ? may
    : `(${may} and not exists (select 1 from app.value_label v${deep} join app.label n${deep} on n${deep}.name = v${deep}.label where v${deep}.record_type = '${safe(type)}' and v${deep}.record_id = ${row}.id and v${deep}.field = '*' and not n${deep}.roles && ${p(v.roles)}::uuid[]))`;
}
function reachClause(type: string, v: Viewer, level: Level, p: (x: unknown) => string, row: string, deep: number): string {
  const rule = ruleOf(type), can = (action: string) => v.can?.(action) ?? v.seesAll, me = () => `${p(v.self ?? null)}::uuid`;
  if (!rule || deep > 4) return 'false';                                       // a kind without a rule stays closed until somebody thinks about it
  switch (rule.by) {
    case 'everybody': return 'true';
    case 'right': return can(rule.right) ? 'true' : 'false';
    case 'self': return rule.right && can(rule.right) && (level === 'read' || v.seesAll) ? 'true' : `${row}."${rule.column}" = ${me()}`;
    case 'shared': return v.seesAll ? 'true' : level === 'write' ? `${row}.owner_id = ${me()}` : `(${row}.owner_id = ${me()} or ${row}.shared_with && ${p(v.groups)}::uuid[])`;
    case 'owner': {
      if (v.seesAll) return 'true';
      const mine = `coalesce(${row}.owner_id = any (${p(v.owners)}::uuid[]), false)`;
      if (type === 'chat') return `(${mine} or ${row}.owner_id is null or exists (select 1 from app.contact c${deep} where c${deep}.id = ${row}.contact_id and ${clause('contact', v, level, p, `c${deep}`, deep + 1)}))`;
      return `(${mine} or exists (select 1 from app.record_access a where a.record_type = '${safe(type)}' and a.record_id = ${row}.id and a.group_id = any (${p(v.groups)}::uuid[])${level === 'write' ? ` and a.access = 'write'` : ''}))`;
    }
    case 'parent': {
      if (rule.to === 'person') return v.seesAll ? 'true' : `(${there('contact', `${row}."${rule.column}"`, v, level, p, deep)} or ${there('lead', `${row}."${rule.column}"`, v, level, p, deep)})`;
      const above = there(rule.to, `${row}."${rule.column}"`, v, level, p, deep);
      return !ALSO_GIVEN.has(type) || v.seesAll ? above : `(${above} or exists (select 1 from app.record_access a where a.record_type = '${safe(type)}' and a.record_id = ${row}.id and a.group_id = any (${p(v.groups)}::uuid[])${level === 'write' ? ` and a.access = 'write'` : ''}))`;
    }
    case 'record': return v.seesAll ? 'true' : anyRecord(`${row}."${rule.type ?? 'record_type'}"`, `${row}."${rule.id ?? 'record_id'}"`, v, level, p, deep);
    case 'ends': return v.seesAll ? 'true' : `exists (select 1 from app.link_type lt where lt.name = ${row}.link_type and ${anyRecord('lt.from_type', `${row}.from_id`, v, level, p, deep)} and ${anyRecord('lt.to_type', `${row}.to_id`, v, 'read', p, deep)})`;
    case 'links': {
      const person = v.seesAll ? 'true' : `coalesce(${row}."${rule.person}" = any (${p(v.owners)}::uuid[]), false)`, l = `l${deep}`;
      const linked = v.seesAll ? 'true' : `(${person} or exists (select 1 from app."${rule.table}" ${l} where ${l}."${rule.column}" = ${row}.id and ${anyRecord(`${l}.record_type`, `${l}.record_id`, v, level, p, deep + 1)}))`;
      if (!rule.hidden) return linked;
      // What arrives in a shared inbox belongs to the whole team, even when nobody in the CRM is on it.
      const team = v.seesAll ? 'false' : `exists (select 1 from app.mail_message mm join app.mail_thread mt on mt.id = mm.thread_id join app.mailbox mb on mb.id = mt.mailbox_id where mm.activity_id = ${row}.id and mb.team_id = any (${p(v.groups)}::uuid[]))`;
      return `(${row}."${rule.person}" is not distinct from ${me()} or (not ${row}."${rule.hidden}" and (${linked} or ${team})))`;
    }
  }
}
/** The record with this number is there, and this person reaches it. */
function there(type: string, id: string, v: Viewer, level: Level, p: (x: unknown) => string, deep: number): string {
  const x = `${type.slice(0, 1)}${deep}`;
  if (v.seesAll && !v.labels && ruleOf(type)?.by === 'owner') return 'true';
  return `exists (select 1 from app."${tableOf(type)}" ${x} where ${x}.id = ${id} and ${clause(type, v, level, p, x, deep + 1)})`;
}
/** The same when the kind stands in a column. Records of the customer's own kinds share one table. */
function anyRecord(type: string, id: string, v: Viewer, level: Level, p: (x: unknown) => string, deep: number): string {
  const owners = p(v.owners), groups = p(v.groups), kinds = ['account', 'contact', 'lead', 'deal', 'support_case', 'custom_record'] as const;
  const own = kinds.map((k) => `exists (select 1 from app."${k}" o where o.id = ${id} and ${k === 'custom_record' ? `o.object_type = ${type}` : `${type} = '${k}'`} and o.owner_id = any (${owners}::uuid[]))`);
  const given = `exists (select 1 from app.record_access a where a.record_type = ${type} and a.record_id = ${id} and a.group_id = any (${groups}::uuid[])${level === 'write' ? ` and a.access = 'write'` : ''})`;
  const over = deep > 2 ? [] : (['quote', 'contract', 'chat'] as const).map((k) => `(${type} = '${k}' and ${there(k, id, v, level, p, deep + 1)})`);
  return `(${[...own, given, ...over].join(' or ')})`;
}
/** Tables whose rows nobody asks for by themselves, because they are part of another answer. */
export const isKnown = (type: string): boolean => (isCustom(type) ? /^[a-z][a-z0-9_]{1,40}$/.test(type) : ruleOf(type) !== undefined);
export { tables };
