'use client';

/**
 * Wrapper client-only do mapa territorial (MAP-01) — leaflet exige `window`,
 * então o componente real é importado no cliente. Enquanto carrega, esqueleto
 * neutro estático no idioma da página (#268) — nunca spinner eterno (M3).
 */

import { useEffect, useState, type ComponentType } from 'react';
import type { TerritoryMapProps } from './TerritoryMapInner';
import { LoadingState } from '../LoadingState';
import { territoryMapLabels } from '@/lib/fila-i18n';

export default function TerritoryMap(props: TerritoryMapProps) {
  const labels = props.labels ?? territoryMapLabels('pt');
  const [Inner, setInner] = useState<ComponentType<TerritoryMapProps> | null>(null);

  useEffect(() => {
    let alive = true;
    import('./TerritoryMapInner').then((m) => {
      if (alive) setInner(() => m.default);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!Inner) {
    return (
      <div className="isolate h-full">
        <LoadingState label={labels.loadingMap} sublabel="" />
      </div>
    );
  }
  return (
    <div className="isolate h-full">
      <Inner {...props} />
    </div>
  );
}
