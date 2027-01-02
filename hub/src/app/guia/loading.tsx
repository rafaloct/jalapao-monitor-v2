import { GuideHeader } from '@/components/guia/GuideHeader';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { SITE_I18N } from '@/lib/site-i18n';

/** Topo de verdade e o esqueleto do resumo enquanto o servidor consulta os dados. */
export default function GuiaLoading() {
  const lang = currentAtrativosLang();
  return (
    <main id="guia-carregando" className="min-h-screen bg-jalapao-ground text-jalapao-text">
      {/* Sem JavaScript nada troca o esqueleto pela página que já chegou: o CSS troca. */}
      <noscript
        dangerouslySetInnerHTML={{
          __html: '<style>#guia-carregando{display:none}div[hidden][id^="S:"]{display:block}</style>',
        }}
      />
      <div className="mx-auto max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-6">
        <GuideHeader lang={lang} />
        <p id="atrativos" role="status" className="mt-5 rounded-2xl bg-jalapao-secondaryDeep p-5 text-base text-white sm:p-6">
          {SITE_I18N[lang].guide.loading}
        </p>
        <div aria-hidden="true" className="mt-6 space-y-3 motion-safe:animate-pulse">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-jalapao-terra" />
          ))}
        </div>
      </div>
    </main>
  );
}
