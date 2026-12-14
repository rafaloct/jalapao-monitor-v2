import type { Metadata } from 'next';

import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import type { AtrativosLang } from '@/lib/atrativos-i18n';

/**
 * Página sem conexão do app do turista (#268). O service worker
 * `/sw-atrativos.js` guarda esta página ao instalar e a mostra quando uma
 * navegação dentro de /atrativos falha por falta de rede, no lugar do erro
 * do Chrome.
 */
export const metadata: Metadata = {
  title: 'Sem conexão',
  robots: { index: false, follow: false },
};

const TEXT: Record<AtrativosLang, { title: string; body: string; retry: string }> = {
  pt: {
    title: 'Sem conexão com a internet',
    body: 'Para ver a situação de agora de cada atrativo, o app precisa de internet. Confira o sinal ou o Wi-Fi e tente de novo.',
    retry: 'Tentar de novo',
  },
  en: {
    title: 'No internet connection',
    body: 'The app needs internet to show how each attraction is right now. Check your signal or Wi-Fi and try again.',
    retry: 'Try again',
  },
  es: {
    title: 'Sin conexión a internet',
    body: 'Para ver la situación actual de cada atractivo, la app necesita internet. Revisa la señal o el Wi-Fi e inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
  },
};

export default function AtrativosOfflinePage() {
  const t = TEXT[currentAtrativosLang()] ?? TEXT.pt;
  return (
    <section className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
      <h1 className="font-display text-2xl font-bold text-jalapao-text">{t.title}</h1>
      <p className="mt-3 text-base text-jalapao-textMuted">{t.body}</p>
      <div className="mt-6 flex justify-center">
        {/* <a> comum: força uma navegação nova, que tenta a rede de novo. */}
        <a
          href="/atrativos"
          className="inline-flex min-h-[44px] items-center rounded-full bg-jalapao-primaryDeep px-5 font-semibold text-white"
        >
          {t.retry}
        </a>
      </div>
    </section>
  );
}
