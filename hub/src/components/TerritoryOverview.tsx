'use client';

import type { SituationLevel } from '@/lib/public-attractions';
import { markerPhotoIndex } from '@/lib/place-media';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Gauge,
  OctagonAlert,
  Users,
  WifiOff,
} from 'lucide-react';
import type { PlaceWithStats } from '@/lib/types';
import { getOperationalDirective } from '@/lib/places-service';
import type { ExceptionKey } from './OccupancyGrid';
import { useMemo } from 'react';
import { fmtTimeBRT } from '@/lib/tz';
import { VISITAS_HOJE_CAPACIDADE_LABEL, pessoasLabel } from '@/lib/glossario';
import { hospitalityNeedingCoordinates, projectHospitalityMarkers, projectMapMarkers } from '@/lib/map-projection';
import { describePlaceCounts } from '@/lib/place-counts';
import TerritoryMap from '@/components/mapa/TerritoryMap';

interface TerritoryOverviewProps {
  places: PlaceWithStats[];
  visitorsNow: number;
  totalCapacity: number;
  visitsToday: number;
  fervedouroQueuePax: number;
  fervedouroQueueGroups: number;
  maxQueueWaitMin: number;
  avgCompletedStayMin: number | null;
  hourlyDelta: number | null;
  lastUpdate: Date;
  syncError: boolean;
  /** Mesma situação da lista pública (buildSituationMap) para os marcadores. */
  situations?: Readonly<Record<string, { level: SituationLevel }>>;
  /** Abre a aba Capacidade com as exceções do KPI já marcadas. */
  onOpenCapacity?: (exceptions: ExceptionKey[]) => void;
  /** Abre o drawer de detalhes do local (clique no marcador do mapa). */
  onOpenPlace?: (placeId: string) => void;
  /** Cobertura dos postos de campo na data (lacuna != zero). */
  coverage?: {
    coveredAttractions: number;
    totalAttractions: number;
    activeTablets: number;
    pendingTablets: number;
  };
}

export function TerritoryOverview({
  places,
  visitorsNow,
  totalCapacity,
  visitsToday,
  fervedouroQueuePax,
  fervedouroQueueGroups,
  maxQueueWaitMin,
  avgCompletedStayMin,
  hourlyDelta,
  lastUpdate,
  syncError,
  situations,
  onOpenCapacity,
  onOpenPlace,
  coverage,
}: TerritoryOverviewProps) {
  const territoryRatio = totalCapacity > 0 ? visitorsNow / totalCapacity : 0;
  const territoryPct = Math.round(territoryRatio * 100);
  const dailyPressure = totalCapacity > 0 ? visitsToday / totalCapacity : 0;

  const overcrowded = places.filter((p) => p.capacityLevel === 'critical');
  const nearCapacity = places.filter((p) => p.capacityLevel === 'warn');

  const loadBarColor =
    territoryRatio >= 1.0
      ? 'bg-jalapao-danger'
      : territoryRatio >= 0.7
        ? 'bg-jalapao-warn'
        : 'bg-jalapao-ok';

  const loadTextColor =
    territoryRatio >= 1.0
      ? 'text-jalapao-danger'
      : territoryRatio >= 0.7
        ? 'text-jalapao-warn'
        : 'text-jalapao-ok';

  const territoryStateLabel =
    overcrowded.length > 0
      ? `${overcrowded.length} ${overcrowded.length === 1 ? 'local no limite' : 'locais no limite'}`
      : nearCapacity.length > 0
        ? `${nearCapacity.length} em capacidade alta`
        : 'Capacidade territorial estável';

  // MAP-01 §4.4 — marcadores derivados do mesmo snapshot; zero fetch extra.
  const mapMarkers = useMemo(
    () => projectMapMarkers(places, { now: lastUpdate, situations }),
    [places, lastUpdate, situations],
  );
  const markerPhotos = useMemo(() => markerPhotoIndex(places), [places]);
  const hospitalityMarkers = useMemo(() => projectHospitalityMarkers(places), [places]);
  const hospitalityToFix = useMemo(() => hospitalityNeedingCoordinates(places), [places]);

  return (
    <section aria-labelledby="titulo-territorio" className="space-y-5">
      {/* Cabeçalho contextual — fato operacional imediato */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2 border-b border-jalapao-border">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-jalapao-textMuted">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-jalapao-terra text-jalapao-text font-semibold">
              <span
                className={`w-2 h-2 rounded-full ${syncError ? 'bg-jalapao-warn' : 'bg-jalapao-ok'}`}
                aria-hidden="true"
              />
              {syncError ? 'Conexão degradada' : 'Coleta ativa · 30s'}
            </span>
            <span className="tabular-nums">
              Atualizado às {fmtTimeBRT(lastUpdate)} (BRT)
            </span>
            <span data-testid="contagem-locais">· {describePlaceCounts(places)}</span>
            {coverage && (
              <span
                className="tabular-nums"
                title="Atrativos sem registro e sem tablet ativo no dia são lacunas de medição, não zero visitantes."
              >
                · Cobertura hoje: {coverage.coveredAttractions} de {coverage.totalAttractions} atrativos com medição
                {coverage.activeTablets > 0
                  ? ` · ${coverage.activeTablets} ${coverage.activeTablets === 1 ? 'tablet ativo' : 'tablets ativos'}`
                  : ''}
                {coverage.pendingTablets > 0
                  ? ` (${coverage.pendingTablets} com pendência)`
                  : ''}
              </span>
            )}
          </div>
          <h1
            id="titulo-territorio"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-jalapao-text"
          >
            Operação e capacidade do Território do Jalapão
          </h1>
          <p className="text-sm sm:text-base text-jalapao-textMuted max-w-2xl">
            Lotação em tempo real, fila dos fervedouros e pressão ambiental diária consolidados dos tablets de campo.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start md:self-end shrink-0">
          <div
            className={`px-3.5 py-2 rounded-lg border text-sm font-semibold ${
              overcrowded.length > 0
                ? 'bg-jalapao-dangerBg border-jalapao-danger/30 text-jalapao-danger'
                : nearCapacity.length > 0
                  ? 'bg-jalapao-warnBg border-jalapao-warn/30 text-jalapao-warn'
                  : 'bg-jalapao-okBg border-jalapao-ok/30 text-jalapao-ok'
            }`}
          >
            {territoryStateLabel}
          </div>
        </div>
      </div>

      {/* Aviso honesto de condição degradada / offline (Tzitziou 2024 / Jusak 2023) */}
      {syncError && (
        <div
          role="status"
          className="flex items-start gap-3 p-4 rounded-xl bg-jalapao-warnBg border border-jalapao-warn/40 text-jalapao-warn"
        >
          <WifiOff className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-semibold">
              Sem resposta recente do servidor PocketBase.
            </p>
            <p className="text-jalapao-textMuted mt-0.5">
              Os valores abaixo refletem a última sincronização recebida. Tablets de campo continuam operando offline em Hive e enviam os registros quando o sinal voltar.
            </p>
          </div>
        </div>
      )}

      {/* 4 KPIs de governança e decisão (Bollenbach 2024 + Putjorn 2025 + Sarigiannidis 2024/2025) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Carga territorial vs capacidade (Bollenbach + Putjorn) */}
        <article
          role="button"
          tabIndex={0}
          onClick={() => onOpenCapacity?.([])}
          onKeyDown={(e) => { if (e.key === 'Enter') onOpenCapacity?.([]); }}
          className="panel p-5 flex flex-col justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-jalapao-textMuted">
              Ocupação agora
            </span>
            <Gauge className="w-4 h-4 text-jalapao-secondaryDeep" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="font-display text-3xl font-bold text-jalapao-text">
                {visitorsNow}
              </span>
              <span className="text-sm font-medium text-jalapao-textMuted">
                / {totalCapacity} vagas
              </span>
              <span className={`ml-auto text-sm font-bold ${loadTextColor}`}>
                {territoryPct}%
              </span>
            </div>
            <div
              className="w-full h-2 rounded-full bg-jalapao-terra mt-2.5 overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.min(100, territoryPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Ocupação territorial em ${territoryPct}%`}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${loadBarColor}`}
                style={{ width: `${Math.min(100, territoryPct)}%` }}
              />
            </div>
          </div>
          <p className="text-xs text-jalapao-textMuted">
            {hourlyDelta !== null
              ? hourlyDelta > 0
                ? `+${pessoasLabel(hourlyDelta)} na última hora fechada`
                : hourlyDelta < 0
                  ? `${pessoasLabel(hourlyDelta)} em relação à hora anterior`
                  : 'Ritmo estável frente à hora anterior'
              : 'Soma de visitantes ativos em todos os atrativos'}
          </p>
        </article>

        {/* KPI 2: Fila nos fervedouros (Bollenbach + Neubig) */}
        <article
          role="button"
          tabIndex={0}
          onClick={() => onOpenCapacity?.(['alerta'])}
          onKeyDown={(e) => { if (e.key === 'Enter') onOpenCapacity?.(['alerta']); }}
          className="panel p-5 flex flex-col justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-jalapao-textMuted">
              Fila nos fervedouros
            </span>
            <Users className="w-4 h-4 text-jalapao-primaryDeep" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-display text-3xl font-bold text-jalapao-text">
              {fervedouroQueuePax}
            </span>
            <span className="text-sm font-medium text-jalapao-textMuted">
              {fervedouroQueuePax === 1 ? 'pessoa aguardando' : 'pessoas aguardando'}
            </span>
          </div>
          <p className="text-xs text-jalapao-textMuted tabular-nums">
            {fervedouroQueueGroups > 0
              ? `${fervedouroQueueGroups} ${fervedouroQueueGroups === 1 ? 'grupo' : 'grupos'} · maior espera ${maxQueueWaitMin} min`
              : 'Sem grupos em espera no momento'}
          </p>
        </article>

        {/* KPI 3: visitas hoje ÷ capacidade (Sarigiannidis 2024/2025) */}
        <article
          role="button"
          tabIndex={0}
          onClick={() => onOpenCapacity?.(['movimento'])}
          onKeyDown={(e) => { if (e.key === 'Enter') onOpenCapacity?.(['movimento']); }}
          className="panel p-5 flex flex-col justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-jalapao-textMuted">
              {VISITAS_HOJE_CAPACIDADE_LABEL}
            </span>
            <Activity className="w-4 h-4 text-jalapao-primaryDeep" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-display text-3xl font-bold text-jalapao-text">
              {dailyPressure.toFixed(1).replace('.', ',')}x
            </span>
            <span className="text-sm font-medium text-jalapao-textMuted">
              capacidade
            </span>
          </div>
          <p className="text-xs text-jalapao-textMuted tabular-nums">
            {visitsToday} visitantes acumulados hoje frente a {totalCapacity} vagas físicas
          </p>
        </article>

        {/* KPI 4: Permanência média & alertas ativos (Putjorn + Sarigiannidis) */}
        <article
          role="button"
          tabIndex={0}
          onClick={() => onOpenCapacity?.(['alerta'])}
          onKeyDown={(e) => { if (e.key === 'Enter') onOpenCapacity?.(['alerta']); }}
          className="panel p-5 flex flex-col justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-jalapao-textMuted">
              Permanência e alertas
            </span>
            <Clock className="w-4 h-4 text-jalapao-secondaryDeep" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="font-display text-3xl font-bold text-jalapao-text">
              {avgCompletedStayMin !== null ? `${Math.round(avgCompletedStayMin)} min` : '—'}
            </span>
            <span className="text-sm font-medium text-jalapao-textMuted">
              média hoje
            </span>
          </div>
          <p className="text-xs text-jalapao-textMuted tabular-nums">
            {overcrowded.length} no limite · {nearCapacity.length} em atenção (70–99%)
          </p>
        </article>
      </div>

      {/* MAP-01 §4.4 — mapa territorial no painel interno do coordenador */}
      {mapMarkers.length > 0 && (
        <section aria-labelledby="titulo-mapa-territorio" className="space-y-3">
          <div className="space-y-1">
            <h2
              id="titulo-mapa-territorio"
              className="font-display text-lg sm:text-xl font-bold text-jalapao-text"
            >
              Mapa do território
            </h2>
            <p className="text-xs sm:text-sm text-jalapao-textMuted">
              Divisa do Parque Estadual do Jalapão e estradas reais (OpenStreetMap) ·
              marcadores públicos com faixa de fluxo ao vivo — verde tranquilo, vermelho no limite.
            </p>
          </div>
          <div className="panel overflow-hidden p-0">
            <TerritoryMap
              markers={mapMarkers}
              hospitality={hospitalityMarkers}
              markerPhotos={markerPhotos}
              layerControl
              height={440}
              variant="kiosk"
              tiles="voyager"
              onMarkerClick={(slug) => {
                const marker = mapMarkers.find((m) => m.slug === slug);
                if (marker) onOpenPlace?.(marker.placeId);
              }}
            />
          </div>
          {hospitalityToFix.length > 0 && (
            <details className="text-sm text-jalapao-textMuted">
              <summary className="cursor-pointer font-medium">
                {hospitalityToFix.length} pousadas/restaurantes fora do mapa: coordenada ausente ou
                aproximada (centro da cidade) — corrigir no cadastro
              </summary>
              <p className="mt-2">
                {hospitalityToFix.map((p) => p.name).join(' · ')}
              </p>
            </details>
          )}
        </section>
      )}

      {/* Faixa de ações prioritárias por regra (Putjorn SAFER + Neubig) — sem piscar */}
      {(overcrowded.length > 0 || nearCapacity.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {overcrowded.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-jalapao-danger/40 bg-jalapao-dangerBg p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-jalapao-danger font-bold text-sm">
                  <OctagonAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Limite físico atingido ({overcrowded.length})
                  </span>
                </div>
                <span className="text-xs font-medium text-jalapao-danger">
                  Regra: lotação ≥ 100% ou cota esgotada · trava ecológica ativa
                </span>
              </div>
              <ul className="space-y-2">
                {overcrowded.map((place) => {
                  const directive = getOperationalDirective(place, places);
                  return (
                    <li
                      key={place.id}
                      className="flex flex-col gap-1.5 rounded-lg bg-white/90 border border-jalapao-danger/20 px-3 py-2 text-sm"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-jalapao-text">{place.name}</span>
                          <span className="tabular-nums font-bold text-jalapao-danger">
                            {place.currentOccupancy}/{place.capacity_total} ({place.occupancyRatio === null ? 'sem capacidade' : `${Math.round(place.occupancyRatio * 100)}%`})
                          </span>
                          {place.capacityDaily !== null && place.dailyQuotaRatio !== null && (
                            <span className="tabular-nums text-xs font-semibold text-jalapao-textMuted">
                              · cota {place.todayPax}/{place.capacityDaily} ({Math.round(place.dailyQuotaRatio * 100)}%)
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-jalapao-danger">
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {directive.action}
                        </span>
                      </div>
                      {directive.guardSummary && !directive.redirect && (
                        <p className="text-[11px] text-jalapao-textMuted">
                          {directive.guardSummary}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {nearCapacity.length > 0 && (
            <div className="rounded-xl border border-jalapao-warn/40 bg-jalapao-warnBg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-jalapao-warn font-bold text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Capacidade em atenção ({nearCapacity.length})
                  </span>
                </div>
                <span className="text-xs font-medium text-jalapao-warn">
                  Regra: ocupação 70–99%
                </span>
              </div>
              <ul className="space-y-2">
                {nearCapacity.map((place) => {
                  const directive = getOperationalDirective(place);
                  return (
                    <li
                      key={place.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 rounded-lg bg-white/90 border border-jalapao-warn/20 px-3 py-2 text-sm"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-jalapao-text">{place.name}</span>
                        <span className="tabular-nums font-bold text-jalapao-warn">
                          {place.currentOccupancy}/{place.capacity_total} ({place.occupancyRatio === null ? 'sem capacidade' : `${Math.round(place.occupancyRatio * 100)}%`})
                        </span>
                      </div>
                      <span className="text-xs font-medium text-jalapao-textMuted">
                        {directive.action}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
