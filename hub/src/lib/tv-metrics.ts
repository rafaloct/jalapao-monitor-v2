import type {
  CapacityLevel,
  Place,
  PlaceVisit,
  PlaceWithStats,
  Reservation,
} from './types';
import { ATRATIVOS_I18N, interpolate, type AtrativosLang } from './atrativos-i18n';
import { TV_I18N, directiveText } from './tv-i18n';
import { isAttraction } from './territory-totals';
import {
  BATH_CYCLE_FALLBACK_MINUTES,
  resolveFallbackBathCycle,
  type BathCyclePlaceRef,
  type BathCycleSource,
} from './bath-cycle';
import { PLACE_TYPE_CONFIG } from './types';
import {
  getOperationalDirective,
  parsePbDate,
  toPublicGroupCode,
  type LegacyVisit,
  type OperationalDirective,
} from './places-service';
import {
  QUEUE_STALE_MIN,
  computeSituation,
  lastActivityByPlace,
  type AttractionSituation,
} from './public-attractions';

export const TV_POLL_INTERVAL_MS = 20_000;
export const TV_REALTIME_DEBOUNCE_MS = 1_500;
export const LAST_HOUR_WINDOW_MS = 60 * 60 * 1000;
/** Fallback global unificado (ADR 0004): configurado do local vence este valor. */
export const FERVEDOURO_CYCLE_MIN = BATH_CYCLE_FALLBACK_MINUTES;
export const FERVEDOURO_OVERSTAY_MIN = 30;
export const QUEUE_WAIT_WARN_MIN = 20;
/** Mesma regra da situação pública (public-attractions). */
export { QUEUE_STALE_MIN };

const CYCLE_PLAUSIBLE_MIN = 3;
const CYCLE_PLAUSIBLE_MAX = 180;
const CYCLE_MIN_SAMPLES = 3;
const CYCLE_WINDOW = 10;

export interface FervedouroCycleEstimate {
  cycleMinutes: number;
  overstayMinutes: number;
  /** `true` quando o ciclo não é medição do dia (configurado ou fallback). */
  fromFallback: boolean;
  /** Origem do ciclo: mediana real, configuração do local ou fallback 20. */
  source: BathCycleSource;
  samples: number;
}

/** Tolerância de excedido sobre o ciclo efetivo (20 → 30, como antes). */
function overstayMinutesFor(cycleMinutes: number): number {
  return Math.max(cycleMinutes + 10, Math.round(cycleMinutes * 1.5));
}

/**
 * Ciclo efetivo do fervedouro (ADR 0004/#371), nesta precedência:
 * mediana dos últimos 10 ciclos concluídos no dia
 * (`entry_time || arrival_time -> exit_time`) com ≥3 amostras plausíveis
 * (3–180 min) > `place.bath_cycle_minutes` configurado (10–120) >
 * fallback global de 20 min. `place` ausente/`null`, campo ausente
 * (pré-#370), fora da faixa ou não-fervedouro caem no fallback com
 * segurança. Buffer de foto não entra no servidor (emenda 3).
 */
export function resolveFervedouroCycle(
  completedVisits: ReadonlyArray<Pick<PlaceVisit, 'arrival_time' | 'entry_time' | 'exit_time'>>,
  place?: BathCyclePlaceRef | null,
): FervedouroCycleEstimate {
  const samples = completedVisits
    .map((v) => {
      const startStr = v.entry_time || v.arrival_time;
      if (!startStr || !v.exit_time) return null;
      const startMs = parsePbDate(startStr).getTime();
      const exitMs = parsePbDate(v.exit_time).getTime();
      if (!Number.isFinite(startMs) || !Number.isFinite(exitMs)) return null;
      const minutes = (exitMs - startMs) / 60_000;
      if (minutes < CYCLE_PLAUSIBLE_MIN || minutes > CYCLE_PLAUSIBLE_MAX) return null;
      return { exitMs, minutes };
    })
    .filter((item): item is { exitMs: number; minutes: number } => item !== null)
    .sort((a, b) => b.exitMs - a.exitMs)
    .slice(0, CYCLE_WINDOW)
    .map((item) => item.minutes)
    .sort((a, b) => a - b);

  if (samples.length < CYCLE_MIN_SAMPLES) {
    const fallback = resolveFallbackBathCycle(place);
    return {
      cycleMinutes: fallback.cycleMinutes,
      overstayMinutes: overstayMinutesFor(fallback.cycleMinutes),
      fromFallback: true,
      source: fallback.source,
      samples: samples.length,
    };
  }

  const mid = Math.floor(samples.length / 2);
  const rawMedian =
    samples.length % 2 === 1 ? samples[mid] : (samples[mid - 1] + samples[mid]) / 2;
  const cycleMinutes = Math.round(rawMedian);

  return {
    cycleMinutes,
    overstayMinutes: overstayMinutesFor(cycleMinutes),
    fromFallback: false,
    source: 'measured',
    samples: samples.length,
  };
}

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
  cycleMinutes: number;
  cycleFromFallback: boolean;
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
  cycle: Pick<FervedouroCycleEstimate, 'cycleMinutes' | 'overstayMinutes'> = {
    cycleMinutes: FERVEDOURO_CYCLE_MIN,
    overstayMinutes: FERVEDOURO_OVERSTAY_MIN,
  },
  lang: AtrativosLang = 'pt',
): TvAlertItem[] {
  const t = TV_I18N[lang].alerts;
  const action = directiveText(directive, lang).action;
  const alerts: TvAlertItem[] = [];
  const dailyPct =
    place.dailyQuotaRatio !== null ? Math.round(place.dailyQuotaRatio * 100) : null;
  const occPct = place.occupancyRatio === null ? null : Math.round(place.occupancyRatio * 100);

  if (place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 1.0) {
    alerts.push({
      id: 'daily-quota-exhausted',
      severity: 'critical',
      title: t.quotaFull,
      detail: interpolate(t.quotaFullBody, { count: place.todayPax, limit: place.capacityDaily ?? 0, action }),
    });
  } else if (place.occupancyRatio !== null && place.occupancyRatio >= 1.0) {
    alerts.push({
      id: 'instant-capacity-full',
      severity: 'critical',
      title: interpolate(t.capacityFull, { percent: occPct ?? 0 }),
      detail: action,
    });
  }

  if (
    place.type === 'fervedouro' &&
    longestStayMin !== null &&
    longestStayMin > cycle.overstayMinutes
  ) {
    alerts.push({
      id: 'fervedouro-overstay-critical',
      severity: 'critical',
      title: interpolate(t.overstay, { minutes: longestStayMin }),
      detail: interpolate(overstayGroupsCount === 1 ? t.overstayOne : t.overstayMany, {
        count: overstayGroupsCount,
        cycle: cycle.cycleMinutes,
      }),
    });
  } else if (
    place.type === 'fervedouro' &&
    longestStayMin !== null &&
    longestStayMin > cycle.cycleMinutes
  ) {
    alerts.push({
      id: 'fervedouro-overstay-warn',
      severity: 'warn',
      title: interpolate(t.cycleDone, { cycle: cycle.cycleMinutes, minutes: longestStayMin }),
      detail: t.cycleDoneBody,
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
      title: interpolate(t.quotaGuard, { percent: dailyPct ?? 0 }),
      detail: t.quotaGuardBody,
    });
  } else if (place.occupancyRatio !== null && place.occupancyRatio >= 0.7 && place.occupancyRatio < 1.0) {
    alerts.push({
      id: 'instant-capacity-warn',
      severity: 'warn',
      title: interpolate(t.capacityHigh, { percent: occPct ?? 0 }),
      detail: action,
    });
  }

  if (queuePax > 0 && maxQueueWaitMin >= QUEUE_WAIT_WARN_MIN) {
    alerts.push({
      id: 'queue-wait-warn',
      severity: 'warn',
      title: interpolate(t.queueWait, { minutes: maxQueueWaitMin }),
      detail: interpolate(queuePax === 1 ? t.queueWaitOne : t.queueWaitMany, { count: queuePax }),
    });
  }

  if (staleQueueGroupsCount > 0) {
    alerts.push({
      id: 'queue-stale',
      severity: 'warn',
      title: interpolate(staleQueueGroupsCount === 1 ? t.staleOne : t.staleMany, {
        count: staleQueueGroupsCount,
        hours: QUEUE_STALE_MIN / 60,
      }),
      detail: t.staleBody,
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'status-ok',
      severity: 'ok',
      title: t.ok,
      detail: action,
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
  lang: AtrativosLang = 'pt',
): TvTerritorySnapshot {
  const cue = TV_I18N[lang].cue;
  const legacyById = new Map<string, LegacyVisit>();
  for (const lv of legacyToday) {
    legacyById.set(`legacy_${lv.id}`, lv);
  }

  const activity = lastActivityByPlace(todayVisits, todayReservations);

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

    const isFervedouro = place.type === 'fervedouro';
    const cycle: FervedouroCycleEstimate = isFervedouro
      ? resolveFervedouroCycle(
          todayVisits.filter((v) => v.place_id === place.id && !!v.exit_time),
          place,
        )
      : {
          // Não-fervedouro não tem ciclo de banho: placeholder numérico,
          // nunca o `bath_cycle_minutes` que porventura venha preenchido.
          cycleMinutes: FERVEDOURO_CYCLE_MIN,
          overstayMinutes: FERVEDOURO_OVERSTAY_MIN,
          fromFallback: true,
          source: 'fallback',
          samples: 0,
        };

    const insideGroups: TvGroupSnapshot[] = [
      ...activePlaceVisits.map((v) => {
        const legacyRef = legacyById.get(v.id);
        const startStr = legacyRef?.entry_time ?? v.entry_time ?? v.arrival_time;
        const stayMin = elapsedMinutes(startStr, nowMs);
        const tone: TvGroupSnapshot['tone'] =
          isFervedouro && stayMin > cycle.overstayMinutes
            ? 'critical'
            : isFervedouro && stayMin > cycle.cycleMinutes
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
    const overstayGroupsCount = isFervedouro
      ? insideGroups.filter((g) => g.minutes > cycle.cycleMinutes).length
      : 0;

    let nextCycleCue: string | null = null;
    if (isFervedouro) {
      if (longestStayMin === null) {
        nextCycleCue = cue.free;
      } else if (longestStayMin >= cycle.cycleMinutes) {
        nextCycleCue = interpolate(cue.done, { cycle: cycle.cycleMinutes });
      } else {
        nextCycleCue = interpolate(cue.next, { minutes: cycle.cycleMinutes - longestStayMin });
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
      cycle,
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
      cycleMinutes: cycle.cycleMinutes,
      cycleFromFallback: cycle.fromFallback,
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
    // null (sem capacidade) não ordena como 0: vai para o fim.
    const occDiff = (b.place.occupancyRatio ?? -1) - (a.place.occupancyRatio ?? -1);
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

export type TvFocusHeroTone = CapacityLevel | 'neutral';

export interface TvFocusHero {
  badge: string;
  tone: TvFocusHeroTone;
  headline: string;
  directiveLabel: string | null;
  directiveAction: string | null;
}

/**
 * Alinha o selo principal do modo foco (`/tv?place=...`) à situação pública
 * (revisão #215). Sem movimento recente ou fora do horário, o herói não exibe
 * "Fluxo livre" como se houvesse medição ativa; com medição ativa, exibe a
 * situação pública no selo principal e mantém a diretiva operacional com
 * rótulo distinto abaixo.
 */
export function resolveTvFocusHero(
  situation: Pick<AttractionSituation, 'level'>,
  directive: Pick<OperationalDirective, 'badge' | 'action'>,
  lang: AtrativosLang = 'pt',
): TvFocusHero {
  const status = ATRATIVOS_I18N[lang].situation;
  const t = TV_I18N[lang].hero;
  if (situation.level === 'sem_registro') {
    return {
      badge: status.sem_registro,
      tone: 'neutral',
      headline: t.noRecord,
      directiveLabel: null,
      directiveAction: null,
    };
  }
  if (situation.level === 'fechado') {
    return {
      badge: status.fechado,
      tone: 'neutral',
      headline: t.closed,
      directiveLabel: null,
      directiveAction: null,
    };
  }
  const tone: TvFocusHeroTone =
    situation.level === 'lotado'
      ? 'critical'
      : situation.level === 'movimentado'
        ? 'warn'
        : 'ok';
  return {
    badge: status[situation.level],
    tone,
    headline: directive.action,
    directiveLabel: directive.badge,
    directiveAction: directive.action,
  };
}
