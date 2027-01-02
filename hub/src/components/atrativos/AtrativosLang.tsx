'use client';

/**
 * Idioma das páginas públicas. O servidor entrega o idioma inicial no HTML
 * (layout raiz); o seletor grava o cookie, troca os textos do cliente na hora
 * e pede um refresh da árvore do servidor, sem trocar de rota nem perder
 * filtros ou estado.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  ATRATIVOS_I18N,
  ATRATIVOS_LANG_COOKIE,
  ATRATIVOS_LANGS,
  atrativosLocale,
  isAtrativosLang,
  type AtrativosDictionary,
  type AtrativosLang,
} from '@/lib/atrativos-i18n';
import { FILA_LANG_STORAGE_KEY } from '@/lib/fila-i18n';
import { dropCachedPages } from '@/lib/sw-atrativos-cache';

interface AtrativosLangState {
  lang: AtrativosLang;
  t: AtrativosDictionary;
  setLang: (next: AtrativosLang) => void;
}

const AtrativosLangContext = createContext<AtrativosLangState>({
  lang: 'pt',
  t: ATRATIVOS_I18N.pt,
  setLang: () => {},
});

function cookieLang(): AtrativosLang | null {
  const raw = document.cookie.split('; ').find((c) => c.startsWith(`${ATRATIVOS_LANG_COOKIE}=`));
  const value = raw?.slice(ATRATIVOS_LANG_COOKIE.length + 1);
  return isAtrativosLang(value) ? value : null;
}

export function AtrativosLangProvider({
  lang: serverLang,
  fixed = false,
  children,
}: {
  lang: AtrativosLang;
  /** Área de um idioma só (painel): não lê nem grava a escolha do visitante. */
  fixed?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [lang, setLangState] = useState(serverLang);
  useEffect(() => setLangState(serverLang), [serverLang]);

  const setLang = useCallback(
    (next: AtrativosLang) => {
      if (fixed) return;
      document.cookie = `${ATRATIVOS_LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = atrativosLocale(next);
      setLangState(next);
      // As cópias offline foram guardadas no idioma anterior. Sem resposta do
      // servidor o refresh viraria navegação: cairia no erro do navegador ou, com
      // cópia no idioma antigo, recarregaria a página sem parar.
      void dropCachedPages(atrativosLocale(next)).then((reached) => {
        if (reached) router.refresh();
      });
    },
    [fixed, router],
  );

  useEffect(() => {
    if (fixed) return;
    const chosen = cookieLang();
    if (chosen) {
      // HTML guardado (service worker, voltar do navegador) em outro idioma.
      if (chosen !== serverLang) setLang(chosen);
      return;
    }
    // A fila guardava a escolha em localStorage; vale uma vez, sem cookie.
    try {
      const stored = window.localStorage.getItem(FILA_LANG_STORAGE_KEY);
      window.localStorage.removeItem(FILA_LANG_STORAGE_KEY);
      if (isAtrativosLang(stored) && stored !== serverLang) setLang(stored);
    } catch {
      // Armazenamento bloqueado: segue o idioma do navegador.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na abertura da página
  }, []);

  const value = useMemo(() => ({ lang, t: ATRATIVOS_I18N[lang], setLang }), [lang, setLang]);
  return <AtrativosLangContext.Provider value={value}>{children}</AtrativosLangContext.Provider>;
}

export function useAtrativosLang(): AtrativosLangState {
  return useContext(AtrativosLangContext);
}

export function AtrativosLanguageToggle({ className = '' }: { className?: string }) {
  const { lang, t, setLang } = useAtrativosLang();

  return (
    <div
      role="group"
      aria-label={t.common.switcherLabel}
      className={`flex shrink-0 overflow-hidden rounded-full border border-jalapao-border bg-jalapao-surface text-sm font-semibold ${className}`}
    >
      {ATRATIVOS_LANGS.map((option) => {
        const active = option === lang;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            aria-label={t.common.languageNames[option]}
            onClick={() => {
              if (!active) setLang(option);
            }}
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
