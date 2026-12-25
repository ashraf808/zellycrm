// Which table holds which kind of record, and what people call it.
import { tables, type TableName } from './tables.ts';

/** A kind that isn't a table is one that the customer added. All of those live in one table. */
/** How a letter calls somebody: "Dr. Eva Roth" and "Roth, Eva" are both Eva. */
export const firstName = (name: string): string => { const t = name.trim(), after = t.split(',')[1]?.trim(); return (after || t).split(/\s+/).find((x) => !/^(dr|prof|mr|mrs|ms|mx|herr|frau|dipl|ing|sir)\.?(-\w+\.?)?$/i.test(x)) ?? t; };
export const tableOf = (type: string): TableName => (Object.hasOwn(tables, type) ? (type as TableName) : 'custom_record');
export const isCustom = (type: string): boolean => !Object.hasOwn(tables, type);

const LABELS: Partial<Record<TableName, string>> = {
  account: 'company', contact: 'person', support_case: 'case', app_user: 'colleague', custom_record: 'record', saved_view: 'view', field_def: 'field', object_type: 'kind of record', agent_run: 'run', action_run: 'run',
  approval_request: 'request for approval', automation_run: 'run', activity: 'entry', mail_thread: 'conversation', api_client: 'key', user_session: 'session', price_book: 'price list', landing_page: 'page', what_if: 'what-if', job: 'job',
};
export const nameOf = (type: string): string => LABELS[type as TableName] ?? type.replaceAll('_', ' ');
/** What an action calls its own kind of record: case.update works on a support_case. */
export const OWN: Readonly<Record<string, string>> = {
  account: 'account', contact: 'contact', lead: 'lead', deal: 'deal', case: 'support_case', quote: 'quote', contract: 'contract', task: 'activity', activity: 'activity', mail: 'activity', call: 'activity', meeting: 'activity',
  report: 'report', dashboard: 'dashboard', view: 'saved_view', chat: 'chat', custom_record: 'custom_record', file: 'file', what_if: 'what_if',
};
/** The fields of an input that name a record whose reach has to be checked. Everything else belongs to the whole customer, and the action looks it up itself. */
export const NAMES_A: Readonly<Record<string, string>> = {
  dealId: 'deal', accountId: 'account', accountIds: 'account', contactId: 'contact', leadId: 'lead', taskId: 'activity', activityId: 'activity', draftId: 'activity', replyToId: 'activity', caseId: 'support_case', quoteId: 'quote', contractId: 'contract',
  viewId: 'saved_view', reportId: 'report', dashboardId: 'dashboard', chatId: 'chat', recordId: 'custom_record', fileId: 'file', whatIfId: 'what_if', personId: 'person',
};
