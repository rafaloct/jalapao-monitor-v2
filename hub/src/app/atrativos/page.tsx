import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { LiveSituationProvider } from '@/components/atrativos/LiveSituation';
import {
  attractionFacets,
  buildAttractionIndex,
  buildHospitalityIndex,
  parseAtrativosTab,
  parseIndexFilters,
  visiblePublicAttractions,
} from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { projectHospitalityMarkers, projectMapMarkers } from '@/lib/map-projection';
import { AtrativosMapa } from '@/components/atrativos/AtrativosMapa';
import { AtrativosListClient } from '@/components/atrativos/AtrativosListClient';
import { HospedagemListClient } from '@/components/atrativos/HospedagemListClient';
import { fmtTimeBRT } from '@/lib/tz';
import { ATRATIVOS_I18N, interpolate } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { Suspense } from 'react';
import { LuzDoDia } from '@/components/atrativos/LuzDoDia';
import { localizeOffer } from '@/lib/offer-i18n';
import { momentosDeLuz } from '@/lib/luz-do-dia';
import {
  AvisosTopoCelularAsync,
  ClimaFaixaRegionalAsync,
  ClimaFaixaRegionalReserva,
} from '@/components/atrativos/ClimaViajante';

// Situação ao vivo: sem cache de página.
export const dynamic = 'force-dynamic';

export default async function AtrativosIndexPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const snap = await loadPublicAttractionsSnapshot();
  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang];
  const aba = parseAtrativosTab(searchParams.aba);
  const hospitality = buildHospitalityIndex(snap.places, lang);
  const all = buildAttractionIndex(snap.places, snap.todayVisits, undefined, snap.todayReservations, lang);
  const facets = attractionFacets(all);
  const filters = parseIndexFilters(
    searchParams,
    facets.municipios.map((m) => m.value),
  );
  const offers = snap.offers.slice(0, 6).map((offer) => ({ offer, text: localizeOffer(offer, lang) }));
  const initial = Object.fromEntries(all.map((c) => [c.id, c.situation]));
  // Mapa = mesmos atrativos visíveis da lista que têm posição pública; mesma situação.
  const mapMarkers = projectMapMarkers(visiblePublicAttractions(snap.places), {
    now: snap.generatedAt,
    situations: initial,
  });

  return (
    <LiveSituationProvider initial={initial} initialUpdatedAt={snap.generatedAt.toISOString()}>
      <section className="border-b-4 border-jalapao-primary bg-jalapao-text">
        <div className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6 sm:pt-12">
          {aba === 'atrativos' && (
            <Suspense fallback={null}>
              <AvisosTopoCelularAsync />
            </Suspense>
          )}
          <h1 className="font-display text-3xl font-bold leading-tight text-jalapao-surface sm:text-5xl">
            {t.index.heroTitle}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-jalapao-terra sm:text-lg">
            {t.index.heroBody}
          </p>
          {aba === 'atrativos' && (
            <LuzDoDia momentos={momentosDeLuz(all)} agoraIso={snap.generatedAt.toISOString()} />
          )}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <nav aria-label={t.index.filterByType} className="mt-6 flex gap-2 border-b border-jalapao-border pb-3">
          <Link
            href="/atrativos#lista"
            aria-current={aba === 'atrativos' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold ${
              aba === 'atrativos'
                ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
            }`}
          >
            {t.index.tabAtrativos}
          </Link>
          <Link
            href="/atrativos?aba=hospedagem#lista"
            aria-current={aba === 'hospedagem' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold ${
              aba === 'hospedagem'
                ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
            }`}
          >
            {t.index.tabHospitality} ({hospitality.length})
          </Link>
        </nav>

        {aba === 'hospedagem' ? (
          <HospedagemListClient items={hospitality} />
        ) : (
        <>
        {snap.offers.length > 0 && (
          <section aria-labelledby="ofertas-hoje" className="mb-8">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="ofertas-hoje"
                className="font-display text-2xl font-bold text-jalapao-text"
              >
                {t.common.offersTitle}
              </h2>
              <p className="text-sm text-jalapao-textMuted">
                {t.index.offersNote}
              </p>
            </div>
            <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {offers.map(({ offer, text }, index) => (
                <li
                  key={`${offer.place.placeId}-${offer.validTo}-${index}`}
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-4"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                    {offer.place.name}
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-jalapao-text">
                    <span lang={text.lang.title}>{text.title}</span>
                  </p>
                  <p className="mt-1 text-sm text-jalapao-textMuted">
                    {text.price && <span lang={text.lang.price}>{text.price} · </span>}
                    {text.contact} · {interpolate(t.common.offersUntil, { time: fmtTimeBRT(new Date(offer.validTo)) })}
                  </p>
                  {text.original && (
                    <p className="mt-1 text-xs text-jalapao-textMuted">{t.offers.originalNote}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <Suspense fallback={<ClimaFaixaRegionalReserva />}>
          <ClimaFaixaRegionalAsync />
        </Suspense>

        <AtrativosMapa
          markers={mapMarkers}
          total={all.length}
          hospitality={projectHospitalityMarkers(snap.places)}
        />

        <AtrativosListClient
          cards={all}
          facets={facets}
          initialTipo={filters.tipo}
          initialMunicipio={filters.municipio}
          initialQuery={filters.q ?? ''}
        />
        </>
        )}
      </div>
      <InstitutionalFooter variant="full" />
    </LiveSituationProvider>
  );
}
