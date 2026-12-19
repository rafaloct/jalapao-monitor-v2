import type { Place } from './types';

/**
 * Ciclo de banho do fervedouro (ADR 0004, #371) — regra única do Hub
 * (`/tv`, painel e `/fila`), para os três não divergirem de novo:
 *
 *   1. mediana real dos ciclos concluídos (≥3 amostras plausíveis) —
 *      calculada em `tv-metrics.ts` / `queue-position.ts`;
 *   2. `places.bath_cycle_minutes` configurado (10–120 min, #370);
 *   3. fallback global unificado de 20 min (a fila pública usava 21).
 *
 * O buffer de foto (`photoBufferMinutes`) NÃO entra no servidor
 * (emenda 3 da ADR): permanece configuração local do tablet e não
 * participa desta precedência.
 */

/** Fallback global quando não há mediana real nem configuração válida. */
export const BATH_CYCLE_FALLBACK_MINUTES = 20;

/** Faixa aceita de `places.bath_cycle_minutes` (piso 10 aprovado na ADR). */
export const BATH_CYCLE_CONFIGURED_MIN_MINUTES = 10;
export const BATH_CYCLE_CONFIGURED_MAX_MINUTES = 120;

/** Origem do ciclo exibido — fallback nunca finge ser medição do dia. */
export type BathCycleSource = 'measured' | 'configured' | 'fallback';

/**
 * Projeção mínima do place para resolver o ciclo. `bath_cycle_minutes`
 * é `unknown` de propósito: antes da migration da #370 o campo não
 * existe no registro (ausente/`undefined`) e o Hub precisa tratar
 * ausência, `null` e qualquer valor fora do contrato sem quebrar.
 */
export type BathCyclePlaceRef = Pick<Place, 'type'> & {
  bath_cycle_minutes?: unknown;
};

/**
 * Ciclo configurado válido do place, ou `null` quando não se aplica:
 * não-fervedouro (sem ciclo de banho, mesmo se o campo vier preenchido),
 * campo ausente/`null` (legado ou pré-#370), não inteiro ou fora de
 * 10–120 min. Valor inválido é ignorado — nunca clampado — para um
 * cadastro errado não virar regra silenciosa no telão/fila.
 */
export function configuredBathCycleMinutes(
  place?: BathCyclePlaceRef | null,
): number | null {
  if (!place || place.type !== 'fervedouro') return null;
  const value = place.bath_cycle_minutes;
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (
    value < BATH_CYCLE_CONFIGURED_MIN_MINUTES ||
    value > BATH_CYCLE_CONFIGURED_MAX_MINUTES
  ) {
    return null;
  }
  return value;
}

/**
 * Degraus 2–3 da precedência (sem amostras reais suficientes): ciclo
 * configurado do local quando válido, senão o fallback global de
 * 20 min. Para não-fervedouro devolve o fallback como placeholder
 * numérico — quem exibe ciclo só o faz para fervedouro.
 */
export function resolveFallbackBathCycle(
  place?: BathCyclePlaceRef | null,
): { cycleMinutes: number; source: Exclude<BathCycleSource, 'measured'> } {
  const configured = configuredBathCycleMinutes(place);
  if (configured !== null) {
    return { cycleMinutes: configured, source: 'configured' };
  }
  return { cycleMinutes: BATH_CYCLE_FALLBACK_MINUTES, source: 'fallback' };
}
