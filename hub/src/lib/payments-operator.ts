/**
 * Proxy de pagamentos do operador web (Flutter Web em triovia.org).
 *
 * O navegador nunca chama o pay-api direto: ele não tem CORS e a
 * `X-Device-Key` viraria segredo público no bundle. Esta lib pura define
 * a allowlist exata de rotas que o app do operador usa e o escopo de
 * place por papel; a rota injeta a chave server-side.
 *
 * Fail-closed: papel desconhecido ou conta sem vínculo de place não
 * acessa nada; rota fora da allowlist não existe (404).
 */

export interface OperatorUser {
  id: string;
  role?: string;
  place_id?: string;
}

const FULL_ACCESS_ROLES = new Set(['admin', 'gestor', 'coordenador']);
const SCOPED_ROLES = new Set(['operador', 'gerente', 'agente_arrecadador']);

export type OperatorRouteKind =
  | 'create_order'
  | 'list_orders'
  | 'get_order'
  | 'confirm_external'
  | 'issue_ticket'
  | 'verify_ticket'
  | 'place_pubkey';

export interface OperatorRoute {
  kind: OperatorRouteKind;
  /** Caminho upstream no pay-api (sem query). */
  upstreamPath: string;
  /** Place vem do corpo/query e precisa casar com o escopo. */
  placeFrom: 'body' | 'query' | 'path' | 'order_ref' | 'ticket_payload';
}

const REF_RE = /^[A-Za-z0-9_-]{4,80}$/;
// Segmentos reservados do pay-api que não são order_ref (ex.: GET
// /orders/ledger e /orders/statement são livro-razão e extrato, nunca
// acessíveis pelo operador web).
const RESERVED_ORDER_SEGMENTS = new Set(['ledger', 'statement']);
const PLACE_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Allowlist método+segmentos → rota upstream. `null` = não existe. */
export function matchOperatorRoute(
  method: string,
  segments: string[],
): OperatorRoute | null {
  const [a, b, c] = segments;
  if (segments.length === 1 && a === 'orders') {
    if (method === 'POST')
      return { kind: 'create_order', upstreamPath: '/orders', placeFrom: 'body' };
    if (method === 'GET')
      return { kind: 'list_orders', upstreamPath: '/orders', placeFrom: 'query' };
    return null;
  }
  if (
    segments.length === 2 &&
    a === 'orders' &&
    REF_RE.test(b) &&
    !RESERVED_ORDER_SEGMENTS.has(b)
  ) {
    if (method === 'GET')
      return {
        kind: 'get_order',
        upstreamPath: `/orders/${b}`,
        placeFrom: 'order_ref',
      };
    return null;
  }
  if (
    segments.length === 3 &&
    a === 'orders' &&
    REF_RE.test(b) &&
    !RESERVED_ORDER_SEGMENTS.has(b) &&
    c === 'confirm-external' &&
    method === 'POST'
  ) {
    return {
      kind: 'confirm_external',
      upstreamPath: `/orders/${b}/confirm-external`,
      placeFrom: 'order_ref',
    };
  }
  if (segments.length === 2 && a === 'tickets' && b === 'issue' && method === 'POST') {
    return { kind: 'issue_ticket', upstreamPath: '/tickets/issue', placeFrom: 'body' };
  }
  if (segments.length === 2 && a === 'tickets' && b === 'verify' && method === 'POST') {
    return {
      kind: 'verify_ticket',
      upstreamPath: '/tickets/verify',
      placeFrom: 'ticket_payload',
    };
  }
  if (
    segments.length === 4 &&
    a === 'tickets' &&
    b === 'places' &&
    PLACE_RE.test(c) &&
    segments[3] === 'pubkey' &&
    method === 'GET'
  ) {
    return {
      kind: 'place_pubkey',
      upstreamPath: `/tickets/places/${c}/pubkey`,
      placeFrom: 'path',
    };
  }
  return null;
}

/**
 * Escopo de place do usuário:
 * - `null` = acesso total (admin/gestor/coordenador);
 * - string = só aquele place (operador/gerente/agente vinculado);
 * - `undefined` = sem acesso (fail-closed).
 */
export function operatorPlaceScope(
  user: OperatorUser,
): string | null | undefined {
  if (user.role && FULL_ACCESS_ROLES.has(user.role)) return null;
  if (user.role && SCOPED_ROLES.has(user.role)) {
    return user.place_id && PLACE_RE.test(user.place_id)
      ? user.place_id
      : undefined;
  }
  return undefined;
}

/** O place pedido está dentro do escopo? */
export function placeInScope(
  scope: string | null | undefined,
  requestedPlace: unknown,
): boolean {
  if (scope === undefined) return false;
  if (scope === null) return true;
  return typeof requestedPlace === 'string' && requestedPlace === scope;
}
