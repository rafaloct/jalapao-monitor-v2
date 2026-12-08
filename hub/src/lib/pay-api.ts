/**
 * PAY-7c — construção de requisições ao pay-api (FastAPI interno).
 *
 * Lib pura: monta query strings validadas conforme o contrato real de
 * `ops/pay-api/app/routers/{orders,tickets,oauth}.py`. O fetch em si fica
 * nas API routes (server-side apenas — o pay-api não tem auth nem CORS,
 * logo nunca pode ser chamado direto do browser).
 */

/** Base do pay-api — configurável por ambiente, default rede docker. */
export function payApiBaseUrl(env: Record<string, string | undefined>): string {
  const raw = env.PAY_API_INTERNAL_URL || 'http://pay-api:8000';
  return raw.replace(/\/+$/, '');
}

export function isValidPlaceKey(place: unknown): place is string {
  return typeof place === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(place);
}

const VALID_ORDER_STATUS = new Set([
  'awaiting',
  'paid',
  'external_confirmed',
  'cancelled',
  'expired',
  'refunded',
]);

const VALID_MODULES = new Set(['cardapio', 'diaria', 'ticket']);

const VALID_METHODS = new Set(['mp_link', 'dinheiro', 'pix', 'externo']);

export interface OrdersQuery {
  place: string;
  module?: string;
  status?: string;
  method?: string;
  limit?: number;
  offset?: number;
}

/** Serializa query de GET /orders — place é obrigatório no pay-api. */
export function buildOrdersQuery(q: OrdersQuery): string {
  const params = new URLSearchParams();
  params.set('place_id', q.place);
  if (q.module && VALID_MODULES.has(q.module)) params.set('module', q.module);
  if (q.status && VALID_ORDER_STATUS.has(q.status)) params.set('status', q.status);
  if (q.method && VALID_METHODS.has(q.method)) params.set('method', q.method);
  if (typeof q.limit === 'number' && Number.isInteger(q.limit) && q.limit >= 1 && q.limit <= 200) {
    params.set('limit', String(q.limit));
  }
  if (typeof q.offset === 'number' && Number.isInteger(q.offset) && q.offset >= 0) {
    params.set('offset', String(q.offset));
  }
  return `?${params.toString()}`;
}

/** ISO datetime estrito tolerante a segundos faltantes — entrada do painel. */
export function isValidIsoDatetime(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(v);
}

export interface LedgerQuery {
  place: string;
  since?: string;
  until?: string;
}

/** Serializa query de GET /orders/ledger — since/until são datetime ISO. */
export function buildLedgerQuery(q: LedgerQuery): string {
  const params = new URLSearchParams();
  params.set('place_id', q.place);
  if (isValidIsoDatetime(q.since)) params.set('since', q.since as string);
  if (isValidIsoDatetime(q.until)) params.set('until', q.until as string);
  return `?${params.toString()}`;
}

export interface TicketsQuery {
  place: string;
  order_ref?: string;
  limit?: number;
}

/** Serializa query de GET /tickets — order_ref opaco alfanumérico. */
export function buildTicketsQuery(q: TicketsQuery): string {
  const params = new URLSearchParams();
  params.set('place_id', q.place);
  if (q.order_ref && /^[a-zA-Z0-9_\-]{4,64}$/.test(q.order_ref)) {
    params.set('order_ref', q.order_ref);
  }
  if (typeof q.limit === 'number' && Number.isInteger(q.limit) && q.limit >= 1 && q.limit <= 200) {
    params.set('limit', String(q.limit));
  }
  return `?${params.toString()}`;
}

/** Timeout do proxy — pay-api é interno, falha rápida é melhor que pendurar. */
export const PAY_API_TIMEOUT_MS = 8000;
