// How PostgreSQL hands values over: days and moments as text, sums of money as text, so that nothing is rounded on the way.
// Both database drivers get the same list, so the tests see what the product sees.
/** The server counts in millionths of a second. They stay when there are any, because a value that was read has to be the same value when it is compared later. */
const moment = (v: string): string => {
  const d = new Date(v.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  if (Number.isNaN(d.getTime())) return v;
  const small = (/\.(\d+)/.exec(v)?.[1] ?? '').padEnd(6, '0').slice(3, 6), iso = d.toISOString();
  return small === '000' ? iso : `${iso.slice(0, -1)}${small}Z`;
};
export const PARSERS: Readonly<Record<number, (v: string) => unknown>> = {
  20: Number,                 // bigint: counts and versions, far below the limit of a number
  1082: (v) => v,             // date
  1114: (v) => moment(`${v}Z`),
  1184: moment,               // timestamptz
  1700: (v) => v,             // numeric
};
