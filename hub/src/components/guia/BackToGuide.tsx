'use client';

import { useEffect, useState } from 'react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { cameFromGuide } from '@/lib/portal';
import { SITE_I18N } from '@/lib/site-i18n';
import { GUIDE_SCOPE } from '@/lib/sw-atrativos-cache';

/**
 * Volta ao guia na página sem conexão. Ela aparece no endereço que falhou, e é
 * esse endereço que diz se a pessoa vinha do guia.
 */
export function BackToGuide() {
  const t = SITE_I18N[useAtrativosLang().lang].guide;
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(cameFromGuide(new URLSearchParams(window.location.search).get('de') ?? undefined));
  }, []);
  if (!show) return null;
  return (
    // <a> comum: navegação inteira, atendida pela cópia do guia.
    <a
      href={GUIDE_SCOPE}
      className="inline-flex min-h-[44px] items-center rounded-full border border-jalapao-borderStrong px-5 font-semibold text-jalapao-text"
    >
      {t.back}
    </a>
  );
}
