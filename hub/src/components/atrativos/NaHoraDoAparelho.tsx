'use client';

/**
 * Partes da ficha que envelhecem na cópia sem sinal: o HTML guardado de manhã
 * ainda diria "consultado agora há pouco" e mostraria oferta vencida à tarde.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { ATRATIVOS_I18N, interpolate } from '@/lib/atrativos-i18n';
import { snapshotAge } from '@/lib/clima-i18n';
import { useAtrativosLang } from './AtrativosLang';

/** Relógio do aparelho, de minuto em minuto; `null` no HTML do servidor. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "consultado há 3 h". */
export function FetchedAgo({ since, initial }: { since: string; initial: string }) {
  const { lang } = useAtrativosLang();
  const now = useNow();
  if (now === null) return <>{initial}</>;
  return <>{interpolate(ATRATIVOS_I18N[lang].weather.fetched, { age: snapshotAge(since, new Date(now), lang) })}</>;
}

/** Some quando o prazo passa. */
export function UntilTime({ at, children }: { at: string; children: ReactNode }) {
  const now = useNow();
  return now !== null && Date.parse(at.replace(' ', 'T')) < now ? null : <>{children}</>;
}
