import pb from './pb';
import type {
  CapacityLevel,
  ManualAdjustmentEvent,
  NormativeCapacity,
  Place,
  PlaceVisit,
  PlaceWithStats,
  Reservation,
} from './types';
import { toPublicGroupCode } from './ephemeral-code';
import {
  fetchNormativeCapacities,
  resolveEffectiveCapacity,
  capacityStatusLabel,
} from './normative-capacity';
import { todayBRT, dateBRTRange, hourBRT, dateBRTStr, lastNDaysBRT } from './tz';

export { fetchNormativeCapacities, resolveEffectiveCapacity, capacityStatusLabel, toPublicGroupCode };

// ── Legacy visits (fervedouro/cachoeira — coleção 'visits') ──────────────────

export interface LegacyVisit {
  id: string;
  group_id: string;
  atrativo: string;
  tablet_id: string;
  pax_qty: number;
  status: 'fila' | 'agua' | 'concluido';
  arrival_time: string;
  entry_time: string | null;
  exit_time: string | null;
  capacity_limit: number;
  group_name?: string | null;
}

export async function fetchTodayLegacyVisits(dateFilter?: string): Promise<LegacyVisit[]> {
  try {
    const [start, end] = dateBRTRange(dateFilter ?? todayBRT());
    return await pb.collection('visits').getFullList<LegacyVisit>({
      filter: `arrival_time >= "${start}" && arrival_time <= "${end}"`,
      sort: '-arrival_time',
    });
  } catch {
    return [];
  }
}

export async function fetchWeeklyLegacyVisits(): Promise<LegacyVisit[]> {
  try {
    return await pb.collection('visits').getFullList<LegacyVisit>({
      filter: weekRangeFilter('arrival_time'),
      sort: 'arrival_time',
    });
  } catch {
    return [];
  }
}

/**
 * Converte LegacyVisit[] em PlaceVisit[] resolvendo place_id pelo nome.
 * Só inclui registros onde atrativo bate (case-insensitive) com um place ativo.
 */
export function convertLegacyVisits(
  legacyVisits: LegacyVisit[],
  places: Place[],
): PlaceVisit[] {
  const nameToId = new Map(places.map((p) => [p.name.toLowerCase().trim(), p.id]));
  return legacyVisits
    .map((v): PlaceVisit | null => {
      const placeId = nameToId.get(v.atrativo.toLowerCase().trim());
      if (!placeId) return null;
      return {
        id: `legacy_${v.id}`,
        place_id: placeId,
        pax_qty: v.pax_qty,
        arrival_time: v.arrival_time,
        exit_time: v.exit_time,
        status: v.status === 'agua' ? 'visiting' : v.status === 'fila' ? 'queued' : 'exited',
        tablet_id: v.tablet_id,
        notes: null,
        group_name: toPublicGroupCode(v.group_name, v.group_id || v.id),
        origin_city: null,
      };
    })
    .filter((v): v is PlaceVisit => v !== null);
}

// Desabilita auto-cancellation para evitar que queries paralelas ao mesmo
// collection se cancelem mutuamente no Promise.all do PlacesTab.
pb.autoCancellation(false);

/** PocketBase retorna datas com espaço em vez de T — normaliza para ISO 8601 */
export function parsePbDate(s: string | null | undefined): Date {
  if (!s) return new Date(NaN);
  return new Date(s.replace(' ', 'T'));
}

export function getCapacityLevel(ratio: number): CapacityLevel {
  if (ratio >= 1.0) return 'critical';
  if (ratio >= 0.7) return 'warn';
  return 'ok';
}

export interface OperationalDirective {
  level: CapacityLevel;
  badge: string;
  action: string;
  ruleLabel: string;
}

/**
 * Regra explícita de orientação operacional (Neubig 2024; Putjorn 2025 SAFER).
 * Opera 100% sobre limites físicos e contagem manual, sem depender de ML.
 */
export function getOperationalDirective(
  place: PlaceWithStats,
  alternativePlace?: PlaceWithStats | null,
): OperationalDirective {
  if (place.occupancyRatio >= 1.0) {
    const altHint = alternativePlace
      ? `Redirecionar para ${alternativePlace.name} (${Math.round(alternativePlace.occupancyRatio * 100)}%)`
      : 'Reter novas entradas até liberar vagas';
    return {
      level: 'critical',
      badge: 'Limite atingido',
      action: altHint,
      ruleLabel: 'Regra: lotacao >= 100% da capacidade',
    };
  }
  if (place.occupancyRatio >= 0.7) {
    return {
      level: 'warn',
      badge: 'Capacidade alta',
      action: place.type === 'fervedouro'
        ? 'Organizar próximo ciclo e monitorar tempo na água'
        : 'Controlar entrada de novos grupos',
      ruleLabel: 'Regra: ocupacao entre 70% e 99%',
    };
  }
  return {
    level: 'ok',
    badge: 'Fluxo livre',
    action: 'Entrada liberada dentro da capacidade física',
    ruleLabel: 'Regra: ocupacao abaixo de 70%',
  };
}

export async function fetchActivePlaces(): Promise<Place[]> {
  try {
    const records = await pb.collection('places').getFullList<Place>({
      filter: 'status = "active"',
      sort: 'name',
    });
    return records;
  } catch {
    return [];
  }
}

/**
 * Busca TODOS os place_visits do dia (ou de uma data específica).
 * Os visitantes ativos são derivados filtrando status="visiting" no resultado —
 * assim evitamos duas queries concorrentes ao mesmo collection.
 */
export async function fetchAllPlaceVisits(todayOnly = true, dateFilter?: string): Promise<PlaceVisit[]> {
  try {
    const options: Record<string, string> = { sort: '-arrival_time' };
    if (dateFilter) {
      const [start, end] = dateBRTRange(dateFilter);
      options.filter = `arrival_time >= "${start}" && arrival_time <= "${end}"`;
    } else if (todayOnly) {
      const [start, end] = dateBRTRange(todayBRT());
      options.filter = `arrival_time >= "${start}" && arrival_time <= "${end}"`;
    }
    const records = await pb.collection('place_visits').getFullList<PlaceVisit>(options);
    return records;
  } catch {
    return [];
  }
}

/**
 * Retorna somente os place_visits com status=visiting a partir dos dados
 * já buscados — não faz uma nova query ao PocketBase.
 */
export function filterActiveVisits(allVisits: PlaceVisit[]): PlaceVisit[] {
  return allVisits.filter((v) => v.status === 'visiting');
}

/** Eventos imutáveis de ajuste manual (AUD-3) filtrados pelo dia em BRT. */
export async function fetchManualAdjustmentEvents(
  dateFilter?: string,
): Promise<ManualAdjustmentEvent[]> {
  try {
    const [start, end] = dateBRTRange(dateFilter ?? todayBRT());
    return await pb
      .collection('manual_adjustment_events')
      .getFullList<ManualAdjustmentEvent>({
        filter: `occurred_at >= "${start}" && occurred_at <= "${end}"`,
        sort: '-occurred_at',
      });
  } catch {
    // Compatibilidade: servidores ainda sem a migration AUD-3 retornam lista vazia.
    return [];
  }
}

// ── Reservations (pousadas / restaurantes) ───────────────────────────────────

/** Reservas com check-in feito e grupo ainda no local (status = no_local). */
export async function fetchActiveReservations(): Promise<Reservation[]> {
  try {
    const records = await pb.collection('reservations').getFullList<Reservation>({
      filter: 'status = "no_local"',
      sort: '-arrival_time',
    });
    return records;
  } catch {
    return [];
  }
}

/** Todas as reservas do dia (por scheduled_time ou arrival_time). */
export async function fetchTodayReservations(dateFilter?: string): Promise<Reservation[]> {
  try {
    const [start, end] = dateBRTRange(dateFilter ?? todayBRT());
    const filter =
      `(scheduled_time >= "${start}" && scheduled_time <= "${end}")` +
      ` || (arrival_time >= "${start}" && arrival_time <= "${end}")`;
    const records = await pb.collection('reservations').getFullList<Reservation>({
      filter,
      sort: '-scheduled_time',
    });
    return records;
  } catch {
    return [];
  }
}

// ── Enrichment ───────────────────────────────────────────────────────────────

export function enrichPlacesWithStats(
  places: Place[],
  allTodayVisits: PlaceVisit[],
  activeVisits: PlaceVisit[],
  activeReservations: Reservation[] = [],
  todayReservations: Reservation[] = [],
  normativeCapacities: NormativeCapacity[] = [],
): PlaceWithStats[] {
  return places.map((place) => {
    const effective = resolveEffectiveCapacity(place, normativeCapacities);
    const effectiveCapacity = effective.instantaneousLimit;

    const activeForPlace = activeVisits.filter((v) => v.place_id === place.id);
    const reservationsForPlace = activeReservations.filter((r) => r.place_id === place.id);

    const currentOccupancy =
      activeForPlace.reduce((s, v) => s + v.pax_qty, 0) +
      reservationsForPlace.reduce((s, r) => s + r.pax_qty, 0);

    const todayForPlace = allTodayVisits.filter((v) => v.place_id === place.id);
    const todayResForPlace = todayReservations.filter(
      (r) => r.place_id === place.id && r.status !== 'cancelada',
    );
    const todayPax =
      todayForPlace.reduce((s, v) => s + v.pax_qty, 0) +
      todayResForPlace.reduce((s, r) => s + r.pax_qty, 0);

    const completed = todayForPlace.filter((v) => v.exit_time);
    const completedRes = todayResForPlace.filter((r) => r.arrival_time && r.exit_time);
    const durations: number[] = [
      ...completed.map(
        (v) => (parsePbDate(v.exit_time!).getTime() - parsePbDate(v.arrival_time).getTime()) / 60000,
      ),
      ...completedRes.map(
        (r) => (parsePbDate(r.exit_time!).getTime() - parsePbDate(r.arrival_time!).getTime()) / 60000,
      ),
    ].filter((d) => Number.isFinite(d) && d >= 0);

    const avgDurationMinutes =
      durations.length > 0
        ? durations.reduce((s, d) => s + d, 0) / durations.length
        : null;

    const occupancyRatio = effectiveCapacity > 0 ? currentOccupancy / effectiveCapacity : 0;
    const dailyTurnover = effectiveCapacity > 0 ? todayPax / effectiveCapacity : 0;
    const dailyQuotaRatio =
      effective.dailyQuota && effective.dailyQuota > 0 ? todayPax / effective.dailyQuota : null;

    return {
      ...place,
      capacity_total: effectiveCapacity,
      currentOccupancy,
      occupancyRatio,
      todayPax,
      todayVisitsCount: todayForPlace.length + todayResForPlace.length,
      avgDurationMinutes,
      dailyTurnover,
      capacityLevel: getCapacityLevel(occupancyRatio),
      capacityDaily: effective.dailyQuota,
      dailyQuotaRatio,
      capacityShifts: effective.shifts,
      capacitySourceNorm: effective.sourceNorm,
      capacityStatus: effective.capacityStatus,
      capacityVersion: effective.version,
      maxPaxPerGuide: effective.maxPaxPerGuide,
    };
  });
}

export interface HourlyFlowPoint {
  hour: string;
  pax: number;
  visits: number;
}

export function buildHourlyFlowData(
  visits: PlaceVisit[],
  filterPlaceId?: string,
  filterType?: string,
  places?: Place[],
  reservations?: Reservation[],
): HourlyFlowPoint[] {
  const hourMap: Record<string, { pax: number; visits: number }> = {};
  for (let h = 6; h <= 20; h++) {
    hourMap[`${String(h).padStart(2, '0')}:00`] = { pax: 0, visits: 0 };
  }

  function matchesFilter(placeId: string): boolean {
    if (filterPlaceId && placeId !== filterPlaceId) return false;
    if (filterType && places) {
      const place = places.find((p) => p.id === placeId);
      if (!place || place.type !== filterType) return false;
    }
    return true;
  }

  function addToHour(timeStr: string | null | undefined, paxQty: number) {
    if (!timeStr) return;
    const hour = hourBRT(parsePbDate(timeStr)); // hora local BRT, não UTC
    if (hour >= 6 && hour <= 20) {
      const key = `${String(hour).padStart(2, '0')}:00`;
      hourMap[key].pax += paxQty;
      hourMap[key].visits += 1;
    }
  }

  for (const v of visits) {
    if (matchesFilter(v.place_id)) addToHour(v.arrival_time, v.pax_qty);
  }

  for (const r of reservations ?? []) {
    if (matchesFilter(r.place_id)) addToHour(r.arrival_time ?? r.scheduled_time, r.pax_qty);
  }

  return Object.entries(hourMap).map(([hour, { pax, visits }]) => ({ hour, pax, visits }));
}

// ── Heatmap Semanal (item 3.3) ────────────────────────────────────────────────

function weekRangeFilter(field: string): string {
  const days = lastNDaysBRT(7);
  const [start] = dateBRTRange(days[0].key);
  const [, end] = dateBRTRange(days[days.length - 1].key);
  return `${field} >= "${start}" && ${field} <= "${end}"`;
}

export async function fetchWeeklyPlaceVisits(): Promise<PlaceVisit[]> {
  try {
    const records = await pb.collection('place_visits').getFullList<PlaceVisit>({
      filter: weekRangeFilter('arrival_time'),
      sort: 'arrival_time',
    });
    return records;
  } catch {
    return [];
  }
}

export async function fetchWeeklyReservations(): Promise<Reservation[]> {
  try {
    const rangeScheduled = weekRangeFilter('scheduled_time');
    const rangeArrival = weekRangeFilter('arrival_time');
    const records = await pb.collection('reservations').getFullList<Reservation>({
      filter: `(${rangeScheduled}) || (${rangeArrival})`,
      sort: 'scheduled_time',
    });
    return records;
  } catch {
    return [];
  }
}

export interface HeatmapData {
  days: string[];
  hours: string[];
  data: Record<string, Record<string, number>>;
  maxPax: number;
}

export function buildWeeklyHeatmap(
  visits: PlaceVisit[],
  filterPlaceId?: string,
  filterType?: string,
  places?: Place[],
  reservations?: Reservation[],
): HeatmapData {
  const brtDays = lastNDaysBRT(7);
  const dayKeys = brtDays.map((d) => d.key);
  const dayLabels = brtDays.map((d) => d.label);

  const hours: string[] = [];
  for (let h = 6; h <= 20; h++) {
    hours.push(`${String(h).padStart(2, '0')}:00`);
  }

  const data: Record<string, Record<string, number>> = {};
  for (const label of dayLabels) {
    data[label] = {};
    for (const h of hours) data[label][h] = 0;
  }

  function matchesFilter(placeId: string): boolean {
    if (filterPlaceId && placeId !== filterPlaceId) return false;
    if (filterType && places) {
      const place = places.find((p) => p.id === placeId);
      if (!place || place.type !== filterType) return false;
    }
    return true;
  }

  let maxPax = 0;

  function addEntry(placeId: string, timeStr: string | null | undefined, paxQty: number) {
    if (!timeStr || !matchesFilter(placeId)) return;
    const d = parsePbDate(timeStr);
    if (isNaN(d.getTime())) return;
    const dayStr = dateBRTStr(d);
    const idx = dayKeys.indexOf(dayStr);
    if (idx === -1) return;
    const hour = hourBRT(d);
    if (hour < 6 || hour > 20) return;
    const hourKey = `${String(hour).padStart(2, '0')}:00`;
    data[dayLabels[idx]][hourKey] += paxQty;
    if (data[dayLabels[idx]][hourKey] > maxPax) maxPax = data[dayLabels[idx]][hourKey];
  }

  for (const v of visits) addEntry(v.place_id, v.arrival_time, v.pax_qty);
  for (const r of reservations ?? []) addEntry(r.place_id, r.arrival_time ?? r.scheduled_time, r.pax_qty);

  return { days: dayLabels, hours, data, maxPax };
}

// ── Origin City Chart ─────────────────────────────────────────────────────────

export interface OriginCityEntry {
  city: string;
  pax: number;
}

export function buildOriginCityData(
  visits: PlaceVisit[],
  reservations: Reservation[] = [],
  legacyVisits: PlaceVisit[] = [],
  topN = 10,
): OriginCityEntry[] {
  const cityMap: Record<string, number> = {};

  function addCity(city: string | null | undefined, pax: number) {
    if (!city || city.trim() === '') return;
    const key = city.trim();
    cityMap[key] = (cityMap[key] ?? 0) + pax;
  }

  for (const v of [...visits, ...legacyVisits]) addCity(v.origin_city, v.pax_qty);
  for (const r of reservations) addCity(r.origin_city, r.pax_qty);

  return Object.entries(cityMap)
    .map(([city, pax]) => ({ city, pax }))
    .sort((a, b) => b.pax - a.pax)
    .slice(0, topN);
}
