'use client';

import { useState } from 'react';
import type { PlaceType, PlaceWithStats } from '@/lib/types';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import {
  capacityStatusLabel,
  communityApprovalBadgeLabel,
  getOperationalDirective,
} from '@/lib/places-service';
import { PlaceIcon } from './PlaceIcon';

interface OccupancyGridProps {
  places: PlaceWithStats[];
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

export function OccupancyGrid({ places }: OccupancyGridProps) {
  const [selectedType, setSelectedType] = useState<string>('all');

  const availableTypes = Array.from(new Set(places.map((p) => p.type)));
  const sortedPlaces = [...places]
    .filter((p) => selectedType === 'all' || p.type === selectedType)
    .sort((a, b) => (b.occupancyRatio ?? -1) - (a.occupancyRatio ?? -1));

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
            Ordenado pela maior ocupação atual. Giro diário mede quantas vezes a capacidade física foi preenchida hoje.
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
                        <span>· ciclo {meta.cycleMinutes} min</span>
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

              {/* Rodapé de pressão ambiental (Sarigiannidis 2024/2025) + fonte normativa */}
              <div className="pt-3 border-t border-jalapao-border space-y-2">
                <dl className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <dt className="text-jalapao-textMuted">Hoje</dt>
                    <dd className="font-semibold text-jalapao-text mt-0.5">
                      {place.capacityDaily
                        ? `${place.todayPax}/${place.capacityDaily} cota`
                        : `${place.todayPax} pax`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-jalapao-textMuted">Giro / cap.</dt>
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
    </section>
  );
}
