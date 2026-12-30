/**
 * Posição de fila pública do turista (QUEUE-01) — spec
 * `docs/contracts/queue-notification.md`.
 *
 * Camada de sanitização do endpoint `/api/fila/posicao` e das páginas
 * `/fila` e `/fila/[token]`. A collection `visits` tem list/view rule
 * aberta (risco baseline documentado): este módulo é o ÚNICO caminho
 * público e projeta somente campos agregados/necessários — nunca
 * `tablet_id`, `group_id` interno, `id` de registro, `origin_city` nem
 * rótulos livres de outros grupos (LGPD art. 6º, III; Dec. 099/2026 art. 16).
 *
 * Regras:
 * - `queue_token` opaco (regex `^[a-z0-9]{20,40}$`, ~124 bits emitido por
 *   `SecureIds.short(24)` no check-in) identifica o grupo sem expor PII.
 *   LGPD-9: vida máxima de 24h desde o `arrival_time` do registro âncora
 *   (emissão no check-in); vencido responde `not_found` genérico, mesmo
 *   com o grupo concluído. O lookup por código `G-###` não é token e
 *   segue restrito ao dia BRT.
 * - Lookup alternativo por código efêmero `G-###` + atrativo (mesmo dia BRT).
 * - Posição = nº de grupos distintos (`group_id`) com registro `fila` à
 *   frente, ordenados por `arrival_time` do registro mais antigo da fila.
 * - Estimativa = `grupos_a_frente × mediana_movel(ciclo_local)` onde
 *   `ciclo_local` segue a precedência da ADR 0004 (#371): mediana dos
 *   últimos N=10 `entry_time → exit_time` do atrativo (≥3 amostras
 *   plausíveis) > `places.bath_cycle_minutes` configurado (10–120) >
 *   fallback global unificado `CYCLE_FALLBACK_MINUTES` = 20 min (antes
 *   21, divergente do telão). Exibida como faixa (×0.8 / ×1.25
 *   arredondada em 5 min) — nunca precisão falsa. Buffer de foto não
 *   entra no servidor (emenda 3 da ADR).
 */

import pb from './pb';
import { rethrowIfUnavailable } from './fetch-opts';
import { todayBRTRange, todayBRT } from './tz';
import {
  fetchPublicOffersForPlace,
  type PublicDailyOffer,
} from './daily-offers';
import { isEphemeralGroupCode, toPublicGroupCode } from './ephemeral-code';
import {
  BATH_CYCLE_FALLBACK_MINUTES,
  resolveFallbackBathCycle,
  type BathCyclePlaceRef,
  type BathCycleSource,
} from './bath-cycle';
import type { Place } from './types';

// ── Constantes do contrato ──────────────────────────────────────────────────

/** Teto de vida do token self de fila (LGPD-9): 24h desde a emissão. */
export const QUEUE_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Formato do `queue_token` (ver migration `1795600000_queue01_*`). */
export const QUEUE_TOKEN_RE = /^[a-z0-9]{20,40}$/;

/** Janela móvel de ciclos `entry→exit` usados na mediana (spec §4, N=10). */
export const CYCLE_SAMPLE_SIZE = 10;

/** Fallback global do ciclo (ADR 0004): 20 min, unificado com o telão. */
export const CYCLE_FALLBACK_MINUTES = BATH_CYCLE_FALLBACK_MINUTES;

/**
 * Faixa plausível de um ciclo real na água (min). Fora dela é registro de
 * teste (entrar/sair no mesmo minuto) ou grupo esquecido aberto — não entra
 * na mediana. Com menos de CYCLE_MIN_VALID_SAMPLES ciclos válidos, usa o
 * fallback: uma ou duas amostras não são base para prometer espera.
 */
export const CYCLE_PLAUSIBLE_MIN = 3;
export const CYCLE_PLAUSIBLE_MAX = 180;
export const CYCLE_MIN_VALID_SAMPLES = 3;

/**
 * Ciclo a usar na estimativa, na precedência da ADR 0004 (#371):
 * mediana real com ≥3 amostras plausíveis > `bath_cycle_minutes`
 * configurado do place (10–120, só fervedouro) > fallback de 20 min.
 * `place` ausente/`null`, campo ausente (pré-#370), fora da faixa ou
 * não-fervedouro caem no fallback com segurança. `fromFallback` só é
 * `true` quando o ciclo NÃO é medição real (configurado/fallback),
 * igual ao telão — mediana com 3–9 amostras já é medição do dia.
 */
export function cycleFromSamples(
  samples: number[],
  place?: BathCyclePlaceRef | null,
): { cycleMinutes: number; fromFallback: boolean; source: BathCycleSource } {
  const valid = samples.filter(
    (n) => Number.isFinite(n) && n >= CYCLE_PLAUSIBLE_MIN && n <= CYCLE_PLAUSIBLE_MAX,
  );
  if (valid.length < CYCLE_MIN_VALID_SAMPLES) {
    const fallback = resolveFallbackBathCycle(place);
    return { cycleMinutes: fallback.cycleMinutes, fromFallback: true, source: fallback.source };
  }
  return {
    cycleMinutes: movingMedian(valid, CYCLE_FALLBACK_MINUTES),
    fromFallback: false,
    source: 'measured',
  };
}

/** Faixa de incerteza da estimativa: −20% / +25% sobre a mediana móvel. */
export const ESTIMATE_LOW_FACTOR = 0.8;
export const ESTIMATE_HIGH_FACTOR = 1.25;

/** Granulação mínima exibida (min) — evita precisão falsa. */
export const ESTIMATE_ROUND_MINUTES = 5;

// ── Tipos ───────────────────────────────────────────────────────────────────

/** Projeção mínima do registro legado `visits` usada pelo cálculo. */
export interface QueueVisitRecord {
  id: string;
  group_id: string;
  atrativo: string;
  pax_qty: number;
  status: 'fila' | 'agua' | 'concluido' | string;
  arrival_time: string;
  entry_time: string | null;
  exit_time: string | null;
  group_name?: string | null;
  queue_token?: string | null;
}

/**
 * `unknown`: o grupo existe (QR válido), mas não há registro dele hoje que
 * diga onde está, como um grupo de ontem ainda "na fila" na virada do dia.
 * Nunca se infere "Concluído" sem um registro de conclusão.
 */
export type QueueViewStatus = 'queued' | 'visiting' | 'exited' | 'unknown' | 'not_found';

/**
 * Resposta pública do `/api/fila/posicao` — apenas o necessário para a
 * página do turista. Não contém PII de terceiros nem identificadores
 * internos do PocketBase.
 */
export interface QueuePositionView {
  status: QueueViewStatus;
  /** `G-###` canônico/`G-L###` ou `P-xxxxxxxxxx` — nunca rótulo livre. */
  code: string | null;
  /** Posição 1-based na fila (1 = próximo a entrar). `null` fora da fila. */
  position: number | null;
  groupsAhead: number;
  paxAhead: number;
  /** Faixa de espera em minutos (spec §4). `null` quando fora da fila. */
  estimateMinMinutes: number | null;
  estimateMaxMinutes: number | null;
  /** Mediana móvel do ciclo local usada no cálculo (transparência). */
  cycleMinutes: number;
  /** `true` quando o ciclo não é medição real (configurado do local ou fallback 20). */
  cycleFromFallback: boolean;
  /** Rótulo do atrativo vindo do próprio registro (sem join interno). */
  placeLabel: string | null;
  /** `queue_token` do grupo — permite ao lookup por código usar o QR/push. */
  token: string | null;
  /** Posições que o grupo avançou desde que entrou na fila —
   * `max(0, initialGroupsAhead − groupsAhead)`. É a confirmação de
   * movimento ("a fila está andando") que reduz ansiedade, não a posição
   * absoluta. `0` é resposta válida e honesta para fila parada — nunca
   * confundir com `null`, que indica ausência de dado (`not_found` ou
   * grupo sem registro no dia). Ver `computeQueueMovement`. */
  positionsAdvanced: number | null;
  /** ISO UTC do primeiro ingresso do grupo na fila no dia — base para o
   * cliente exibir "na fila desde 14:32" (converter para BRT com `tz.ts`).
   * Reentrada no mesmo dia ancora no PRIMEIRO arrival (ver
   * `computeQueueMovement`). `null` quando não há registro do grupo. */
  /** EVT-1: programação do dia do atrativo (projeção sanitizada) — o turista
   * vê "hoje tem churrasco/luau" na página da fila. Vazio quando não há. */
  todayEvents: QueueTodayEvent[];
  todayOffers: PublicDailyOffer[];
  updatedAtIso: string;
}

/** Projeção pública sanitizada de `place_events` (EVT-1) — sem ids internos. */
export interface QueueTodayEvent {
  title: string;
  kind: string;
  timeLabel: string;
}

export interface QueueLookupParams {
  token?: string | null;
  code?: string | null;
  place?: string | null;
}

const NOT_FOUND: QueuePositionView = {
  status: 'not_found',
  code: null,
  position: null,
  groupsAhead: 0,
  paxAhead: 0,
  estimateMinMinutes: null,
  estimateMaxMinutes: null,
  cycleMinutes: CYCLE_FALLBACK_MINUTES,
  cycleFromFallback: true,
  placeLabel: null,
  token: null,
  positionsAdvanced: null,
  todayEvents: [],
  todayOffers: [],
  updatedAtIso: new Date().toISOString(),
};

// ── Helpers puros (cobertos por tests/queue-position.test.ts) ───────────────

/** Normaliza entrada do formulário: maiúsculas, trim, `G-###` canônico. */
export function normalizeGroupCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim().toUpperCase();
  // Aceita "042"/"42"/"1000" e normaliza para G-042/G-1000: o teclado do
  // campo é numérico e o app gera até G-1000 no dia.
  const digitsOnly = /^(\d{1,4})$/.exec(t);
  if (digitsOnly) return `G-${digitsOnly[1].padStart(3, '0')}`;
  return isEphemeralGroupCode(t) ? t : null;
}

/** Valida formato do token sem vazar regra interna (spec: regex `^[a-z0-9]{20,40}$`). */
export function isValidQueueToken(token: string | null | undefined): boolean {
  return !!token && QUEUE_TOKEN_RE.test(token.trim());
}

/** Mediana de amostras (min). Lista vazia → `fallback`. */
export function movingMedian(samples: number[], fallback: number): number {
  const xs = samples.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!xs.length) return fallback;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

/** Arredonda para o múltiplo de `step` mais próximo (mínimo `step`). */
function roundStep(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step);
}

/**
 * Faixa de espera em minutos para `groupsAhead` grupos à frente.
 * `groupsAhead = 0` → [0, ~metade do ciclo] ("você é o próximo").
 */
export function estimateRange(
  groupsAhead: number,
  cycleMinutes: number,
): { min: number; max: number } {
  if (groupsAhead <= 0) {
    return { min: 0, max: roundStep(cycleMinutes * 0.5, ESTIMATE_ROUND_MINUTES) };
  }
  const base = groupsAhead * cycleMinutes;
  return {
    min: roundStep(base * ESTIMATE_LOW_FACTOR, ESTIMATE_ROUND_MINUTES),
    max: roundStep(base * ESTIMATE_HIGH_FACTOR, ESTIMATE_ROUND_MINUTES),
  };
}

/** Chave de grupo: `group_id` quando preenchido, senão o `id` do registro. */
function groupKey(v: QueueVisitRecord): string {
  return v.group_id?.trim() || v.id;
}

/** Parse de timestamp PocketBase (`YYYY-MM-DD HH:mm:ss.sssZ` — espaço no
 * lugar de `T`). `null` quando ausente/inválido — nunca NaN silencioso. */
function parsePbTs(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = Date.parse(s.replace(' ', 'T'));
  return Number.isFinite(t) ? t : null;
}

/**
 * Movimento da fila ("a fila está andando") — base de `positionsAdvanced`
 * na view pública. Pura e isoladamente testável.
 *
 * Por que o histórico é reconstruível: o app preserva `arrival_time` nas
 * transições in-place `fila → agua → concluido` e copia o arrival original
 * nos fragmentos de entrada parcial (ver `moveToWater`/`returnToQueue` em
 * `lib/providers/visit_provider.dart`). Todo registro NASCE na fila, logo
 * cada registro do dia carrega o arrival da entrada na fila que o originou,
 * qualquer que seja o status atual.
 *
 * Definição operacional:
 *   `arrival_time` sobre TODOS os registros do grupo, não só os `fila`
 *   atuais: quem já está na água/concluído não tem mais registro `fila`,
 *   mas o arrival da fila original está preservado no próprio registro.
 * - `initialGroupsAhead` = grupos distintos efetivamente NA FILA no momento
 *   do join, com arrival anterior — reconstruído por registro:
 *   `arrival_time < join` E (`status = fila` — nunca saiu — OU `entry_time`
 *   ausente — dado anômalo, inclusão otimista — OU `entry_time > join`,
 *   i.e. o grupo ainda não tinha entrado na água quando você chegou).
 *
 * Casos de borda (aproximações aceitas e documentadas):
 * - REENTRADA no mesmo dia: ancora no PRIMEIRO arrival do dia, mesmo que o
 *   grupo tenha saído e voltado — `positionsAdvanced` mede desde o primeiro
 *   ingresso, não desde a reentrada, e pode incluir movimento ocorrido
 *   enquanto o grupo estava fora da fila. É a definição adotada pela spec;
 *   a alternativa (ancorar no turno atual) exigiria reconstruir turnos por
 *   fragmento e divergiria do contrato.
 * - FILA PARADA: quem estava à frente continua à frente → initial = atual
 *   → `positionsAdvanced = 0`. Zero é resposta válida e honesta — NÃO é
 *   ausência de dado (ausência é `null`, reservado a `not_found`/grupo sem
 *   registro no dia).
 * - GRUPOS QUE SAÍRAM ANTES do join NÃO inflam a contagem: quem entrou na
 *   água antes de você chegar nunca ocupou posição à sua frente durante a
 *   sua espera — por isso a reconstrução filtra por `entry_time` em vez de
 *   contar qualquer arrival anterior do dia.
 * - EMPATES de timestamp (comboio): comparação estrita de "anterior"; o
 *   clamp `max(0, …)` em `computeQueuePosition` absorve o desempate
 *   arbitrário da ordenação da fila.
 */
export function computeQueueMovement(
  dayVisits: QueueVisitRecord[],
  groupId: string,
): { initialGroupsAhead: number | null } {
  let joinMs: number | null = null;
  for (const v of dayVisits) {
    if (groupKey(v) !== groupId) continue;
    const t = parsePbTs(v.arrival_time);
    if (t !== null && (joinMs === null || t < joinMs)) joinMs = t;
  }
  if (joinMs === null) return { initialGroupsAhead: null };

  const ahead = new Set<string>();
  for (const v of dayVisits) {
    const g = groupKey(v);
    if (g === groupId) continue;
    const t = parsePbTs(v.arrival_time);
    if (t === null || t >= joinMs) continue;
    const entryMs = parsePbTs(v.entry_time);
    const inQueueAtJoin =
      v.status === 'fila' || entryMs === null || entryMs > joinMs;
    if (inQueueAtJoin) ahead.add(g);
  }

  return { initialGroupsAhead: ahead.size };
}

/**
 * Computa posição/status de um `groupId` dentro da lista de visitas do dia
 * (já filtrada pelo atrativo, qualquer ordem — a função ordena internamente).
 *
 * `positionsAdvanced` vem de `computeQueueMovement` — o scan
 * de `firstQueueArrival` abaixo NÃO é reutilizado para o movimento porque
 * responde pergunta diferente: ele cobre apenas registros `fila` atuais
 * (posição AGORA), enquanto o movimento precisa do arrival preservado em
 * qualquer status (quem estava na fila QUANDO o grupo entrou). O que se
 * reutiliza é o `groupsAhead` final, na fórmula `max(0, initial − ahead)`.
 */
export function computeQueuePosition(
  dayVisits: QueueVisitRecord[],
  groupId: string,
): {
  status: Exclude<QueueViewStatus, 'not_found'>;
  position: number | null;
  groupsAhead: number;
  paxAhead: number;
  positionsAdvanced: number | null;
} {
  const mine = dayVisits.filter((v) => groupKey(v) === groupId);
  const hasQueued = mine.some((v) => v.status === 'fila');
  const hasWater = mine.some((v) => v.status === 'agua');
  const hasDone = mine.some((v) => v.status === 'concluido');
  const movement = computeQueueMovement(dayVisits, groupId);

  if (!hasQueued && !hasWater && !hasDone) {
    // Sem registro de fila, água ou conclusão hoje: não dá para dizer onde
    // o grupo está. "Concluído" aqui seria inventado.
    return { status: 'unknown', position: null, groupsAhead: 0, paxAhead: 0, positionsAdvanced: null };
  }

  if (!hasQueued) {
    // visiting/exited: o grupo concluiu a travessia da fila — calcula-se
    // igualmente, com `groupsAhead = 0` (não há mais ninguém à frente na
    // espera dele): positionsAdvanced = quantos grupos estavam à frente no
    // join. `null` somente quando o grupo não tem registro no dia.
    return {
      status: hasWater ? 'visiting' : 'exited',
      position: null,
      groupsAhead: 0,
      paxAhead: 0,
      positionsAdvanced:
        movement.initialGroupsAhead === null
          ? null
          : Math.max(0, movement.initialGroupsAhead),
    };
  }

  // Fila = grupos distintos com registro `fila`, ordenados pelo arrival_time
  // do registro de fila mais antigo do grupo (reentrada preserva ordem).
  const firstQueueArrival = new Map<string, number>();
  const paxPerGroup = new Map<string, number>();
  for (const v of dayVisits) {
    if (v.status !== 'fila') continue;
    const g = groupKey(v);
    const t = parsePbTs(v.arrival_time) ?? 0;
    const prev = firstQueueArrival.get(g);
    if (prev === undefined || t < prev) firstQueueArrival.set(g, t);
    paxPerGroup.set(g, (paxPerGroup.get(g) ?? 0) + (v.pax_qty || 0));
  }
  const ordered = Array.from(firstQueueArrival.entries()).sort(
    (a, b) => a[1] - b[1],
  );
  const idx = ordered.findIndex(([g]) => g === groupId);
  const ahead = idx <= 0 ? 0 : idx;
  const paxAhead = ordered
    .slice(0, ahead)
    .reduce((s, [g]) => s + (paxPerGroup.get(g) ?? 0), 0);

  return {
    status: 'queued',
    position: idx < 0 ? null : idx + 1,
    groupsAhead: ahead,
    paxAhead,
    // max(0, …): empates de comboio e inconsistências de dados nunca
    // produzem avanço negativo — o pessimista vê "fila parada" (0), não
    // um número impossível.
    positionsAdvanced:
      movement.initialGroupsAhead === null
        ? null
        : Math.max(0, movement.initialGroupsAhead - ahead),
  };
}

/**
 * Ciclos medidos: descarta os grupos encerrados como *estimado* (ajuste
 * `saida_nao_registrada`). A saída deles é entrada + ciclo configurado no
 * tablet; contá-los faria a mediana devolver a própria configuração, logo
 * quando há poucos ciclos reais (início do dia), e a espera prometida ao
 * turista deixaria de vir do campo.
 */
export function measuredCycles<T extends { id: string }>(
  recent: T[],
  estimatedIds: ReadonlySet<string>,
  limit: number,
): T[] {
  return recent.filter((v) => !estimatedIds.has(v.id)).slice(0, limit);
}

/** Duração (min) de um ciclo `entry_time → exit_time`; `null` se inválida. */
export function cycleDurationMinutes(v: {
  entry_time: string | null;
  exit_time: string | null;
}): number | null {
  if (!v.entry_time || !v.exit_time) return null;
  const a = Date.parse(v.entry_time.replace(' ', 'T'));
  const b = Date.parse(v.exit_time.replace(' ', 'T'));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  return (b - a) / 60000;
}

// ── Fonte de dados (PocketBase) — injetável para testes ─────────────────────

export interface QueueDataSource {
  /** Visitas do dia BRT do atrativo (match exato, case-insensitive no `atrativo`). */
  fetchDayVisits(atrativo: string, range: [string, string]): Promise<QueueVisitRecord[]>;
  /** Registro único dono do `queue_token` (sem filtro de dia — token é único). */
  findByToken(token: string): Promise<QueueVisitRecord | null>;
  /** Últimos ciclos `entry→exit` concluídos do atrativo (mais recentes primeiro). */
  fetchRecentCycles(atrativo: string, limit: number): Promise<QueueVisitRecord[]>;
  /** EVT-1: eventos ativos do dia civil BRT do atrativo (por nome — a
   * collection `place_events` chaveia por place_id, resolvido via `places`). */
  fetchTodayEvents(atrativo: string, todayKey: string): Promise<QueueTodayEvent[]>;
  fetchTodayOffers?(atrativo: string, now?: Date): Promise<PublicDailyOffer[]>;
  /**
   * Place do atrativo para o ciclo configurado (`bath_cycle_minutes`,
   * ADR 0004). Opcional: fonte sem o método (ou place não resolvido)
   * degrada para o fallback de 20 min — a fila é a função crítica.
   */
  fetchPlaceCycle?(atrativo: string): Promise<BathCyclePlaceRef | null>;
}

/** Registro mínimo de `places` para resolver o ciclo configurado. */
export interface PlaceCycleRecord extends BathCyclePlaceRef {
  name: string;
}

function normalizePlaceName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Escolhe o place do atrativo entre candidatos por nome (a `visits`
 * chaveia por texto livre): match exato normalizado vence; sem exato,
 * só aceita candidato único — ambiguidade devolve `null` (fallback
 * 20) em vez de aplicar a configuração de outro atrativo.
 */
export function pickPlaceForCycle(
  candidates: ReadonlyArray<PlaceCycleRecord>,
  atrativo: string,
): PlaceCycleRecord | null {
  const target = normalizePlaceName(atrativo);
  const exact = candidates.filter((c) => normalizePlaceName(c.name) === target);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  return candidates.length === 1 ? candidates[0] : null;
}

function escapeFilter(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export const pocketbaseQueueSource: QueueDataSource = {
  async fetchDayVisits(atrativo, [start, end]) {
    return pb.collection('visits').getFullList<QueueVisitRecord>({
      filter:
        `arrival_time >= "${start}" && arrival_time <= "${end}"` +
        ` && atrativo ~ "${escapeFilter(atrativo)}"` +
        ' && status != "removido"',
      sort: 'arrival_time',
    });
  },

  async findByToken(token) {
    try {
      return await pb
        .collection('visits')
        .getFirstListItem<QueueVisitRecord>(
          `queue_token = "${escapeFilter(token)}"`,
        );
    } catch (err) {
      // Só "não existe" é "não encontrado"; servidor fora sobe (API 503) e
      // o turista vê "tente de novo", não "código errado".
      rethrowIfUnavailable(err, { strict: true });
      return null;
    }
  },

  async fetchRecentCycles(atrativo, limit) {
    // Busca folga para descartar encerramentos estimados sem ficar com
    // menos de `limit` ciclos medidos.
    const res = await pb.collection('visits').getList<QueueVisitRecord>(1, limit * 3, {
      filter:
        `atrativo ~ "${escapeFilter(atrativo)}"` +
        ' && entry_time != null && exit_time != null && status != "removido"',
      sort: '-exit_time',
    });
    let estimated = new Set<string>();
    if (res.items.length > 0) {
      const ids = res.items.map((v) => `target_visit_id = "${escapeFilter(v.id)}"`).join(' || ');
      try {
        const events = await pb
          .collection('manual_adjustment_events')
          .getFullList<{ target_visit_id: string | null }>({
            filter: `reason_category = "saida_nao_registrada" && (${ids})`,
            fields: 'target_visit_id',
          });
        estimated = new Set(events.map((e) => e.target_visit_id ?? '').filter(Boolean));
      } catch {
        // Servidor sem AUD-3: segue com todos os ciclos.
      }
    }
    return measuredCycles(res.items, estimated, limit);
  },

  async fetchTodayEvents(atrativo, todayKey) {
    try {
      // Resolve place_id pelo nome — `visits` chaveia por texto livre e a
      // programação por id canônico. Nome ausente/duplicado → sem eventos
      // (degrada silencioso: a fila é a função crítica, a tag é enriquecimento).
      const place = await pb
        .collection('places')
        .getFirstListItem<{ id: string }>(`name ~ "${escapeFilter(atrativo)}"`)
        .catch(() => null);
      if (!place) return [];
      const res = await pb.collection('place_events').getList(1, 20, {
        filter:
          `place_id = "${place.id}" && event_date = "${todayKey}" && active = true`,
        sort: 'time_label',
      });
      return res.items.map((r) => ({
        title: String((r as Record<string, unknown>).title ?? ''),
        kind: String((r as Record<string, unknown>).kind ?? 'aviso'),
        timeLabel: String((r as Record<string, unknown>).time_label ?? ''),
      }));
    } catch {
      return [];
    }
  },

  async fetchPlaceCycle(atrativo) {
    try {
      // Sem `fields`: antes da migration da #370 o campo não existe no
      // registro e volta ausente — tratado como `null` (fallback 20).
      const candidates = await pb
        .collection('places')
        .getFullList<PlaceCycleRecord>({
          filter: `name ~ "${escapeFilter(atrativo)}" && status = "active"`,
        });
      return pickPlaceForCycle(candidates, atrativo);
    } catch {
      // Place indisponível não derruba a fila: segue no fallback.
      return null;
    }
  },

  async fetchTodayOffers(atrativo) {
    try {
      const place = await pb
        .collection('places')
        .getFirstListItem<Place>(
          `name ~ "${escapeFilter(atrativo)}" && status = "active"`,
        )
        .catch(() => null);
      if (!place) return [];
      return fetchPublicOffersForPlace(place, 'fila_page');
    } catch {
      return [];
    }
  },
};

// ── Resolução pública ───────────────────────────────────────────────────────

/**
 * Resolve a posição pública por `token` OU por `code`+`place` (dia BRT).
 * `source` injetável para testes (default: PocketBase).
 */
export async function resolveQueuePosition(
  params: QueueLookupParams,
  source: QueueDataSource = pocketbaseQueueSource,
  nowDate: Date = new Date(),
): Promise<QueuePositionView> {
  const range = todayBRTRange();
  const now = nowDate.toISOString();

  // 1) Resolve o grupo-alvo e o atrativo.
  let anchor: QueueVisitRecord | null = null;
  let atrativo: string | null = null;
  let targetGroupId: string | null = null;

  const token = params.token?.trim();
  if (isValidQueueToken(token)) {
    anchor = await source.findByToken(token!);
    if (!anchor) return { ...NOT_FOUND, updatedAtIso: now };
    // Teto LGPD-9: token emitido há mais de 24h (arrival do âncora) ou
    // sem timestamp válido não resolve — nem para dizer "concluído".
    const issuedMs = parsePbTs(anchor.arrival_time);
    if (issuedMs === null || issuedMs + QUEUE_TOKEN_MAX_AGE_MS <= nowDate.getTime()) {
      return { ...NOT_FOUND, updatedAtIso: now };
    }
    atrativo = anchor.atrativo;
    targetGroupId = groupKey(anchor);
  } else {
    const code = normalizeGroupCode(params.code);
    const place = params.place?.trim();
    if (!code || !place) return { ...NOT_FOUND, updatedAtIso: now };

    const dayVisits = await source.fetchDayVisits(place, range);
    const candidate = dayVisits.find(
      (v) => isEphemeralGroupCode(v.group_name ?? '') &&
        (v.group_name ?? '').trim().toUpperCase() === code,
    );
    if (!candidate) return { ...NOT_FOUND, updatedAtIso: now };
    anchor = candidate;
    atrativo = candidate.atrativo;
    targetGroupId = groupKey(candidate);
  }

  // 2) Visitas do dia do atrativo + posição do grupo.
  const dayVisits = await source.fetchDayVisits(atrativo, range);
  let pos = computeQueuePosition(dayVisits, targetGroupId);
  // QR de um registro fora do dia: só o próprio registro concluído autoriza
  // "Concluído"; fila ou água de ontem continuam desconhecidos.
  if (pos.status === 'unknown' && anchor.status === 'concluido') {
    pos = { ...pos, status: 'exited' };
  }

  // 3) Ciclo local (ADR 0004): mediana real ≥3 > configurado do place
  //    (`bath_cycle_minutes` 10–120) > fallback 20. A leitura do place
  //    degrada para `null` em qualquer falha — nunca derruba a fila.
  const [recent, placeCycle] = await Promise.all([
    source.fetchRecentCycles(atrativo, CYCLE_SAMPLE_SIZE),
    source.fetchPlaceCycle
      ? source.fetchPlaceCycle(atrativo).catch(() => null)
      : Promise.resolve(null),
  ]);
  const samples = recent
    .map(cycleDurationMinutes)
    .filter((n): n is number => n !== null);
  const { cycleMinutes, fromFallback: cycleFromFallback } = cycleFromSamples(
    samples,
    placeCycle,
  );

  // 4) Estimativa somente enquanto há fila à frente do grupo.
  const est =
    pos.status === 'queued' ? estimateRange(pos.groupsAhead, cycleMinutes) : null;

  return {
    status: pos.status,
    code: toPublicGroupCode(anchor.group_name, targetGroupId),
    position: pos.position,
    groupsAhead: pos.groupsAhead,
    paxAhead: pos.paxAhead,
    estimateMinMinutes: est?.min ?? null,
    estimateMaxMinutes: est?.max ?? null,
    cycleMinutes,
    cycleFromFallback,
    placeLabel: atrativo,
    token: anchor.queue_token ?? (isValidQueueToken(token) ? token! : null),
    positionsAdvanced: pos.positionsAdvanced,
    todayEvents: await source.fetchTodayEvents(atrativo, todayBRT()),
    todayOffers: source.fetchTodayOffers
      ? await source.fetchTodayOffers(atrativo)
      : [],
    updatedAtIso: now,
  };
}
