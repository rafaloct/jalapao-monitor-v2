'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAtrativosLang } from './AtrativosLang';
import {
  matchesSearchQuery,
  type HospitalityCard,
  type PublicHospitalityType,
} from '@/lib/public-attractions';
import { atrativosLocale, interpolate } from '@/lib/atrativos-i18n';
import { hospitalityDescriptionLines } from '@/lib/hospitality-description';

interface Props {
  items: HospitalityCard[];
}

export function HospedagemListClient({ items }: Props) {
  const { lang, t } = useAtrativosLang();
  const [query, setQuery] = useState('');
  const [tipo, setTipo] = useState<PublicHospitalityType | null>(null);
  const [municipio, setMunicipio] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Pelo id: ao trocar de idioma com a ficha aberta, ela acompanha a lista nova.
  const selected = items.find((h) => h.id === selectedId) ?? null;
  const setSelected = (h: HospitalityCard | null) => setSelectedId(h?.id ?? null);

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  const counts = useMemo(() => {
    let pousada = 0;
    let restaurante = 0;
    const muns = new Map<string, number>();
    for (const h of items) {
      if (h.type === 'pousada') pousada += 1;
      else if (h.type === 'restaurante') restaurante += 1;
      if (h.municipio) muns.set(h.municipio, (muns.get(h.municipio) ?? 0) + 1);
    }
    return {
      pousada,
      restaurante,
      municipios: Array.from(muns.entries())
        .sort((a, b) => a[0].localeCompare(b[0], atrativosLocale(lang)))
        .map(([value, count]) => ({ value, count })),
    };
  }, [items, lang]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return items.filter(
      (h) =>
        (!tipo || h.type === tipo) &&
        (!municipio || h.municipio === municipio) &&
        (!q || matchesSearchQuery(`${h.title} ${h.municipio ?? ''} ${h.typeLabel} ${t.placeType[h.type].singular}`, q)),
    );
  }, [items, tipo, municipio, query, t]);

  const hasActiveFilter = Boolean(tipo || municipio || query.trim());

  const clearAll = () => {
    setTipo(null);
    setMunicipio(null);
    setQuery('');
  };

  if (items.length === 0) {
    return (
      <section id="lista" className="mt-6">
        <p className="text-sm text-jalapao-textMuted">{t.index.hospitalityNote}</p>
        <p className="mt-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 text-jalapao-textMuted">
          {t.index.hospitalityEmpty}
        </p>
      </section>
    );
  }

  return (
    <section id="lista" className="mt-6">
      <p className="text-sm text-jalapao-textMuted">{t.index.hospitalityNote}</p>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t.index.filterByType}>
        <button
          type="button"
          onClick={() => setTipo(null)}
          aria-pressed={tipo === null}
          className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold ${
            tipo === null
              ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
              : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
          }`}
        >
          {interpolate(t.index.hospitalityAllTypes, { count: items.length })}
        </button>
        {counts.pousada > 0 && (
          <button
            type="button"
            onClick={() => setTipo('pousada')}
            aria-pressed={tipo === 'pousada'}
            className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold ${
              tipo === 'pousada'
                ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
            }`}
          >
            {t.placeType.pousada.plural} ({counts.pousada})
          </button>
        )}
        {counts.restaurante > 0 && (
          <button
            type="button"
            onClick={() => setTipo('restaurante')}
            aria-pressed={tipo === 'restaurante'}
            className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold ${
              tipo === 'restaurante'
                ? 'border-jalapao-secondary bg-jalapao-secondary text-white shadow-[4px_4px_0_0_var(--ink-primary)]'
                : 'border-jalapao-text bg-jalapao-surface text-jalapao-text shadow-[4px_4px_0_0_var(--ink-primary)] hover:bg-jalapao-terra'
            }`}
          >
            {t.placeType.restaurante.plural} ({counts.restaurante})
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          <label htmlFor="busca-hospedagem" className="text-sm font-medium text-jalapao-textMuted">
            {t.index.searchLabel}
          </label>
          <div className="relative flex items-center">
            <input
              id="busca-hospedagem"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.index.hospitalitySearchPlaceholder}
              autoComplete="off"
              className="min-h-[44px] w-full rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 pr-10 text-base text-jalapao-text placeholder:text-jalapao-textMuted/75"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t.index.searchClear}
                className="absolute right-1 inline-flex h-10 w-10 items-center justify-center rounded-md text-sm font-bold text-jalapao-textMuted hover:bg-jalapao-terra hover:text-jalapao-text"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {counts.municipios.length > 0 && (
          <div className="flex min-w-[220px] flex-1 flex-col gap-1 sm:flex-none">
            <label htmlFor="municipio-hospedagem" className="text-sm font-medium text-jalapao-textMuted">
              {t.index.municipio}
            </label>
            <select
              id="municipio-hospedagem"
              value={municipio ?? ''}
              onChange={(e) => setMunicipio(e.target.value || null)}
              className="min-h-[44px] rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base text-jalapao-text"
            >
              <option value="">{t.index.allMunicipios}</option>
              {counts.municipios.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.value} ({m.count})
                </option>
              ))}
            </select>
          </div>
        )}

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

      <p className="mt-5 text-sm font-medium text-jalapao-text" aria-live="polite">
        {filtered.length === 1
          ? t.index.hospitalityCountOne
          : interpolate(t.index.hospitalityCountMany, { count: filtered.length })}
      </p>

      {filtered.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 text-jalapao-textMuted">
          <p>{t.index.hospitalityNoResults}</p>
          {hasActiveFilter && (
            <button type="button" onClick={clearAll} className="btn-primary mt-4">
              {t.index.clearFilters}
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => setSelected(h)}
                className="group flex h-full w-full flex-col justify-between rounded-2xl border-2 border-jalapao-text bg-jalapao-surface p-4 text-left shadow-[4px_4px_0_0_var(--ink-primary)] transition-colors hover:bg-jalapao-terra/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primary"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                    {t.placeType[h.type].singular}
                    {h.municipio && (
                      <span className="font-medium text-jalapao-textMuted"> · {h.municipio}</span>
                    )}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-bold leading-snug text-jalapao-text group-hover:underline">
                    {h.title}
                  </h2>
                  {h.operatingHours && (
                    <p className="mt-1 text-xs text-jalapao-textMuted">{h.operatingHours}</p>
                  )}
                </div>
                <span className="mt-3 inline-flex items-center gap-1 font-mono text-xs font-bold uppercase tracking-wider text-jalapao-primaryDeep">
                  {t.index.hospitalityOpenDetails} <span aria-hidden="true">→</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hosp-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-jalapao-text bg-jalapao-surface p-6 shadow-[6px_6px_0_0_var(--ink-primary)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                  {t.placeType[selected.type].singular}
                  {selected.municipio && (
                    <span className="font-medium text-jalapao-textMuted"> · {selected.municipio}</span>
                  )}
                </p>
                <h3
                  id="hosp-modal-title"
                  className="mt-1 font-display text-2xl font-bold leading-snug text-jalapao-text"
                >
                  {selected.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label={t.index.hospitalityClose}
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-jalapao-borderStrong bg-jalapao-ground text-lg font-bold text-jalapao-text hover:bg-jalapao-terra"
              >
                ×
              </button>
            </div>

            {selected.description && (
              <div className="mt-3 space-y-1 text-base text-jalapao-text">
                {hospitalityDescriptionLines(selected.description, lang).map((line) => (
                  <p key={line}>{line}</p>
                ))}
                {selected.description.original && (
                  <p>
                    {lang !== 'pt' && <span className="text-jalapao-textMuted">{t.hospitality.originalNote} </span>}
                    <span lang="pt-BR">{selected.description.original}</span>
                  </p>
                )}
              </div>
            )}

            <dl className="mt-4 space-y-2 text-sm">
              {(selected.operatingHours || selected.operatingHoursOriginal) && (
                <div>
                  <dt className="font-semibold text-jalapao-text">{t.index.hospitalityHours}</dt>
                  <dd className="text-jalapao-textMuted">
                    {selected.operatingHours ?? (
                      <>
                        {lang !== 'pt' && `${t.hospitality.originalNote} `}
                        <span lang="pt-BR">{selected.operatingHoursOriginal}</span>
                      </>
                    )}
                  </dd>
                </div>
              )}
              {selected.contactPhone ? (
                <div>
                  <dt className="font-semibold text-jalapao-text">{t.index.hospitalityPhone}</dt>
                  <dd>
                    <a
                      href={`tel:${selected.contactPhone.replace(/[^\d+]/g, '')}`}
                      className="inline-flex min-h-[44px] items-center font-semibold text-jalapao-primaryDeep underline"
                    >
                      {selected.contactPhone}
                    </a>
                  </dd>
                </div>
              ) : (
                <p className="text-sm text-jalapao-textMuted">{t.index.hospitalityNoContact}</p>
              )}
            </dl>

            <p className="mt-3 text-xs text-jalapao-textMuted">{t.index.hospitalityNote}</p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href={selected.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
              >
                {t.index.hospitalityOpenMap}
                <span className="sr-only">{t.gps.outsideSite}</span>
              </a>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="btn-secondary"
              >
                {t.index.hospitalityClose}
              </button>
            </div>
            {!selected.mapExact && (
              <p className="mt-2 text-xs text-jalapao-textMuted">{t.index.hospitalityMapApprox}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
