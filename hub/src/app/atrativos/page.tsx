import Link from 'next/link';
import { AttractionMedia } from '@/components/atrativos/AttractionMedia';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { LiveSituationProvider, SituationBadge, UpdatedAt } from '@/components/atrativos/LiveSituation';
import {
  attractionFacets,
  buildAttractionIndex,
  buildHospitalityIndex,
  filterAttractionCards,
  parseAtrativosTab,
  parseIndexFilters,
  type AttractionCard,
  type IndexFilters,
} from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { isPublicAttraction } from '@/lib/public-attractions';
import { projectHospitalityMarkers, projectMapMarkers } from '@/lib/map-projection';
import { AtrativosMapa } from '@/components/atrativos/AtrativosMapa';
import { fmtTimeBRT } from '@/lib/tz';
import { ATRATIVOS_I18N, interpolate, type AtrativosDictionary } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import type { PlaceType } from '@/lib/types';

// Situação ao vivo: sem cache de página.
export const dynamic = 'force-dynamic';

function hrefWith(filters: IndexFilters, patch: Partial<IndexFilters>): string {
  const next = { ...filters, ...patch };
  const q = new URLSearchParams();
  if (next.tipo) q.set('tipo', next.tipo);
  if (next.municipio) q.set('municipio', next.municipio);
  const s = q.toString();
  return s ? `/atrativos?${s}#lista` : '/atrativos#lista';
}

function Card({ card, eager, t }: { card: AttractionCard; eager: boolean; t: AtrativosDictionary }) {
  const typeName = t.placeType[card.type as PlaceType]?.singular ?? card.typeLabel;
  return (
    <li>
      <Link
        href={`/atrativos/${card.id}`}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border-2 border-jalapao-text shadow-[6px_6px_0_0_var(--ink-primary)] bg-jalapao-surface shadow-sm transition-shadow motion-safe:duration-150 hover:border-jalapao-borderStrong hover:shadow-md"
      >
        <div className="relative aspect-[3/2] w-full overflow-hidden bg-jalapao-terra">
          <AttractionMedia
            visual={card.visual}
            type={card.type}
            alt={
              card.visual.kind === 'photo'
                ? interpolate(t.common.photoAlt, { title: card.title })
                : interpolate(t.common.typeAlt, { type: typeName, title: card.title })
            }
            priority={eager}
            className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
          />
          <div className="absolute left-3 top-3">
            <SituationBadge id={card.id} fallback={card.situation} />
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
            {typeName}
            {card.municipio && <span className="font-medium text-jalapao-textMuted"> · {card.municipio}</span>}
          </p>
          <h2 className="font-display text-lg font-bold leading-snug text-jalapao-text group-hover:underline">
            {card.title}
          </h2>
          {card.subtitle && <p className="text-sm text-jalapao-textMuted">{card.subtitle}</p>}
        </div>
      </Link>
    </li>
  );
}

export default async function AtrativosIndexPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const snap = await loadPublicAttractionsSnapshot();
  const lang = currentAtrativosLang();
  const t = ATRATIVOS_I18N[lang];
  const aba = parseAtrativosTab(searchParams.aba);
  const hospitality = buildHospitalityIndex(snap.places);
  const all = buildAttractionIndex(snap.places, snap.todayVisits, undefined, snap.todayReservations);
  const facets = attractionFacets(all);
  const filters = parseIndexFilters(
    searchParams,
    facets.municipios.map((m) => m.value),
  );
  const cards = filterAttractionCards(all, filters);
  const initial = Object.fromEntries(all.map((c) => [c.id, c.situation]));
  // Mapa = mesmos atrativos da lista que têm posição pública; mesma situação.
  const mapMarkers = projectMapMarkers(snap.places.filter(isPublicAttraction), {
    now: snap.generatedAt,
    situations: initial,
  });

  return (
    <LiveSituationProvider initial={initial} initialUpdatedAt={snap.generatedAt.toISOString()}>
      <section className="border-b-4 border-jalapao-primary bg-jalapao-text">
        <div className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6 sm:pt-12">
          <h1 className="font-display text-3xl font-bold leading-tight text-jalapao-surface sm:text-5xl">
            {t.index.heroTitle}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-jalapao-terra sm:text-lg">
            {t.index.heroBody}
          </p>
          {lang !== 'pt' && (
            <p className="mt-2 text-sm font-medium text-jalapao-terra">
              {t.detail.contentInPortuguese}
            </p>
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
          <section id="lista" className="mt-6">
            <p className="text-sm text-jalapao-textMuted">{t.index.hospitalityNote}</p>
            {hospitality.length === 0 ? (
              <p className="mt-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 text-jalapao-textMuted">
                {t.index.hospitalityEmpty}
              </p>
            ) : (
              <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {hospitality.map((h) => (
                  <li key={h.id} className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                      {t.placeType[h.type]?.singular ?? h.typeLabel}
                      {h.municipio && <span className="font-medium text-jalapao-textMuted"> · {h.municipio}</span>}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-bold leading-snug text-jalapao-text">{h.title}</h2>
                  </li>
                ))}
              </ul>
            )}
          </section>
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
              {snap.offers.slice(0, 6).map((offer, index) => (
                <li
                  key={`${offer.place.placeId}-${offer.validTo}-${index}`}
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-4"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                    {offer.place.name}
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-jalapao-text">
                    {offer.title}
                  </p>
                  <p className="mt-1 text-sm text-jalapao-textMuted">
                    {offer.priceText ? `${offer.priceText} · ` : ''}
                    {offer.contactLabel} · {interpolate(t.common.offersUntil, { time: fmtTimeBRT(new Date(offer.validTo)) })}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <AtrativosMapa
          markers={mapMarkers}
          total={all.length}
          hospitality={projectHospitalityMarkers(snap.places)}
        />

        <nav aria-label={t.index.filterByType} className="mt-8 -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <ul className="flex gap-2">
            <li>
              <Link
                href={hrefWith(filters, { tipo: null })}
                aria-current={filters.tipo === null ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${
                  filters.tipo === null
                    ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                    : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
                }`}
              >
                {interpolate(t.index.all, { count: all.length })}
              </Link>
            </li>
            {facets.tipos.map((facet) => (
              <li key={facet.value}>
                <Link
                  href={hrefWith(filters, { tipo: facet.value as IndexFilters['tipo'] })}
                  aria-current={filters.tipo === facet.value ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${
                    filters.tipo === facet.value
                      ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                      : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
                  }`}
                >
                  {t.placeType[facet.value as PlaceType]?.plural ?? facet.label} ({facet.count})
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <form method="get" action="/atrativos" className="mt-3 flex flex-wrap items-end gap-3">
          {filters.tipo && <input type="hidden" name="tipo" value={filters.tipo} />}
          <div className="flex min-w-[220px] flex-1 flex-col gap-1 sm:flex-none">
            <label htmlFor="municipio" className="text-sm font-medium text-jalapao-textMuted">
              {t.index.municipio}
            </label>
            <select
              id="municipio"
              name="municipio"
              defaultValue={filters.municipio ?? ''}
              className="min-h-[44px] rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base text-jalapao-text"
            >
              <option value="">{t.index.allMunicipios}</option>
              {facets.municipios.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label} ({m.count})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary">
            {t.index.filter}
          </button>
          {(filters.tipo || filters.municipio) && (
            <Link
              href="/atrativos#lista"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold text-jalapao-primaryDeep underline"
            >
              {t.index.clearFilters}
            </Link>
          )}
        </form>

        <div id="lista" className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-jalapao-text" aria-live="polite">
            {cards.length === 1 ? t.index.oneAttraction : interpolate(t.index.manyAttractions, { count: cards.length })}
          </p>
          <UpdatedAt />
        </div>

        {cards.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 text-jalapao-textMuted">
            {all.length === 0 ? t.index.loadError : t.index.noResults}
          </p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((c, i) => (
              <Card key={c.id} card={c} eager={i < 2} t={t} />
            ))}
          </ul>
        )}
        </>
        )}
      </div>
      <InstitutionalFooter variant="full" />
    </LiveSituationProvider>
  );
}
