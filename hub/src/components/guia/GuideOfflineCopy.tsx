'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveSituations } from '@/components/atrativos/LiveSituation';
import { GUIDE_SCOPE, keepPageOffline } from '@/lib/sw-atrativos-cache';

/** Com a página aberta, a cópia (ofertas, lista) é renovada se passar disto. */
const COPY_MAX_AGE_MS = 10 * 60_000;

/**
 * Mantém a cópia do guia para a estrada. A cada situação que chega confere se
 * ela existe e não está velha, então uma tentativa que falhou se repete.
 *
 * Quando o dado volta a ser de agora, pede também o resto da página ao
 * servidor. Se o site mudou de versão enquanto não havia sinal, o Next troca a
 * página inteira pela nova neste pedido.
 */
export function GuideOfflineCopy() {
  const router = useRouter();
  const live = useLiveSituations();
  const stale = live?.stale ?? false;
  const updatedAt = live?.updatedAt;
  const wasStale = useRef(false);
  useEffect(() => {
    if (!stale) {
      if (wasStale.current) router.refresh();
      void keepPageOffline(GUIDE_SCOPE, COPY_MAX_AGE_MS);
    }
    wasStale.current = stale;
  }, [stale, updatedAt, router]);
  return null;
}
