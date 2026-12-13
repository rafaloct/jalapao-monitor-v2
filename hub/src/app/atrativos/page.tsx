import Link from 'next/link';
import { AttractionMedia } from '@/components/atrativos/AttractionMedia';
import { LiveSituationProvider, SituationBadge, UpdatedAt } from '@/components/atrativos/LiveSituation';
import {
  attractionFacets,
  buildAttractionIndex,
  filterAttractionCards,
  parseIndexFilters,
  type AttractionCard,
  type IndexFilters,
} from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { isPublicAttraction } from '@/lib/public-attractions';
import { projectMapMarkers } from '@/lib/map-projection';
import { AtrativosMapa } from '@/components/atrativos/AtrativosMapa';
import { fmtTimeBRT } from '@/lib/tz';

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

function Card({ card, eager }: { card: AttractionCard; eager: boolean }) {
  return (
    <li>
      <Link
        href={`/atrativos/${card.id}`}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border border-jalapao-border bg-jalapao-surface shadow-sm transition-shadow motion-safe:duration-150 hover:border-jalapao-borderStrong hover:shadow-md"
      >
        <div className="relative aspect-[3/2] w-full overflow-hidden bg-jalapao-terra">
          <AttractionMedia
            visual={card.visual}
            type={card.type}
            alt={card.visual.kind === 'photo' ? `Foto de ${card.title}` : `${card.typeLabel}: ${card.title}`}
            priority={eager}
            className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
          />
          <div className="absolute left-3 top-3">
            <SituationBadge id={card.id} fallback={card.situation} />
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
            {card.typeLabel}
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
      <section className="bg-gradient-to-b from-jalapao-terra to-jalapao-ground">
        <div className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6 sm:pt-12">
          <h1 className="font-display text-3xl font-bold leading-tight text-jalapao-text sm:text-5xl">
            Descubra o Jalapão com calma e cuidado
          </h1>
          <p className="mt-3 max-w-2xl text-base text-jalapao-textMuted sm:text-lg">
            Fervedouros, cachoeiras, serras e dunas do território. Veja como está cada lugar agora e
            escolha visitar quando houver espaço: isso protege as nascentes e melhora a sua experiência.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        {snap.offers.length > 0 && (
          <section aria-labelledby="ofertas-hoje" className="mb-8">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="ofertas-hoje"
                className="font-display text-2xl font-bold text-jalapao-text"
              >
                No Jalapão hoje
              </h2>
              <p className="text-sm text-jalapao-textMuted">
                Avisos declarados pelos locais, válidos até o horário indicado.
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
                    {offer.contactLabel} · até {fmtTimeBRT(new Date(offer.validTo))}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <AtrativosMapa markers={mapMarkers} total={all.length} />

        <nav aria-label="Filtrar por tipo" className="mt-8 -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <ul className="flex gap-2">
            <li>
              <Link
                href={hrefWith(filters, { tipo: null })}
                aria-current={filters.tipo === null ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${
                  filters.tipo === null
                    ? 'border-jalapao-primaryDeep bg-jalapao-primaryDeep text-white'
                    : 'border-jalapao-border bg-jalapao-surface text-jalapao-text hover:border-jalapao-borderStrong'
                }`}
              >
                Todos ({all.length})
              </Link>
            </li>
            {facets.tipos.map((t) => (
              <li key={t.value}>
                <Link
                  href={hrefWith(filters, { tipo: t.value as IndexFilters['tipo'] })}
                  aria-current={filters.tipo === t.value ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${
                    filters.tipo === t.value
                      ? 'border-jalapao-primaryDeep bg-jalapao-primaryDeep text-white'
                      : 'border-jalapao-border bg-jalapao-surface text-jalapao-text hover:border-jalapao-borderStrong'
                  }`}
                >
                  {t.label} ({t.count})
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <form method="get" action="/atrativos" className="mt-3 flex flex-wrap items-end gap-3">
          {filters.tipo && <input type="hidden" name="tipo" value={filters.tipo} />}
          <div className="flex min-w-[220px] flex-1 flex-col gap-1 sm:flex-none">
            <label htmlFor="municipio" className="text-sm font-medium text-jalapao-textMuted">
              Município
            </label>
            <select
              id="municipio"
              name="municipio"
              defaultValue={filters.municipio ?? ''}
              className="min-h-[44px] rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base text-jalapao-text"
            >
              <option value="">Todos os municípios</option>
              {facets.municipios.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label} ({m.count})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary">
            Filtrar
          </button>
          {(filters.tipo || filters.municipio) && (
            <Link
              href="/atrativos#lista"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold text-jalapao-primaryDeep underline"
            >
              Limpar filtros
            </Link>
          )}
        </form>

        <div id="lista" className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-jalapao-text" aria-live="polite">
            {cards.length === 1 ? '1 atrativo' : `${cards.length} atrativos`}
          </p>
          <UpdatedAt />
        </div>

        {cards.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 text-jalapao-textMuted">
            {all.length === 0
              ? 'Não foi possível carregar os atrativos agora. Tente novamente em instantes.'
              : 'Nenhum atrativo com esses filtros.'}
          </p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((c, i) => (
              <Card key={c.id} card={c} eager={i < 2} />
            ))}
          </ul>
        )}
      </div>
    </LiveSituationProvider>
  );
}
