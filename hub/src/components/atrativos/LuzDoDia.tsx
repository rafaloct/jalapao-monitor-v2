'use client';

/**
 * "O Jalapão pela luz do dia": a primeira coisa que o viajante vê em
 * /atrativos é foto, não formulário. Trilho com encaixe no celular, grade no
 * desktop; nada se move sozinho.
 */

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { AttractionMedia } from './AttractionMedia';
import { OfflineDataSeal, SituationBadge } from './LiveSituation';
import { useAtrativosLang } from './AtrativosLang';
import { useLuzAgora } from './useLuzAgora';
import { interpolate } from '@/lib/atrativos-i18n';
import {
  fmtDuracao,
  fmtMinutos,
  luzAgora,
  type LuzAgora,
  type LuzFase,
  type MomentoDeLuz,
} from '@/lib/luz-do-dia';

const CEU =
  'linear-gradient(90deg,#C85A17 0%,#F2B05E 10%,#A9D3DC 28%,#4DA3BF 50%,#A9D3DC 70%,#F2B05E 90%,#C85A17 100%)';

function horarioDaFase(fase: LuzFase, luz: LuzAgora): string | null {
  if (fase === 'amanhecer') return fmtMinutos(luz.sol.nascer);
  if (fase === 'sol_alto') return fmtMinutos(luz.sol.maisAlto);
  if (fase === 'por_do_sol') return fmtMinutos(luz.sol.por);
  return null;
}

export function LuzDoDia({ momentos, agoraIso }: { momentos: MomentoDeLuz[]; agoraIso: string }) {
  const { t } = useAtrativosLang();
  const luz = useLuzAgora(agoraIso)!;
  const trilho = useRef<HTMLUListElement>(null);
  const atual = momentos.findIndex((m) => m.fase === luz.fase);

  // Uma vez só, e só na horizontal: abre o trilho na luz de agora, pelo
  // relógio do aparelho (o HTML pode ser a cópia offline de outra hora).
  useEffect(() => {
    const el = trilho.current;
    const { fase } = luzAgora(new Date());
    const item = el?.querySelector<HTMLElement>(`[data-fase="${fase}"]`);
    if (el && item) {
      el.scrollLeft += item.getBoundingClientRect().left - el.getBoundingClientRect().left - 16;
    }
  }, []);

  if (momentos.length === 0) return null;

  const proximo =
    luz.proximo.evento === 'por'
      ? interpolate(t.light.untilSunset, { time: fmtDuracao(luz.proximo.faltam) })
      : interpolate(t.light.nextSunrise, { time: luz.proximo.horario });

  return (
    <section aria-labelledby="luz-do-dia" data-testid="luz-do-dia" className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="luz-do-dia" className="font-display text-xl font-bold text-jalapao-surface sm:text-2xl">
          {t.light.title}
        </h2>
        <p data-testid="luz-proximo" className="text-sm font-semibold text-[#F2B05E]">
          {proximo}
        </p>
        {/* Situação nos cartões pode ser antiga: mesmo aviso da lista. */}
        <OfflineDataSeal onDark />
      </div>

      <ul
        ref={trilho}
        className="-mx-4 mt-3 flex snap-x snap-proximity gap-3 overflow-x-auto px-4 pb-3 [scroll-padding-inline:1rem] sm:-mx-6 sm:px-6 sm:[scroll-padding-inline:1.5rem] lg:mx-0 lg:grid lg:auto-cols-fr lg:grid-flow-col lg:overflow-visible lg:px-0"
      >
        {momentos.map(({ fase, card }, i) => {
          const agora = fase === luz.fase;
          const horario = horarioDaFase(fase, luz);
          const principal = i === Math.max(0, atual);
          return (
            <li key={fase} data-fase={fase} className="w-[78%] max-w-[320px] shrink-0 snap-start lg:w-auto lg:max-w-none">
              <Link
                href={`/atrativos/${card.id}`}
                data-luz-agora={agora || undefined}
                className={`group flex h-full flex-col overflow-hidden rounded-2xl border-2 bg-jalapao-surface focus-visible:outline-[#F2B05E] ${
                  agora ? 'border-[#F2B05E]' : 'border-transparent'
                }`}
              >
                <div className="relative aspect-[3/2] w-full overflow-hidden bg-jalapao-terra">
                  <AttractionMedia
                    visual={card.visual}
                    type={card.type}
                    alt={card.visual.kind === 'photo' ? interpolate(t.common.photoAlt, { title: card.title }) : ''}
                    priority={principal}
                    className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
                  />
                  <div className="absolute left-3 top-3">
                    <SituationBadge id={card.id} fallback={card.situation} hideWhenNoLive />
                  </div>
                  {agora && (
                    <span className="absolute bottom-3 left-3 rounded-full bg-[#F2B05E] px-2.5 py-1 text-xs font-bold text-jalapao-text">
                      {t.light.now}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-4">
                  <p className="text-sm font-semibold text-jalapao-primaryDeep">
                    {t.light.phase[fase]}
                    {horario && <span className="tabular-nums"> · {horario}</span>}
                  </p>
                  <h3 className="font-display text-lg font-bold leading-snug text-jalapao-text group-hover:underline">
                    {card.title}
                  </h3>
                  <p className="text-sm text-jalapao-textMuted">{t.light.line[fase]}</p>
                  {card.municipio && (
                    <p className="mt-auto pt-2 text-xs font-medium text-jalapao-textMuted">{card.municipio}</p>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Linha do sol: do nascer ao pôr, com o sol na posição de agora. */}
      <div className="mt-2">
        <div aria-hidden="true" className="relative h-2 rounded-full" style={{ background: CEU }}>
          {luz.posicao !== null && (
            <span
              data-testid="luz-sol"
              className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-jalapao-text bg-[#FFD27A]"
              style={{ left: `${(luz.posicao * 100).toFixed(1)}%` }}
            />
          )}
        </div>
        <dl className="mt-3 flex justify-between gap-3 text-xs text-jalapao-terra sm:text-sm">
          {(
            [
              [t.light.sunrise, luz.sol.nascer, ''],
              [t.light.highest, luz.sol.maisAlto, 'text-center'],
              [t.light.sunset, luz.sol.por, 'text-right'],
            ] as const
          ).map(([rotulo, minuto, alinhamento]) => (
            <div key={rotulo} className={alinhamento}>
              <dt>{rotulo}</dt>
              <dd className="font-semibold tabular-nums text-jalapao-surface">{fmtMinutos(minuto)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 max-w-3xl text-xs leading-relaxed text-jalapao-terra">{t.light.note}</p>
      </div>
    </section>
  );
}
