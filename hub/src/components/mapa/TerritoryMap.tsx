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

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      import('./TerritoryMapInner').then(
        (m) => {
          if (alive) setInner(() => m.default);
        },
        // Sem sinal e sem o arquivo guardado: dizer isso é melhor que carregar para sempre.
        () => {
          if (alive) setFailed(true);
        },
      );
    };
    const retry = () => {
      setFailed(false);
      load();
    };
    load();
    window.addEventListener('online', retry);
    return () => {
      alive = false;
      window.removeEventListener('online', retry);
    };
  }, []);

  if (!Inner && failed) {
    return (
      <p role="status" className="flex h-full min-h-[120px] items-center justify-center rounded-xl bg-jalapao-terra p-4 text-center text-sm text-jalapao-text">
        {labels.mapNeedsNetwork}
      </p>
    );
  }

  if (!Inner) {
    return (
      <div className="isolate h-full">
        <LoadingState label={labels.loadingMap} />
      </div>
    );
  }
  return (
    <div className="isolate h-full">
      <Inner {...props} />
    </div>
  );
}
