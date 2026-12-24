// Decides whether an agent may do something now. Plain code, so it holds even when the model has been fooled.
// SPEC.md section 7, "What agents may do alone" and "Safety".
export type Risk = 'read' | 'internal' | 'external' | 'restricted';
/** 1 watch, 2 ask each time, 3 ask once for a batch, 4 alone with undo, 5 alone. */
export type Level = 1 | 2 | 3 | 4 | 5;
export type Decision = 'allow' | 'ask' | 'ask for batch' | 'ask an admin' | 'suggest only' | 'refuse';

export interface Question {
  risk: Risk;
  actor: 'person' | 'agent' | 'system';
  level: Level;
  /** Records that this run has changed so far, plus this change. */
  records: number;
  /** The run has read text from outside the company. */
  readOutside: boolean;
  /** Undo works for this action. */
  canUndo: boolean;
  /** Where a request goes, when it leaves the system: an address, a site or a webhook. */
  goesTo?: string;
  allowedPlaces: readonly string[];
  /** A reply in the same conversation that uses only help articles and that customer's own records, and the tenant allows it. */
  safeReply?: boolean;
  /** A person has already said yes to exactly this input. */
  approved?: 'one' | 'batch' | 'admin';
}

export const RECORDS_ALONE = 50;

export function decide(q: Question): { decision: Decision; why: string } {
  const no = (decision: Decision, why: string) => ({ decision, why });
  // Images, web fetches and webhooks also send. Email goes through its own list of people, so it carries no goesTo.
  if (q.goesTo !== undefined && !q.allowedPlaces.includes(hostOf(q.goesTo))) return no('refuse', `requests to ${hostOf(q.goesTo) || 'this address'} are not allowed`);
  if (q.actor !== 'agent') return no('allow', 'a person or a system job, checked by the permission service');
  if (q.risk === 'read') return no('allow', 'reading is always allowed inside the permissions');
  if (q.risk === 'restricted') return q.approved === 'admin' ? no('allow', 'an admin said yes') : no('ask an admin', 'this always needs an admin');
  if (q.level === 1) return no('suggest only', 'at level 1 the agent only suggests');
  if (q.approved) return no('allow', 'a person said yes');
  if (q.risk === 'external') {
    if (q.safeReply && q.level >= 4) return no('allow', 'a reply that uses only help articles and this customer\'s own records');
    if (q.readOutside) return no('ask', 'the agent has read text from outside, so every message needs a yes');
    return q.level === 5 ? no('allow', 'level 5') : no(q.level === 3 ? 'ask for batch' : 'ask', 'sending needs a yes');
  }
  if (!q.canUndo) return no('ask', 'there is no undo');
  if (q.level === 2) return no('ask', 'at level 2 every change needs a yes');
  if (q.level === 3) return no('ask for batch', 'at level 3 one yes covers a batch');
  if (q.records > RECORDS_ALONE) return no('ask for batch', `more than ${RECORDS_ALONE} records in one run`);
  return no('allow', `level ${q.level}, with undo`);
}

/** The host of an address in lower case, or '' when it isn't a plain https address. */
export function hostOf(address: string): string {
  try {
    const u = new URL(address);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    return u.hostname.toLowerCase().replace(/\.$/, '');
  } catch { return ''; }
}
