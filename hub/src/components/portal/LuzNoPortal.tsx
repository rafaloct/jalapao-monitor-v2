'use client';

import { useLuzAgora } from '@/components/atrativos/useLuzAgora';
import { fmtDuracao } from '@/lib/luz-do-dia';

/** Luz de agora na capa. Calculada no aparelho: a página segue estática. */
export function LuzNoPortal() {
  const luz = useLuzAgora();
  return (
    <p data-testid="luz-portal" className="min-h-[1.5rem] text-sm font-semibold text-[#FFD27A] sm:text-base">
      {luz &&
        (luz.proximo.evento === 'por'
          ? `Faltam ${fmtDuracao(luz.proximo.faltam)} para o pôr do sol no Jalapão.`
          : `Próximo nascer do sol no Jalapão: por volta das ${luz.proximo.horario}.`)}
    </p>
  );
}
