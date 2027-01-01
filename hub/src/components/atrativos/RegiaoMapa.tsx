'use client';

/**
 * Mapa contextual do detalhe (Figma M02/M13): o atrativo da página como
 * âncora e os vizinhos públicos do mesmo corredor. A âncora é o atrativo,
 * nunca a posição do turista (P8). Situação ao vivo, a mesma do painel.
 */

import { useMemo } from 'react';
import TerritoryMap from '@/components/mapa/TerritoryMap';
import type { MapMarkerProjection } from '@/lib/map-projection';
import { territoryMapLabels } from '@/lib/fila-i18n';
import { useLiveSituations } from './LiveSituation';
import { useAtrativosLang } from './AtrativosLang';

export function RegiaoMapa({ markers, anchorSlug }: { markers: MapMarkerProjection[]; anchorSlug: string }) {
  const live = useLiveSituations();
  const { lang, t } = useAtrativosLang();
  const liveMarkers = useMemo(
    () => markers.map((m) => ({ ...m, situation: live?.situacoes[m.placeId]?.level ?? m.situation })),
    [markers, live],
  );
  if (markers.length === 0) return null;
  return (
    <TerritoryMap
      markers={liveMarkers}
      anchorSlug={anchorSlug}
      anchorLabel={t.map.anchorLabel}
      height={300}
      tiles="voyager"
      tapToExplore
      legend
      layerControl
      labels={territoryMapLabels(lang)}
      lang={lang}
    />
  );
}
