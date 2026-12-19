'use client';

import { ArrowDown, ArrowRight, Clock, Users, Waves } from 'lucide-react';
import type { Place } from '@/lib/types';
import { pessoasLabel } from '@/lib/glossario';

export interface FervedouroQueueGroup {
  id: string;
  pax: number;
  label: string;
  waitMin: number;
}

export interface FervedouroWaterGroup {
  id: string;
  pax: number;
  label: string;
  stayMin: number;
}

export interface FervedouroPipelineItem {
  place: Place;
  inQueue: FervedouroQueueGroup[];
  inWater: FervedouroWaterGroup[];
  waterPax: number;
  queuePax: number;
  cycleMinutes: number;
  overstayMinutes: number;
  cycleFromFallback: boolean;
}

interface FervedouroPipelineProps {
  items: FervedouroPipelineItem[];
}

export function FervedouroPipeline({ items }: FervedouroPipelineProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section id="fervedouros" aria-labelledby="titulo-fervedouros" className="space-y-4 scroll-mt-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2
            id="titulo-fervedouros"
            className="font-display text-xl font-bold text-jalapao-text"
          >
            Fluxo dos fervedouros: fila para água
          </h2>
          <p className="text-sm text-jalapao-textMuted mt-0.5 [text-wrap:pretty]">
            Ciclo medido pela mediana do dia quando há ≥3 grupos concluídos; antes disso, o ciclo configurado do local ou o padrão de 20&nbsp;min (atenção após o ciclo e excedido após a tolerância).
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-medium text-jalapao-textMuted">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-jalapao-secondaryDeep" aria-hidden="true" />
            No ciclo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-jalapao-warn" aria-hidden="true" />
            Acima do ciclo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-jalapao-danger" aria-hidden="true" />
            Excedido
          </span>
        </div>
      </div>

      <div className="space-y-4">
        {items.map(({ place, inQueue, inWater, waterPax, queuePax, cycleMinutes, overstayMinutes, cycleFromFallback }) => {
          // Sem capacidade cadastrada não há limite: não inventar um (antes `|| 10`).
          const cap = place.capacity_total > 0 ? place.capacity_total : null;
          const waterRatio = cap ? waterPax / cap : 0;
          const waterPct = Math.min(100, Math.round(waterRatio * 100));
          const longestWaterStay = inWater.length > 0 ? Math.max(...inWater.map((g) => g.stayMin)) : null;
          const cycleSuffix = cycleFromFallback ? '' : ' (hoje)';
          const nextCycleCue =
            longestWaterStay === null
              ? `Poço livre · ciclo ${cycleMinutes} min${cycleSuffix}`
              : longestWaterStay >= cycleMinutes
                ? `Ciclo de ${cycleMinutes} min completo${cycleSuffix} — chamar troca`
                : `Próxima troca estimada em ${cycleMinutes - longestWaterStay} min (ciclo ${cycleMinutes} min${cycleSuffix})`;

          const statusTone =
            waterRatio >= 1.0
              ? 'text-jalapao-danger bg-jalapao-dangerBg border-jalapao-danger/30'
              : waterRatio >= 0.7
                ? 'text-jalapao-warn bg-jalapao-warnBg border-jalapao-warn/30'
                : 'text-jalapao-secondaryDeep bg-jalapao-cardWater border-jalapao-secondaryDeep/25';

          const barTone =
            waterRatio >= 1.0
              ? 'bg-jalapao-danger'
              : waterRatio >= 0.7
                ? 'bg-jalapao-warn'
                : 'bg-jalapao-secondaryDeep';

          return (
            <article key={place.id} className="panel overflow-hidden">
              {/* Cabeçalho do fervedouro */}
              <div className="px-5 py-3.5 bg-jalapao-ground border-b border-jalapao-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Waves className="w-4 h-4 text-jalapao-secondaryDeep shrink-0" aria-hidden="true" />
                  <h3 className="font-display font-bold text-base text-jalapao-text">
                    {place.name}
                  </h3>
                  <span className="text-xs text-jalapao-textMuted tabular-nums">
                    {cap ? `· limite de ${pessoasLabel(cap)} na água` : '· sem limite cadastrado'}
                  </span>
                </div>

                <div className="flex items-center flex-wrap gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-jalapao-textMuted font-medium">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {nextCycleCue}
                  </span>
                  <span className={`px-2.5 py-1 rounded-md border font-bold tabular-nums ${statusTone}`}>
                    {cap ? `${waterPax}/${cap} na água (${waterPct}%)` : `${waterPax} na água`}
                  </span>
                </div>
              </div>

              {/* Pipeline responsivo: empilha no celular (390px), 2 colunas + seta no desktop */}
              <div className="grid grid-cols-1 md:grid-cols-[1fr_44px_1fr]">
                {/* Etapa 1: Fila de espera */}
                <div className="p-4 sm:p-5 bg-jalapao-cardQueue/45">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-jalapao-warn">
                        1. Fila de espera
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-jalapao-warnBg text-jalapao-warn tabular-nums">
                        {pessoasLabel(queuePax)}
                      </span>
                    </div>
                    <span className="text-xs text-jalapao-textMuted tabular-nums">
                      {inQueue.length} {inQueue.length === 1 ? 'grupo' : 'grupos'}
                    </span>
                  </div>

                  {inQueue.length === 0 ? (
                    <p className="text-sm text-jalapao-textMuted py-3">
                      Nenhum grupo aguardando.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {inQueue.map((g, idx) => (
                        <li
                          key={g.id}
                          className="flex items-center justify-between gap-3 rounded-lg bg-jalapao-surface border border-jalapao-border px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-jalapao-warn tabular-nums">
                                #{idx + 1}
                              </span>
                              <span className="text-sm font-semibold text-jalapao-text truncate">
                                {g.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-xs text-jalapao-textMuted mt-0.5 tabular-nums">
                              <Users className="w-3 h-3" aria-hidden="true" />
                              <span>{g.pax} {g.pax === 1 ? 'pessoa' : 'pessoas'}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <span className="block text-sm font-bold text-jalapao-warn">
                              {g.waitMin} min
                            </span>
                            <span className="block text-xs text-jalapao-textMuted">
                              espera
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Conector visual da máquina de estados */}
                <div
                  className="flex md:flex-col items-center justify-center py-2 md:py-0 bg-jalapao-ground/70 border-y md:border-y-0 md:border-x border-jalapao-border text-jalapao-textMuted"
                  aria-hidden="true"
                >
                  <ArrowDown className="w-4 h-4 md:hidden" />
                  <ArrowRight className="w-4 h-4 hidden md:block" />
                </div>

                {/* Etapa 2: Dentro da água */}
                <div className="p-4 sm:p-5 bg-jalapao-cardWater/35">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-jalapao-secondaryDeep">
                        2. Na água agora
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-jalapao-cardWater text-jalapao-secondaryDeep tabular-nums">
                        {cap ? `${waterPax}/${cap}` : waterPax}
                      </span>
                    </div>
                    <span className="text-xs text-jalapao-textMuted tabular-nums">
                      {cap === null
                        ? 'sem limite cadastrado'
                        : `${Math.max(0, cap - waterPax)} ${cap - waterPax === 1 ? 'vaga livre' : 'vagas livres'}`}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-jalapao-border/70 mb-3 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barTone}`}
                      style={{ width: `${waterPct}%` }}
                    />
                  </div>

                  {inWater.length === 0 ? (
                    <p className="text-sm text-jalapao-textMuted py-3">
                      Poço vazio no momento.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {inWater.map((g) => {
                        const over = g.stayMin > overstayMinutes;
                        const warn = !over && g.stayMin > cycleMinutes;
                        const cardStyle = over
                          ? 'bg-jalapao-dangerBg border-jalapao-danger/40'
                          : warn
                            ? 'bg-jalapao-warnBg border-jalapao-warn/40'
                            : 'bg-jalapao-surface border-jalapao-border';
                        const timeColor = over
                          ? 'text-jalapao-danger'
                          : warn
                            ? 'text-jalapao-warn'
                            : 'text-jalapao-secondaryDeep';
                        const stayNote = over
                          ? 'tempo excedido'
                          : warn
                            ? 'encerrar ciclo'
                            : 'no ciclo';

                        return (
                          <li
                            key={g.id}
                            className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${cardStyle}`}
                          >
                            <div className="min-w-0">
                              <span className="block text-sm font-semibold text-jalapao-text truncate">
                                {g.label}
                              </span>
                              <span className="block text-xs text-jalapao-textMuted mt-0.5 tabular-nums">
                                {g.pax} {g.pax === 1 ? 'pessoa' : 'pessoas'}
                              </span>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <span className={`block text-sm font-bold ${timeColor}`}>
                                {g.stayMin} min
                              </span>
                              <span className={`block text-xs font-medium ${timeColor}`}>
                                {stayNote}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
