// Addresses inside the app. An address holds the view and the filter, and never a name or an email address. Words that somebody typed stay in the history of this window only.
import { createContext, useContext, useEffect, useMemo, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';

export interface Place { path: string; parts: string[]; q: URLSearchParams; kept: Record<string, any> }
const read = (): Place => ({ path: location.pathname, parts: location.pathname.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(location.search), kept: (history.state as Record<string, any> | null) ?? {} });
const Here = createContext<Place>(read()), moved = new Set<() => void>();
export function go(to: string, o: { replace?: boolean; kept?: Record<string, any> } = {}): void { history[o.replace ? 'replaceState' : 'pushState'](o.kept ?? null, '', to); for (const f of moved) f(); if (!o.replace) document.getElementById('main')?.scrollTo(0, 0); }
export const usePlace = (): Place => useContext(Here);
export function Places({ children }: { children: ReactNode }) {
  const [place, set] = useState(read);
  useEffect(() => { const f = () => set(read()); moved.add(f); addEventListener('popstate', f); return () => { moved.delete(f); removeEventListener('popstate', f); }; }, []);
  return <Here.Provider value={useMemo(() => place, [place])}>{children}</Here.Provider>;
}
export function Link({ to, onClick, ...rest }: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return <a href={to} onClick={(e) => { onClick?.(e); if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(to); }} {...rest} />;
}
