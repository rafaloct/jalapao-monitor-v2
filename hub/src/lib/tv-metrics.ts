import type {
  CapacityLevel,
  Place,
  PlaceVisit,
  PlaceWithStats,
  Reservation,
} from './types';
import { isAttraction } from './territory-totals';
import { PLACE_TYPE_CONFIG } from './types';
import {
  getOperationalDirective,
  parsePbDate,
  toPublicGroupCode,
  type LegacyVisit,
  type OperationalDirective,
} from './places-service';
import {
  computeSituation,
  lastActivityByPlace,
  type AttractionSituation,
} from './public-attractions';

export const TV_POLL_INTERVAL_MS = 20_000;
export const TV_REALTIME_DEBOUNCE_MS = 1_500;
export const LAST_HOUR_WINDOW_MS = 60 * 60 * 1000;
export const FERVEDOURO_CYCLE_MIN = 20;
export const FERVEDOURO_OVERSTAY_MIN = 30;
export const QUEUE_WAIT_WARN_MIN = 20;
/**
 * Grupo na fila há mais que isso é registro esquecido (o monitor não tirou
 * da fila), não espera real: sai da espera e da situação e vira alerta.
 * Visto em 12/12/2026: "espera de até 556 min" no telão.
 */
export const QUEUE_STALE_MIN = 180;

export interface TvFlowWindowMetrics {
  entriesLastHour: number;
  exitsLastHour: number;
  netFlowLastHour: number;
}

export interface TvGroupSnapshot {
  id: string;
  code: string;
  pax: number;
  minutes: number;
  isReservation?: boolean;
  tone: 'ok' | 'warn' | 'critical';
}

export type TvAlertSeverity = 'critical' | 'warn' | 'ok';

export interface TvAlertItem {
  id: string;
  severity: TvAlertSeverity;
  title: string;
  detail: string;
}

export interface TvPlaceSummary {
  place: PlaceWithStats;
  directive: OperationalDirective;
  flow: TvFlowWindowMetrics;
  insidePax: number;
  queuePax: number;
  queueGroupsCount: number;
  /** Maior tempo JÁ esperado entre os grupos ativos da fila (não é previsão). */
  maxQueueWaitMin: number;
  /** Grupos na fila há mais de QUEUE_STALE_MIN: registro a conferir. */
  staleQueueGroupsCount: number;
  /** Mesma régua da página pública (computeSituation). */
  situation: AttractionSituation;
  longestStayMin: number | null;
  overstayGroupsCount: number;
  nextCycleCue: string | null;
  queueGroups: TvGroupSnapshot[];
  insideGroups: TvGroupSnapshot[];
  alerts: TvAlertItem[];
}

export interface TvTerritorySnapshot {
  totalOccupancy: number;
  totalCapacity: number;
  occupancyPct: number;
  totalTodayPax: number;
  totalQueuePax: number;
  totalQueueGroups: number;
  flow: TvFlowWindowMetrics;
  criticalCount: number;
  warnCount: number;
  okCount: number;
  places: TvPlaceSummary[];
}

function isWithinLastHour(dateStr: string | null | undefined, nowMs: number): boolean {
  if (!dateStr) return false;
  const ts = parsePbDate(dateStr).getTime();
  if (!Number.isFinite(ts)) return false;
  const diff = nowMs - ts;
  return diff >= 0 && diff <= LAST_HOUR_WINDOW_MS;
}

function elapsedMinutes(dateStr: string | null | undefined, nowMs: number): number {
  if (!dateStr) return 0;
  const ts = parsePbDate(dateStr).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 60_000));
}

function normalizeLookup(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Formata fluxo líquido com sinal explícito para leitura rápida em telão.
 * Ex: +8, -3, 0.
 */
export function formatFlowRuleDisplay(rule: string): string {
  return rule
    .replace(/->/g, '→')
    .replace(/\bAgua\b/g, 'Água')
    .replace(/\bConcluido\b/g, 'Concluído')
    .replace(/\bSaida\b/g, 'Saída')
    .replace(/\bValidacao\b/g, 'Validação');
}

export function formatSignedFlow(net: number): string {
  if (net > 0) return `+${net}`;
  if (net < 0) return `${net}`;
  return '0';
}

/**
 * Resolve `?place=<id>` com tolerância a maiúsculas/minúsculas ou slug do nome,
 * sem nunca falhar em entradas inválidas.
 */
export function resolveTvPlace(
  places: TvPlaceSummary[],
  placeParam: string | null | undefined,
): TvPlaceSummary | null {
  if (!placeParam) return null;
  const raw = placeParam.trim();
  if (!raw) return null;

  const exact = places.find((item) => item.place.id === raw);
  if (exact) return exact;

  const lower = raw.toLowerCase();
  const byIdCi = places.find((item) => item.place.id.toLowerCase() === lower);
  if (byIdCi) return byIdCi;

  const slug = normalizeLookup(raw);
  if (!slug) return null;
  return (
    places.find((item) => normalizeLookup(item.place.name) === slug) ?? null
  );
}

/**
 * Calcula entradas, saídas e fluxo líquido dos últimos 60 minutos para um atrativo.
 * Considera `place_visits` (já mesclados com `visits` legado) e `reservations` não canceladas.
 */
export function computeLastHourFlow(
  placeId: string,
  todayVisits: PlaceVisit[],
  todayReservations: Reservation[],
  nowMs: number,
): TvFlowWindowMetrics {
  let entriesLastHour = 0;
  let exitsLastHour = 0;

  for (const v of todayVisits) {
    if (v.place_id !== placeId) continue;
    if (isWithinLastHour(v.arrival_time, nowMs)) {
      entriesLastHour += v.pax_qty;
    }
    if (v.exit_time && isWithinLastHour(v.exit_time, nowMs)) {
      exitsLastHour += v.pax_qty;
    }
  }

  for (const r of todayReservations) {
    if (r.place_id !== placeId || r.status === 'cancelada') continue;
    const entryRef = r.arrival_time ?? (r.status === 'no_local' || r.status === 'concluida' ? r.scheduled_time : null);
    if (isWithinLastHour(entryRef, nowMs)) {
      entriesLastHour += r.pax_qty;
    }
    if (r.exit_time && isWithinLastHour(r.exit_time, nowMs)) {
      exitsLastHour += r.pax_qty;
    }
  }

  return {
    entriesLastHour,
    exitsLastHour,
    netFlowLastHour: entriesLastHour - exitsLastHour,
  };
}

function buildPlaceAlerts(
  place: PlaceWithStats,
  directive: OperationalDirective,
  queuePax: number,
  maxQueueWaitMin: number,
  longestStayMin: number | null,
  overstayGroupsCount: number,
  staleQueueGroupsCount = 0,
): TvAlertItem[] {
  const alerts: TvAlertItem[] = [];
  const dailyPct =
    place.dailyQuotaRatio !== null ? Math.round(place.dailyQuotaRatio * 100) : null;
  const occPct = Math.round(place.occupancyRatio * 100);

  if (place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 1.0) {
    alerts.push({
      id: 'daily-quota-exhausted',
      severity: 'critical',
      title: 'Cota diária atingida (100%)',
      detail: `${place.todayPax}/${place.capacityDaily} visitantes hoje. ${directive.action}.`,
    });
  } else if (place.occupancyRatio >= 1.0) {
    alerts.push({
      id: 'instant-capacity-full',
      severity: 'critical',
      title: `Lotação física máxima (${occPct}%)`,
      detail: directive.action,
    });
  }

  if (
    place.type === 'fervedouro' &&
    longestStayMin !== null &&
    longestStayMin > FERVEDOURO_OVERSTAY_MIN
  ) {
    alerts.push({
      id: 'fervedouro-overstay-critical',
      severity: 'critical',
      title: `Permanência excedida na água (${longestStayMin} min)`,
      detail: `${overstayGroupsCount} ${overstayGroupsCount === 1 ? 'grupo ultrapassou' : 'grupos ultrapassaram'} o ciclo de ${FERVEDOURO_CYCLE_MIN} min. Chamar troca imediata.`,
    });
  } else if (
    place.type === 'fervedouro' &&
    longestStayMin !== null &&
    longestStayMin > FERVEDOURO_CYCLE_MIN
  ) {
    alerts.push({
      id: 'fervedouro-overstay-warn',
      severity: 'warn',
      title: `Ciclo de ${FERVEDOURO_CYCLE_MIN} min encerrado (${longestStayMin} min)`,
      detail: 'Preparar saída da água e chamar o próximo grupo da fila.',
    });
  }

  if (
    place.dailyQuotaRatio !== null &&
    place.dailyQuotaRatio > 0.8 &&
    place.dailyQuotaRatio < 1.0
  ) {
    alerts.push({
      id: 'daily-quota-guard',
      severity: 'warn',
      title: `Trava ecológica ativa (${dailyPct}% da cota diária)`,
      detail:
        'Acima de 80% da cota diária: bloqueado para receber redirecionamentos (Anexo XII).',
    });
  } else if (place.occupancyRatio >= 0.7 && place.occupancyRatio < 1.0) {
    alerts.push({
      id: 'instant-capacity-warn',
      severity: 'warn',
      title: `Capacidade alta (${occPct}%)`,
      detail: directive.action,
    });
  }

  if (queuePax > 0 && maxQueueWaitMin >= QUEUE_WAIT_WARN_MIN) {
    alerts.push({
      id: 'queue-wait-warn',
      severity: 'warn',
      title: `Fila: grupo aguardando há ${maxQueueWaitMin} min`,
      detail: `${queuePax} ${queuePax === 1 ? 'pessoa aguardando' : 'pessoas aguardando'} liberação do próximo ciclo.`,
    });
  }

  if (staleQueueGroupsCount > 0) {
    alerts.push({
      id: 'queue-stale',
      severity: 'warn',
      title: `${staleQueueGroupsCount} ${staleQueueGroupsCount === 1 ? 'grupo' : 'grupos'} na fila há mais de ${QUEUE_STALE_MIN / 60} h`,
      detail: 'Provável registro esquecido: conferir no tablet e tirar da fila.',
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'status-ok',
      severity: 'ok',
      title: 'Operação regular dentro dos limites',
      detail: directive.action,
    });
  }

  return alerts;
}

function severityRank(level: CapacityLevel): number {
  if (level === 'critical') return 3;
  if (level === 'warn') return 2;
  return 1;
}

/**
 * Constrói o snapshot consolidado para o modo TV Kiosk (visão territorial + foco por atrativo).
 * Todos os identificadores de grupo passam por `toPublicGroupCode` (zero PII em telão público).
 */
export function buildTvTerritorySnapshot(
  places: PlaceWithStats[],
  todayVisits: PlaceVisit[],
  activeVisits: PlaceVisit[],
  activeReservations: Reservation[],
  todayReservations: Reservation[],
  legacyToday: LegacyVisit[],
  nowMs: number = Date.now(),
): TvTerritorySnapshot {
  const legacyById = new Map<string, LegacyVisit>();
  for (const lv of legacyToday) {
    legacyById.set(`legacy_${lv.id}`, lv);
  }

  const activity = lastActivityByPlace(todayVisits);
  for (const r of todayReservations) {
    for (const t of [r.arrival_time, r.exit_time]) {
      const ms = t ? parsePbDate(t)?.getTime() : undefined;
      if (ms !== undefined && Number.isFinite(ms) && ms > (activity.get(r.place_id) ?? -Infinity)) {
        activity.set(r.place_id, ms);
      }
    }
  }

  const summaries: TvPlaceSummary[] = places.map((place) => {
    const directive = getOperationalDirective(place, places);
    const flow = computeLastHourFlow(place.id, todayVisits, todayReservations, nowMs);

    const queuedVisits = todayVisits.filter(
      (v) => v.place_id === place.id && v.status === 'queued',
    );

    const allQueueGroups: TvGroupSnapshot[] = queuedVisits
      .map((v) => {
        const waitMin = elapsedMinutes(v.arrival_time, nowMs);
        const tone: TvGroupSnapshot['tone'] =
          waitMin >= FERVEDOURO_OVERSTAY_MIN
            ? 'critical'
            : waitMin >= QUEUE_WAIT_WARN_MIN
              ? 'warn'
              : 'ok';
        return {
          id: v.id,
          code: toPublicGroupCode(v.group_name, v.id) ?? 'G-000',
          pax: v.pax_qty,
          minutes: waitMin,
          tone,
        };
      })
      .sort((a, b) => b.minutes - a.minutes);
    const queueGroups = allQueueGroups.filter((g) => g.minutes <= QUEUE_STALE_MIN);
    const staleQueueGroupsCount = allQueueGroups.length - queueGroups.length;

    const activePlaceVisits = activeVisits.filter((v) => v.place_id === place.id);
    const activePlaceRes = activeReservations.filter((r) => r.place_id === place.id);

    const insideGroups: TvGroupSnapshot[] = [
      ...activePlaceVisits.map((v) => {
        const legacyRef = legacyById.get(v.id);
        const startStr = legacyRef?.entry_time ?? v.arrival_time;
        const stayMin = elapsedMinutes(startStr, nowMs);
        const isFervedouro = place.type === 'fervedouro';
        const tone: TvGroupSnapshot['tone'] =
          isFervedouro && stayMin > FERVEDOURO_OVERSTAY_MIN
            ? 'critical'
            : isFervedouro && stayMin > FERVEDOURO_CYCLE_MIN
              ? 'warn'
              : 'ok';
        return {
          id: v.id,
          code: toPublicGroupCode(v.group_name, v.id) ?? 'G-000',
          pax: v.pax_qty,
          minutes: stayMin,
          tone,
        };
      }),
      ...activePlaceRes.map((r) => {
        const stayMin = elapsedMinutes(r.arrival_time ?? r.scheduled_time, nowMs);
        return {
          id: r.id,
          code: toPublicGroupCode(r.guest_name, r.id) ?? 'G-000',
          pax: r.pax_qty,
          minutes: stayMin,
          isReservation: true,
          tone: 'ok' as const,
        };
      }),
    ].sort((a, b) => b.minutes - a.minutes);

    const queuePax = queueGroups.reduce((s, g) => s + g.pax, 0);
    const maxQueueWaitMin =
      queueGroups.length > 0 ? Math.max(...queueGroups.map((g) => g.minutes)) : 0;
    const longestStayMin =
      insideGroups.length > 0 ? Math.max(...insideGroups.map((g) => g.minutes)) : null;
    const overstayGroupsCount =
      place.type === 'fervedouro'
        ? insideGroups.filter((g) => g.minutes > FERVEDOURO_CYCLE_MIN).length
        : 0;

    let nextCycleCue: string | null = null;
    if (place.type === 'fervedouro') {
      if (longestStayMin === null) {
        nextCycleCue = 'Poço livre para entrada imediata';
      } else if (longestStayMin >= FERVEDOURO_CYCLE_MIN) {
        nextCycleCue = `Ciclo de ${FERVEDOURO_CYCLE_MIN} min completo — troca imediata`;
      } else {
        nextCycleCue = `Próxima troca estimada em ${FERVEDOURO_CYCLE_MIN - longestStayMin} min`;
      }
    } else {
      const meta = PLACE_TYPE_CONFIG[place.type];
      nextCycleCue = meta ? formatFlowRuleDisplay(meta.flowRule) : null;
    }

    const alerts = buildPlaceAlerts(
      place,
      directive,
      queuePax,
      maxQueueWaitMin,
      longestStayMin,
      overstayGroupsCount,
      staleQueueGroupsCount,
    );
    const situation = computeSituation(
      place,
      { groups: queueGroups.length, pax: queuePax },
      { lastMs: activity.get(place.id), nowMs },
    );

    return {
      place,
      directive,
      flow,
      insidePax: place.currentOccupancy,
      queuePax,
      queueGroupsCount: queueGroups.length,
      maxQueueWaitMin,
      staleQueueGroupsCount,
      situation,
      longestStayMin,
      overstayGroupsCount,
      nextCycleCue,
      queueGroups,
      insideGroups,
      alerts,
    };
  });

  // Ordena por severidade, depois maior razão de ocupação e nome
  summaries.sort((a, b) => {
    const sevDiff = severityRank(b.place.capacityLevel) - severityRank(a.place.capacityLevel);
    if (sevDiff !== 0) return sevDiff;
    const occDiff = b.place.occupancyRatio - a.place.occupancyRatio;
    if (Math.abs(occDiff) > 0.0001) return occDiff;
    return a.place.name.localeCompare(b.place.name, 'pt-BR');
  });

  // Totais = só atrativos (decisão 12/12: pousada/restaurante são segmentos à parte).
  const attractionSummaries = summaries.filter((item) => isAttraction(item.place.type));
  const totalOccupancy = attractionSummaries.reduce((s, item) => s + item.insidePax, 0);
  const totalCapacity = attractionSummaries.reduce((s, item) => s + (item.place.capacity_total || 0), 0);
  const occupancyPct =
    totalCapacity > 0 ? Math.round((totalOccupancy / totalCapacity) * 100) : 0;
  const totalTodayPax = attractionSummaries.reduce((s, item) => s + item.place.todayPax, 0);
  const totalQueuePax = attractionSummaries.reduce((s, item) => s + item.queuePax, 0);
  const totalQueueGroups = attractionSummaries.reduce((s, item) => s + item.queueGroupsCount, 0);

  const entriesLastHour = summaries.reduce((s, item) => s + item.flow.entriesLastHour, 0);
  const exitsLastHour = summaries.reduce((s, item) => s + item.flow.exitsLastHour, 0);

  const criticalCount = summaries.filter((s) => s.place.capacityLevel === 'critical').length;
  const warnCount = summaries.filter((s) => s.place.capacityLevel === 'warn').length;
  const okCount = summaries.filter((s) => s.place.capacityLevel === 'ok').length;

  return {
    totalOccupancy,
    totalCapacity,
    occupancyPct,
    totalTodayPax,
    totalQueuePax,
    totalQueueGroups,
    flow: {
      entriesLastHour,
      exitsLastHour,
      netFlowLastHour: entriesLastHour - exitsLastHour,
    },
    criticalCount,
    warnCount,
    okCount,
    places: summaries,
  };
}

export function getPlaceUnitLabel(place: Place): string {
  return PLACE_TYPE_CONFIG[place.type]?.unit ?? 'pessoas';
}
