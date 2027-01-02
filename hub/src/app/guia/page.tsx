import type { Metadata } from 'next';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { AtrativosServiceWorker } from '@/components/atrativos/AtrativosServiceWorker';
import { LiveSituationProvider } from '@/components/atrativos/LiveSituation';
import { GuideActions } from '@/components/guia/GuideActions';
import { GuideList, GuideVerdict } from '@/components/guia/GuideBoard';
import { GuideHeader } from '@/components/guia/GuideHeader';
import { GuideOffers } from '@/components/guia/GuideOffers';
import { GuideOfflineCopy } from '@/components/guia/GuideOfflineCopy';
import { GuideRetry } from '@/components/guia/GuideRetry';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { fetchActivePublicOffers, type PublicDailyOffer } from '@/lib/daily-offers';
import { toGuideCard } from '@/lib/portal';
import { buildAttractionIndex } from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { SITE_I18N } from '@/lib/site-i18n';

export function generateMetadata(): Metadata {
  const t = SITE_I18N[currentAtrativosLang()].guide;
  return { title: t.metaTitle, description: t.metaDescription };
}

export const dynamic = 'force-dynamic';

const MAIN = 'min-h-screen bg-jalapao-ground text-jalapao-text';
const WRAP = 'mx-auto max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-6';

export default async function GuiaPage() {
  const lang = currentAtrativosLang();
  const t = SITE_I18N[lang].guide;
  let snap;
  try {
    snap = await loadPublicAttractionsSnapshot();
  } catch {
    return (
      <>
        <main id="conteudo-principal" className={MAIN}>
          <div className={WRAP}>
            <GuideHeader />
            <section id="atrativos" role="alert" className="panel mt-6 max-w-2xl p-5 sm:p-6">
              <h2 className="font-display text-xl font-bold">{t.offlineTitle}</h2>
              <p className="mt-2">{t.offline}</p>
              <div className="mt-4">
                <GuideRetry />
              </div>
            </section>
          </div>
        </main>
        <InstitutionalFooter variant="compact" showTeam={false} />
      </>
    );
  }

  const index = buildAttractionIndex(snap.places, snap.todayVisits, undefined, snap.todayReservations, lang);
  const cards = index.map(toGuideCard);
  const initial = Object.fromEntries(cards.map((c) => [c.id, c.situation]));

  // Ofertas são complemento: sem elas a lista continua valendo.
  const offers: PublicDailyOffer[] | null = await fetchActivePublicOffers(snap.places, 'guide_feed').catch(() => null);

  return (
    <LiveSituationProvider initial={initial} initialUpdatedAt={snap.generatedAt.toISOString()}>
      <AtrativosServiceWorker />
      <GuideOfflineCopy />
      {/* A marca libera a cópia sem sinal; o aviso de servidor fora do ar não a tem (public/sw-atrativos.js). */}
      <main id="conteudo-principal" className={MAIN} data-copia-offline="guia">
        <div className={WRAP}>
          <GuideHeader />
          {/* Celular: resumo, ações, ofertas e lista. Em tela larga, ações e ofertas viram coluna ao lado. */}
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:gap-x-8">
            <GuideVerdict cards={cards} />
            <div className="space-y-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
              <GuideActions />
              <GuideOffers offers={offers} linkable={cards.map((c) => c.id)} />
            </div>
            <GuideList cards={cards} />
          </div>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </LiveSituationProvider>
  );
}
