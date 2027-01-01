'use client';

import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { FILA_I18N, type FilaDictionary, type FilaLang } from '@/lib/fila-i18n';

/** `[lang, setLang, t]` da fila, no mesmo idioma do resto do site. */
export function useFilaLang(): [FilaLang, (lang: FilaLang) => void, FilaDictionary] {
  const { lang, setLang } = useAtrativosLang();
  return [lang, setLang, FILA_I18N[lang]];
}
