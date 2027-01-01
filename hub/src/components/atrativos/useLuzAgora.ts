'use client';

import { useEffect, useMemo, useState } from 'react';
import { luzAgora, type LuzAgora } from '@/lib/luz-do-dia';

/**
 * Luz do momento, conferida no aparelho a cada minuto. A página pode vir da
 * cópia offline do service worker: o relógio do servidor só vale para o
 * primeiro HTML. Sem `inicialIso` (página estática), começa em `null`.
 */
export function useLuzAgora(inicialIso?: string): LuzAgora | null {
  const [ms, setMs] = useState<number | null>(inicialIso ? Date.parse(inicialIso) : null);
  useEffect(() => {
    const atualizar = () => setMs(Date.now());
    atualizar();
    const timer = window.setInterval(atualizar, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return useMemo(() => (ms === null ? null : luzAgora(new Date(ms))), [ms]);
}
