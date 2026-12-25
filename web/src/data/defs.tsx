// What this customer has set up: kinds of record, fields, forms and stages. Every list and every form is made from it, so a new field shows up by itself.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ACTIONS } from './actions.gen.ts';
import { ask, type Ref } from './api.ts';
import type { Trouble } from './api.ts';
import { listen, openLine, useAsk } from './store.ts';

export interface Field { id: string; object_type: string; name: string; label: string; kind: string; settings: { to?: string; choices?: (string | { name: string })[]; currency?: string; digits?: number; [k: string]: unknown }; is_needed: boolean; can_filter: boolean; holds_personal_data: boolean; help: string | null; place: number }
export interface Kind { name: string; label: string; label_many: string; is_standard: boolean }
export interface Stage { id: string; pipeline_id: string; name: string; position: number; kind: 'open' | 'won' | 'lost'; needs_fields: string[]; retired_at: string | null }
export interface Section { title: string; fields: string[]; showWhen?: unknown }
export interface Layout { id: string; object_type: string; name: string; for_roles: string[]; sections: Section[] }
export interface Me { user: Ref & { name: string }; email: string; tenant: string; currency: string; roles: Ref[]; may: string[]; hiddenFields: string[]; flags: string[]; accessVersion: number }
export interface View { id: string; object_type: string; name: string; filter: any; columns: string[]; sort: { field: string; down?: boolean } | null; owner_id?: string; shared_with?: string[] }
export interface Defs {
  me: Me; kinds: Map<string, Kind>; stages: Stage[];
  fields(type: string): Field[]; field(type: string, name: string): Field | undefined; layout(type: string): Layout | undefined;
  may(action: string): boolean; choices(f: Field): string[]; again(): void;
}
/** What stands in the plan and isn't on the server yet never shows a button. */
const UNBUILT = new Set(ACTIONS.filter((a) => a.notYet).map((a) => a.name));
const Known = createContext<Defs | null>(null);
export const useDefs = (): Defs => { const d = useContext(Known); if (!d) throw new Error('the definitions aren\'t there yet'); return d; };
/** Everything of one kind, page after page. Only for set-up, where a customer has a few hundred rows at most. */
export async function everything<T>(type: string, more: object = {}): Promise<T[]> {
  const out: T[] = []; let after: string | undefined;
  do { const r = await ask<{ rows: T[]; next?: string }>('record.find', { type, limit: 200, ...more, ...(after ? { after } : {}) }); out.push(...r.rows); after = r.next; } while (after && out.length < 5000);
  return out;
}
/** Names that stand on the records themselves and are no fields of a form. */
const PLAIN: Record<string, [string, string]> = { created_at: ['Created', 'time'], changed_at: ['Changed', 'time'], last_activity_at: ['Last contact', 'time'] };
/** Names that only one kind of record has. */
const ITS_OWN: Record<string, Record<string, [string, string]>> = { support_case: { next_due_at: ['Due', 'time'], last_reply_at: ['Our last answer', 'time'] } };
const SET_UP = /^(field|object|layout|pipeline|label|access|role|validation_rule)\./;

export function Definitions({ waiting, failed, children }: { waiting: ReactNode; failed(e: Trouble, again: () => void): ReactNode; children: ReactNode }) {
  const [round, setRound] = useState(0), [now, set] = useState<{ me: Me; kinds: Kind[]; fields: Field[]; layouts: Layout[]; stages: Stage[] } | undefined>(), [trouble, fail] = useState<Trouble | undefined>();
  useEffect(() => {
    let here = true; fail(undefined);
    Promise.all([ask<Me>('me.get'), everything<Kind>('object_type'), everything<Field>('field_def'), everything<Layout>('layout'), everything<Stage>('stage')])
      .then(([me, kinds, fields, layouts, stages]) => { if (here) set({ me, kinds, fields, layouts, stages }); }, (e: Trouble) => { if (here) fail(e); });
    return () => { here = false; };
  }, [round]);
  useEffect(() => { let t = 0; const off = listen((s) => { if (SET_UP.test(s.topic)) { clearTimeout(t); t = window.setTimeout(() => setRound((n) => n + 1), 400); } }); return () => { off(); clearTimeout(t); }; }, []);
  useEffect(() => openLine(() => location.reload()), []);
  const defs = useMemo<Defs | undefined>(() => {
    if (!now) return undefined;
    const { me } = now, may = new Set(me.may), every = may.has('*'), roles = new Set(me.roles.map((r) => r.id)), hidden = new Set(me.hiddenFields), of = new Map<string, Field[]>();
    for (const f of now.fields) if (!hidden.has(`${f.object_type}.${f.name}`)) of.set(f.object_type, [...(of.get(f.object_type) ?? []), f]);
    for (const l of of.values()) l.sort((a, b) => a.place - b.place || a.label.localeCompare(b.label));
    const field = (type: string, name: string): Field | undefined => { const own = of.get(type)?.find((f) => f.name === name), plain = PLAIN[name] ?? ITS_OWN[type]?.[name]; return own ?? (plain ? { id: name, object_type: type, name, label: plain[0], kind: plain[1], settings: {}, is_needed: false, can_filter: true, holds_personal_data: false, help: null, place: 999 } : undefined); };
    return {
      me, kinds: new Map(now.kinds.map((k) => [k.name, k])), stages: now.stages.filter((s) => !s.retired_at).sort((a, b) => a.position - b.position), fields: (t) => of.get(t) ?? [], field,
      layout(t) { const all = now.layouts.filter((l) => l.object_type === t); return all.find((l) => l.for_roles?.some((r) => roles.has(r))) ?? all.find((l) => !l.for_roles?.length) ?? all[0]; },
      may: (a) => (every || may.has(a)) && !UNBUILT.has(a), choices: (f) => (f.settings.choices ?? []).map((c) => (typeof c === 'string' ? c : c.name)), again: () => setRound((n) => n + 1),
    };
  }, [now]);
  if (!defs) return trouble ? failed(trouble, () => setRound((n) => n + 1)) : waiting;
  return <Known.Provider value={defs}>{children}</Known.Provider>;
}
/** The views that people saved for a kind of record. */
export const useViews = (type: string): View[] => useAsk<{ rows: View[] }>('record.find', { type: 'saved_view', filter: { field: 'object_type', is: '=', value: type }, limit: 100 }, ['view', 'saved_view']).value?.rows ?? [];
