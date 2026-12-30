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

export const TV_CREDITS_H = 72;

export const TV_SUPPORT_TEXT =
  'Projeto de pesquisa apoiado por meio do Edital nº 02/2024 FAPT/SEPLAN · Projeto REDE DESER';

function Label({ children }: { children: string }) {
  return (
    <span className="text-[12px] font-bold uppercase tracking-[0.24em] text-[#5B5A57] shrink-0">{children}</span>
  );
}

export function TvCredits() {
  return (
    <footer
      aria-label="Realização e apoio"
      className="shrink-0 w-full bg-[#F4F2EE] text-[#161D22] border-t-4 border-[#FFC83D]"
      style={{ height: TV_CREDITS_H }}
    >
      <div className="h-full px-8 flex items-center justify-between gap-8">
        <div className="flex items-center gap-4 shrink-0">
          <Label>Realização</Label>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo estática local, tamanho fixo do palco */}
          <img src="/brand/neruds-horizontal.png" alt="NERUDS" className="h-[52px] w-auto" />
          {/* eslint-disable-next-line @next/next/no-img-element -- logo estática local, tamanho fixo do palco */}
          <img src="/brand/uft.png" alt="Universidade Federal do Tocantins" className="h-[52px] w-auto" />
        </div>

        <div className="min-w-0 flex items-center gap-4">
          <Label>Apoio</Label>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo estática local, tamanho fixo do palco */}
          <img src="/brand/fapt.png" alt="FAPT" className="h-[52px] w-auto shrink-0" />
          <p className="min-w-0 leading-tight">
            <span className="block text-[18px] font-bold tracking-[0.02em]">
              SEPLAN · Governo do Tocantins
            </span>
            <span className="block text-[14px] text-[#3F4448] truncate">{TV_SUPPORT_TEXT}</span>
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <Label>Tecnologia</Label>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo estática local, tamanho fixo do palco */}
          <img src="/brand/triovia-horizontal.svg" alt="TrioVia" className="h-[46px] w-auto" />
        </div>
      </div>
    </footer>
  );
}
