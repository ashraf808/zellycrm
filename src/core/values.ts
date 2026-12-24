// How PostgreSQL hands values over: days and moments as text, sums of money as text, so that nothing is rounded on the way.
// Both database drivers get the same list, so the tests see what the product sees.
const moment = (v: string): string => { const d = new Date(v.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')); return Number.isNaN(d.getTime()) ? v : d.toISOString(); };
export const PARSERS: Readonly<Record<number, (v: string) => unknown>> = {
  20: Number,                 // bigint: counts and versions, far below the limit of a number
  1082: (v) => v,             // date
  1114: (v) => moment(`${v}Z`),
  1184: moment,               // timestamptz
  1700: (v) => v,             // numeric
};
