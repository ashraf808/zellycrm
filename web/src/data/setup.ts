// The set-up of the product as lists: which table stands behind each one, and which action adds, changes or ends a row. The forms come from the actions.
import type { Words } from '../words/en.ts';
import { everything } from './defs.tsx';

type Row = Record<string, any>;
export interface Part {
  id: keyof Words['admin'] & string; group: keyof Words['admin']['groups']; type: string; columns: string[]; add?: string; change?: string; /** An action that ends a row, and the input that names it. */ end?: [string, string];
  sort?: { field: string; down?: boolean }; filter?: object; /** One list for each kind of record. */ byKind?: boolean; /** The kind of record that conditions are about, when the row doesn't say it. */ about?: string; also?: string[];
}
export const PARTS: Part[] = [
  { id: 'people', group: 'people', type: 'app_user', columns: ['name', 'email', 'status', 'team_id', 'manager_id'], add: 'user.invite', change: 'user.update', end: ['user.deactivate', 'userId'] },
  { id: 'teams', group: 'people', type: 'team', columns: ['name'], add: 'team.save', change: 'team.save' },
  { id: 'roles', group: 'people', type: 'role', columns: ['name', 'reach', 'actions', 'hidden_fields'], add: 'role.create', change: 'role.update' },
  { id: 'sharing', group: 'people', type: 'sharing_rule', columns: ['name', 'record_type', 'when_true', 'share_with', 'access'], add: 'sharing_rule.save', change: 'sharing_rule.save', end: ['sharing_rule.delete', 'ruleId'] },
  { id: 'signIn', group: 'people', type: 'sign_in_provider', columns: ['name', 'kind', 'domains', 'is_on', 'is_the_only_way', 'proof', 'proved_at'], add: 'sign_in.set_provider' },
  { id: 'signRules', group: 'people', type: 'sign_in_rule', columns: ['session_minutes', 'idle_minutes', 'networks', 'needs_passkey'], change: 'sign_in.set_rules' },
  { id: 'sessions', group: 'people', type: 'user_session', columns: ['user_id', 'device', 'network', 'started_at', 'last_seen_at', 'has_passkey'], sort: { field: 'last_seen_at', down: true }, filter: { field: 'ended_at', is: 'empty' }, end: ['session.end', 'sessionId'] },
  { id: 'objects', group: 'data', type: 'object_type', columns: ['label', 'label_many', 'name', 'is_standard'], add: 'object.create', end: ['object.delete', 'type'] },
  { id: 'fields', group: 'data', type: 'field_def', byKind: true, columns: ['label', 'name', 'kind', 'is_needed', 'can_filter', 'holds_personal_data', 'help'], sort: { field: 'place' }, add: 'field.create', change: 'field.update', end: ['field.delete', 'fieldId'] },
  { id: 'layouts', group: 'data', type: 'layout', columns: ['name', 'object_type', 'for_roles', 'sections'], add: 'layout.create', change: 'layout.update' },
  { id: 'rules', group: 'data', type: 'validation_rule', columns: ['name', 'object_type', 'must_be_true', 'message', 'is_on'], add: 'validation_rule.save', change: 'validation_rule.save', end: ['validation_rule.delete', 'ruleId'] },
  { id: 'duplicates', group: 'data', type: 'duplicate_rule', columns: ['record_type', 'compare', 'sure_from', 'maybe_from', 'is_on'], add: 'duplicate_rule.save', change: 'duplicate_rule.save' },
  { id: 'labels', group: 'data', type: 'label', columns: ['name', 'roles'], add: 'label.save', change: 'label.save' },
  { id: 'stages', group: 'selling', type: 'stage', columns: ['position', 'name', 'kind', 'forecast', 'needs_fields'], sort: { field: 'position' }, filter: { field: 'retired_at', is: 'empty' }, also: ['pipeline'] },
  { id: 'books', group: 'selling', type: 'price_book', columns: ['name', 'currency', 'from_day', 'to_day', 'is_active'], add: 'price_book.save', change: 'price_book.save' },
  { id: 'prices', group: 'selling', type: 'price', columns: ['product_id', 'price_book_id', 'per', 'amount', 'cost', 'tiers'], sort: { field: 'product_id' }, add: 'price.set', change: 'price.set' },
  { id: 'discounts', group: 'selling', type: 'discount_rule', columns: ['name', 'when_true', 'highest_discount', 'lowest_margin', 'policy_id'], add: 'discount_rule.save', change: 'discount_rule.save', about: 'deal' },
  { id: 'policies', group: 'selling', type: 'approval_policy', columns: ['name', 'object_type', 'when_true', 'steps', 'is_on'], add: 'approval_policy.save', change: 'approval_policy.save' },
  { id: 'playbooks', group: 'selling', type: 'playbook', columns: ['name', 'when_true', 'is_on'], add: 'playbook.save', change: 'playbook.save', about: 'deal' },
  { id: 'routing', group: 'selling', type: 'routing_rule', columns: ['place', 'object_type', 'when_true', 'give_to', 'answer_minutes', 'is_on'], sort: { field: 'place' }, add: 'routing_rule.save', change: 'routing_rule.save' },
  { id: 'scoring', group: 'selling', type: 'score_model', columns: ['object_type', 'version_no', 'factors', 'is_live'], sort: { field: 'version_no', down: true }, add: 'score_model.publish', change: 'score_model.publish' },
  { id: 'sequences', group: 'selling', type: 'sequence', columns: ['name', 'version_no', 'most_a_day', 'is_on'], add: 'sequence.save', change: 'sequence.save' },
  { id: 'territories', group: 'selling', type: 'territory', columns: ['name', 'parent_id', 'when_true', 'plan_id'], add: 'territory.draft', about: 'account' },
  { id: 'quotas', group: 'selling', type: 'quota', columns: ['user_id', 'metric', 'from_day', 'to_day', 'amount'], sort: { field: 'from_day', down: true }, add: 'quota.set', change: 'quota.set' },
  { id: 'queues', group: 'helping', type: 'queue', columns: ['name', 'when_true', 'needs_skills', 'work_hours_id', 'is_on'], sort: { field: 'name' }, add: 'queue.save', change: 'queue.save', about: 'support_case' },
  { id: 'targets', group: 'helping', type: 'service_target', columns: ['name', 'priority', 'kind', 'minutes', 'work_hours_id', 'warn_at', 'escalate_to', 'is_on'], sort: { field: 'name' }, add: 'service_target.save', change: 'service_target.save' },
  { id: 'hours', group: 'helping', type: 'work_hours', columns: ['name', 'time_zone', 'week'], sort: { field: 'name' }, add: 'work_hours.save', change: 'work_hours.save' },
  { id: 'macros', group: 'helping', type: 'macro', columns: ['name', 'steps', 'is_on'], sort: { field: 'name' }, add: 'macro.save', change: 'macro.save', about: 'support_case' },
  { id: 'helpSites', group: 'helping', type: 'help_site', columns: ['name', 'languages', 'is_on'], add: 'help_site.save', change: 'help_site.save' },
  { id: 'templates', group: 'talking', type: 'template', columns: ['name', 'channel', 'language', 'subject', 'status'], add: 'template.save', change: 'template.save' },
  { id: 'mailboxes', group: 'talking', type: 'mailbox', columns: ['address', 'kind', 'user_id', 'team_id', 'status', 'synced_to', 'error'], add: 'mailbox.connect', end: ['mailbox.disconnect', 'mailboxId'] },
  { id: 'booking', group: 'talking', type: 'meeting_page', columns: ['slug', 'user_id', 'minutes', 'days_ahead', 'is_on'], add: 'meeting_page.save', change: 'meeting_page.save' },
  { id: 'programs', group: 'outside', type: 'api_client', columns: ['name', 'acts_as_id', 'may', 'last_used_at', 'ends_at', 'ended_at'], add: 'api_client.create', end: ['api_client.end', 'clientId'] },
  { id: 'webhooks', group: 'outside', type: 'webhook', columns: ['address', 'topics', 'is_on', 'failing_since'], add: 'webhook.save', change: 'webhook.save' },
  { id: 'support', group: 'company', type: 'support_grant', columns: ['asked_by', 'why', 'may', 'approved_by', 'ends_at', 'ended_at'], change: 'support.allow', end: ['support.end', 'grantId'] },
  { id: 'jobs', group: 'company', type: 'job', columns: ['kind', 'state', 'done', 'total', 'problems', 'started_at', 'error'], sort: { field: 'id', down: true } },
  { id: 'bills', group: 'company', type: 'bill', columns: ['number', 'from_day', 'to_day', 'net', 'status', 'paid_at'], sort: { field: 'number', down: true } },
];
const of = (type: string, field: string, id: string, more: object = {}) => everything<Row>(type, { filter: { all: [{ field, is: '=', value: id }, ...Object.entries(more).map(([f, value]) => ({ field: f, is: '=', value }))] } });
const kept = (o: Row): Row => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)));
/** Parts of a setting that stand in tables of their own. A form needs all of them, because saving replaces the whole list. */
export const REST: Record<string, (row: Row) => Promise<Row>> = {
  'team.save': async (r) => ({ memberIds: (await of('app_user', 'team_id', r.id)).map((u) => u.id) }),
  'user.update': async (r) => { const [roles, skills] = await Promise.all([of('user_role', 'user_id', r.id), of('user_skill', 'user_id', r.id)]); return { roleIds: roles.map((x) => x.role_id), skills: skills.map((x) => `${x.$names?.skill_id ?? x.skill_id}: ${x.level}`) }; },
  'playbook.save': async (r) => ({ steps: (await of('playbook_step', 'playbook_id', r.id)).sort((a, b) => a.n - b.n).map((s) => kept({ title: s.title, doneWhen: s.done_when, help: s.help })) }),
  'sequence.save': async (r) => ({ steps: (await of('sequence_step', 'sequence_id', r.id, { version_no: r.version_no })).sort((a, b) => a.n - b.n).map((s) => kept({ kind: s.kind, waitDays: s.wait_days, templateId: s.template_id, words: s.words })) }),
  'price.set': async (r) => (r.tiers === 'none' ? { tiers: undefined, tierMode: undefined } : { tiers: (await of('price_tier', 'price_id', r.id)).sort((a, b) => Number(a.from_quantity) - Number(b.from_quantity)).map((t) => ({ from: Number(t.from_quantity), amount: Number(t.amount) })), tierMode: r.tiers }),
  'routing_rule.save': async (r) => (r.skill_id ? { skill: r.$names?.skill_id } : {}),
  'quota.set': async (r) => ({ period: { from: r.from_day, to: r.to_day }, amount: Number(r.amount) }),
  'user.deactivate': async () => ({}),
  'queue.save': async (r) => { const [people, from] = await Promise.all([of('queue_member', 'queue_id', r.id), of('queue_source', 'queue_id', r.id)]), ids = (type: string) => from.filter((x) => x.source_type === type).map((x) => x.source_id); return { memberIds: people.map((x) => x.user_id), ...(people[0] ? { atOnce: people[0].at_once } : {}), fromMailboxes: ids('mailbox'), fromChannels: ids('channel_account') }; },
  'work_hours.save': async (r) => ({ holidays: (await of('holiday', 'work_hours_id', r.id)).sort((a, b) => (a.day < b.day ? -1 : 1)).map((h) => ({ day: h.day, name: h.name })) }),
};
/** The stages as the action takes them: all of them, in their order. */
export const stagesOf = (rows: readonly Row[]): Row[] => rows.map((s) => kept({ stageId: s.id, name: s.name, kind: s.kind, needsFields: s.needs_fields, forecast: s.forecast, chance: s.chance === null ? undefined : Number(s.chance) }));
