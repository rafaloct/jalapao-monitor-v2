/**
 * CORS das rotas chamadas pelo Flutter Web do operador hospedado fora do
 * domínio do Hub (ex.: triovia.org/app → jalapao.triovia.org).
 *
 * Allowlist explícita de origens (nunca `*` com Authorization):
 * `OPERATOR_WEB_ORIGINS` (lista separada por vírgula) ou o default
 * triovia.org. Origem fora da lista não recebe header — o navegador
 * bloqueia, que é o comportamento desejado.
 */

const DEFAULT_ORIGINS = ['https://triovia.org', 'https://www.triovia.org'];

export function operatorWebOrigins(
  env: Record<string, string | undefined>,
): string[] {
  const raw = env.OPERATOR_WEB_ORIGINS;
  if (!raw) return DEFAULT_ORIGINS;
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function corsHeadersFor(
  origin: string | null,
  env: Record<string, string | undefined>,
): Record<string, string> {
  if (!origin) return {};
  const normalized = origin.replace(/\/+$/, '');
  if (!operatorWebOrigins(env).includes(normalized)) return {};
  return {
    'Access-Control-Allow-Origin': normalized,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}
