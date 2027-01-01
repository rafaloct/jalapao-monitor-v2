'use client';

/**
 * Toggle compacto PT/EN/ES da experiência pública da fila.
 * Os alvos têm 44 px de altura/largura para uso com uma mão em mobile;
 * o componente já se posiciona no canto superior direito das páginas da fila.
 */

import { FILA_LANGS, type FilaLang } from '@/lib/fila-i18n';
import { useFilaLang } from './useFilaLang';

const SHORT_LABEL: Record<FilaLang, string> = {
  pt: 'PT',
  en: 'EN',
  es: 'ES',
};

export default function FilaLanguageToggle() {
  const [lang, setLang, t] = useFilaLang();
  const fullLabel: Record<FilaLang, string> = {
    pt: t.languagePortuguese,
    en: t.languageEnglish,
    es: t.languageSpanish,
  };

  return (
    <div className="fixed right-4 top-4 z-[1100]">
      <div
        role="group"
        aria-label={t.languageSwitcherLabel}
        className="flex divide-x divide-jalapao-border overflow-hidden rounded-full border border-jalapao-border bg-white/90 shadow-sm backdrop-blur"
      >
        {FILA_LANGS.map((option) => {
          const active = option === lang;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              aria-label={fullLabel[option]}
              onClick={() => setLang(option)}
              className={`min-h-[44px] min-w-[44px] px-3 font-display text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep ${
                active
                  ? 'bg-jalapao-primaryDeep text-white'
                  : 'text-jalapao-textMuted hover:bg-jalapao-ground hover:text-jalapao-text'
              }`}
            >
              {SHORT_LABEL[option]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
