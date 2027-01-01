'use client';

import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { useLuzAgora } from '@/components/atrativos/useLuzAgora';
import { interpolate } from '@/lib/atrativos-i18n';
import { fmtDuracao } from '@/lib/luz-do-dia';

/** Luz de agora na capa. Calculada no aparelho: a página segue estática. */
export function LuzNoPortal() {
  const { t } = useAtrativosLang();
  const luz = useLuzAgora();
  return (
    <p data-testid="luz-portal" className="min-h-[1.5rem] text-sm font-semibold text-[#FFD27A] sm:text-base">
      {luz &&
        (luz.proximo.evento === 'por'
          ? interpolate(t.light.untilSunset, { time: fmtDuracao(luz.proximo.faltam) })
          : interpolate(t.light.nextSunrise, { time: luz.proximo.horario }))}
    </p>
  );
}
