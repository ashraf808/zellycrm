// The fields of a kind of record as this customer has them, and what a value has to look like. Every way in uses this: screens, imports, forms, the sync and the agent.
import { Refused, wrong, type Tx } from '../core/action.ts';
import { columnsOf, KINDS, type Field, type FieldKind } from '../core/kinds.ts';
import { isCustom } from '../core/names.ts';
import { tables } from '../core/tables.ts';
import { parseFormula, type Formula } from './formula.ts';

export interface Def {
  id: string | null; name: string; label: string; kind: FieldKind; to?: string; choices?: string[];
  needed: boolean; unique: boolean; filterable: boolean; history: boolean; personal: boolean; fixed: boolean; custom: boolean; help?: string; place: number; settings: Record<string, any>;
}
interface FieldRow { id: string; name: string; label: string; kind: FieldKind; settings: Record<string, any>; is_needed: boolean; is_unique: boolean; can_filter: boolean; keeps_history: boolean; holds_personal_data: boolean; help: string | null; place: number }

export const choicesOf = (settings: Record<string, any>): string[] => (Array.isArray(settings.choices) ? settings.choices.map((c: unknown) => (typeof c === 'object' && c !== null ? String((c as { name?: unknown }).name) : String(c))) : []);
/** All fields of one kind. The product's own come first, with the labels and rules that the admin gave them. */
export async function fieldsOf(tx: Tx, type: string): Promise<Map<string, Def>> {
  const rows = (await tx.query<FieldRow>('select id, name, label, kind, settings, is_needed, is_unique, can_filter, keeps_history, holds_personal_data, help, place from app.field_def where object_type = $1 and deleted_at is null order by place, name', [type])).rows;
  const by = new Map(rows.map((r) => [r.name, r])), out = new Map<string, Def>();
  const def = (f: Field | undefined, r: FieldRow | undefined): Def => {
    const kind = f?.kind ?? r!.kind, settings = r?.settings ?? {}, to = f?.to ?? (settings.to as string | undefined), choices = settings.choices ? choicesOf(settings) : f?.choices ? [...f.choices] : undefined;
    return { id: r?.id ?? null, name: f?.name ?? r!.name, label: r?.label ?? f!.label, kind, needed: Boolean(f?.needed || r?.is_needed), unique: r?.is_unique ?? false, filterable: r?.can_filter ?? false, history: r?.keeps_history ?? f?.kind !== 'long text', personal: Boolean(f?.personal || r?.holds_personal_data),
      fixed: Boolean(f?.fixed) || kind === 'formula' || kind === 'roll-up', custom: !f, place: r?.place ?? 0, settings, ...(to ? { to } : {}), ...(choices ? { choices } : {}), ...(r?.help ? { help: r.help } : {}) };
  };
  const own: readonly Field[] = KINDS[type]?.fields ?? (isCustom(type) ? CUSTOM_BASE : []);
  for (const f of own) out.set(f.name, def(f, by.get(f.name)));
  for (const r of rows) if (!out.has(r.name)) out.set(r.name, def(undefined, r));
  return out;
}
/** Every kind of record that a customer adds has a name and an owner. */
export const CUSTOM_BASE: readonly Field[] = [{ name: 'name', label: 'Name', kind: 'text', needed: true }, { name: 'owner_id', label: 'Owner', kind: 'link', to: 'app_user' }];
export const formulaOf = (d: Def): Formula => parseFormula(String(d.settings.formula ?? ''));

const CODES: Readonly<Record<string, string>> = { AE: '971', AR: '54', AT: '43', AU: '61', BE: '32', BG: '359', BR: '55', CA: '1', CH: '41', CL: '56', CN: '86', CO: '57', CZ: '420', DE: '49', DK: '45', EE: '372', EG: '20', ES: '34', FI: '358', FR: '33', GB: '44', GR: '30', HK: '852', HR: '385', HU: '36', ID: '62', IE: '353', IL: '972', IN: '91', IS: '354', IT: '39', JP: '81', KE: '254', KR: '82', LT: '370', LU: '352', LV: '371', MA: '212', MX: '52', MY: '60', NG: '234', NL: '31', NO: '47', NZ: '64', PE: '51', PH: '63', PL: '48', PT: '351', RO: '40', RS: '381', SA: '966', SE: '46', SG: '65', SI: '386', SK: '421', TH: '66', TR: '90', TW: '886', UA: '380', US: '1', VN: '84', ZA: '27' };
/** Numbers are kept with their country code, so that every phone in the world can call them. */
export function phoneNumber(raw: string, country?: string | null): string | undefined {
  let s = raw.replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  const code = country ? CODES[country.toUpperCase()] : undefined;
  if (!s.startsWith('+') && code) s = code === '1' ? `+1${s.replace(/^1/, '')}` : code === '39' ? `+39${s}` : `+${code}${s.replace(/^0/, '')}`;   // Italy keeps its zero
  return /^\+[1-9]\d{6,14}$/.test(s) ? s : undefined;
}
export const domainOf = (raw: string): string => raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '');
const EMAIL = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\]{2,}$/;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Brings one value into its form, or says what is wrong with it. null means empty. */
export function clean(d: Def, value: unknown, country?: string | null): unknown {
  const no = (why: string): never => { throw wrong(d.name, why); };
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return null;
  const s = () => (typeof value === 'string' ? value.trim() : typeof value === 'number' || typeof value === 'boolean' ? String(value) : no('needs a text'));
  switch (d.kind) {
    case 'text': { const t = s(); if (t.length > 1000) no('has more than 1,000 letters'); if (d.name === 'country') { if (!/^[A-Za-z]{2}$/.test(t)) no('needs the two letters of a country, such as DE'); return t.toUpperCase(); } return d.name === 'domain' ? domainOf(t) : t; }
    case 'long text': { const t = s(); if (t.length > 100_000) no('has more than 100,000 letters'); return t; }
    case 'number': { const t = s().replace(/\s/g, ''); if (!/^-?\d{1,18}(\.\d{1,10})?$/.test(t)) no(`"${t.slice(0, 30)}" is not a number`); const n = Number(t); if (d.settings.min !== undefined && n < d.settings.min) no(`is at least ${d.settings.min}`); if (d.settings.max !== undefined && n > d.settings.max) no(`is at most ${d.settings.max}`); return n; }
    case 'money': {
      const m = value as { amount?: unknown; currency?: unknown };
      if (typeof value !== 'object' || m.amount === undefined || typeof m.currency !== 'string') return no('needs an amount and a currency, such as {"amount": "1200.50", "currency": "EUR"}');
      const a = String(m.amount).trim(), c = m.currency.toUpperCase();
      if (!/^-?\d{1,14}(\.\d{1,4})?$/.test(a)) no(`"${a.slice(0, 30)}" is not an amount`);
      if (!/^[A-Z]{3}$/.test(c)) no('needs a currency of three letters, such as EUR');
      return { amount: a.includes('.') ? a.replace(/\.?0+$/, '') : a, currency: c };
    }
    case 'date': { const t = s().slice(0, 10); return isDate(t) ? t : no(`"${s().slice(0, 30)}" is not a date. Write it like 2027-03-31`); }
    case 'time': { const t = new Date(s()); return Number.isNaN(t.getTime()) ? no(`"${s().slice(0, 30)}" is not a moment. Write it like 2027-03-31T14:00:00Z`) : t.toISOString(); }
    case 'yes or no': return typeof value === 'boolean' ? value : /^(true|yes|y|1|x)$/i.test(s()) ? true : /^(false|no|n|0)$/i.test(s()) ? false : no('is yes or no');
    case 'choice': return pick(d, s(), no);
    case 'choices': { const l = Array.isArray(value) ? value.map(String) : s().split(/[;,|]/); const out = [...new Set(l.map((x) => x.trim()).filter(Boolean).map((x) => pick(d, x, no)))]; return out.length ? out : null; }
    case 'link': { const id = typeof value === 'object' ? String((value as { id?: unknown }).id) : s(); return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : no('needs the number of a record'); }
    case 'email': { const t = s().toLowerCase(); return EMAIL.test(t) && t.length <= 320 ? t : no(`"${t.slice(0, 60)}" is not an email address`); }
    case 'phone': return phoneNumber(s(), country) ?? no(`"${s().slice(0, 30)}" needs its country code, such as +49 151 12345678`);
    case 'web address': { const t = /^[a-z]+:/i.test(s()) ? s() : `https://${s()}`; try { const u = new URL(t); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('protocol'); return u.toString(); } catch { return no(`"${s().slice(0, 60)}" is not a web address`); } }
    case 'formula': case 'roll-up': return no('the product works this out itself');
  }
}
function pick(d: Def, value: string, no: (why: string) => never): string {
  const hit = (d.choices ?? []).find((c) => c.toLowerCase() === value.toLowerCase());
  return hit ?? no(`"${value.slice(0, 60)}" is not one of ${(d.choices ?? []).slice(0, 20).join(', ')}`);
}
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
/** Finds the field that a name means. accountId and account_id are the same. */
export const defOf = (defs: ReadonlyMap<string, Def>, name: string): Def | undefined => defs.get(name) ?? defs.get(snake(name)) ?? defs.get(name.startsWith('custom.') ? name.slice(7) : `${snake(name)}_id`);
export const hasColumn = (type: string, column: string): boolean => column in tables[Object.hasOwn(tables, type) ? (type as keyof typeof tables) : 'custom_record'].columns;
export { columnsOf, Refused };

/** Checks the settings of a new or changed field, so that a mistake shows up when the admin saves it and not at the first record. */
export function soundSettings(kind: FieldKind, settings: Record<string, any>, known: ReadonlyMap<string, Def>, self: string): void {
  if ((kind === 'choice' || kind === 'choices') && !choicesOf(settings).length) throw wrong('settings.choices', 'needs at least one choice');
  if (kind === 'link' && typeof settings.to !== 'string') throw wrong('settings.to', 'needs the kind of record that it points at');
  if (kind === 'formula') {
    let f: Formula;
    try { f = parseFormula(String(settings.formula ?? '')); } catch (e) { throw wrong('settings.formula', (e as Error).message); }
    for (const name of f.fields) if (!known.has(name) && !known.has(name.replace(/\.(amount|currency)$/, ''))) throw wrong('settings.formula', `there is no field called ${name}`);
    // A formula may use others, but never itself, not even over a detour.
    const seen = new Set<string>(), go = (names: readonly string[]) => { for (const n of names) { if (n === self) throw wrong('settings.formula', 'this formula would need its own result'); if (seen.has(n)) continue; seen.add(n); const d = known.get(n); if (d?.kind === 'formula') go(formulaOf(d).fields); } };
    go(f.fields);
  }
  if (kind === 'roll-up') {
    if (typeof settings.of !== 'string' || typeof settings.via !== 'string') throw wrong('settings', 'a roll-up needs "of", the kind of record that it adds up, and "via", its field that points here');
    if (!['count', 'sum', 'min', 'max', 'average'].includes(settings.how)) throw wrong('settings.how', 'choose count, sum, min, max or average');
    if (settings.how !== 'count' && typeof settings.field !== 'string') throw wrong('settings.field', 'needs the field that it adds up');
  }
}
