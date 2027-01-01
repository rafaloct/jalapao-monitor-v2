'use client';

import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { BRAND_LOGOS, type BrandLogo } from '@/lib/brand';

/** Logo estática de /public/brand, com o espaço reservado pelo arquivo real. */
export function BrandLogoImg({ logo, className }: { logo: BrandLogo; className: string }) {
  const { uft } = useAtrativosLang().t.institutional.logos;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- logo estática local e leve, sem otimizador
    <img src={logo.src} alt={logo === BRAND_LOGOS.uft ? uft : logo.alt} width={logo.width} height={logo.height} decoding="async" className={className} />
  );
}

/**
 * As quatro marcas do projeto para rodapés. A faixa é clara, como no telão,
 * porque as logos são coloridas e somem em fundo escuro. Cabe numa linha em
 * 360 px.
 */
export function BrandLogos({ className = '' }: { className?: string }) {
  return (
    <div
      data-testid="marcas"
      className={`inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-[#F4F2EE] px-3 py-2 ${className}`}
    >
      <BrandLogoImg logo={BRAND_LOGOS.neruds} className="h-7 w-auto" />
      <BrandLogoImg logo={BRAND_LOGOS.uft} className="h-7 w-auto" />
      <BrandLogoImg logo={BRAND_LOGOS.fapt} className="h-6 w-auto" />
      <BrandLogoImg logo={BRAND_LOGOS.triovia} className="h-6 w-auto" />
    </div>
  );
}
