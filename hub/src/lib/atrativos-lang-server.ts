import { cookies, headers } from 'next/headers';

import { ATRATIVOS_LANG_COOKIE, resolveAtrativosLang, type AtrativosLang } from './atrativos-i18n';

/** Idioma da requisição atual (cookie do seletor, depois `Accept-Language`). */
export function currentAtrativosLang(): AtrativosLang {
  return resolveAtrativosLang(
    cookies().get(ATRATIVOS_LANG_COOKIE)?.value,
    headers().get('accept-language'),
  );
}
