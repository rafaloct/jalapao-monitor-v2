'use client';

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Minus,
  ShieldAlert,
  Users,
  Waves,
} from 'lucide-react';
import type { CapacityLevel, PlaceType } from '@/lib/types';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import {
  capacityStatusLabel,
  communityApprovalBadgeLabel,
  type HourlyFlowPoint,
} from '@/lib/places-service';
import {
  FERVEDOURO_CYCLE_MIN,
  FERVEDOURO_OVERSTAY_MIN,
  formatFlowRuleDisplay,
  formatSignedFlow,
  type TvAlertItem,
  type TvGroupSnapshot,
  type TvPlaceSummary,
} from '@/lib/tv-metrics';
import { PlaceIcon } from '@/components/PlaceIcon';
import type { NearbyPlaceView } from '@/lib/nearby-places';
import type { MapMarkerProjection } from '@/lib/map-projection';
import TerritoryMap from '@/components/mapa/TerritoryMap';

interface TvPlaceViewProps {
  summary: TvPlaceSummary;
  hourlyFlow: HourlyFlowPoint[];
  /** PROX-01 §5.3 — atrativos do corredor da âncora ( NearbyPlaceView sanitizado ). */
  nearby?: NearbyPlaceView[];
  /** MAP-01 §4.2 — marcadores públicos do território com fluxo ao vivo. */
  mapMarkers?: MapMarkerProjection[];
  /** Slug canônico da âncora focada neste telão. */
  anchorSlug?: string;
  /** Cluster da âncora — modo ?place= centra no corredor (spec §4.2). */
  anchorClusterId?: string;
}

function heroTone(level: CapacityLevel) {
  if (level === 'critical') {
    return {
      bannerBg: 'bg-[#2A1111] border-[#F87171]/55',
      pill: 'bg-[#F87171] text-[#1A0808]',
      accent: 'text-[#FCA5A5]',
      bar: 'bg-[#F87171]',
    };
  }
  if (level === 'warn') {
    return {
      bannerBg: 'bg-[#261D0A] border-[#F7C948]/50',
      pill: 'bg-[#F7C948] text-[#1C1404]',
      accent: 'text-[#FDE047]',
      bar: 'bg-[#F7C948]',
    };
  }
  return {
    bannerBg: 'bg-[#102418] border-[#4ADE80]/45',
    pill: 'bg-[#4ADE80] text-[#071D0E]',
    accent: 'text-[#86EFAC]',
    bar: 'bg-[#4ADE80]',
  };
}

function groupToneStyles(tone: TvGroupSnapshot['tone']) {
  if (tone === 'critical') {
    return {
      card: 'bg-[#2E1313] border-[#F87171]/50',
      time: 'text-[#FCA5A5]',
      tag: 'excedido',
    };
  }
  if (tone === 'warn') {
    return {
      card: 'bg-[#2B200B] border-[#F7C948]/45',
      time: 'text-[#FDE047]',
      tag: 'atenção',
    };
  }
  return {
    card: 'bg-[#1E1A17] border-[#332B26]',
    time: 'text-[#38D1E6]',
    tag: 'no tempo',
  };
}

function alertStyles(severity: TvAlertItem['severity']) {
  if (severity === 'critical') {
    return {
      box: 'bg-[#2E1313] border-[#F87171]/55 text-[#FCA5A5]',
      icon: <ShieldAlert className="w-5 h-5 shrink-0 text-[#F87171]" aria-hidden="true" />,
    };
  }
  if (severity === 'warn') {
    return {
      box: 'bg-[#2B200B] border-[#F7C948]/50 text-[#FDE047]',
      icon: <AlertTriangle className="w-5 h-5 shrink-0 text-[#F7C948]" aria-hidden="true" />,
    };
  }
  return {
    box: 'bg-[#102418] border-[#4ADE80]/40 text-[#86EFAC]',
    icon: <CheckCircle2 className="w-5 h-5 shrink-0 text-[#4ADE80]" aria-hidden="true" />,
  };
}

function formatNormCaption(statusLabel: string, sourceNorm: string): string {
  if (sourceNorm.toLowerCase().startsWith(statusLabel.toLowerCase())) {
    return sourceNorm;
  }
  return `${statusLabel} · ${sourceNorm}`;
}

export function TvPlaceView({ summary, hourlyFlow, nearby = [], mapMarkers = [], anchorSlug, anchorClusterId }: TvPlaceViewProps) {
  const {
    place,
    directive,
    flow,
    insidePax,
    queuePax,
    queueGroupsCount,
    maxQueueWaitMin,
    nextCycleCue,
    queueGroups,
    insideGroups,
    alerts,
  } = summary;

  const meta = PLACE_TYPE_CONFIG[place.type as PlaceType] ?? {
    label: place.type,
    singular: place.type,
    unit: 'pessoas',
    flowRule: 'Chegada -> No local -> Saida',
  };
  const isFervedouro = place.type === 'fervedouro';
  const tone = heroTone(place.capacityLevel);
  const occPct = Math.round(place.occupancyRatio * 100);
  const clampedOccPct = Math.min(100, occPct);
  const freeSpots = Math.max(0, place.capacity_total - insidePax);
  const dailyPct =
    place.dailyQuotaRatio !== null ? Math.round(place.dailyQuotaRatio * 100) : null;
  const clpiBadge = communityApprovalBadgeLabel(
    place.communityApprovalStatus,
    place.community_association_id,
  );

  const maxHourlyPax = Math.max(1, ...hourlyFlow.map((h) => h.pax));
  const netTone =
    flow.netFlowLastHour > 0
      ? 'text-[#FDE047]'
      : flow.netFlowLastHour < 0
        ? 'text-[#86EFAC]'
        : 'text-[#FAF6F3]';

  return (
    <main
      id="conteudo-tv"
      className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6"
    >
      {/* Faixa de identidade + status inequívoco */}
      <section
        aria-labelledby="titulo-tv-atrativo"
        className={`rounded-2xl border p-5 sm:p-6 ${tone.bannerBg}`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <span
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#171412] border border-[#3B322C] text-[#38D1E6] flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <PlaceIcon type={place.type} className="w-8 h-8" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-[#CFC3BC]">
                <span className="px-2 py-0.5 rounded bg-[#171412]/80 border border-[#3B322C] text-[#38D1E6]">
                  {meta.singular}
                </span>
                <span>{formatFlowRuleDisplay(meta.flowRule)}</span>
                {clpiBadge && (
                  <span className="px-2 py-0.5 rounded bg-[#171412] border border-[#3B322C] text-[#FAF6F3]">
                    {clpiBadge}
                  </span>
                )}
              </div>
              <h1
                id="titulo-tv-atrativo"
                className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#FAF6F3] leading-tight mt-1.5"
              >
                {place.name}
              </h1>
            </div>
          </div>

          <div className="flex flex-col lg:items-end gap-2 shrink-0 lg:max-w-2xl">
            <span
              className={`inline-flex items-center justify-center px-4 py-2 rounded-xl font-display text-base sm:text-lg font-bold uppercase tracking-wider ${tone.pill}`}
            >
              {directive.badge}
            </span>
            <p className="text-sm sm:text-base font-medium text-[#FAF6F3] lg:text-right [text-wrap:balance]">
              {directive.action}
            </p>
          </div>
        </div>
      </section>

      {/* 4 KPIs principais >= 48px */}
      <section aria-label="Indicadores principais do atrativo" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Dentro / Na água */}
        <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 sm:p-6 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              {isFervedouro ? 'Na água agora' : 'Dentro agora'}
            </p>
            <span className={`text-sm font-bold ${tone.accent}`}>{occPct}%</span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-2 flex-wrap">
            <span
              className={`font-display text-[56px] sm:text-[64px] leading-none font-bold ${tone.accent}`}
            >
              {insidePax}
            </span>
            <span className="text-lg sm:text-xl font-medium text-[#CFC3BC]">
              / {place.capacity_total} {meta.unit}
            </span>
          </div>
          <div
            className="w-full h-3 rounded-full bg-[#26201D] mt-3 overflow-hidden"
            role="progressbar"
            aria-valuenow={clampedOccPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Ocupação atual: ${occPct}%`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${tone.bar}`}
              style={{ width: `${clampedOccPct}%` }}
            />
          </div>
          <p className="text-sm font-medium text-[#CFC3BC] mt-2.5">
            {freeSpots > 0
              ? `${freeSpots} ${freeSpots === 1 ? 'vaga livre' : 'vagas livres'} agora`
              : 'Capacidade física completa'}
          </p>
        </div>

        {/* 2. Fila de espera */}
        <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 sm:p-6 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              Fila de espera
            </p>
            <span className="text-sm font-semibold text-[#CFC3BC]">
              {queueGroupsCount} {queueGroupsCount === 1 ? 'grupo' : 'grupos'}
            </span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-2 flex-wrap">
            <span
              className={`font-display text-[56px] sm:text-[64px] leading-none font-bold ${
                queuePax > 0 ? 'text-[#FDE047]' : 'text-[#FAF6F3]'
              }`}
            >
              {queuePax}
            </span>
            <span className="text-lg sm:text-xl font-medium text-[#CFC3BC]">
              {queuePax === 1 ? 'pessoa' : 'pessoas'}
            </span>
          </div>
          <p className="text-sm font-medium text-[#CFC3BC] mt-4">
            {queuePax > 0
              ? `Maior espera: ${maxQueueWaitMin}\u00A0min`
              : 'Sem fila aguardando'}
          </p>
          {nextCycleCue && (
            <p className="text-xs sm:text-sm text-[#38D1E6] font-medium mt-1">
              {nextCycleCue}
            </p>
          )}
        </div>

        {/* 3. Fluxo última hora */}
        <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 sm:p-6 tabular-nums">
          <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
            Fluxo líquido · 1h
          </p>
          <div className="flex items-center gap-2.5 mt-2">
            <span
              className={`font-display text-[56px] sm:text-[64px] leading-none font-bold ${netTone}`}
            >
              {formatSignedFlow(flow.netFlowLastHour)}
            </span>
            {flow.netFlowLastHour > 0 ? (
              <ArrowUpRight className="w-7 h-7 text-[#F7C948]" aria-hidden="true" />
            ) : flow.netFlowLastHour < 0 ? (
              <ArrowDownRight className="w-7 h-7 text-[#4ADE80]" aria-hidden="true" />
            ) : (
              <Minus className="w-7 h-7 text-[#A89990]" aria-hidden="true" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-[#2E2723] text-sm">
            <div>
              <span className="text-[#A89990] block text-xs">Entradas 1h</span>
              <span className="font-bold text-[#38D1E6] text-base">+{flow.entriesLastHour}</span>
            </div>
            <div>
              <span className="text-[#A89990] block text-xs">Saídas 1h</span>
              <span className="font-bold text-[#FAF6F3] text-base">-{flow.exitsLastHour}</span>
            </div>
          </div>
        </div>

        {/* 4. Cota diária / pressão ambiental */}
        <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 sm:p-6 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#A89990]">
              {place.capacityDaily ? 'Cota diária hoje' : 'Visitantes hoje'}
            </p>
            {dailyPct !== null && (
              <span
                className={`text-sm font-bold ${
                  dailyPct >= 100
                    ? 'text-[#FCA5A5]'
                    : dailyPct > 80
                      ? 'text-[#FDE047]'
                      : 'text-[#86EFAC]'
                }`}
              >
                {dailyPct}%
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-2.5 mt-2 flex-wrap">
            <span className="font-display text-[56px] sm:text-[64px] leading-none font-bold text-[#FAF6F3]">
              {place.todayPax}
            </span>
            <span className="text-lg sm:text-xl font-medium text-[#CFC3BC]">
              {place.capacityDaily ? `/ ${place.capacityDaily}` : 'pax'}
            </span>
          </div>
          <p className="text-sm font-medium text-[#CFC3BC] mt-4">
            Giro diário: {place.dailyTurnover.toFixed(1).replace('.', ',')}x
            {place.avgDurationMinutes !== null
              ? ` · média ${Math.round(place.avgDurationMinutes)}\u00A0min`
              : ''}
          </p>
          {place.capacitySourceNorm && (
            <p className="text-xs text-[#A89990] mt-1 truncate" title={place.capacitySourceNorm}>
              {formatNormCaption(
                capacityStatusLabel(place.capacityStatus),
                place.capacitySourceNorm,
              )}
            </p>
          )}
        </div>
      </section>

      {/* Split operacional: Fila + Dentro à esquerda | Alertas + Fluxo horário à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Esquerda: Grupos na fila e dentro (códigos efêmeros LGPD) */}
        <section
          aria-labelledby="titulo-tv-grupos"
          className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <h2 id="titulo-tv-grupos" className="sr-only">
            Grupos na fila e dentro do atrativo
          </h2>

          {/* Fila */}
          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2E2723]">
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#FDE047] flex items-center gap-2">
                <Users className="w-5 h-5" aria-hidden="true" />
                Fila de espera
              </h3>
              <span className="text-sm font-bold text-[#CFC3BC] tabular-nums">
                {queuePax} pax
              </span>
            </div>

            {queueGroups.length === 0 ? (
              <p className="text-base text-[#A89990] py-8 text-center">
                Nenhum grupo aguardando na fila.
              </p>
            ) : (
              <ul className="space-y-2.5 mt-4">
                {queueGroups.slice(0, 6).map((g, idx) => {
                  const st = groupToneStyles(g.tone);
                  return (
                    <li
                      key={g.id}
                      className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 tabular-nums ${st.card}`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#FDE047]">#{idx + 1}</span>
                          <span className="font-display text-lg font-bold text-[#FAF6F3]">
                            {g.code}
                          </span>
                        </div>
                        <span className="text-sm text-[#CFC3BC]">
                          {g.pax} {g.pax === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`block font-display text-xl font-bold ${st.time}`}>
                          {g.minutes}&nbsp;min
                        </span>
                        <span className="block text-xs text-[#A89990]">espera</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Dentro / Na água */}
          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2E2723]">
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#38D1E6] flex items-center gap-2">
                <Waves className="w-5 h-5" aria-hidden="true" />
                {isFervedouro ? 'Na água agora' : 'Dentro agora'}
              </h3>
              <span className="text-sm font-bold text-[#CFC3BC] tabular-nums">
                {insidePax}/{place.capacity_total}
              </span>
            </div>

            {insideGroups.length === 0 ? (
              <p className="text-base text-[#A89990] py-8 text-center">
                {isFervedouro ? 'Poço livre no momento.' : 'Nenhum grupo ativo no local.'}
              </p>
            ) : (
              <ul className="space-y-2.5 mt-4">
                {insideGroups.slice(0, 6).map((g) => {
                  const st = groupToneStyles(g.tone);
                  return (
                    <li
                      key={g.id}
                      className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 tabular-nums ${st.card}`}
                    >
                      <div className="min-w-0">
                        <span className="block font-display text-lg font-bold text-[#FAF6F3]">
                          {g.code}
                        </span>
                        <span className="block text-sm text-[#CFC3BC]">
                          {g.pax} {g.pax === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`block font-display text-xl font-bold ${st.time}`}>
                          {g.minutes}&nbsp;min
                        </span>
                        <span className="block text-xs text-[#A89990]">
                          {isFervedouro ? st.tag : 'permanência'}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {isFervedouro && (
              <p className="text-xs text-[#A89990] mt-auto pt-4 border-t border-[#2E2723]">
                Regra de ciclo: até {FERVEDOURO_CYCLE_MIN}&nbsp;min regular · {FERVEDOURO_CYCLE_MIN + 1}–{FERVEDOURO_OVERSTAY_MIN}&nbsp;min atenção · acima de {FERVEDOURO_OVERSTAY_MIN}&nbsp;min troca imediata.
              </p>
            )}
          </div>
        </section>

        {/* Direita: Alertas operacionais + Perfil horário hoje (BRT) */}
        <section aria-labelledby="titulo-tv-alertas" className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2E2723]">
              <h2
                id="titulo-tv-alertas"
                className="font-display text-lg sm:text-xl font-bold text-[#FAF6F3]"
              >
                Alertas e regras ativas
              </h2>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#A89990]">
                Orientação por regra
              </span>
            </div>

            <ul className="space-y-2.5">
              {alerts.map((alert) => {
                const st = alertStyles(alert.severity);
                return (
                  <li
                    key={alert.id}
                    className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${st.box}`}
                  >
                    <span className="mt-0.5">{st.icon}</span>
                    <div className="min-w-0">
                      <p className="font-display text-base font-bold leading-snug">
                        {alert.title}
                      </p>
                      <p className="text-sm text-[#FAF6F3]/90 mt-0.5 leading-snug">
                        {alert.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Fluxo horário discreto hoje (06h–20h BRT · MONTUR 2025) */}
          <div className="rounded-2xl bg-[#171412] border border-[#2E2723] p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#FAF6F3] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#E8925C]" aria-hidden="true" />
                Fluxo de hoje por hora (BRT)
              </h3>
              <span className="text-xs text-[#A89990] tabular-nums">
                06h–20h
              </span>
            </div>

            <div
              className="grid grid-cols-15 gap-1 items-end h-28 pt-2"
              style={{ gridTemplateColumns: `repeat(${hourlyFlow.length}, minmax(0, 1fr))` }}
              role="img"
              aria-label={`Distribuição horária de visitantes hoje em ${place.name}`}
            >
              {hourlyFlow.map((point, index) => {
                const heightPct = point.pax > 0 ? Math.max(12, Math.round((point.pax / maxHourlyPax) * 100)) : 4;
                const showLabel = index % 2 === 0;
                return (
                  <div
                    key={point.hour}
                    className="flex flex-col items-center justify-end h-full gap-1.5 min-w-0"
                  >
                    <span className="text-[10px] font-bold text-[#CFC3BC] tabular-nums leading-none h-3">
                      {point.pax > 0 ? point.pax : ''}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t transition-all duration-300 motion-reduce:transition-none ${
                          point.pax > 0 ? 'bg-[#E8925C]' : 'bg-[#26201D]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-[#A89990] tabular-nums leading-none h-3">
                      {showLabel ? point.hour.slice(0, 2) : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* MAP-01 §4.2 — mapa do corredor centrado na âncora do telão. */}
      {mapMarkers.length > 0 && anchorSlug && (
        <section aria-label="Mapa do corredor" className="pt-4 border-t border-[#2E2723]">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FAF6F3] mb-3">
            Mapa da região
          </h2>
          <TerritoryMap
            markers={mapMarkers}
            anchorSlug={anchorSlug}
            focusClusterId={anchorClusterId}
            height={420}
          />
          <p className="mt-2 text-xs sm:text-sm text-[#A89990]">
            Divisa do parque e estradas reais (OpenStreetMap) · marcadores públicos com
            fluxo ao vivo — o ponto azul é este atrativo.
          </p>
        </section>
      )}

      {/* PROX-01 §5.3 — faixa territorial "Na região agora": estática, sem carrossel,
          linhas de dados (nunca direcionamento), tipografia de telão escuro. */}
      {nearby.length > 0 && (
        <section aria-label="Na região agora" className="pt-4 border-t border-[#2E2723]">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FAF6F3] mb-3">
            Na região agora
          </h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {nearby.slice(0, 6).map((n) => (
              <li
                key={n.placeId}
                className="rounded-xl bg-[#171412] border border-[#2E2723] px-4 py-3 flex items-baseline justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold text-[#FAF6F3] truncate">
                    {n.name}
                  </p>
                  <p className="text-sm text-[#CFC3BC] tabular-nums">
                    {n.roadDistanceKm.toFixed(1).replace('.', ',')} km · ~{n.travelTimeMin} min 4x4
                    {n.flowBand === 'at_limit' ? ' · no limite' : n.flowBand === 'busy' ? ' · movimentado' : ''}
                    {n.operatingState === 'closed' ? ' · entrada encerrada' : ''}
                  </p>
                </div>
                {n.nightExclusive && (
                  <span className="shrink-0 text-[10px] uppercase tracking-wide text-[#A89990]">
                    só hóspedes
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Rodapé passivo */}
      <footer className="pt-3 border-t border-[#2E2723] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-[#A89990]">
        <p>
          Telão informativo passivo · Códigos de grupo anônimos (LGPD) · {directive.ruleLabel}.
        </p>
        <p>Horário oficial de Brasília (BRT)</p>
      </footer>
    </main>
  );
}
