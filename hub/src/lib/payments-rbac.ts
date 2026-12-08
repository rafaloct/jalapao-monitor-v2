/**
 * PAY-7c — RBAC do painel de pagamentos.
 *
 * Regra de decisão (spec #167): `agente_arrecadador` só enxerga o próprio
 * `place_id` (o vínculo vem do registro do usuário no PB — nunca do cookie,
 * que é input hostil); `gestor`/`admin` enxergam tudo. Lib pura e testável.
 */

export type PaymentsRole = 'admin' | 'gestor' | 'agente_arrecadador' | string;

export interface RbacUser {
  id: string;
  role?: string;
  place_id?: string;
}

/** Papéis com visão irrestrita de todos os places. */
export const FULL_ACCESS_ROLES: ReadonlySet<string> = new Set(['admin', 'gestor']);

/** true se o papel tem visão irrestrita. */
export function hasFullAccess(role: string | undefined): boolean {
  return typeof role === 'string' && FULL_ACCESS_ROLES.has(role);
}

/**
 * Filtro de place para consultas ao pay-api.
 * Retorna null quando o usuário tem visão total (sem filtro);
 * retorna string com o place vinculado; undefined = sem acesso a nada.
 */
export function placeFilterFor(user: RbacUser): string | null | undefined {
  if (hasFullAccess(user.role)) return null;
  if (user.role === 'agente_arrecadador') {
    // sem vínculo de place, o agente não vê nada — falha fechada
    return user.place_id && user.place_id.length > 0 ? user.place_id : undefined;
  }
  // papel desconhecido: falha fechada
  return undefined;
}

/**
 * Checagem de acesso a um place específico (para endpoints endereçados por
 * place, ex. /oauth/status/:place).
 */
export function canAccessPlace(user: RbacUser, placeId: string): boolean {
  const filter = placeFilterFor(user);
  if (filter === null) return true; // visão total
  if (filter === undefined) return false; // falha fechada
  return filter === placeId;
}

/**
 * Validação do parâmetro `place` vindo de path/query — formato opaco
 * controlado pelo servidor (letras minúsculas, dígitos, `_` e `-`).
 */
export function isValidPlaceId(place: unknown): place is string {
  return typeof place === 'string' && /^[a-z0-9_\-]{2,64}$/.test(place);
}

/** Filtros de data aceitos nas listagens — YYYY-MM-DD estrito. */
export function isValidDateParam(date: unknown): date is string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
}
