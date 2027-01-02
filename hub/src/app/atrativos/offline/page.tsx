import type { Metadata } from 'next';

import { BackToGuide } from '@/components/guia/BackToGuide';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { ATRATIVOS_I18N } from '@/lib/atrativos-i18n';

/**
 * Página sem conexão do app do turista (#268). O service worker
 * `/sw-atrativos.js` guarda esta página ao instalar e a mostra quando uma
 * navegação dentro de /atrativos falha por falta de rede, no lugar do erro
 * do Chrome.
 */
export function generateMetadata(): Metadata {
  return {
    title: ATRATIVOS_I18N[currentAtrativosLang()].meta.offlineTitle,
    robots: { index: false, follow: false },
  };
}

export default function AtrativosOfflinePage() {
  const t = ATRATIVOS_I18N[currentAtrativosLang()].offline;
  return (
    <section className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
      <h1 className="font-display text-2xl font-bold text-jalapao-text">{t.title}</h1>
      <p className="mt-3 text-base text-jalapao-textMuted">{t.body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {/* <a> comum: força uma navegação nova, que tenta a rede de novo. */}
        <a
          href="/atrativos"
          className="inline-flex min-h-[44px] items-center rounded-full bg-jalapao-primaryDeep px-5 font-semibold text-white"
        >
          {t.retry}
        </a>
        <BackToGuide />
      </div>
    </section>
  );
}
