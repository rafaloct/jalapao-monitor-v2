'use client';

/**
 * Mapa do índice /atrativos (modo Explorar — Figma M01/M09/M10/M17).
 *
 * - Mesmos atrativos da lista (interseção: público + posição pública), mesma
 *   situação e mesma atualização (LiveSituationProvider) — o marcador nunca
 *   diz uma coisa e o cartão outra.
 * - Toque no marcador mostra um cartão curto com link para a página; listar
 *   não é recomendar e o mapa nunca navega sozinho.
 * - Nenhuma posição do turista: o mapa não pede localização.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import TerritoryMap from '@/components/mapa/TerritoryMap';
import type { MapMarkerProjection } from '@/lib/map-projection';
import { SITUATION_LABEL } from '@/lib/public-attractions';
import { useLiveSituations } from './LiveSituation';

interface Props {
  markers: MapMarkerProjection[];
  /** Total de atrativos da lista — para dizer quantos estão no mapa. */
  total: number;
}

export function AtrativosMapa({ markers, total }: Props) {
  const live = useLiveSituations();
  const [selected, setSelected] = useState<string | null>(null);

  const liveMarkers = useMemo(
    () =>
      markers.map((m) => ({
        ...m,
        situation: live?.situacoes[m.placeId]?.level ?? m.situation,
      })),
    [markers, live],
  );
  const sel = liveMarkers.find((m) => m.slug === selected) ?? null;

  if (markers.length === 0) return null;

  return (
    <section aria-labelledby="mapa-titulo" className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mapa-titulo" className="font-display text-xl font-bold text-jalapao-text">
          No mapa
        </h2>
        <p className="text-sm text-jalapao-textMuted">
          {markers.length === total
            ? `${total} atrativos`
            : `${markers.length} de ${total} atrativos têm localização pública no mapa`}
        </p>
      </div>
      <div className="mt-3">
        <TerritoryMap
          markers={liveMarkers}
          height={380}
          tiles="voyager"
          tapToExplore
          legend
          layerControl
          clusterBelowZoom={10.5}
          onMarkerClick={setSelected}
        />
      </div>
      <p className="mt-2 text-xs text-jalapao-textMuted">
        O mapa mostra a mesma situação da lista. A lista abaixo traz todos os atrativos, inclusive os sem
        posição no mapa.
      </p>
      {sel && (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-jalapao-border bg-jalapao-surface p-4"
        >
          <div>
            <p className="font-display text-lg font-bold text-jalapao-text">{sel.name}</p>
            <p className="text-sm text-jalapao-textMuted">{SITUATION_LABEL[sel.situation]}</p>
          </div>
          <Link
            href={`/atrativos/${sel.placeId}`}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-jalapao-primaryDeep px-4 font-semibold text-white"
          >
            Ver atrativo
          </Link>
        </div>
      )}
    </section>
  );
}
