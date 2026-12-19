/**
 * PAY-7b — autenticação do hub contra a collection `users` do PocketBase.
 *
 * Lib pura e testável (sem I/O): codificação do cookie de sessão, validação
 * de entrada e regras de expiração. O I/O (authWithPassword) fica nas API
 * routes em `src/app/api/auth/*`.
 *
 * Decisão: sessão em cookie httpOnly com payload base64url(JSON) contendo
 * o token PB + modelo do usuário + expiração. O token PB em si já é um JWT
 * assinado pelo servidor PocketBase — o middleware não precisa validar a
 * assinatura (quem valida é o PB no primeiro uso server-side); o middleware
 * apenas exige presença, integridade estrutural e exp não decorrida.
 */

export const AUTH_COOKIE = 'jm_pb_auth';

/** Sessão mais curta que o token PB (que dura dias): renovada a cada login. */
export const SESSION_MAX_AGE_S = 60 * 60 * 12; // 12h de expediente de campo

/**
 * LGPD-8: papéis com MFA obrigatório (admin, coordenador e contas com
 * acesso a pagamento — `gestor`/`agente_arrecadador` no RBAC de
 * pagamentos). Espelha a regra `mfa.rule` da migration
 * `1798800000_lgpd8_mfa_preset` e de `ops/pocketbase/ativar-mfa.py`.
 * Operador de tablet fica fora (pareamento + token revogável).
 */
export const MFA_ROLES: ReadonlySet<string> = new Set([
  'admin',
  'coordenador',
  'gestor',
  'agente_arrecadador',
]);

/** Sessão web curta para papel privilegiado (LGPD-8). */
export const PRIVILEGED_SESSION_MAX_AGE_S = 60 * 60 * 8; // 8h

/**
 * Janela de reautenticação para ação sensível (LGPD-8): a sessão precisa
 * ter sido autenticada há no máximo isto; fora da janela, novo login
 * (senha + MFA quando ativo) antes da ação.
 */
export const REAUTH_MAX_AGE_S = 60 * 30; // 30 min

export function sessionMaxAgeForRole(role: string | undefined): number {
  return role && MFA_ROLES.has(role)
    ? PRIVILEGED_SESSION_MAX_AGE_S
    : SESSION_MAX_AGE_S;
}

export interface SessionModel {
  id: string;
  email: string;
  role?: string;
  place_id?: string;
  name?: string;
}

export interface SessionPayload {
  token: string;
  model: SessionModel;
  /** unix seconds — expiração da sessão do hub (não a do JWT PB). */
  exp: number;
  /**
   * unix seconds — instante da autenticação (login). Base da janela de
   * reautenticação sensível. Ausente em cookies pré-LGPD-8: a sessão
   * continua válida até `exp`, mas ação sensível exige novo login.
   */
  iat?: number;
}

// Codec base64url isomórfico — funciona em Node (API routes) e no edge
// runtime do middleware, onde `Buffer` não existe. UTF-8 via TextEncoder/
// TextDecoder (globais em ambos os runtimes).
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToB64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) out += B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)];
    if (i + 2 < bytes.length) out += B64_ALPHABET[b2 & 63];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function b64urlToBytes(input: string): Uint8Array {
  const clean = input.replace(/-/g, '+').replace(/_/g, '/');
  const bytes: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const ch of clean) {
    const v = B64_ALPHABET.indexOf(ch);
    if (v === -1) throw new Error('base64 inválido');
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acc >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

function b64urlEncode(input: string): string {
  return bytesToB64url(new TextEncoder().encode(input));
}

function b64urlDecode(input: string): string {
  return new TextDecoder().decode(b64urlToBytes(input));
}

/** Serializa o payload de sessão para o valor do cookie. */
export function encodeSession(payload: SessionPayload): string {
  return b64urlEncode(JSON.stringify(payload));
}

/**
 * Parse estrito do cookie. Retorna null para qualquer desvio — entrada de
 * cookie é input hostil (cliente controla o valor).
 */
export function decodeSession(raw: string | null | undefined): SessionPayload | null {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.length > 8192) return null;
  if (!/^[A-Za-z0-9\-_]+$/.test(raw)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(b64urlDecode(raw));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const p = parsed as Record<string, unknown>;
  if (typeof p.token !== 'string' || p.token.length < 10) return null;
  if (typeof p.exp !== 'number' || !Number.isFinite(p.exp)) return null;
  const model = p.model as Record<string, unknown> | undefined;
  if (!model || typeof model !== 'object') return null;
  if (typeof model.id !== 'string' || model.id.length === 0) return null;
  if (typeof model.email !== 'string') return null;
  return {
    token: p.token,
    exp: p.exp,
    ...(typeof p.iat === 'number' && Number.isFinite(p.iat) ? { iat: p.iat } : {}),
    model: {
      id: model.id,
      email: model.email,
      role: typeof model.role === 'string' ? model.role : undefined,
      place_id: typeof model.place_id === 'string' ? model.place_id : undefined,
      name: typeof model.name === 'string' ? model.name : undefined,
    },
  };
}

/** true se a sessão já expirou no instante `nowS` (unix seconds). */
export function isSessionExpired(session: Pick<SessionPayload, 'exp'>, nowS: number): boolean {
  return nowS >= session.exp;
}

/**
 * Autenticação recente o bastante para ação sensível (LGPD-8). Sem `iat`
 * (cookie legado) ou com `iat` no futuro além de folga de relógio, não é
 * fresca — fail-closed, exige novo login.
 */
export function isReauthFresh(
  session: Pick<SessionPayload, 'iat'>,
  nowS: number,
  maxAgeS: number = REAUTH_MAX_AGE_S,
): boolean {
  if (typeof session.iat !== 'number' || !Number.isFinite(session.iat)) return false;
  const age = nowS - session.iat;
  return age >= -60 && age <= maxAgeS;
}

/**
 * Extrai o `mfaId` do desafio MFA do PocketBase: com MFA ativo para o
 * papel, `authWithPassword` falha 401 com `{ mfaId }` no corpo (provado
 * contra PB 0.40.6 efêmero) e o segundo fator é o OTP por e-mail
 * (`requestOTP` + `authWithOTP` com `mfaId` no corpo). Qualquer outro
 * erro devolve null — credencial inválida não vira oráculo.
 */
export function extractMfaId(err: unknown): string | null {
  const response = (err as { response?: unknown } | null)?.response;
  if (!response || typeof response !== 'object') return null;
  const mfaId = (response as Record<string, unknown>).mfaId;
  return typeof mfaId === 'string' && /^[a-z0-9]{10,32}$/.test(mfaId) ? mfaId : null;
}

/** Validação do segundo fator (OTP por e-mail). Erro ou null. */
export function validateMfaInput(
  otpId: unknown,
  code: unknown,
  mfaId: unknown,
): string | null {
  if (typeof otpId !== 'string' || !/^[a-z0-9]{10,32}$/.test(otpId)) {
    return 'Código inválido. Faça login de novo.';
  }
  if (typeof mfaId !== 'string' || !/^[a-z0-9]{10,32}$/.test(mfaId)) {
    return 'Código inválido. Faça login de novo.';
  }
  if (typeof code !== 'string' || !/^\d{6,10}$/.test(code.trim())) {
    return 'Informe o código recebido por e-mail.';
  }
  return null;
}

/**
 * Sessão utilizável = parse válido + não expirada. É o check do middleware.
 */
export function isSessionActive(raw: string | null | undefined, nowS: number): boolean {
  const session = decodeSession(raw);
  if (!session) return false;
  return !isSessionExpired(session, nowS);
}

/** Validação de entrada do formulário de login. Retorna mensagem de erro ou null. */
export function validateLoginInput(email: unknown, password: unknown): string | null {
  if (typeof email !== 'string' || typeof password !== 'string') {
    return 'E-mail e senha são obrigatórios.';
  }
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return 'E-mail inválido.';
  // validação deliberadamente simples — o PB é a autoridade final
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'E-mail inválido.';
  if (password.length === 0) return 'Senha é obrigatória.';
  if (password.length > 256) return 'Senha inválida.';
  return null;
}

/** Sanitiza o parâmetro `next` do redirect pós-login — só paths internos. */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string') return '/pagamentos';
  if (!next.startsWith('/') || next.startsWith('//')) return '/pagamentos';
  if (next.length > 200) return '/pagamentos';
  return next;
}

/** Monta o payload de sessão a partir do token PB + record do usuário autenticado. */
export function buildSession(
  token: string,
  record: { id?: unknown; email?: unknown; role?: unknown; place_id?: unknown; name?: unknown },
  nowS: number,
): SessionPayload {
  return {
    token,
    iat: nowS,
    exp: nowS + sessionMaxAgeForRole(
      typeof record.role === 'string' ? record.role : undefined,
    ),
    model: {
      id: typeof record.id === 'string' ? record.id : '',
      email: typeof record.email === 'string' ? record.email : '',
      role: typeof record.role === 'string' ? record.role : undefined,
      place_id: typeof record.place_id === 'string' && record.place_id.length > 0 ? record.place_id : undefined,
      name: typeof record.name === 'string' && record.name.length > 0 ? record.name : undefined,
    },
  };
}
