// What the fields of an action mean for a form: which kind of record an ID belongs to, what a field is called, and which kind of record a condition looks at.
import type { Ref } from './api.ts';
import { FORMS, type Mini } from './forms.gen.ts';

const IDS: Record<string, string> = {
  owner: 'app_user', user: 'app_user', manager: 'app_user', newOwner: 'app_user', member: 'app_user', standIn: 'app_user', toUser: 'app_user', toUsers: 'app_user', actsAs: 'app_user', forRoles: 'role', role: 'role', case: 'support_case', task: 'activity', activity: 'activity', draft: 'activity', replyTo: 'activity',
  client: 'api_client', view: 'saved_view', field: 'field_def', grant: 'support_grant', group: 'directory_group', sharedWith: 'team', queue: 'queue', record: '', policy: 'approval_policy', book: 'price_book', pair: 'duplicate_pair', batch: 'approval', needsSkills: 'skill', person: 'contact',
  follows: 'support_case', fromMailboxes: 'mailbox', fromChannels: 'channel_account', target: 'service_target', escalateTo: 'app_user',
  actor: 'app_user', change: 'sync_change', test: 'play_test', session: 'user_session', bundle: 'product', thread: 'mail_thread', site: 'help_site', review: 'review_request', personRun: 'sequence_person',
};
/** Which record an ID in an action points at. "parentId" and "ruleId" depend on the action. */
export function typeOfId(action: string, name: string, values: Record<string, any>): string {
  const own = action.split('.')[0]!, bare = name.replace(/Ids?$/, ''), at = OWN[own] ?? own;
  if (bare === 'keep' || bare === 'other') return own === 'case' ? 'support_case' : values.type ?? 'account';
  if (bare === 'from' || bare === 'to') return values[`${bare}Type`] ?? 'account';
  if (['parent', 'rule', 'plan', 'request', 'model', 'version'].includes(bare)) return ({ 'territory.plan': 'territory_plan', 'plan.plan': 'growth_plan', 'privacy.request': 'privacy_request', 'approval.request': 'approval_request' } as Record<string, string>)[`${own}.${bare}`] ?? at;
  if (bare === 'page') return own === 'page' ? 'landing_page' : own === 'fact' ? 'web_page' : 'meeting_page';
  if (bare === 'record' || name === 'id') return values.type ?? 'custom_record';
  if (bare === 'run') return own === 'run' && action !== 'run.get' ? 'action_run' : own === 'automation' ? 'automation_run' : 'agent_run';
  return IDS[bare] ?? bare.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`).replace(/s$/, name.endsWith('Ids') || !name.endsWith('Id') ? '' : 's');
}
export const OWN: Record<string, string> = { task: 'activity', case: 'support_case', call: 'activity', meeting: 'activity', user: 'app_user', view: 'saved_view', field: 'field_def', object: 'object_type', session: 'user_session', support: 'support_grant', page: 'landing_page', sign_in: 'sign_in_provider' };
/** Which kind of record a condition or a list of fields is about, when the action itself doesn't say it. */
const ABOUT: Record<string, string> = { playbook: 'deal', pipeline: 'deal', routing_rule: 'lead', discount_rule: 'deal', queue: 'support_case', territory: 'account', 'object': 'account', quota: 'deal' };
export const aboutType = (action: string, values: Record<string, any>): string => values.type ?? values.recordType ?? ABOUT[action.split('.')[0]!] ?? 'account';
/** "startsOn" reads "Starts on". Languages may bring words of their own for each name. */
export function nameWords(name: string, own: Record<string, string> = {}): string {
  const k = name.replace('?', ''); if (own[k]) return own[k];
  const s = k.replace(/Ids?$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1);
}
/** What an open record gives to an action: closing a deal from its page already knows the deal. */
export function startFor(action: string, about: Ref | undefined): Record<string, unknown> {
  const input = FORMS[action]?.input ?? {}, out: Record<string, unknown> = {}; if (!about) return out;
  for (const [k, t] of Object.entries(input)) {
    const name = k.replace('?', '');
    if (t === 'id' && !/^(owner|parent|other)/.test(name) && typeOfId(action, name, {}) === about.type && !Object.values(out).includes(about.id)) out[name] = about.id;
    else if (t === 'ids' && typeOfId(action, name, {}) === about.type) out[name] = [about.id];
    else if (t === 'ref' && name === 'record') out[name] = about;
    else if (t === 'refs' && (name === 'records' || (name === 'people' && /^(contact|lead)$/.test(about.type)))) out[name] = [about];
  }
  return out;
}
const snake = (s: string): string => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
/** A saved row of the set-up as the input that saves it again. */
export function startFrom(action: string, row: Record<string, any>): Record<string, unknown> {
  const out: Record<string, unknown> = {}, own = action.split('.')[0]!, at = OWN[own] ?? own, columns: Record<string, string> = { when: 'when_true', type: 'object_type' in row ? 'object_type' : 'record_type', forRoles: 'object_type' in row ? 'for_roles' : 'roles' };
  for (const k of Object.keys(FORMS[action]?.input ?? {})) {
    const name = k.replace('?', ''), t = FORMS[action]!.input[k], col = columns[name] ?? snake(name);
    if (t === 'id' && typeOfId(action, name, {}) === at && !row[snake(name)]) out[name] = row.id;
    else if (t === 'ref' && row[col] && row[`${col}_kind`]) out[name] = { type: row[`${col}_kind`], id: row[col], name: row.$names?.[col] };
    else if (row[col] !== undefined && row[col] !== null) out[name] = t === 'number' ? Number(row[col]) : row[col];
  }
  return out;
}
/** Which version of an article, a form or an automation goes live is a choice. Everywhere else "version" says which state of the record somebody looked at, and no form asks for that. */
export const picksVersion = (action: string): boolean => action.endsWith('.publish');
export const inputOf = (action: string): [string, Mini, boolean][] => { const f = FORMS[action]; return Object.entries(f?.input ?? {}).map(([k, t]) => { const name = k.replace('?', ''); return [name, f?.rows?.[name] ?? t, !k.endsWith('?')]; }); };
