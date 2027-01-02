/**
 * Exportação de pesquisa e cobertura por posto e dia (ENT-4 · #206 / #215).
 *
 * Funções puras que consolidam `place_visits`, `reservations`, `visits` (legado)
 * e `device_status` mantendo:
 * - deduplicação do espelho de fervedouro (`dropMirroredPlaceVisits`);
 * - exclusão de grupos retirados da fila (`status = "removido"`);
 * - segregação CLPI/AUD-5 real (registros de locais restritos não entram);
 * - distinção explícita entre zero medido (posto ativo sem movimento) e lacuna
 *   de cobertura (sem registros e sem tablet ativo no dia).
 */

import type { Place, PlaceVisit, Reservation } from './types';
import type { LegacyVisit } from './places-service';
import {
  dropMirroredPlaceVisits,
  filterPublicSafePlaces,
  parsePbDate,
  toPublicGroupCode,
} from './places-service';
import {
  isLowCapacityAttraction,
  publicRecordId,
  publicTimeBucketBRT,
} from './ephemeral-code';
import {
  latestPerTablet,
  parsePbTime,
  tabletState,
  type DeviceStatusRecord,
} from './device-status';
import { isSyntheticPlace } from './synthetic';
import { dateBRTStr, fmtDateBRT, fmtTimeBRT, hourBRT } from './tz';

export type CoverageStatus =
  | 'com_registros'
  | 'parcial_pendencias'
  | 'posto_ativo_sem_movimento'
  | 'sem_cobertura';

export interface ResearchVisitRow {
  data: string;
  hora_entrada: string;
  local: string;
  tipo: string;
  colecao: string;
  grupo: string;
  origem: string;
  pax: number;
  hora_saida: string;
  duracao_min: string;
  status: string;
  public_id: string;
  saida_estimada: string;
  cobertura_dia: 'completa' | 'pendencias_no_tablet';
  /** Registro de local de teste: fica no backup, rotulado, e sai da análise. */
  sintetico: 'sim' | 'nao';
}

export interface DailyCoverageRow {
  data: string;
  local: string;
  tipo: string;
  cobertura: CoverageStatus;
  horas_com_registro: number;
  registros: number;
  visitantes: number | null;
  tablets_ativos: number;
  pendencias_tablet: number;
  sintetico: 'sim' | 'nao';
}

export interface DayCoverageSummary {
  totalPlaces: number;
  coveredPlaces: number;
  withRecordsPlaces: number;
  activeZeroPlaces: number;
  gapPlaces: number;
  activeTablets: number;
  pendingTablets: number;
  coveredPlaceIds: Set<string>;
}

interface PlaceLookup {
  publicPlaces: Place[];
  publicById: Map<string, Place>;
  restrictedIds: Set<string>;
  restrictedNames: Set<string>;
  publicByName: Map<string, Place>;
}

function buildPlaceLookup(rawPlaces: readonly Place[]): PlaceLookup {
  const publicPlaces = filterPublicSafePlaces(rawPlaces);
  const publicById = new Map(publicPlaces.map((p) => [p.id, p]));
  const restrictedIds = new Set<string>();
  const restrictedNames = new Set<string>();
  for (const p of rawPlaces) {
    if (!publicById.has(p.id)) {
      restrictedIds.add(p.id);
      restrictedNames.add(p.name.toLowerCase().trim());
    }
  }
  const publicByName = new Map(
    publicPlaces.map((p) => [p.name.toLowerCase().trim(), p]),
  );
  return {
    publicPlaces,
    publicById,
    restrictedIds,
    restrictedNames,
    publicByName,
  };
}

function resolveLegacyPlace(
  v: LegacyVisit,
  lookup: PlaceLookup,
): { place: Place | null; restricted: boolean } {
  const rawId = v.place_id?.trim();
  if (rawId) {
    if (lookup.restrictedIds.has(rawId)) return { place: null, restricted: true };
    const found = lookup.publicById.get(rawId);
    if (found) return { place: found, restricted: false };
  }
  const norm = v.atrativo.toLowerCase().trim();
  if (lookup.restrictedNames.has(norm)) return { place: null, restricted: true };
  return { place: lookup.publicByName.get(norm) ?? null, restricted: false };
}

function listBrtDates(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];
  const cur = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));
  const end = new Date(Date.UTC(ey, em - 1, ed, 12, 0, 0));
  const dates: string[] = [];
  for (let i = 0; i < 366 && cur.getTime() <= end.getTime(); i++) {
    dates.push(dateBRTStr(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

function durationMinutesStr(start: Date, end: Date): string {
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return '';
  const diff = Math.floor((end.getTime() - start.getTime()) / 60000);
  return diff >= 0 ? String(diff) : '';
}

function isTabletPendingOnDate(r: DeviceStatusRecord, dateBrt: string): boolean {
  if ((r.pending_count ?? 0) <= 0) return false;
  const seen = parsePbTime(r.updated);
  if (!seen) return false;
  const seenDay = dateBRTStr(seen);
  const oldest = parsePbTime(r.oldest_pending_at);
  if (oldest) {
    const oldestDay = dateBRTStr(oldest);
    return dateBrt >= oldestDay && dateBrt <= seenDay;
  }
  return dateBrt === seenDay;
}

export function buildResearchVisitRows(params: {
  placeVisits: readonly PlaceVisit[];
  reservations: readonly Reservation[];
  legacyVisits: readonly LegacyVisit[];
  rawPlaces: readonly Place[];
  estimatedIds: ReadonlySet<string>;
  deviceStatus?: readonly DeviceStatusRecord[];
}): ResearchVisitRow[] {
  const {
    placeVisits,
    reservations,
    legacyVisits,
    rawPlaces,
    estimatedIds,
    deviceStatus = [],
  } = params;

  const lookup = buildPlaceLookup(rawPlaces);
  const validLegacy = legacyVisits.filter((v) => (v.status as string) !== 'removido');
  const dedupPlaceVisits = dropMirroredPlaceVisits([...placeVisits], validLegacy);

  const latestTablets = latestPerTablet(deviceStatus);
  const tabletById = new Map(latestTablets.map((r) => [r.tablet_id.trim(), r]));

  const hasPendingForTabletDate = (tabletId: string | null | undefined, day: string): boolean => {
    const tid = (tabletId ?? '').trim();
    if (!tid) return false;
    const status = tabletById.get(tid);
    return status ? isTabletPendingOnDate(status, day) : false;
  };

  const rows: ResearchVisitRow[] = [];

  for (const v of dedupPlaceVisits) {
    if (lookup.restrictedIds.has(v.place_id)) continue;
    const p = lookup.publicById.get(v.place_id);
    const arr = parsePbDate(v.arrival_time);
    const stayStart = parsePbDate(v.entry_time || v.arrival_time);
    const ex = parsePbDate(v.exit_time ?? undefined);
    const lowCap = isLowCapacityAttraction(p?.capacity_total);
    const day = fmtDateBRT(arr);
    rows.push({
      data: day,
      hora_entrada: lowCap ? publicTimeBucketBRT(arr) : fmtTimeBRT(arr),
      local: p?.name ?? v.place_id,
      tipo: p?.type ?? '',
      colecao: 'place_visits',
      grupo: toPublicGroupCode(v.group_name, v.id) ?? '',
      origem: v.origin_city ?? '',
      pax: v.pax_qty,
      hora_saida: lowCap ? publicTimeBucketBRT(ex) : fmtTimeBRT(ex),
      duracao_min: durationMinutesStr(stayStart, ex),
      status: v.status,
      public_id: publicRecordId(v.id),
      saida_estimada: estimatedIds.has(v.id) ? 'sim' : '',
      cobertura_dia: hasPendingForTabletDate(v.tablet_id, day) ? 'pendencias_no_tablet' : 'completa',
      sintetico: isSyntheticPlace({ name: p?.name ?? v.place_id }) ? 'sim' : 'nao',
    });
  }

  for (const r of reservations) {
    if (lookup.restrictedIds.has(r.place_id)) continue;
    const p = lookup.publicById.get(r.place_id);
    const arr = parsePbDate(r.arrival_time ?? r.scheduled_time);
    const ex = parsePbDate(r.exit_time ?? undefined);
    const dur =
      r.arrival_time && r.exit_time
        ? durationMinutesStr(parsePbDate(r.arrival_time), ex)
        : '';
    const lowCap = isLowCapacityAttraction(p?.capacity_total);
    const day = fmtDateBRT(parsePbDate(r.scheduled_time));
    rows.push({
      data: day,
      hora_entrada: lowCap ? publicTimeBucketBRT(arr) : fmtTimeBRT(arr),
      local: p?.name ?? r.place_id,
      tipo: p?.type ?? '',
      colecao: 'reservations',
      grupo: toPublicGroupCode(r.guest_name, r.id) ?? '',
      origem: r.origin_city ?? '',
      pax: r.pax_qty,
      hora_saida: lowCap ? publicTimeBucketBRT(ex) : fmtTimeBRT(ex),
      duracao_min: dur,
      status: r.status,
      public_id: publicRecordId(r.id),
      saida_estimada: r.is_estimated ? 'sim' : '',
      cobertura_dia: hasPendingForTabletDate(r.tablet_id, day) ? 'pendencias_no_tablet' : 'completa',
      sintetico: isSyntheticPlace({ name: p?.name ?? r.place_id }) ? 'sim' : 'nao',
    });
  }

  for (const v of validLegacy) {
    const resolved = resolveLegacyPlace(v, lookup);
    if (resolved.restricted) continue;
    const arr = parsePbDate(v.arrival_time);
    const stayStart = parsePbDate(v.entry_time ?? undefined);
    const ex = parsePbDate(v.exit_time ?? undefined);
    const dur = v.entry_time && v.exit_time ? durationMinutesStr(stayStart, ex) : '';
    const lowCap = isLowCapacityAttraction(resolved.place?.capacity_total ?? v.capacity_limit);
    const day = fmtDateBRT(arr);
    rows.push({
      data: day,
      hora_entrada: lowCap ? publicTimeBucketBRT(arr) : fmtTimeBRT(arr),
      local: resolved.place?.name ?? v.atrativo,
      tipo: resolved.place?.type ?? 'fervedouro',
      colecao: 'visits',
      grupo: toPublicGroupCode(v.group_name, v.group_id || v.id) ?? '',
      origem: '',
      pax: v.pax_qty,
      hora_saida: lowCap ? publicTimeBucketBRT(ex) : fmtTimeBRT(ex),
      duracao_min: dur,
      status: v.status,
      public_id: publicRecordId(v.id),
      saida_estimada: estimatedIds.has(v.id) ? 'sim' : '',
      cobertura_dia: hasPendingForTabletDate(v.tablet_id, day) ? 'pendencias_no_tablet' : 'completa',
      sintetico: isSyntheticPlace({ name: resolved.place?.name ?? v.atrativo }) ? 'sim' : 'nao',
    });
  }

  rows.sort((a, b) => (a.data + a.hora_entrada).localeCompare(b.data + b.hora_entrada));
  return rows;
}

export function visitsToCsv(rows: readonly ResearchVisitRow[]): string {
  const header =
    'Data,Hora_Entrada,Local,Tipo,Colecao,Grupo,Origem,Pax,Hora_Saida,Duracao_min,Status,Public_Id,Saida_Estimada,Cobertura_Dia,Sintetico';
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.data,
      r.hora_entrada,
      esc(r.local),
      r.tipo,
      r.colecao,
      esc(r.grupo),
      esc(r.origem),
      r.pax,
      r.hora_saida,
      r.duracao_min,
      r.status,
      r.public_id,
      r.saida_estimada,
      r.cobertura_dia,
      r.sintetico,
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

interface DayPlaceAccumulator {
  registros: number;
  visitantes: number;
  hours: Set<number>;
  tabletIds: Set<string>;
}

export function buildDailyCoverageRows(params: {
  startDate: string;
  endDate: string;
  placeVisits: readonly PlaceVisit[];
  reservations: readonly Reservation[];
  legacyVisits: readonly LegacyVisit[];
  rawPlaces: readonly Place[];
  deviceStatus: readonly DeviceStatusRecord[];
  now?: Date;
}): DailyCoverageRow[] {
  const {
    startDate,
    endDate,
    placeVisits,
    reservations,
    legacyVisits,
    rawPlaces,
    deviceStatus,
  } = params;

  const dates = listBrtDates(startDate, endDate);
  if (dates.length === 0) return [];

  const dateSet = new Set(dates);
  const lookup = buildPlaceLookup(rawPlaces);
  const sortedPlaces = [...lookup.publicPlaces].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR'),
  );

  const validLegacy = legacyVisits.filter((v) => (v.status as string) !== 'removido');
  const dedupPlaceVisits = dropMirroredPlaceVisits([...placeVisits], validLegacy);

  const accMap = new Map<string, DayPlaceAccumulator>();
  const getAcc = (day: string, placeId: string): DayPlaceAccumulator => {
    const key = `${day}|${placeId}`;
    let acc = accMap.get(key);
    if (!acc) {
      acc = { registros: 0, visitantes: 0, hours: new Set(), tabletIds: new Set() };
      accMap.set(key, acc);
    }
    return acc;
  };

  const addRecord = (
    placeId: string,
    timeStr: string | null | undefined,
    paxQty: number,
    tabletId: string | null | undefined,
  ) => {
    if (!timeStr || !lookup.publicById.has(placeId)) return;
    const d = parsePbDate(timeStr);
    if (isNaN(d.getTime())) return;
    const day = dateBRTStr(d);
    if (!dateSet.has(day)) return;
    const acc = getAcc(day, placeId);
    acc.registros += 1;
    acc.visitantes += paxQty;
    acc.hours.add(hourBRT(d) % 24);
    const tid = (tabletId ?? '').trim();
    if (tid) acc.tabletIds.add(tid);
  };

  for (const v of dedupPlaceVisits) {
    addRecord(v.place_id, v.arrival_time, v.pax_qty, v.tablet_id);
  }

  for (const r of reservations) {
    if ((r.status !== 'no_local' && r.status !== 'concluida') || !r.arrival_time) {
      continue;
    }
    addRecord(r.place_id, r.arrival_time, r.pax_qty, r.tablet_id);
  }

  for (const v of validLegacy) {
    const resolved = resolveLegacyPlace(v, lookup);
    if (resolved.restricted || !resolved.place) continue;
    addRecord(resolved.place.id, v.arrival_time, v.pax_qty, v.tablet_id);
  }

  const latestTablets = latestPerTablet(deviceStatus);
  const rows: DailyCoverageRow[] = [];

  for (const day of dates) {
    for (const place of sortedPlaces) {
      const acc = accMap.get(`${day}|${place.id}`);
      const registros = acc?.registros ?? 0;

      const matchedTablets = latestTablets.filter((t) => {
        const seen = parsePbTime(t.updated);
        if (!seen) return false;
        const seenOnDay = dateBRTStr(seen) === day;
        const seenSameOrAfter = dateBRTStr(seen) >= day;
        const linkedPlace = (t.place_id ?? '').trim() === place.id;
        const linkedRecord = acc?.tabletIds.has(t.tablet_id.trim()) ?? false;
        if (linkedPlace && seenOnDay) return true;
        if (linkedRecord && seenSameOrAfter) return true;
        return false;
      });

      const activeOnDay = matchedTablets.filter((t) => {
        const seen = parsePbTime(t.updated);
        return seen !== null && dateBRTStr(seen) === day;
      });

      const pendingCount = matchedTablets.reduce((sum, t) => {
        return sum + (isTabletPendingOnDate(t, day) ? t.pending_count ?? 0 : 0);
      }, 0);

      let cobertura: CoverageStatus;
      let visitantes: number | null;
      if (registros > 0) {
        cobertura = pendingCount > 0 ? 'parcial_pendencias' : 'com_registros';
        visitantes = acc!.visitantes;
      } else if (activeOnDay.length > 0) {
        cobertura = pendingCount > 0 ? 'parcial_pendencias' : 'posto_ativo_sem_movimento';
        visitantes = 0;
      } else {
        cobertura = 'sem_cobertura';
        visitantes = null;
      }

      rows.push({
        data: day,
        local: place.name,
        tipo: place.type,
        cobertura,
        horas_com_registro: acc?.hours.size ?? 0,
        registros,
        visitantes,
        tablets_ativos: activeOnDay.length,
        pendencias_tablet: pendingCount,
        sintetico: isSyntheticPlace(place) ? 'sim' : 'nao',
      });
    }
  }

  return rows;
}

export function coverageToCsv(rows: readonly DailyCoverageRow[]): string {
  const header =
    'Data,Local,Tipo,Cobertura,Horas_Com_Registro,Registros,Visitantes,Tablets_Ativos,Pendencias_Tablet,Sintetico';
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.data,
      esc(r.local),
      r.tipo,
      r.cobertura,
      r.horas_com_registro,
      r.registros,
      r.visitantes === null ? '' : String(r.visitantes),
      r.tablets_ativos,
      r.pendencias_tablet,
      r.sintetico,
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

export function summarizeDayCoverage(params: {
  places: readonly Place[];
  visits: readonly PlaceVisit[];
  reservations: readonly Reservation[];
  deviceStatus: readonly DeviceStatusRecord[];
  dateBrt: string;
  now?: Date;
}): DayCoverageSummary {
  const {
    places,
    visits,
    reservations,
    deviceStatus,
    dateBrt,
    now = new Date(),
  } = params;

  const placeIds = new Set(places.map((p) => p.id));
  const withRecordsPlaceIds = new Set<string>();
  const coveredPlaceIds = new Set<string>();

  for (const v of visits) {
    if (!placeIds.has(v.place_id)) continue;
    const d = parsePbDate(v.arrival_time);
    if (!isNaN(d.getTime()) && dateBRTStr(d) === dateBrt) {
      withRecordsPlaceIds.add(v.place_id);
      coveredPlaceIds.add(v.place_id);
    }
  }

  for (const r of reservations) {
    if (!placeIds.has(r.place_id)) continue;
    if ((r.status !== 'no_local' && r.status !== 'concluida') || !r.arrival_time) continue;
    const d = parsePbDate(r.arrival_time);
    if (!isNaN(d.getTime()) && dateBRTStr(d) === dateBrt) {
      withRecordsPlaceIds.add(r.place_id);
      coveredPlaceIds.add(r.place_id);
    }
  }

  const todayStr = dateBRTStr(now);
  const latest = latestPerTablet(deviceStatus);
  let activeTablets = 0;
  let pendingTablets = 0;

  for (const r of latest) {
    const seen = parsePbTime(r.updated);
    if (!seen || dateBRTStr(seen) !== dateBrt) continue;
    const state = dateBrt === todayStr ? tabletState(r, now).state : 'ok';
    if (state !== 'calado') {
      activeTablets += 1;
    }
    if ((r.pending_count ?? 0) > 0) {
      pendingTablets += 1;
    }
    const pid = (r.place_id ?? '').trim();
    if (pid && placeIds.has(pid) && state !== 'calado') {
      coveredPlaceIds.add(pid);
    }
  }

  const withRecordsPlaces = withRecordsPlaceIds.size;
  const coveredPlaces = coveredPlaceIds.size;
  const activeZeroPlaces = Math.max(0, coveredPlaces - withRecordsPlaces);
  const gapPlaces = Math.max(0, places.length - coveredPlaces);

  return {
    totalPlaces: places.length,
    coveredPlaces,
    withRecordsPlaces,
    activeZeroPlaces,
    gapPlaces,
    activeTablets,
    pendingTablets,
    coveredPlaceIds,
  };
}
