// What each plan costs and includes. The numbers come from business/standard-order.md, and the owner decides about them.
export interface Plan { seat: number; tasksForSeat: number; extraTask: number; once: number; words: string }
export const PLANS: Readonly<Record<string, Plan>> = {
  pilot: { seat: 0, tasksForSeat: 600, extraTask: 0, once: 3000, words: 'Pilot of 13 weeks' },
  standard: { seat: 60, tasksForSeat: 600, extraTask: 0.1, once: 0, words: 'Standard' },
};
export type Meter = 'agent tasks' | 'model cost' | 'storage' | 'emails' | 'api calls' | 'seats';
export const UNITS: Readonly<Record<Meter, string>> = { 'agent tasks': 'tasks', 'model cost': 'USD', storage: 'GB', emails: 'emails', 'api calls': 'calls', seats: 'people' };
/** A new customer starts with small limits, because a fresh account is the first thing that a spammer opens. An operator raises them by hand. */
export const FIRST_LIMITS: Readonly<Partial<Record<Meter, number>>> = { emails: 1000, 'api calls': 1_000_000, storage: 50 };
export const MONTH_DAYS = 365.25 / 12;
