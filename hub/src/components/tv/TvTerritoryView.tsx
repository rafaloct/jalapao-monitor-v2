'use client';

/**
 * Telão territorial (bilheteria / centro de visitantes).
 *
 * Feito para TV 16:9 a alguns metros: ocupa exatamente a tela, nunca rola.
 * Esquerda: mapa vivo. Direita: 3 números do território e a lista de
 * atrativos, em páginas que giram sozinhas (quem precisa de atenção primeiro).
 * Sem jargão técnico nem instruções de configuração na tela pública.
 */

import { useEffect, useMemo, useState } from 'react';
import type { CapacityLevel } from '@/lib/types';
import { PLACE_TYPE_CONFIG, type PlaceType } from '@/lib/types';
import type { TvPlaceSummary, TvTerritorySnapshot } from '@/lib/tv-metrics';
import type { MapMarkerProjection } from '@/lib/map-projection';
import TerritoryMap from '@/components/mapa/TerritoryMap';
import { TvPlaceGlyph } from './TvPlaceGlyph';

interface TvTerritoryViewProps {
  snapshot: TvTerritorySnapshot;
  mapMarkers?: MapMarkerProjection[];
  /** placeId → miniatura da foto, para o marcador do mapa. */
  markerPhotos?: Record<string, string>;
}

/** Tipos que o turista visita (restaurantes, pousadas e postos de controle só entram com movimento). */
const VISIT_TYPES = new Set<string>([
  'fervedouro',
  'cachoeira',
  'praia_fluvial',
  'atrativo_cultural',
  'fazenda',
  'chacaras',
]);

const ROWS_PER_PAGE = 7;
const PAGE_MS = 12_000;

export const LEVEL_TONE: Record<
  CapacityLevel,
  { chip: string; bar: string; text: string; label: string }
> = {
  ok: {
    chip: 'bg-[#163B26] text-[#9AF0B8] ring-[#4ADE80]/40',
    bar: 'bg-[#4ADE80]',
    text: 'text-[#FAF6F3]',
    label: 'Livre',
  },
  warn: {
    chip: 'bg-[#3D2F0C] text-[#FDE68A] ring-[#F7C948]/50',
    bar: 'bg-[#F7C948]',
    text: 'text-[#FDE68A]',
    label: 'Movimentado',
  },
  critical: {
    chip: 'bg-[#4A1717] text-[#FECACA] ring-[#F87171]/60',
    bar: 'bg-[#F87171]',
    text: 'text-[#FECACA]',
    label: 'Lotado',
  },
};

function unitFor(type: string): string {
  return PLACE_TYPE_CONFIG[type as PlaceType]?.unit ?? 'pessoas';
}

function typeLabel(type: string): string {
  return PLACE_TYPE_CONFIG[type as PlaceType]?.singular ?? type;
}

function Stat({
  label,
  value,
  suffix,
  hint,
  tone = 'text-[#FAF6F3]',
}: {
  label: string;
  value: string | number;
  suffix?: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-3xl bg-[#1A1613] ring-1 ring-[#2E2723] px-6 py-5 tabular-nums min-w-0">
      <p className="text-base font-semibold uppercase tracking-[0.14em] text-[#A89990]">{label}</p>
      <p className="mt-2 flex items-baseline gap-2 min-w-0">
        <span className={`font-display text-[4.25rem] leading-none font-bold ${tone}`}>{value}</span>
        {suffix && <span className="text-2xl font-medium text-[#CFC3BC] truncate">{suffix}</span>}
      </p>
      {hint && <p className="mt-2 text-lg text-[#A89990] truncate">{hint}</p>}
    </div>
  );
}

function PlaceRow({ item }: { item: TvPlaceSummary }) {
  const { place, insidePax, queuePax } = item;
  const tone = LEVEL_TONE[place.capacityLevel];
  const pct = Math.min(100, Math.round(place.occupancyRatio * 100));
  return (
    <li className="grid grid-cols-[3.5rem_minmax(0,1fr)_8.5rem_8rem] items-center gap-4 px-5 py-3.5">
      <TvPlaceGlyph place={place} size="md" />
      <div className="min-w-0">
        <p className="font-display text-[1.6rem] leading-tight font-bold text-[#FAF6F3] truncate" title={place.name}>
          {place.name}
        </p>
        <p className="text-lg text-[#A89990] truncate">
          {typeLabel(place.type)}
          {queuePax > 0 && (
            <span className="text-[#FDE68A] font-semibold"> · fila de {queuePax}</span>
          )}
        </p>
      </div>
      <div className="tabular-nums">
        <p className={`font-display text-[2rem] leading-none font-bold text-right ${tone.text}`}>
          {insidePax}
          <span className="text-xl font-medium text-[#A89990]"> / {place.capacity_total}</span>
        </p>
        <div className="mt-2 h-2.5 rounded-full bg-[#2A231F] overflow-hidden" aria-hidden="true">
          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="sr-only">{unitFor(place.type)}</p>
      </div>
      <span
        className={`justify-self-end inline-flex items-center justify-center w-full rounded-full px-3 py-2 text-lg font-bold ring-1 ${tone.chip}`}
      >
        {tone.label}
      </span>
    </li>
  );
}

export function TvTerritoryView({ snapshot, mapMarkers = [], markerPhotos }: TvTerritoryViewProps) {
  const rows = useMemo(
    () =>
      snapshot.places.filter(
        (p) => VISIT_TYPES.has(p.place.type) || p.insidePax > 0 || p.queuePax > 0,
      ),
    [snapshot.places],
  );
  const pages = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (pages <= 1) return;
    const t = setInterval(() => setPage((p) => (p + 1) % pages), PAGE_MS);
    return () => clearInterval(t);
  }, [pages]);

  const current = page % pages;
  const visible = rows.slice(current * ROWS_PER_PAGE, (current + 1) * ROWS_PER_PAGE);

  const occTone =
    snapshot.criticalCount > 0
      ? 'text-[#FECACA]'
      : snapshot.warnCount > 0
        ? 'text-[#FDE68A]'
        : 'text-[#9AF0B8]';

  return (
    <main
      id="conteudo-tv"
      className="flex-1 min-h-0 grid grid-cols-12 gap-6 px-8 pb-8 pt-6"
    >
      <h1 className="sr-only">Situação dos atrativos do Território do Jalapão</h1>

      {/* Mapa vivo */}
      <section aria-label="Mapa do território" className="col-span-7 min-h-0 flex flex-col gap-3">
        <div className="flex-1 min-h-0 rounded-3xl overflow-hidden ring-1 ring-[#2E2723]">
          {mapMarkers.length > 0 ? (
            <TerritoryMap
              markers={mapMarkers}
              markerPhotos={markerPhotos}
              height="100%"
              variant="kiosk"
              tiles="voyager"
            />
          ) : (
            <div className="h-full grid place-items-center bg-[#1A1613] text-2xl text-[#A89990]">
              Mapa indisponível no momento
            </div>
          )}
        </div>
        <div className="flex items-center gap-6 text-lg text-[#CFC3BC]">
          {(['ok', 'warn', 'critical'] as CapacityLevel[]).map((lvl) => (
            <span key={lvl} className="inline-flex items-center gap-2">
              <span className={`w-4 h-4 rounded-full ${LEVEL_TONE[lvl].bar}`} aria-hidden="true" />
              {LEVEL_TONE[lvl].label}
            </span>
          ))}
          <span className="ml-auto text-[#A89990]">Lotação ao vivo, registrada pelos monitores de campo</span>
        </div>
      </section>

      {/* Números + lista rotativa */}
      <section aria-label="Atrativos agora" className="col-span-5 min-h-0 flex flex-col gap-5">
        <div className="grid grid-cols-3 gap-4">
          <Stat
            label="Agora"
            value={snapshot.totalOccupancy}
            suffix="pessoas"
            hint={`${snapshot.occupancyPct}% da capacidade`}
            tone={occTone}
          />
          <Stat label="Hoje" value={snapshot.totalTodayPax} suffix="visitas" hint="desde 0h" />
          <Stat
            label="Em fila"
            value={snapshot.totalQueuePax}
            suffix="pessoas"
            hint={
              snapshot.totalQueueGroups > 0
                ? `${snapshot.totalQueueGroups} ${snapshot.totalQueueGroups === 1 ? 'grupo' : 'grupos'}`
                : 'sem espera'
            }
            tone={snapshot.totalQueuePax > 0 ? 'text-[#FDE68A]' : 'text-[#FAF6F3]'}
          />
        </div>

        <div className="flex-1 min-h-0 rounded-3xl bg-[#1A1613] ring-1 ring-[#2E2723] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-[#2E2723]">
            <h2 className="font-display text-2xl font-bold text-[#FAF6F3]">Atrativos agora</h2>
            {pages > 1 && (
              <div className="flex items-center gap-2" aria-label={`Página ${current + 1} de ${pages}`}>
                {Array.from({ length: pages }, (_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 rounded-full transition-all motion-reduce:transition-none ${
                      i === current ? 'w-8 bg-[#E8925C]' : 'w-2.5 bg-[#3B322C]'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
          {visible.length === 0 ? (
            <p className="m-auto text-2xl text-[#A89990]">Nenhum atrativo com dados hoje.</p>
          ) : (
            <ul
              key={current}
              className="flex-1 min-h-0 divide-y divide-[#2E2723] motion-safe:animate-[tvfade_.5s_ease-out]"
            >
              {visible.map((item) => (
                <PlaceRow key={item.place.id} item={item} />
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
