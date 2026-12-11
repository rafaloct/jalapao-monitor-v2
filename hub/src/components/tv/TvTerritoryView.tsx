'use client';

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Minus,
  Users,
} from 'lucide-react';
import type { CapacityLevel, PlaceType } from '@/lib/types';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import {
  formatSignedFlow,
  type TvPlaceSummary,
  type TvTerritorySnapshot,
} from '@/lib/tv-metrics';
import { PlaceIcon } from '@/components/PlaceIcon';
import type { MapMarkerProjection } from '@/lib/map-projection';
import TerritoryMap from '@/components/mapa/TerritoryMap';

interface TvTerritoryViewProps {
  snapshot: TvTerritorySnapshot;
  /** MAP-01 §4.2 — marcadores públicos com fluxo ao vivo (derivados do mesmo snapshot). */
  mapMarkers?: MapMarkerProjection[];
}

function toneForLevel(level: CapacityLevel) {
  if (level === 'critical') {
    return {
      topBar: 'bg-[#F87171]',
      border: 'border-[#F87171]/45',
      pill: 'bg-[#331414] text-[#FCA5A5] border-[#F87171]/50',
      number: 'text-[#FCA5A5]',
      bar: 'bg-[#F87171]',
    };
  }
  if (level === 'warn') {
    return {
      topBar: 'bg-[#F7C948]',
      border: 'border-[#F7C948]/40',
      pill: 'bg-[#2D220B] text-[#FDE047] border-[#F7C948]/50',
      number: 'text-[#FDE047]',
      bar: 'bg-[#F7C948]',
    };
  }
  return {
    topBar: 'bg-[#4ADE80]',
    border: 'border-[#2E2723]',
    pill: 'bg-[#13291B] text-[#86EFAC] border-[#4ADE80]/40',
    number: 'text-[#FAF6F3]',
    bar: 'bg-[#4ADE80]',
  };
}

function FlowDirectionIcon({ net }: { net: number }) {
  if (net > 0) {
    return <ArrowUpRight className="w-6 h-6 text-[#F7C948] shrink-0" aria-hidden="true" />;
  }
  if (net < 0) {
    return <ArrowDownRight className="w-6 h-6 text-[#4ADE80] shrink-0" aria-hidden="true" />;
  }
  return <Minus className="w-6 h-6 text-[#A89990] shrink-0" aria-hidden="true" />;
}

function PlaceTvCard({ item }: { item: TvPlaceSummary }) {
  const { place, directive, flow, insidePax, queuePax, maxQueueWaitMin, nextCycleCue } = item;
  const meta = PLACE_TYPE_CONFIG[place.type as PlaceType] ?? {
    label: place.type,
    singular: place.type,
    unit: 'pessoas',
    flowRule: 'Chegada -> No local -> Saida',
  };
  const pct = Math.round(place.occupancyRatio * 100);
  const clampedPct = Math.min(100, pct);
  const tone = toneForLevel(place.capacityLevel);
  const netTone =
    flow.netFlowLastHour > 0
      ? 'text-[#FDE047]'
      : flow.netFlowLastHour < 0
        ? 'text-[#86EFAC]'
        : 'text-[#CFC3BC]';

  return (
    <article
      className={`rounded-2xl bg-[#171412] border ${tone.border} overflow-hidden flex flex-col justify-between`}
    >
      {/* Faixa semântica superior para leitura à distância */}
      <div className={`h-1.5 w-full ${tone.topBar}`} aria-hidden="true" />

      <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
        {/* Cabeçalho do atrativo com altura mínima alinhada em grade desktop */}
        <div className="flex items-start justify-between gap-3 md:min-h-[4.5rem]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:text-sm font-medium text-[#CFC3BC]">
              <PlaceIcon type={place.type} className="w-4 h-4 text-[#38D1E6] shrink-0" />
              <span className="whitespace-nowrap">{meta.singular}</span>
              {meta.cycleMinutes && (
                <span className="text-[#A89990] whitespace-nowrap">
                  · {meta.cycleMinutes}&nbsp;min
                </span>
              )}
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FAF6F3] leading-tight mt-1.5">
              {place.name}
            </h3>
          </div>

          <span
            className={`shrink-0 inline-flex items-center px-2.5 sm:px-3 py-1 rounded-lg border text-[11px] sm:text-sm font-bold uppercase tracking-wide ${tone.pill}`}
          >
            {directive.badge}
          </span>
        </div>

        {/* Número principal >= 48px + barra de ocupação */}
        <div>
          <div className="flex items-baseline justify-between gap-3 tabular-nums">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span
                className={`font-display text-[52px] sm:text-[56px] leading-none font-bold tracking-tight ${tone.number}`}
              >
                {insidePax}
              </span>
              <span className="text-lg sm:text-xl font-medium text-[#A89990]">
                / {place.capacity_total} {meta.unit}
              </span>
            </div>
            <span className={`font-display text-2xl sm:text-3xl font-bold ${tone.number}`}>
              {pct}%
            </span>
          </div>

          <div
            className="w-full h-3 rounded-full bg-[#26201D] mt-3 overflow-hidden"
            role="progressbar"
            aria-valuenow={clampedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${place.name}: ${pct}% da capacidade`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${tone.bar}`}
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>

        {/* Fluxo última hora: entradas / saídas / líquido */}
        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-[#1E1A17] border border-[#2E2723] p-3 tabular-nums">
          <div>
            <dt className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-[#A89990]">
              Entradas 1h
            </dt>
            <dd className="font-display text-xl sm:text-2xl font-bold text-[#FAF6F3] mt-0.5">
              +{flow.entriesLastHour}
            </dd>
          </div>
          <div className="border-x border-[#2E2723] px-2">
            <dt className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-[#A89990]">
              Saídas 1h
            </dt>
            <dd className="font-display text-xl sm:text-2xl font-bold text-[#CFC3BC] mt-0.5">
              -{flow.exitsLastHour}
            </dd>
          </div>
          <div className="pl-1">
            <dt className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-[#A89990]">
              Líquido 1h
            </dt>
            <dd className={`font-display text-xl sm:text-2xl font-bold mt-0.5 ${netTone}`}>
              {formatSignedFlow(flow.netFlowLastHour)}
            </dd>
          </div>
        </dl>

        {/* Diretriz operacional + fila/cota */}
        <div className="space-y-2 pt-1 border-t border-[#2E2723]">
          <p className="text-sm sm:text-base font-medium text-[#FAF6F3] leading-snug">
            {directive.action}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#CFC3BC] tabular-nums">
            {queuePax > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FDE047]">
                <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                Fila: {queuePax} pax · {maxQueueWaitMin}&nbsp;min
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#A89990]">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {nextCycleCue ?? 'Sem fila ativa'}
              </span>
            )}

            <span>
              {place.capacityDaily
                ? `Hoje ${place.todayPax}/${place.capacityDaily} cota`
                : `Hoje ${place.todayPax} pax`}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export function TvTerritoryView({ snapshot, mapMarkers = [] }: TvTerritoryViewProps) {
  const territoryTone =
    snapshot.criticalCount > 0
      ? 'text-[#FCA5A5]'
      : snapshot.warnCount > 0
        ? 'text-[#FDE047]'
        : 'text-[#86EFAC]';

  const netTone =
    snapshot.flow.netFlowLastHour > 0
      ? 'text-[#FDE047]'
      : snapshot.flow.netFlowLastHour < 0
        ? 'text-[#86EFAC]'
        : 'text-[#FAF6F3]';

  return (
    <main
      id="conteudo-tv"
      className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6"
    >
      {/* Título principal + resumo de alertas */}
      <section aria-labelledby="titulo-tv-territorio" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h1
              id="titulo-tv-territorio"
              className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#FAF6F3]"
            >
              Situação dos atrativos no Território do Jalapão
            </h1>
            <p className="text-sm sm:text-base text-[#CFC3BC] mt-1">
              Ordenado por prioridade operacional. Números refletem lotação atual e balanço de entradas e saídas nos últimos 60&nbsp;min.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-sm font-bold tabular-nums">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#13291B] border border-[#4ADE80]/35 text-[#86EFAC]">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              {snapshot.okCount} {snapshot.okCount === 1 ? 'livre' : 'livres'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2D220B] border border-[#F7C948]/40 text-[#FDE047]">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              {snapshot.warnCount} atenção
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#331414] border border-[#F87171]/45 text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              {snapshot.criticalCount} limite
            </span>
          </div>
        </div>

        {/* Faixa de KPIs territoriais (números >= 48px em todas as telas) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 tabular-nums">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              Lotação atual no território
            </p>
            <div className="flex items-baseline gap-2.5 mt-2 flex-wrap">
              <span
                className={`font-display text-[52px] sm:text-[60px] leading-none font-bold ${territoryTone}`}
              >
                {snapshot.totalOccupancy}
              </span>
              <span className="text-lg sm:text-xl text-[#CFC3BC] font-medium">
                / {snapshot.totalCapacity} ({snapshot.occupancyPct}%)
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#A89990] mt-2">
              {snapshot.totalTodayPax} visitantes acumulados hoje · {snapshot.totalQueuePax} em fila
            </p>
          </div>

          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 tabular-nums">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              Entradas · última hora
            </p>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="font-display text-[52px] sm:text-[60px] leading-none font-bold text-[#38D1E6]">
                +{snapshot.flow.entriesLastHour}
              </span>
              <span className="text-base sm:text-lg text-[#CFC3BC]">pessoas</span>
            </div>
            <p className="text-xs sm:text-sm text-[#A89990] mt-2">
              Registros sincronizados nos últimos 60&nbsp;min
            </p>
          </div>

          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 tabular-nums">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              Saídas · última hora
            </p>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="font-display text-[52px] sm:text-[60px] leading-none font-bold text-[#FAF6F3]">
                -{snapshot.flow.exitsLastHour}
              </span>
              <span className="text-base sm:text-lg text-[#CFC3BC]">pessoas</span>
            </div>
            <p className="text-xs sm:text-sm text-[#A89990] mt-2">
              Visitas encerradas nos últimos 60&nbsp;min
            </p>
          </div>

          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 tabular-nums">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              Fluxo líquido · 1h
            </p>
            <div className="flex items-center gap-2.5 mt-2">
              <span
                className={`font-display text-[52px] sm:text-[60px] leading-none font-bold ${netTone}`}
              >
                {formatSignedFlow(snapshot.flow.netFlowLastHour)}
              </span>
              <FlowDirectionIcon net={snapshot.flow.netFlowLastHour} />
            </div>
            <p className="text-xs sm:text-sm text-[#A89990] mt-2">
              {snapshot.flow.netFlowLastHour > 0
                ? 'Afluxo em alta — acompanhar limites'
                : snapshot.flow.netFlowLastHour < 0
                  ? 'Alívio gradual de lotação'
                  : 'Fluxo equilibrado na última hora'}
            </p>
          </div>
        </div>
      </section>

      {/* MAP-01 §4.2 — mapa territorial com lotação viva por marcador */}
      {mapMarkers.length > 0 && (
        <section aria-labelledby="titulo-tv-mapa" className="space-y-4">
          <h2
            id="titulo-tv-mapa"
            className="font-display text-xl sm:text-2xl font-bold text-[#FAF6F3]"
          >
            Mapa do território
          </h2>
          <TerritoryMap markers={mapMarkers} height="52vh" variant="kiosk" tiles="voyager" />
          <p className="text-xs sm:text-sm text-[#A89990]">
            Divisa do Parque Estadual do Jalapão e estradas reais (OpenStreetMap) ·
            marcadores públicos com faixa de fluxo ao vivo — verde tranquilo, vermelho no limite.
          </p>
        </section>
      )}

      {/* Grade de atrativos */}
      <section aria-labelledby="titulo-tv-grade" className="space-y-4">
        <h2
          id="titulo-tv-grade"
          className="font-display text-xl sm:text-2xl font-bold text-[#FAF6F3]"
        >
          Painel por atrativo ({snapshot.places.length})
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {snapshot.places.map((item) => (
            <PlaceTvCard key={item.place.id} item={item} />
          ))}
        </div>
      </section>

      {/* Rodapé informativo passivo (Calvaresi 2021 + MONTUR 2025 + LGPD) */}
      <footer className="pt-3 border-t border-[#2E2723] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-[#A89990]">
        <p>
          Painel informativo passivo · Coleta de campo via tablets · Regras explícitas de capacidade e trava ecológica (Anexo XII).
        </p>
        <p className="tabular-nums">
          Para focar um atrativo nesta tela, use <code className="text-[#CFC3BC]">/tv?place=&lt;id&gt;</code>
        </p>
      </footer>
    </main>
  );
}
