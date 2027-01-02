'use client';

import { buildSituationMap } from '@/lib/public-attractions';
import { isolateSynthetic } from '@/lib/synthetic';
import { attractionTotals, isAttraction } from '@/lib/territory-totals';
import { summarizePressure } from '@/lib/tv-insights';
import { resolveFervedouroCycle } from '@/lib/tv-metrics';
import { summarizeDayCoverage } from '@/lib/research-export';
import pb from '@/lib/pb';
import type { DeviceStatusRecord } from '@/lib/device-status';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { MethodologyFooter } from './MethodologyFooter';
import { PlaceDrawer } from './PlaceDrawer';
import { MapPin, RefreshCw } from 'lucide-react';
import {
  fetchActivePlaces,
  fetchNormativeCapacities,
  fetchAllPlaceVisits,
  mergeDayVisits,
  fetchActiveReservations,
  fetchTodayReservations,
  fetchManualAdjustmentEvents,
  enrichPlacesWithStats,
  buildHourlyFlowData,
  fetchWeeklyPlaceVisits,
  fetchEstimatedExitVisitIds,
  fetchWeeklyReservations,
  buildWeeklyHeatmap,
  fetchTodayLegacyVisits,
  fetchWeeklyLegacyVisits,
  convertLegacyVisits,
  dropMirroredPlaceVisits,
  buildOriginCityData,
  parsePbDate,
  toPublicGroupCode,
} from '@/lib/places-service';
import type { LegacyVisit } from '@/lib/places-service';
import type {
  ManualAdjustmentEvent,
  Place,
  PlaceVisit,
  Reservation,
  PlaceWithStats,
} from '@/lib/types';
import { todayBRT } from '@/lib/tz';
import { TerritoryOverview } from './TerritoryOverview';
import { OccupancyGrid, type ExceptionKey, type GridDensity } from './OccupancyGrid';
import { FervedouroPipeline } from './FervedouroPipeline';
import { FlowAnalytics } from './FlowAnalytics';
import { VisitsLedger } from './VisitsLedger';
import { TabletsSection } from './TabletsSection';
import type { ActiveRow } from './VisitsLedger';

interface PlacesTabProps {
  onRefreshingChange?: (refreshing: boolean) => void;
}

const GESTOR_TABS = [
  { key: 'cockpit', label: 'Cockpit' },
  { key: 'capacidade', label: 'Capacidade' },
  { key: 'fluxo', label: 'Fluxo & Heatmap' },
  { key: 'registros', label: 'Registros & Auditoria' },
  { key: 'governanca', label: 'Governança' },
  { key: 'tablets', label: 'Tablets' },
] as const;

type GestorTab = (typeof GESTOR_TABS)[number]['key'];

function tabFromHash(hash: string): GestorTab {
  const key = hash.replace(/^#aba-/, '');
  return GESTOR_TABS.some((t) => t.key === key) ? (key as GestorTab) : 'cockpit';
}

function GestorTabNav({ active }: { active: GestorTab }) {
  return (
    <nav aria-label="Abas do painel" className="flex gap-1 overflow-x-auto border-b border-jalapao-border">
      {GESTOR_TABS.map((t) => (
        <a
          key={t.key}
          href={`#aba-${t.key}`}
          aria-current={active === t.key ? 'page' : undefined}
          className={`px-3 min-h-[44px] inline-flex items-center whitespace-nowrap text-sm font-medium border-b-2 -mb-px ${
            active === t.key
              ? 'border-jalapao-primaryDeep text-jalapao-text'
              : 'border-transparent text-jalapao-textMuted hover:text-jalapao-text'
          }`}
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}

function reservationToRow(r: Reservation, place: PlaceWithStats): ActiveRow {
  return {
    id: r.id,
    place,
    paxQty: r.pax_qty,
    arrivalTime: parsePbDate(r.arrival_time ?? r.scheduled_time),
    label: toPublicGroupCode(r.guest_name, r.id),
    isReservation: true,
  };
}

function visitToRow(v: PlaceVisit, place: PlaceWithStats): ActiveRow {
  return {
    id: v.id,
    place,
    paxQty: v.pax_qty,
    arrivalTime: parsePbDate(v.arrival_time),
    label: toPublicGroupCode(v.group_name, v.id),
    isReservation: false,
  };
}

export function PlacesTab({ onRefreshingChange }: PlacesTabProps) {
  const [places, setPlaces] = useState<PlaceWithStats[]>([]);
  const [activeVisits, setActiveVisits] = useState<PlaceVisit[]>([]);
  const [activeReservations, setActiveReservations] = useState<Reservation[]>([]);
  const [todayVisits, setTodayVisits] = useState<PlaceVisit[]>([]);
  const [todayReservations, setTodayReservations] = useState<Reservation[]>([]);
  const [todayAdjustments, setTodayAdjustments] = useState<ManualAdjustmentEvent[]>([]);
  const [rawPlaces, setRawPlaces] = useState<Place[]>([]);
  const [filterType, setFilterType] = useState<string>('all');
  const [filterPlace, setFilterPlace] = useState<string>('all');
  const [historyDate, setHistoryDate] = useState<string>(todayBRT());
  const [otherDateVisits, setOtherDateVisits] = useState<PlaceVisit[]>([]);
  const [otherDateReservations, setOtherDateReservations] = useState<Reservation[]>([]);
  const [otherDateAdjustments, setOtherDateAdjustments] = useState<ManualAdjustmentEvent[]>([]);
  const [otherDateEstimatedIds, setOtherDateEstimatedIds] = useState<Set<string>>(() => new Set());
  const [weeklyVisits, setWeeklyVisits] = useState<PlaceVisit[]>([]);
  const [weeklyReservations, setWeeklyReservations] = useState<Reservation[]>([]);
  const [legacyToday, setLegacyToday] = useState<LegacyVisit[]>([]);
  const [legacyWeekly, setLegacyWeekly] = useState<LegacyVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date>(() => new Date());
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusRecord[]>([]);

  const today = todayBRT();

  const [tab, setTab] = useState<GestorTab>('cockpit');
  useEffect(() => {
    const sync = () => setTab(tabFromHash(window.location.hash));
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const [search, setSearch] = useState('');
  const [exceptions, setExceptions] = useState<ExceptionKey[]>([]);
  const [density, setDensity] = useState<GridDensity>('cards');
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      setTab('capacidade');
      window.history.replaceState(null, '', '#aba-capacidade');
      requestAnimationFrame(() => searchInputRef.current?.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fetchData = useCallback(async () => {
    onRefreshingChange?.(true);
    try {
      const [rawP, normativeCaps, todayPvRaw, activeRes, todayRes, legacy, adjustments, devStatus] = await Promise.all([
        fetchActivePlaces(),
        fetchNormativeCapacities(),
        fetchAllPlaceVisits(true),
        fetchActiveReservations(),
        fetchTodayReservations(),
        fetchTodayLegacyVisits(),
        fetchManualAdjustmentEvents(),
        pb.collection('device_status').getFullList<DeviceStatusRecord>({ sort: '-updated', batch: 200 }).catch(() => [] as DeviceStatusRecord[]),
      ]);
      const { today: mergedToday, active: mergedActive } = mergeDayVisits(todayPvRaw, legacy, rawP);

      setRawPlaces(rawP);
      setTodayVisits(mergedToday);
      setActiveVisits(mergedActive);
      setActiveReservations(activeRes);
      setTodayReservations(todayRes);
      setTodayAdjustments(adjustments);
      setLegacyToday(legacy);
      setDeviceStatus(devStatus);
      setPlaces(
        enrichPlacesWithStats(rawP, mergedToday, mergedActive, activeRes, todayRes, normativeCaps),
      );
      setLastUpdate(new Date());
      setSyncError(false);
    } catch {
      setSyncError(true);
    } finally {
      setLoading(false);
      onRefreshingChange?.(false);
    }
  }, [onRefreshingChange]);

  // Evita queries duplicadas quando o usuário está visualizando "hoje":
  // só busca histórico avulso quando uma data anterior é selecionada.
  const fetchPastDateHistory = useCallback(
    async (date: string) => {
      if (date === todayBRT()) return;
      const [visits, reservations, legacy, adjustments, estimatedIds] = await Promise.all([
        fetchAllPlaceVisits(false, date),
        fetchTodayReservations(date),
        fetchTodayLegacyVisits(date),
        fetchManualAdjustmentEvents(date),
        // O encerramento estimado é gravado em dia posterior ao da visita.
        fetchEstimatedExitVisitIds(date),
      ]);
      const legacyConverted = convertLegacyVisits(legacy, rawPlaces);
      setOtherDateVisits([...dropMirroredPlaceVisits(visits, legacy), ...legacyConverted]);
      setOtherDateReservations(reservations);
      setOtherDateAdjustments(adjustments);
      setOtherDateEstimatedIds(estimatedIds);
    },
    [rawPlaces],
  );

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  useEffect(() => {
    if (historyDate !== today) {
      fetchPastDateHistory(historyDate);
    }
  }, [historyDate, today, fetchPastDateHistory]);

  useEffect(() => {
    Promise.all([
      fetchWeeklyPlaceVisits(),
      fetchWeeklyReservations(),
      fetchWeeklyLegacyVisits(),
    ]).then(([visits, reservations, legacy]) => {
      setWeeklyVisits(visits);
      setWeeklyReservations(reservations);
      setLegacyWeekly(legacy);
    });
  }, []);

  // Indicador oficial: lotação dos ATRATIVOS (pousada/restaurante são
  // segmentos independentes e não entram no total — ver territory-totals.ts).
  // Cadastro de teste continua visível nas listas, mas não entra nas somas.
  const countedPlaces = useMemo(() => isolateSynthetic(places).places, [places]);
  const countedRawPlaces = useMemo(() => isolateSynthetic(rawPlaces).places, [rawPlaces]);
  const attractionsTotals = useMemo(() => attractionTotals(countedPlaces), [countedPlaces]);
  const totalCapacity = attractionsTotals.capacity;
  const visitorsNow = useMemo(
    () => attractionsTotals.now,
    [attractionsTotals],
  );
  const visitsToday = attractionsTotals.today;

  const avgCompletedStayMin = useMemo(
    () => summarizePressure(countedPlaces).avgStayMin,
    [countedPlaces],
  );

  const fervedouroData = useMemo(() => {
    const nowMs = Date.now();
    return rawPlaces
      .filter((p) => p.type === 'fervedouro' && p.status === 'active')
      .map((place) => {
        const visits = legacyToday.filter((v) =>
          v.place_id?.trim()
            ? v.place_id.trim() === place.id
            : v.atrativo.toLowerCase().trim() === place.name.toLowerCase().trim(),
        );
        const inQueue = visits
          .filter((v) => v.status === 'fila')
          .map((v) => ({
            id: v.id,
            pax: v.pax_qty,
            label: toPublicGroupCode(v.group_name, v.group_id || v.id) ?? 'G-000',
            waitMin: Math.max(0, Math.floor((nowMs - parsePbDate(v.arrival_time).getTime()) / 60000)),
          }))
          .sort((a, b) => b.waitMin - a.waitMin);
        const inWater = visits
          .filter((v) => v.status === 'agua')
          .map((v) => ({
            id: v.id,
            pax: v.pax_qty,
            label: toPublicGroupCode(v.group_name, v.group_id || v.id) ?? 'G-000',
            stayMin: Math.max(
              0,
              Math.floor((nowMs - parsePbDate(v.entry_time ?? v.arrival_time).getTime()) / 60000),
            ),
          }))
          .sort((a, b) => b.stayMin - a.stayMin);
        const waterPax = inWater.reduce((s, v) => s + v.pax, 0);
        const queuePax = inQueue.reduce((s, v) => s + v.pax, 0);
        const cycle = resolveFervedouroCycle(
          visits.filter((v) => v.status === 'concluido' && !!v.exit_time),
          place,
        );
        return {
          place,
          inQueue,
          inWater,
          waterPax,
          queuePax,
          cycleMinutes: cycle.cycleMinutes,
          overstayMinutes: cycle.overstayMinutes,
          cycleFromFallback: cycle.fromFallback,
        };
      })
      .filter((d) => d.inQueue.length > 0 || d.inWater.length > 0);
  }, [rawPlaces, legacyToday]);

  const countedFervedouros = useMemo(() => {
    const ids = new Set(countedRawPlaces.map((p) => p.id));
    return fervedouroData.filter((d) => ids.has(d.place.id));
  }, [fervedouroData, countedRawPlaces]);
  const fervedouroQueuePax = useMemo(
    () => countedFervedouros.reduce((s, d) => s + d.queuePax, 0),
    [countedFervedouros],
  );
  const fervedouroQueueGroups = useMemo(
    () => countedFervedouros.reduce((s, d) => s + d.inQueue.length, 0),
    [countedFervedouros],
  );
  const maxQueueWaitMin = useMemo(() => {
    const waits = countedFervedouros.flatMap((d) => d.inQueue.map((g) => g.waitMin));
    return waits.length > 0 ? Math.max(...waits) : 0;
  }, [countedFervedouros]);

  const historyVisits = historyDate === today ? todayVisits : otherDateVisits;
  const historyReservations = historyDate === today ? todayReservations : otherDateReservations;
  const historyAdjustments = historyDate === today ? todayAdjustments : otherDateAdjustments;

  const chartData = useMemo(
    () =>
      buildHourlyFlowData(
        historyVisits,
        filterPlace !== 'all' ? filterPlace : undefined,
        filterType !== 'all' ? filterType : undefined,
        rawPlaces,
        historyReservations,
      ),
    [historyVisits, historyReservations, filterPlace, filterType, rawPlaces],
  );

  const hourlyDelta = useMemo(() => {
    const todaySeries = buildHourlyFlowData(todayVisits, undefined, undefined, rawPlaces, todayReservations);
    const nonZero = todaySeries.filter((p) => p.pax > 0);
    if (nonZero.length < 2) return null;
    const latest = nonZero[nonZero.length - 1].pax;
    const prev = nonZero[nonZero.length - 2].pax;
    return latest - prev;
  }, [todayVisits, todayReservations, rawPlaces]);

  const heatmap = useMemo(() => {
    const mergedWeekly =
      rawPlaces.length > 0
        ? [...dropMirroredPlaceVisits(weeklyVisits, legacyWeekly), ...convertLegacyVisits(legacyWeekly, rawPlaces)]
        : weeklyVisits;
    return buildWeeklyHeatmap(
      mergedWeekly,
      filterPlace !== 'all' ? filterPlace : undefined,
      filterType !== 'all' ? filterType : undefined,
      rawPlaces,
      weeklyReservations,
    );
  }, [weeklyVisits, legacyWeekly, weeklyReservations, rawPlaces, filterPlace, filterType]);

  const originCityData = useMemo(() => {
    const mergedLegacyAsVisits =
      rawPlaces.length > 0 ? convertLegacyVisits(legacyToday, rawPlaces) : [];
    return buildOriginCityData(todayVisits, todayReservations, mergedLegacyAsVisits);
  }, [todayVisits, todayReservations, legacyToday, rawPlaces]);

  const activeRows = useMemo(() => {
    const rows: ActiveRow[] = [];
    for (const v of activeVisits) {
      const place = places.find((p) => p.id === v.place_id);
      if (place) rows.push(visitToRow(v, place));
    }
    for (const r of activeReservations) {
      const place = places.find((p) => p.id === r.place_id);
      if (place) rows.push(reservationToRow(r, place));
    }
    rows.sort((a, b) => a.arrivalTime.getTime() - b.arrivalTime.getTime());
    return rows;
  }, [activeVisits, activeReservations, places]);

  const visiblePlaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return places.filter((p) => {
      if (filterType !== 'all' && p.type !== filterType) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (exceptions.includes('movimento') && p.todayPax <= 0) return false;
      if (exceptions.includes('alerta') && p.capacityLevel !== 'critical' && p.capacityLevel !== 'warn') return false;
      if (exceptions.includes('sem_cota') && p.occupancyRatio !== null) return false;
      return true;
    });
  }, [places, filterType, search, exceptions]);

  const selectedPlace = places.find((p) => p.id === selectedPlaceId) ?? null;

  const placeNamesMap = useMemo(
    () => new Map(rawPlaces.map((p) => [p.id, p.name])),
    [rawPlaces],
  );

  const attractionCoverage = useMemo(() => {
    const attractions = countedRawPlaces.filter((p) => isAttraction(p.type));
    const summary = summarizeDayCoverage({
      places: attractions,
      visits: todayVisits,
      reservations: todayReservations,
      deviceStatus,
      dateBrt: today,
      now: lastUpdate,
    });
    return {
      coveredAttractions: summary.coveredPlaces,
      totalAttractions: summary.totalPlaces,
      activeTablets: summary.activeTablets,
      pendingTablets: summary.pendingTablets,
    };
  }, [countedRawPlaces, todayVisits, todayReservations, deviceStatus, today, lastUpdate]);

  const flowCoverageNote = useMemo(() => {
    const scopedPlaces = rawPlaces.filter((p) => {
      if (filterPlace !== 'all') return p.id === filterPlace;
      if (filterType !== 'all') return p.type === filterType;
      return true;
    });
    const summary = summarizeDayCoverage({
      places: scopedPlaces,
      visits: historyVisits,
      reservations: historyReservations,
      deviceStatus,
      dateBrt: historyDate,
      now: lastUpdate,
    });
    return {
      coveredPlaces: summary.coveredPlaces,
      totalPlaces: summary.totalPlaces,
      hasCoverageForFilter:
        filterPlace !== 'all'
          ? summary.coveredPlaceIds.has(filterPlace)
          : summary.coveredPlaces > 0,
      isPastDate: historyDate !== today,
    };
  }, [rawPlaces, filterPlace, filterType, historyVisits, historyReservations, deviceStatus, historyDate, today, lastUpdate]);

  if (loading) {
    return (
      <div className="space-y-8 min-h-[820px]" aria-busy="true" aria-label="Carregando dados territoriais">
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2 border-b border-jalapao-border">
            <div className="space-y-2">
              <div className="h-6 w-56 rounded bg-jalapao-terra" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-jalapao-text">
                Operação e capacidade do Território do Jalapão
              </h1>
              <p className="text-sm sm:text-base text-jalapao-textMuted flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-jalapao-primaryDeep" aria-hidden="true" />
                <span>Sincronizando atrativos e registros dos tablets de campo...</span>
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="panel p-5 h-36 bg-jalapao-surface/80" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="panel p-5 h-60 bg-jalapao-surface/80" />
          ))}
        </div>
      </div>
    );
  }

  if (places.length === 0) {
    return (
      <div className="panel p-12 flex flex-col items-center justify-center text-center gap-3">
        <span className="w-12 h-12 rounded-xl bg-jalapao-terra text-jalapao-primaryDeep flex items-center justify-center">
          <MapPin className="w-6 h-6" aria-hidden="true" />
        </span>
        <h1 className="font-display text-xl font-bold text-jalapao-text">
          Nenhum atrativo ativo cadastrado
        </h1>
        <p className="text-sm text-jalapao-textMuted max-w-md">
          Cadastre e aprove atrativos no aplicativo de campo para iniciar o monitoramento de ocupação neste painel.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <GestorTabNav active={tab} />
      <div id="gestor-cockpit" hidden={tab !== 'cockpit'} className="space-y-8">
      <TerritoryOverview
        places={places}
        visitorsNow={visitorsNow}
        totalCapacity={totalCapacity}
        visitsToday={visitsToday}
        fervedouroQueuePax={fervedouroQueuePax}
        fervedouroQueueGroups={fervedouroQueueGroups}
        maxQueueWaitMin={maxQueueWaitMin}
        avgCompletedStayMin={avgCompletedStayMin}
        hourlyDelta={hourlyDelta}
        lastUpdate={lastUpdate}
        syncError={syncError}
        situations={buildSituationMap(places, todayVisits, lastUpdate.getTime(), todayReservations)}
        onOpenCapacity={(ex) => {
          setExceptions(ex);
          setTab('capacidade');
          window.history.replaceState(null, '', '#aba-capacidade');
        }}
        onOpenPlace={setSelectedPlaceId}
        coverage={attractionCoverage}
      />

      <FervedouroPipeline items={fervedouroData} />
      </div>

      <div id="gestor-capacidade" hidden={tab !== 'capacidade'}>
        <OccupancyGrid
          places={places}
          visiblePlaces={visiblePlaces}
          filterType={filterType}
          onFilterTypeChange={setFilterType}
          search={search}
          onSearchChange={setSearch}
          searchInputRef={searchInputRef}
          exceptions={exceptions}
          onExceptionsChange={setExceptions}
          density={density}
          onDensityChange={setDensity}
          selectedPlaceId={selectedPlaceId}
          onSelectPlace={setSelectedPlaceId}
        />
      </div>

      <div id="gestor-fluxo" hidden={tab !== 'fluxo'}>
      <FlowAnalytics
        chartData={chartData}
        heatmap={heatmap}
        originCityData={originCityData}
        places={places}
        historyDate={historyDate}
        today={today}
        filterType={filterType}
        filterPlace={filterPlace}
        onFilterTypeChange={setFilterType}
        onFilterPlaceChange={setFilterPlace}
        coverageNote={flowCoverageNote}
      />

      </div>

      <div id="gestor-registros" hidden={tab !== 'registros'}>
      <VisitsLedger
        activeRows={activeRows}
        places={places}
        historyDate={historyDate}
        onHistoryDateChange={setHistoryDate}
        historyVisits={historyVisits}
        historyReservations={historyReservations}
        manualAdjustments={historyAdjustments}
        estimatedVisitIds={historyDate === today ? undefined : otherDateEstimatedIds}
      />
      </div>

      <div id="gestor-governanca" hidden={tab !== 'governanca'}>
        <MethodologyFooter />
      </div>

      <div id="gestor-tablets" hidden={tab !== 'tablets'}>
        <TabletsSection active={tab === 'tablets'} placeNames={placeNamesMap} />
      </div>
      {selectedPlace && (
        <PlaceDrawer place={selectedPlace} allPlaces={places} onClose={() => setSelectedPlaceId(null)} />
      )}
    </div>
  );
}
