'use client';

import { useState } from 'react';
import type {
  HeatmapData,
  HourlyFlowPoint,
  OriginCityEntry,
} from '@/lib/places-service';
import type { PlaceType, PlaceWithStats } from '@/lib/types';
import { PLACE_TYPE_CONFIG } from '@/lib/types';
import { pessoasLabel, pessoasPorHoraLabel } from '@/lib/glossario';

interface FlowAnalyticsProps {
  chartData: HourlyFlowPoint[];
  heatmap: HeatmapData;
  originCityData: OriginCityEntry[];
  places: PlaceWithStats[];
  historyDate: string;
  today: string;
  filterType: string;
  filterPlace: string;
  onFilterTypeChange: (v: string) => void;
  onFilterPlaceChange: (v: string) => void;
  coverageNote?: {
    coveredPlaces: number;
    totalPlaces: number;
    hasCoverageForFilter: boolean;
    isPastDate: boolean;
  };
}

export function FlowAnalytics({
  chartData,
  heatmap,
  originCityData,
  places,
  historyDate,
  today,
  filterType,
  filterPlace,
  onFilterTypeChange,
  onFilterPlaceChange,
  coverageNote,
}: FlowAnalyticsProps) {
  const [hoveredHour, setHoveredHour] = useState<string | null>(null);

  const maxHourPax = Math.max(1, ...chartData.map((d) => d.pax));
  const totalDayPax = chartData.reduce((s, d) => s + d.pax, 0);
  const totalDayVisits = chartData.reduce((s, d) => s + d.visits, 0);
  const peakPoint = chartData.reduce<HourlyFlowPoint | null>(
    (best, cur) => (cur.pax > (best?.pax ?? 0) ? cur : best),
    null,
  );
  const activePoint =
    chartData.find((d) => d.hour === hoveredHour) ?? peakPoint;

  const totalOriginPax = originCityData.reduce((s, c) => s + c.pax, 0);
  const maxOriginPax = Math.max(1, ...originCityData.map((c) => c.pax));

  return (
    <section id="fluxo" aria-labelledby="titulo-fluxo" className="space-y-4 scroll-mt-20">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h2
            id="titulo-fluxo"
            className="font-display text-xl font-bold text-jalapao-text"
          >
            Série horária, padrão semanal e origem
          </h2>
          <p className="text-sm text-jalapao-textMuted mt-0.5">
            Contagens discretas registradas nos tablets em horário de Brasília (BRT), sem interpolação artificial.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="filtro-tipo" className="text-xs font-semibold text-jalapao-textMuted">
              Tipo
            </label>
            <select
              id="filtro-tipo"
              value={filterType}
              onChange={(e) => onFilterTypeChange(e.target.value)}
              className="min-h-[44px] text-sm border border-jalapao-borderStrong rounded-lg px-3 py-2 text-jalapao-text bg-jalapao-surface font-medium"
            >
              <option value="all">Todos os tipos</option>
              {Object.entries(PLACE_TYPE_CONFIG).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="filtro-local" className="text-xs font-semibold text-jalapao-textMuted">
              Atrativo
            </label>
            <select
              id="filtro-local"
              value={filterPlace}
              onChange={(e) => onFilterPlaceChange(e.target.value)}
              className="min-h-[44px] text-sm border border-jalapao-borderStrong rounded-lg px-3 py-2 text-jalapao-text bg-jalapao-surface font-medium"
            >
              <option value="all">Todos os atrativos</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {coverageNote && (
        <p
          role="note"
          className={`rounded-lg border px-3.5 py-2 text-xs ${
            filterPlace !== 'all' && !coverageNote.hasCoverageForFilter
              ? 'bg-jalapao-warnBg border-jalapao-warn/40 text-jalapao-warn font-medium'
              : 'bg-jalapao-ground border-jalapao-border text-jalapao-textMuted'
          }`}
        >
          {filterPlace !== 'all' && !coverageNote.hasCoverageForFilter
            ? 'Sem medição para este atrativo nesta data (nenhum registro nem tablet ativo) — faixas vazias indicam lacuna, não zero visitantes.'
            : `Cobertura na data (${historyDate === today ? 'hoje' : historyDate}): ${coverageNote.coveredPlaces} de ${coverageNote.totalPlaces} locais com medição · horários sem registro e sem tablet ativo são lacunas, não zero.`}
        </p>
      )}

      {/* Grid principal: Fluxo Horário + Origem dos Visitantes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Fluxo por horário — gráfico nativo SVG/HTML sem Recharts */}
        <article className="panel p-5 lg:col-span-2 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-base text-jalapao-text">
                Entradas por faixa horária ({historyDate === today ? 'Hoje' : historyDate})
              </h3>
              <p className="text-xs text-jalapao-textMuted tabular-nums mt-0.5">
                {totalDayPax} visitantes em {totalDayVisits} registros · janela 06h–20h BRT
              </p>
            </div>
            {activePoint && activePoint.pax > 0 && (
              <div className="px-3 py-1.5 rounded-lg bg-jalapao-ground border border-jalapao-border text-xs tabular-nums self-start sm:self-auto">
                <span className="text-jalapao-textMuted">
                  {hoveredHour ? 'Faixa ' : 'Pico '}
                  {activePoint.hour}:{' '}
                </span>
                <strong className="text-jalapao-primaryDeep">
                  {pessoasLabel(activePoint.pax)}
                </strong>
                <span className="text-jalapao-textMuted">
                  {' '}({activePoint.visits} {activePoint.visits === 1 ? 'registro' : 'registros'})
                </span>
              </div>
            )}
          </div>

          {totalDayPax === 0 ? (
            <div className="h-52 flex items-center justify-center rounded-lg bg-jalapao-ground border border-dashed border-jalapao-border text-sm text-jalapao-textMuted px-4 text-center">
              Nenhuma entrada registrada nesta data para o filtro selecionado.
            </div>
          ) : (
            <div className="pt-4">
              <div
                className="grid gap-1 sm:gap-2 items-end h-48 border-b border-jalapao-border pb-2"
                style={{ gridTemplateColumns: `repeat(${chartData.length}, minmax(0, 1fr))` }}
                role="img"
                aria-label={`Fluxo horário: total de ${totalDayPax} visitantes com pico às ${peakPoint?.hour ?? '—'} (${peakPoint?.pax ?? 0} visitantes)`}
              >
                {chartData.map((point) => {
                  const pctHeight = point.pax > 0 ? Math.max(6, Math.round((point.pax / maxHourPax) * 100)) : 0;
                  const isPeak = peakPoint && point.hour === peakPoint.hour && point.pax > 0;
                  const isFocused = hoveredHour === point.hour;
                  return (
                    <button
                      key={point.hour}
                      type="button"
                      onMouseEnter={() => setHoveredHour(point.hour)}
                      onMouseLeave={() => setHoveredHour(null)}
                      onFocus={() => setHoveredHour(point.hour)}
                      onBlur={() => setHoveredHour(null)}
                      aria-label={`${point.hour}: ${point.pax} visitantes em ${point.visits} registros`}
                      className="h-full flex flex-col items-center justify-end gap-1 group focus-visible:outline-offset-0"
                    >
                      <span
                        className={`text-[11px] tabular-nums font-semibold transition-opacity ${
                          isFocused || isPeak
                            ? 'text-jalapao-text opacity-100'
                            : 'text-jalapao-textMuted opacity-0 sm:group-hover:opacity-100'
                        }`}
                      >
                        {point.pax > 0 ? point.pax : ''}
                      </span>
                      <span
                        className={`w-full max-w-[32px] rounded-t transition-colors ${
                          point.pax === 0
                            ? 'h-0.5 bg-jalapao-border'
                            : isPeak
                              ? 'bg-jalapao-primaryDeep'
                              : isFocused
                                ? 'bg-jalapao-secondaryDeep'
                                : 'bg-jalapao-primary group-hover:bg-jalapao-primaryDeep'
                        }`}
                        style={point.pax > 0 ? { height: `${pctHeight}%` } : undefined}
                      />
                    </button>
                  );
                })}
              </div>
              <div
                className="grid gap-1 sm:gap-2 pt-2 text-[11px] text-jalapao-textMuted tabular-nums text-center"
                style={{ gridTemplateColumns: `repeat(${chartData.length}, minmax(0, 1fr))` }}
                aria-hidden="true"
              >
                {chartData.map((point, idx) => (
                  <span key={point.hour} className="block">
                    <span className={idx % 2 === 1 ? 'hidden sm:inline' : ''}>
                      {point.hour.slice(0, 2)}h
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </article>

        {/* Origem dos visitantes — barras horizontais nativas com % */}
        <article className="panel p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-display font-bold text-base text-jalapao-text">
              Origem dos visitantes
            </h3>
            <p className="text-xs text-jalapao-textMuted mt-0.5">
              Cidades declaradas nos registros de hoje ({pessoasLabel(totalOriginPax)} com origem informada).
            </p>
          </div>

          {originCityData.length === 0 ? (
            <div className="flex-1 min-h-[180px] flex items-center justify-center rounded-lg bg-jalapao-ground border border-dashed border-jalapao-border text-sm text-jalapao-textMuted px-4 text-center">
              Sem cidade de origem informada hoje.
            </div>
          ) : (
            <ul className="space-y-3 flex-1">
              {originCityData.slice(0, 7).map((item) => {
                const widthPct = Math.max(6, Math.round((item.pax / maxOriginPax) * 100));
                const sharePct = totalOriginPax > 0 ? Math.round((item.pax / totalOriginPax) * 100) : 0;
                return (
                  <li key={item.city} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-sm tabular-nums">
                      <span className="font-medium text-jalapao-text truncate">{item.city}</span>
                      <span className="shrink-0 text-xs font-semibold text-jalapao-textMuted">
                        <strong className="text-jalapao-text">{pessoasLabel(item.pax)}</strong> · {sharePct}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-jalapao-terra overflow-hidden">
                      <div
                        className="h-full rounded-full bg-jalapao-secondaryDeep"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </div>

      {/* Heatmap semanal 7 dias × hora */}
      <article className="panel p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base text-jalapao-text">
              Matriz semanal de concentração (7 dias × hora BRT)
            </h3>
            <p className="text-xs text-jalapao-textMuted mt-0.5">
              Amostras acumuladas nos últimos 7 dias com os filtros aplicados · &ldquo;·&rdquo; indica ausência de registro (lacuna se sem tablet ativo, não implica zero).
            </p>
          </div>
          {heatmap.maxPax > 0 && (
            <div className="flex items-center gap-2 text-xs text-jalapao-textMuted tabular-nums">
              <span>Menor</span>
              {[0.15, 0.4, 0.65, 0.85, 1.0].map((ratio) => (
                <span
                  key={ratio}
                  className="w-4 h-4 rounded-sm border border-jalapao-border/60"
                  style={{
                    backgroundColor:
                      ratio >= 0.8
                        ? `rgba(183, 28, 28, ${0.22 + ratio * 0.72})`
                        : `rgba(156, 74, 30, ${0.14 + ratio * 0.72})`,
                  }}
                  title={pessoasPorHoraLabel(Math.round(ratio * heatmap.maxPax))}
                />
              ))}
              <span>Pico ({pessoasPorHoraLabel(heatmap.maxPax)})</span>
            </div>
          )}
        </div>

        {heatmap.maxPax === 0 ? (
          <p className="text-sm text-jalapao-textMuted text-center py-8 rounded-lg bg-jalapao-ground border border-dashed border-jalapao-border">
            Sem registros nos últimos 7 dias para o filtro selecionado.
          </p>
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs text-jalapao-textMuted sm:hidden">
              Deslize a tabela lateralmente para consultar todas as faixas (06h–20h).
            </p>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-xs border-separate border-spacing-1 tabular-nums min-w-[600px]">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-jalapao-surface text-left font-semibold text-jalapao-textMuted py-1 pr-2 w-24">
                      Dia
                    </th>
                    {heatmap.hours.map((h) => (
                      <th
                        key={h}
                        className="text-center font-medium text-jalapao-textMuted py-1 min-w-[34px]"
                      >
                        {h.slice(0, 2)}h
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmap.days.map((day) => (
                    <tr key={day}>
                      <td className="sticky left-0 z-10 bg-jalapao-surface font-semibold text-jalapao-text pr-2 whitespace-nowrap">
                        {day}
                      </td>
                    {heatmap.hours.map((hour) => {
                      const val = heatmap.data[day]?.[hour] ?? 0;
                      const ratio = heatmap.maxPax > 0 ? val / heatmap.maxPax : 0;
                      const highContrast = ratio >= 0.55;
                      const bg =
                        val === 0
                          ? '#F5EFEA'
                          : ratio >= 0.8
                            ? `rgba(183, 28, 28, ${0.22 + ratio * 0.72})`
                            : `rgba(156, 74, 30, ${0.14 + ratio * 0.72})`;

                      return (
                        <td
                          key={hour}
                          title={
                            val > 0
                              ? `${day} às ${hour}: ${val} visitantes`
                              : `${day} às ${hour}: sem registro nesta faixa (lacuna se o posto estava sem tablet ativo)`
                          }
                          className="text-center rounded py-1.5 font-semibold"
                          style={{
                            backgroundColor: bg,
                            color: val === 0 ? '#9E8B82' : highContrast ? '#FFFFFF' : '#2C1B17',
                          }}
                        >
                          {val > 0 ? val : '·'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </article>
    </section>
  );
}
