'use client';

/**
 * Registra `/sw-atrativos.js` no escopo `/atrativos` (#268): páginas já
 * visitadas abrem sem sinal, e as demais mostram a página sem conexão.
 */

import { useEffect } from 'react';

import { keepPageOffline, registerPublicWorker } from '@/lib/sw-atrativos-cache';
import { TWA_SCOPE } from '@/lib/tourist-twa';

export function AtrativosServiceWorker() {
  useEffect(() => {
    void registerPublicWorker(TWA_SCOPE);
  }, []);
  return null;
}

/** Guarda a página aberta para abrir sem sinal, mesmo na primeira visita. */
export function KeepPageOffline({ path }: { path: string }) {
  useEffect(() => {
    void keepPageOffline(path);
  }, [path]);
  return null;
}
