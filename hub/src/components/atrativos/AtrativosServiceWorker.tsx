'use client';

/**
 * Registra `/sw-atrativos.js` com escopo `/atrativos` (#268). O worker só
 * mostra a página sem conexão quando uma navegação falha; não guarda dados
 * de situação nem intercepta outros pedidos.
 */

import { useEffect } from 'react';

import { TWA_SCOPE, TWA_SERVICE_WORKER_PATH } from '@/lib/tourist-twa';

export function AtrativosServiceWorker() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register(TWA_SERVICE_WORKER_PATH, { scope: TWA_SCOPE }).catch(() => {
      // Sem worker o site funciona igual; só perde a página sem conexão.
    });
  }, []);
  return null;
}
