'use client';

/**
 * Foco do telão num atrativo (`?place=<id>`), compartilhado pelo mapa, pelas
 * linhas do quadro, pelo botão "Ver território inteiro" e pelo painel
 * Configurar — um caminho só, sem confirmação intermediária.
 *
 * `router.replace`: cada toque troca o estado da tela sem empilhar histórico;
 * o link continua salvável/compartilhável porque o estado vive na URL.
 */

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { buildFocusQuery, rememberFocusedPlace } from '@/lib/tv-focus';

export { placeIdForSlug, takeLastFocusedPlace } from '@/lib/tv-focus';

export function useTvFocus(): (id: string | null) => void {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return useCallback(
    (id: string | null) => {
      if (id) rememberFocusedPlace(id);
      const qs = buildFocusQuery(params, id);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
}

