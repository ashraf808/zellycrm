// The words of the screens in the language of the person. A new language needs one file and one line here.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { setLocale } from '../data/format.ts';
import { en, type Words } from './en.ts';

export const LANGUAGES: Record<string, { name: string; right?: boolean; load(): Promise<Words> }> = {
  en: { name: 'English', load: async () => en },
};
const Now = createContext<{ words: Words; language: string; choose(l: string): void }>({ words: en, language: 'en', choose: () => undefined });
export const useWords = (): Words => useContext(Now).words;
export const useLanguage = () => useContext(Now);
const first = (): string => { const kept = localStorage.getItem('language'); if (kept && LANGUAGES[kept]) return kept; return navigator.languages.map((l) => l.slice(0, 2)).find((l) => LANGUAGES[l]) ?? 'en'; };
/** The page runs from right to left when the language does. ?right=1 turns it for a test in any language. */
export function Language({ children }: { children: ReactNode }) {
  const [language, set] = useState(first), [words, load] = useState<Words | undefined>(language === 'en' ? en : undefined);
  useEffect(() => { let here = true; void LANGUAGES[language]!.load().then((w) => { if (here) load(w); }); return () => { here = false; }; }, [language]);
  const full = navigator.languages.find((l) => l.startsWith(language)) ?? language;
  useEffect(() => { document.documentElement.lang = language; document.documentElement.dir = LANGUAGES[language]!.right || new URLSearchParams(location.search).get('right') ? 'rtl' : 'ltr'; }, [language]);
  setLocale(full);
  if (!words) return null;
  return <Now.Provider value={{ words, language, choose: (l) => { localStorage.setItem('language', l); set(l); } }}>{children}</Now.Provider>;
}
