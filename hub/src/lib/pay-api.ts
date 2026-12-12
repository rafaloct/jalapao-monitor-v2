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

/** Item de pedido por categoria de ingresso (PAY-9). Preço congelado no pedido. */
export interface OrderItem {
  product: string;
  category: string;
  unit_cents: number;
  qty: number;
  subtotal_cents: number;
}

const CATEGORY_ORDER = ['inteira', 'meia', 'isento', 'pacote'];

const CATEGORY_LABEL: Record<string, string> = {
  inteira: 'Inteira',
  meia: 'Meia',
  isento: 'Isento',
  pacote: 'Pacote',
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABEL[category] ?? category;
}

/** Agrupa itens por categoria (ordem inteira → meia → isento → pacote → outras). */
export function groupItemsByCategory(
  items: unknown,
): { category: string; qty: number; gross_cents: number }[] {
  if (!Array.isArray(items)) return [];
  const acc = new Map<string, { qty: number; gross_cents: number }>();
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const it = raw as Partial<OrderItem>;
    const category = typeof it.category === 'string' && it.category ? it.category : 'inteira';
    const qty = typeof it.qty === 'number' ? it.qty : 0;
    const sub =
      typeof it.subtotal_cents === 'number'
        ? it.subtotal_cents
        : (typeof it.unit_cents === 'number' ? it.unit_cents : 0) * qty;
    const cur = acc.get(category) ?? { qty: 0, gross_cents: 0 };
    cur.qty += qty;
    cur.gross_cents += sub;
    acc.set(category, cur);
  }
  const rank = (c: string) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i < 0 ? CATEGORY_ORDER.length : i;
  };
  return Array.from(acc.entries())
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([category, v]) => ({ category, ...v }));
}

/**
 * Resumo curto para a tabela de cobranças: `Inteira 2× · Meia 1× · Isento 2×`.
 * Pedidos antigos (sem `items`) devolvem string vazia.
 */
export function summarizeOrderItems(items: unknown): string {
  return groupItemsByCategory(items)
    .map((g) => `${categoryLabel(g.category)} ${g.qty}×`)
    .join(' · ');
}
