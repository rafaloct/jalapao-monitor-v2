'use client';

/**
 * Wrapper client-only do mapa territorial (MAP-01) — leaflet exige `window`,
 * então o componente real é carregado com `ssr: false`. Enquanto carrega,
 * esqueleto neutro estático (nunca spinner eterno — M3).
 */

import dynamic from 'next/dynamic';
import type { TerritoryMapProps } from './TerritoryMapInner';

const TerritoryMapInner = dynamic(() => import('./TerritoryMapInner'), {
  ssr: false,
  loading: () => (
    <div
      className="flex w-full items-center justify-center rounded-2xl bg-[#e8e4d8] text-sm text-jalapao-textMuted"
      style={{ height: 320 }}
    >
      Carregando mapa do território…
    </div>
  ),
});

export default function TerritoryMap(props: TerritoryMapProps) {
  return (
    <div className="isolate">
      <TerritoryMapInner {...props} />
    </div>
  );
}
