'use client';

/**
 * Wrapper client-only do mapa territorial (MAP-01) — leaflet exige `window`,
 * então o componente real é carregado com `ssr: false`. Enquanto carrega,
 * esqueleto neutro estático (nunca spinner eterno — M3).
 */

import dynamic from 'next/dynamic';
import type { TerritoryMapProps } from './TerritoryMapInner';
import { LoadingState } from '../LoadingState';

const TerritoryMapInner = dynamic(() => import('./TerritoryMapInner'), {
  ssr: false,
  loading: () => <LoadingState label="Carregando mapa do território…" sublabel="" />,
});

export default function TerritoryMap(props: TerritoryMapProps) {
  return (
    <div className="isolate h-full">
      <TerritoryMapInner {...props} />
    </div>
  );
}
