'use client';

import type { RefObject } from 'react';
import type { PlaceType, PlaceWithStats } from '@/lib/types';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import {
  capacityStatusLabel,
  communityApprovalBadgeLabel,
  getOperationalDirective,
} from '@/lib/places-service';
import { PlaceIcon } from './PlaceIcon';
import { configuredBathCycleMinutes } from '@/lib/bath-cycle';
import { pessoasLabel } from '@/lib/glossario';

export type ExceptionKey = 'movimento' | 'alerta' | 'sem_cota';
export type GridDensity = 'cards' | 'tabela';

const EXCEPTION_OPTIONS: { key: ExceptionKey; label: string }[] = [
  { key: 'movimento', label: 'Com movimento hoje' },
  { key: 'alerta', label: 'Alertas / Fila' },
  { key: 'sem_cota', label: 'Sem cota' },
];

interface OccupancyGridProps {
  places: PlaceWithStats[];
  visiblePlaces: PlaceWithStats[];
  filterType: string;
  onFilterTypeChange: (v: string) => void;
  search: string;
  onSearchChange: (v: string) => void;
  searchInputRef: RefObject<HTMLInputElement>;
  exceptions: ExceptionKey[];
  onExceptionsChange: (v: ExceptionKey[]) => void;
  density: GridDensity;
  onDensityChange: (v: GridDensity) => void;
  selectedPlaceId: string | null;
  onSelectPlace: (id: string) => void;
}

function levelStyles(level: PlaceWithStats['capacityLevel']) {
  if (level === 'critical') {
    return {
      bar: 'bg-jalapao-danger',
      pill: 'bg-jalapao-dangerBg text-jalapao-danger border-jalapao-danger/30',
      value: 'text-jalapao-danger',
    };
  }
  if (level === 'warn') {
    return {
      bar: 'bg-jalapao-warn',
      pill: 'bg-jalapao-warnBg text-jalapao-warn border-jalapao-warn/30',
      value: 'text-jalapao-warn',
    };
  }
  return {
    bar: 'bg-jalapao-ok',
    pill: 'bg-jalapao-okBg text-jalapao-ok border-jalapao-ok/30',
    value: 'text-jalapao-ok',
  };
}

export function OccupancyGrid({
  places,
  visiblePlaces,
  filterType,
  onFilterTypeChange,
  search,
  onSearchChange,
  searchInputRef,
  exceptions,
  onExceptionsChange,
  density,
  onDensityChange,
  selectedPlaceId,
  onSelectPlace,
}: OccupancyGridProps) {
  const selectedType = filterType;
  const setSelectedType = onFilterTypeChange;

  const availableTypes = Array.from(new Set(places.map((p) => p.type)));
  const sortedPlaces = [...visiblePlaces].sort((a, b) => (b.occupancyRatio ?? -1) - (a.occupancyRatio ?? -1));

  const toggleException = (key: ExceptionKey) =>
    onExceptionsChange(exceptions.includes(key) ? exceptions.filter((k) => k !== key) : [...exceptions, key]);

  return (
    <section id="capacidade" aria-labelledby="titulo-capacidade" className="space-y-4 scroll-mt-20">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="max-w-lg">
          <h2
            id="titulo-capacidade"
            className="font-display text-xl font-bold text-jalapao-text"
          >
            Capacidade física e pressão por atrativo
          </h2>
          <p className="text-sm text-jalapao-textMuted mt-0.5">
            Ordenado pela maior ocupação atual. Visitas hoje ÷ capacidade mede quantas vezes a capacidade física foi preenchida hoje.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filtrar por tipo de atrativo">
          <button
            type="button"
            onClick={() => setSelectedType('all')}
            aria-pressed={selectedType === 'all'}
            className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap transition-colors ${
              selectedType === 'all'
                ? 'bg-jalapao-text text-white border-jalapao-text'
                : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
            }`}
          >
            Todos ({places.length})
          </button>
          {availableTypes.map((type) => {
            const meta = PLACE_TYPE_CONFIG[type as PlaceType];
            const count = places.filter((p) => p.type === type).length;
            const active = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                aria-pressed={active}
                className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-jalapao-text text-white border-jalapao-text'
                    : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
                }`}
              >
                <PlaceIcon type={type} className="w-3.5 h-3.5 shrink-0" />
                <span>{meta?.label ?? type} ({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label className="block">
            <span className="sr-only">Buscar atrativo por nome</span>
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar atrativo ( / )"
              className="min-h-[44px] w-56 rounded-lg border border-jalapao-border bg-jalapao-surface px-3 text-sm text-jalapao-text"
            />
          </label>
          {EXCEPTION_OPTIONS.map((opt) => {
            const on = exceptions.includes(opt.key);
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => toggleException(opt.key)}
                aria-pressed={on}
                className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap transition-colors ${
                  on
                    ? 'bg-jalapao-primaryDeep text-white border-jalapao-primaryDeep'
                    : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Formato de exibição">
          {(['cards', 'tabela'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onDensityChange(d)}
              aria-pressed={density === d}
              className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-semibold border whitespace-nowrap ${
                density === d
                  ? 'bg-jalapao-text text-white border-jalapao-text'
                  : 'bg-jalapao-surface text-jalapao-textMuted border-jalapao-border hover:bg-jalapao-terra'
              }`}
            >
              {d === 'cards' ? 'Cards' : 'Tabela densa'}
            </button>
          ))}
        </div>
      </div>

      {sortedPlaces.length === 0 && (
        <p className="text-sm text-jalapao-textMuted">Nenhum atrativo corresponde aos filtros marcados.</p>
      )}

      {density === 'tabela' ? (
        <PlaceTable places={sortedPlaces} allPlaces={places} selectedPlaceId={selectedPlaceId} onSelectPlace={onSelectPlace} />
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {sortedPlaces.map((place) => {
          const meta = PLACE_TYPE_CONFIG[place.type as PlaceType] ?? {
            label: place.type,
            singular: place.type,
            unit: 'unidades',
            flowRule: 'Chegada -> No local -> Saida',
          };
          const styles = levelStyles(place.capacityLevel);
          const pct = place.occupancyRatio === null ? null : Math.round(place.occupancyRatio * 100);
          const directive = getOperationalDirective(place, places);
          const clpiBadge = communityApprovalBadgeLabel(
            place.communityApprovalStatus,
            place.community_association_id,
          );

          return (
            <article key={place.id} className="panel-interactive p-5 flex flex-col justify-between gap-4">
              {/* Topo do card: nome, tipo e semáforo */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-jalapao-textMuted mb-1">
                      <PlaceIcon type={place.type} className="w-3.5 h-3.5 text-jalapao-secondaryDeep" />
                      <span>{meta.singular}</span>
                      {meta.cycleMinutes && (
                        <span>
                          · ciclo {configuredBathCycleMinutes(place) ?? meta.cycleMinutes} min
                        </span>
                      )}
                      {clpiBadge && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-jalapao-terra text-jalapao-text font-semibold text-[11px]">
                          {clpiBadge}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display font-bold text-lg text-jalapao-text leading-snug">
                      {place.name}
                    </h3>
                  </div>

                  <span
                    className={`shrink-0 inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-semibold ${styles.pill}`}
                  >
                    {directive.badge}
                  </span>
                </div>

                {/* Leitura glanceable: ocupação / limite físico + percentual */}
                <div>
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <div>
                      <span className={`font-display text-2xl font-bold ${styles.value}`}>
                        {place.currentOccupancy}
                      </span>
                      <span className="text-sm text-jalapao-textMuted">
                        {' '}/ {place.capacity_total} {meta.unit}
                      </span>
                    </div>
                    <span className={`text-sm font-bold ${styles.value}`}>
                      {pct === null ? 'sem capacidade' : `${pct}%`}
                    </span>
                  </div>
                  {pct !== null && (
                    <div
                      className="w-full h-2 rounded-full bg-jalapao-terra mt-2 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={Math.min(100, pct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${place.name}: ${pct}% da capacidade`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Diretriz operacional explícita com trava ecológica (Putjorn SAFER + Neubig + Anexo XII) */}
                <div className="bg-jalapao-ground rounded-lg px-3 py-2.5 border border-jalapao-border/70 min-h-[3.5rem] flex flex-col justify-center gap-1">
                  <p className="text-sm text-jalapao-text leading-snug">
                    {directive.action}
                  </p>
                  {directive.guardSummary && !directive.redirect && (
                    <p className="text-[11px] text-jalapao-textMuted leading-snug">
                      {directive.guardSummary}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectPlace(place.id)}
                aria-pressed={selectedPlaceId === place.id}
                className="self-start min-h-[44px] text-xs font-semibold text-jalapao-primaryDeep underline underline-offset-2"
              >
                Ver detalhes
              </button>

              {/* Rodapé de pressão ambiental (Sarigiannidis 2024/2025) + fonte normativa */}
              <div className="pt-3 border-t border-jalapao-border space-y-2">
                <dl className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <dt className="text-jalapao-textMuted">Hoje</dt>
                    <dd className="font-semibold text-jalapao-text mt-0.5">
                      {place.capacityDaily
                        ? `${place.todayPax}/${place.capacityDaily} cota`
                        : pessoasLabel(place.todayPax)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-jalapao-textMuted">Visitas hoje ÷ capacidade</dt>
                    <dd className="font-semibold text-jalapao-text mt-0.5">
                      {place.dailyTurnover === null
                        ? '—'
                        : `${place.dailyTurnover.toFixed(1).replace('.', ',')}x`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-jalapao-textMuted">Permanência</dt>
                    <dd className="font-semibold text-jalapao-text mt-0.5">
                      {place.avgDurationMinutes !== null
                        ? `${Math.round(place.avgDurationMinutes)} min`
                        : '—'}
                    </dd>
                  </div>
                </dl>
                {place.capacitySourceNorm && (
                  <p
                    className="text-[11px] text-jalapao-textMuted truncate"
                    title={place.capacitySourceNorm}
                  >
                    <span className="font-semibold text-jalapao-text">
                      {capacityStatusLabel(place.capacityStatus)}
                    </span>
                    {place.capacityVersion ? ` v${place.capacityVersion}` : ''} · {place.capacitySourceNorm}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      )}
    </section>
  );
}

function PlaceTable({
  places,
  allPlaces,
  selectedPlaceId,
  onSelectPlace,
}: {
  places: PlaceWithStats[];
  allPlaces: PlaceWithStats[];
  selectedPlaceId: string | null;
  onSelectPlace: (id: string) => void;
}) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead className="text-left text-xs text-jalapao-textMuted border-b border-jalapao-border">
          <tr>
            <th scope="col" className="py-2 pr-3 font-semibold">Atrativo</th>
            <th scope="col" className="py-2 pr-3 font-semibold">Tipo</th>
            <th scope="col" className="py-2 pr-3 font-semibold text-right">Ocupação</th>
            <th scope="col" className="py-2 pr-3 font-semibold text-right">Capacidade</th>
            <th scope="col" className="py-2 pr-3 font-semibold text-right">Pessoas hoje</th>
            <th scope="col" className="py-2 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody>
          {places.map((place) => {
            const meta = PLACE_TYPE_CONFIG[place.type as PlaceType];
            const pct = place.occupancyRatio === null ? null : Math.round(place.occupancyRatio * 100);
            const styles = levelStyles(place.capacityLevel);
            return (
              <tr
                key={place.id}
                className={`border-b border-jalapao-border/60 ${selectedPlaceId === place.id ? 'bg-jalapao-terra/60' : ''}`}
              >
                <td className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => onSelectPlace(place.id)}
                    className="min-h-[44px] text-left font-semibold text-jalapao-text underline-offset-2 hover:underline"
                  >
                    {place.name}
                  </button>
                </td>
                <td className="py-2 pr-3 text-jalapao-textMuted">{meta?.singular ?? place.type}</td>
                <td className={`py-2 pr-3 text-right font-bold ${styles.value}`}>
                  {place.currentOccupancy}
                  {pct === null ? '' : ` · ${pct}%`}
                </td>
                <td className="py-2 pr-3 text-right">{place.capacity_total}</td>
                <td className="py-2 pr-3 text-right">{place.todayPax}</td>
                <td className="py-2">{getOperationalDirective(place, allPlaces).badge}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
