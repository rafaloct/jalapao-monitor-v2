'use client';

import type { PlaceWithStats, PlaceType } from '@/lib/types';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import { capacityStatusLabel, getOperationalDirective } from '@/lib/places-service';
import { useEffect } from 'react';

interface PlaceDrawerProps {
  place: PlaceWithStats;
  allPlaces: PlaceWithStats[];
  onClose: () => void;
}

export function PlaceDrawer({ place, allPlaces, onClose }: PlaceDrawerProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const meta = PLACE_TYPE_CONFIG[place.type as PlaceType];
  const directive = getOperationalDirective(place, allPlaces);
  const pct = place.occupancyRatio === null ? null : Math.round(place.occupancyRatio * 100);

  return (
    <aside
      aria-label={`Detalhes de ${place.name}`}
      className="fixed bottom-0 right-0 top-16 z-[60] w-full max-w-md overflow-y-auto border-l border-jalapao-border bg-jalapao-surface p-5 shadow-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-jalapao-textMuted">{meta?.singular ?? place.type}</p>
          <h2 className="font-display text-xl font-bold text-jalapao-text">{place.name}</h2>
        </div>
        <button type="button" onClick={onClose} className="btn-secondary px-3" aria-label="Fechar detalhes">
          Fechar
        </button>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm tabular-nums">
        <div>
          <dt className="text-jalapao-textMuted">Ocupação agora</dt>
          <dd className="font-semibold text-jalapao-text">
            {place.currentOccupancy} / {place.capacity_total}
          </dd>
        </div>
        <div>
          <dt className="text-jalapao-textMuted">Percentual</dt>
          <dd className="font-semibold text-jalapao-text">{pct === null ? 'sem capacidade' : `${pct}%`}</dd>
        </div>
        <div>
          <dt className="text-jalapao-textMuted">Pessoas hoje</dt>
          <dd className="font-semibold text-jalapao-text">{place.todayPax}</dd>
        </div>
        <div>
          <dt className="text-jalapao-textMuted">Visitas hoje ÷ capacidade</dt>
          <dd className="font-semibold text-jalapao-text">
            {place.dailyTurnover === null ? '—' : `${place.dailyTurnover.toFixed(1).replace('.', ',')}x`}
          </dd>
        </div>
        <div>
          <dt className="text-jalapao-textMuted">Permanência média</dt>
          <dd className="font-semibold text-jalapao-text">
            {place.avgDurationMinutes !== null ? `${Math.round(place.avgDurationMinutes)} min` : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-jalapao-textMuted">Cota diária</dt>
          <dd className="font-semibold text-jalapao-text">{place.capacityDaily ?? 'sem cota'}</dd>
        </div>
      </dl>

      <section className="mt-5 space-y-1 text-sm">
        <h3 className="font-semibold text-jalapao-text">Diretriz operacional</h3>
        <p className="text-jalapao-text">{directive.action}</p>
      </section>

      <section className="mt-5 space-y-1 text-xs text-jalapao-textMuted">
        <h3 className="text-sm font-semibold text-jalapao-text">Auditoria da capacidade</h3>
        <p>
          Status: {capacityStatusLabel(place.capacityStatus)}
          {place.capacityVersion ? ` · v${place.capacityVersion}` : ''}
        </p>
        <p>Fonte: {place.capacitySourceNorm ?? 'não informada'}</p>
      </section>
    </aside>
  );
}
