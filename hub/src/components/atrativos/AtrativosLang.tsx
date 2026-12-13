'use client';

/**
 * Idioma das páginas públicas de atrativos. O servidor entrega o idioma
 * inicial no HTML; o seletor grava o cookie e pede um refresh da árvore
 * do servidor, sem trocar de rota.
 */

import { createContext, useContext, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  ATRATIVOS_I18N,
  ATRATIVOS_LANG_COOKIE,
  ATRATIVOS_LANGS,
  type AtrativosDictionary,
  type AtrativosLang,
} from '@/lib/atrativos-i18n';

interface AtrativosLangState {
  lang: AtrativosLang;
  t: AtrativosDictionary;
}

const AtrativosLangContext = createContext<AtrativosLangState>({
  lang: 'pt',
  t: ATRATIVOS_I18N.pt,
});

export function AtrativosLangProvider({ lang, children }: { lang: AtrativosLang; children: ReactNode }) {
  return (
    <AtrativosLangContext.Provider value={{ lang, t: ATRATIVOS_I18N[lang] }}>
      {children}
    </AtrativosLangContext.Provider>
  );
}

export function useAtrativosLang(): AtrativosLangState {
  return useContext(AtrativosLangContext);
}

export function AtrativosLanguageToggle() {
  const { lang, t } = useAtrativosLang();
  const router = useRouter();

  const choose = (next: AtrativosLang) => {
    if (next === lang) return;
    document.cookie = `${ATRATIVOS_LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };

  return (
    <div role="group" aria-label={t.common.switcherLabel} className="flex shrink-0 overflow-hidden rounded-full border border-jalapao-border bg-jalapao-surface text-sm font-semibold">
      {ATRATIVOS_LANGS.map((option) => {
        const active = option === lang;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            aria-label={t.common.languageNames[option]}
            onClick={() => choose(option)}
            className={`min-h-[44px] min-w-[44px] px-3 font-display transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep ${
              active ? 'bg-jalapao-primaryDeep text-white' : 'text-jalapao-textMuted hover:bg-jalapao-ground hover:text-jalapao-text'
            }`}
          >
            {option.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
