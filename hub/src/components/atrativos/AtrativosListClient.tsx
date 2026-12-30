'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AttractionMedia } from './AttractionMedia';
import { NoLiveTelemetryNotice, SituationBadge, UpdatedAt } from './LiveSituation';
import { useAtrativosLang } from './AtrativosLang';
import {
  filterAttractionCards,
  type AttractionCard,
  type FacetOption,
  type PublicAttractionType,
} from '@/lib/public-attractions';
import { interpolate } from '@/lib/atrativos-i18n';
import type { PlaceType } from '@/lib/types';

interface Props {
  cards: AttractionCard[];
  facets: {
    tipos: FacetOption[];
    municipios: FacetOption[];
  };
  initialTipo: PublicAttractionType | null;
  initialMunicipio: string | null;
  initialQuery: string;
}

function syncUrl(tipo: PublicAttractionType | null, municipio: string | null, q: string) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams();
  if (tipo) params.set('tipo', tipo);
  if (municipio) params.set('municipio', municipio);
  if (q.trim()) params.set('q', q.trim());
  const qs = params.toString();
  const next = qs ? `/atrativos?${qs}#lista` : '/atrativos#lista';
  window.history.replaceState(null, '', next);
}

export function AtrativosListClient({
  cards,
  facets,
  initialTipo,
  initialMunicipio,
  initialQuery,
}: Props) {
  const { t } = useAtrativosLang();
  const [tipo, setTipo] = useState<PublicAttractionType | null>(initialTipo);
  const [municipio, setMunicipio] = useState<string | null>(initialMunicipio);
  const [query, setQuery] = useState(initialQuery);

  const filtered = useMemo(
    () => filterAttractionCards(cards, { tipo, municipio, q: query }),
    [cards, tipo, municipio, query],
  );

  const hasActiveFilter = Boolean(tipo || municipio || query.trim());

  const handleTipo = (next: PublicAttractionType | null) => {
    setTipo(next);
    syncUrl(next, municipio, query);
  };

  const handleMunicipio = (next: string | null) => {
    setMunicipio(next);
    syncUrl(tipo, next, query);
  };

  const handleQuery = (next: string) => {
    setQuery(next);
    syncUrl(tipo, municipio, next);
  };

  const clearAll = () => {
    setTipo(null);
    setMunicipio(null);
    setQuery('');
    syncUrl(null, null, '');
  };

  return (
    <>
      <nav aria-label={t.index.filterByType} className="mt-8 -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <ul className="flex gap-2">
          <li>
            <button
              type="button"
              onClick={() => handleTipo(null)}
              aria-pressed={tipo === null}
              className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${
                tipo === null
                  ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                  : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
              }`}
            >
              {interpolate(t.index.all, { count: cards.length })}
            </button>
          </li>
          {facets.tipos.map((facet) => (
            <li key={facet.value}>
              <button
                type="button"
                onClick={() => handleTipo(facet.value as PublicAttractionType)}
                aria-pressed={tipo === facet.value}
                className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${
                  tipo === facet.value
                    ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                    : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
                }`}
              >
                {t.placeType[facet.value as PlaceType]?.plural ?? facet.label} ({facet.count})
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          <label htmlFor="busca-atrativo" className="text-sm font-medium text-jalapao-textMuted">
            {t.index.searchLabel}
          </label>
          <div className="relative flex items-center">
            <input
              id="busca-atrativo"
              name="q"
              type="search"
              value={query}
              onChange={(e) => handleQuery(e.target.value)}
              placeholder={t.index.searchPlaceholder}
              autoComplete="off"
              className="min-h-[44px] w-full rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 pr-10 text-base text-jalapao-text placeholder:text-jalapao-textMuted/75"
            />
            {query && (
              <button
                type="button"
                onClick={() => handleQuery('')}
                aria-label={t.index.searchClear}
                className="absolute right-1 inline-flex h-10 w-10 items-center justify-center rounded-md text-sm font-bold text-jalapao-textMuted hover:bg-jalapao-terra hover:text-jalapao-text"
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="flex min-w-[220px] flex-1 flex-col gap-1 sm:flex-none">
          <label htmlFor="municipio" className="text-sm font-medium text-jalapao-textMuted">
            {t.index.municipio}
          </label>
          <select
            id="municipio"
            name="municipio"
            value={municipio ?? ''}
            onChange={(e) => handleMunicipio(e.target.value || null)}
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

        {hasActiveFilter && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 text-sm font-semibold text-jalapao-primaryDeep hover:bg-jalapao-terra"
          >
            {t.index.clearFilters}
          </button>
        )}
      </div>

      <NoLiveTelemetryNotice />

      <div id="lista" className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-jalapao-text" aria-live="polite">
          {filtered.length === 1
            ? t.index.oneAttraction
            : interpolate(t.index.manyAttractions, { count: filtered.length })}
        </p>
        <UpdatedAt />
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 text-jalapao-textMuted">
          <p>{cards.length === 0 ? t.index.loadError : t.index.noResults}</p>
          {hasActiveFilter && (
            <button type="button" onClick={clearAll} className="btn-primary mt-4">
              {t.index.clearFilters}
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((card, i) => {
            const typeName = t.placeType[card.type as PlaceType]?.singular ?? card.typeLabel;
            return (
              <li key={card.id}>
                <Link
                  href={`/atrativos/${card.id}`}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border-2 border-jalapao-text bg-jalapao-surface shadow-[6px_6px_0_0_var(--ink-primary)] transition-shadow motion-safe:duration-150 hover:border-jalapao-borderStrong hover:shadow-md"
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
                      priority={i < 2}
                      className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
                    />
                    <div className="absolute left-3 top-3">
                      <SituationBadge id={card.id} fallback={card.situation} hideWhenNoLive />
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                      {typeName}
                      {card.municipio && (
                        <span className="font-medium text-jalapao-textMuted"> · {card.municipio}</span>
                      )}
                    </p>
                    <h2 className="font-display text-lg font-bold leading-snug text-jalapao-text group-hover:underline">
                      {card.title}
                    </h2>
                    {card.subtitle && <p className="text-sm text-jalapao-textMuted">{card.subtitle}</p>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
