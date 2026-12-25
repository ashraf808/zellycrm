// Numbers, money, days and times as the person is used to see them.
export interface Money { amount: string; currency: string }
const kept = new Map<string, any>();
const make = <T,>(key: string, f: () => T): T => { if (!kept.has(key)) kept.set(key, f()); return kept.get(key) as T; };
let locale = navigator.language || 'en';
export const setLocale = (l: string): void => { locale = l; kept.clear(); };
export const nowLocale = (): string => locale;

export const isMoney = (v: unknown): v is Money => typeof v === 'object' && v !== null && 'amount' in v && 'currency' in v;
export function money(m: Money, short = false): string {
  const n = Number(m.amount), whole = Number.isInteger(n) || Math.abs(n) >= 100_000;
  return make(`m ${m.currency} ${whole} ${short}`, () => { try { return new Intl.NumberFormat(locale, { style: 'currency', currency: m.currency, ...(short ? { notation: 'compact', maximumFractionDigits: 1 } : whole ? { maximumFractionDigits: 0 } : {}) }); } catch { return new Intl.NumberFormat(locale); } }).format(n);
}
export const number = (n: number | string, digits = 2): string => make(`n ${digits}`, () => new Intl.NumberFormat(locale, { maximumFractionDigits: digits })).format(Number(n));
export const percent = (n: number | string): string => make('p', () => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })).format(Number(n));
/** A day has no time zone: the 3rd of March is the 3rd of March everywhere. */
export const day = (d: string, long = false): string => make(`d ${long}`, () => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: long ? 'long' : 'short', year: 'numeric' })).format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
export const time = (t: string): string => make('t', () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })).format(new Date(t));
export const clock = (t: string): string => make('c', () => new Intl.DateTimeFormat(locale, { timeStyle: 'short' })).format(new Date(t));
const STEPS: [number, Intl.RelativeTimeFormatUnit][] = [[60, 'second'], [3600, 'minute'], [86_400, 'hour'], [86_400 * 14, 'day']];
/** "3 hours ago". What is older than two weeks shows its day instead. */
export function ago(t: string, now = Date.now()): string {
  const s = (new Date(t).getTime() - now) / 1000, a = Math.abs(s), i = STEPS.findIndex(([most]) => a < most);
  if (i < 0) return day(new Date(t).toISOString());
  const [, unit] = STEPS[i]!, size = { second: 1, minute: 60, hour: 3600, day: 86_400 }[unit as 'second']!;
  return make('r', () => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })).format(Math.trunc(s / size), unit);
}
/** How long something takes: "45 min", "3 hr 20 min". Working time is counted in hours, because nobody knows how long a day is. */
export function lasts(minutes: number): string {
  const m = Math.max(0, Math.round(minutes)), part = (n: number, unit: 'hour' | 'minute') => make(`l ${unit}`, () => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' })).format(n);
  return m < 60 ? part(m, 'minute') : m % 60 && m < 1440 ? `${part(Math.floor(m / 60), 'hour')} ${part(m % 60, 'minute')}` : part(Math.round(m / 60), 'hour');
}
/** Full days from today to a day. Below zero means that it is over. */
export const daysTo = (d: string): number => { const n = new Date(); return Math.round((Date.parse(`${d.slice(0, 10)}T00:00:00Z`) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 86_400_000); };
export const today = (plus = 0): string => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate() + plus)).toISOString().slice(0, 10); };
export const size = (bytes: number): string => (bytes < 1000 ? `${bytes} B` : bytes < 1e6 ? `${number(bytes / 1000, 0)} KB` : `${number(bytes / 1e6, 1)} MB`);
export const country = (code: string): string => { try { return make('co', () => new Intl.DisplayNames(locale, { type: 'region' })).of(code) ?? code; } catch { return code; } };
export const initials = (name: string): string => { const w = name.trim().split(/\s+/); return ((w[0]?.[0] ?? '') + (w.length > 1 ? w.at(-1)![0]! : '')).toUpperCase(); };
export const COUNTRIES: readonly string[] = 'AD AE AF AG AI AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GI GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PR PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WS YE ZA ZM ZW'.split(' ');
export const CURRENCIES: readonly string[] = 'EUR USD GBP CHF JPY AED ARS AUD BGN BRL CAD CLP CNY COP CZK DKK EGP HKD HUF IDR ILS INR ISK KES KRW MAD MXN MYR NGN NOK NZD PEN PHP PLN QAR RON SAR SEK SGD THB TRY TWD UAH VND ZAR'.split(' ');
