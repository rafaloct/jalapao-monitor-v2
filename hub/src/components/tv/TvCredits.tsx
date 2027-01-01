'use client';

/**
 * Faixa institucional do telão, como a placa de operador e patrocinadores
 * dos painéis de aeroporto e rodovia: fundo claro para as logos em cor,
 * sempre visível, sem animação.
 *
 * Apoio: o Edital nº 02/2024 FAPT/SEPLAN (item 15.8 e Anexo V) obriga a
 * citar FAPT/SEPLAN/Governo do Tocantins em todo meio de divulgação do
 * projeto. A logo da FAPT vai em `public/brand/fapt.png` (fonte: barra.to.gov.br).
 * A logo TrioVia é o asset oficial de triovia.org/identidade-visual
 * (`assets/brand/triovia-logo-horizontal.svg`), copiado sem redesenho para
 * `public/brand/triovia-horizontal.svg`.
 */

import { BrandLogoImg } from '@/components/BrandLogos';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { BRAND_LOGOS, PROJECT_CREDIT } from '@/lib/brand';
import { TV_I18N } from '@/lib/tv-i18n';

export const TV_CREDITS_H = 72;

function Label({ children }: { children: string }) {
  return (
    <span className="text-[12px] font-bold uppercase tracking-[0.24em] text-[#5B5A57] shrink-0">{children}</span>
  );
}

/**
 * `palco`: dentro do TvStage (1920×1080 fixo), altura fixa em uma linha.
 * Fora dele (carregando, sem atrativos, `place` inválido) a faixa segue a
 * largura real da tela e quebra linha.
 */
export function TvCredits({ palco = false }: { palco?: boolean }) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang].credits;
  return (
    <footer
      aria-label={t.label}
      className="shrink-0 w-full bg-[#F4F2EE] text-[#161D22] border-t-4 border-[#FFC83D]"
      style={palco ? { height: TV_CREDITS_H } : { minHeight: TV_CREDITS_H }}
    >
      <div className={`flex items-center justify-between ${palco ? 'h-full gap-8 px-8' : 'flex-wrap gap-x-8 gap-y-3 px-4 py-2 sm:px-8'}`}>
        <div className="flex items-center gap-4 shrink-0">
          <Label>{t.by}</Label>
          <BrandLogoImg logo={BRAND_LOGOS.neruds} className="h-[52px] w-auto" />
          <BrandLogoImg logo={BRAND_LOGOS.uft} className="h-[52px] w-auto" />
        </div>

        <div className={`min-w-0 flex items-center gap-4 ${palco ? '' : 'flex-wrap sm:flex-nowrap'}`}>
          <Label>{t.support}</Label>
          <BrandLogoImg logo={BRAND_LOGOS.fapt} className="h-[52px] w-auto shrink-0" />
          <p className="min-w-0 leading-tight">
            <span className="block text-[18px] font-bold tracking-[0.02em]">
              SEPLAN · {t.government}
            </span>
            <span className={`block text-[14px] text-[#3F4448] ${palco ? 'truncate' : ''}`}>{t.call}</span>
          </p>
        </div>

        <div className={`flex items-center gap-4 ${palco ? 'shrink-0' : 'min-w-0'}`}>
          <div className="max-w-[250px] leading-tight">
            <Label>{t.technology}</Label>
            <p className="text-[13px] text-[#3F4448]">{PROJECT_CREDIT[lang]}</p>
          </div>
          <BrandLogoImg logo={BRAND_LOGOS.triovia} className="h-[46px] w-auto" />
        </div>
      </div>
    </footer>
  );
}
