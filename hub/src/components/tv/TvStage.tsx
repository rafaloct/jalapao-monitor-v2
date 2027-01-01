'use client';

import { useEffect, useState, type ReactNode } from 'react';

import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { PROJECT_CREDIT } from '@/lib/brand';
import { TV_STAGE_H, TV_STAGE_W, tvStageScale } from '@/lib/tv-stage';

/**
 * Palco fixo do telão. O layout é montado sempre em 1920×1080 e escalado
 * para a tela real — TV 4K, TV com escala de 125%, notebook 1366×768 —
 * para que nada seja cortado nem truncado. Sobra de proporção (telas que
 * não são 16:9) vira faixa escura centralizada.
 */
export function TvStage({ children }: { children: ReactNode }) {
  const { lang } = useAtrativosLang();
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const update = () => setScale(tvStageScale(window.innerWidth, window.innerHeight));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-[#08090A] flex items-center justify-center"
      style={{ fontFamily: 'var(--font-sans, Inter), "Segoe UI", Roboto, Arial, sans-serif' }}
    >
      <div
        style={{
          width: TV_STAGE_W,
          height: TV_STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          flexShrink: 0,
        }}
      >
        {children}
      </div>
      {/* Celular em pé: o palco encolhe e o crédito da faixa fica ilegível;
          repete-o na sobra escura, sem cobrir o painel. */}
      <p
        aria-hidden="true"
        className="absolute inset-x-0 bottom-4 hidden px-6 text-center text-[11px] leading-snug text-[#A8A29A] max-sm:portrait:block"
      >
        {PROJECT_CREDIT[lang]}
      </p>
    </div>
  );
}
