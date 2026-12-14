/**
 * Conta de serviço do Hub no PocketBase — só no servidor.
 *
 * Fase 2 do fechamento do acesso anônimo (docs/product/ATORES-E-JORNADAS.md):
 * quando PB_SERVICE_EMAIL e PB_SERVICE_PASSWORD estão definidas (variáveis
 * sem NEXT_PUBLIC_, nunca vão para o navegador), as leituras feitas no
 * servidor passam a enviar o token dessa conta. Sem elas, nada muda: o Hub
 * segue lendo como anônimo.
 *
 * O token é guardado em memória e renovado quando falta menos de 1 hora
 * para vencer; chamadas simultâneas compartilham o mesmo login.
 */

export interface ServiceCredentials {
  email: string;
  password: string;
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const RENEW_BEFORE_S = 60 * 60;

/** `exp` do JWT, em segundos; null se o token não for legível. */
export function tokenExpiry(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=')));
    return typeof json.exp === 'number' ? json.exp : null;
  } catch {
    return null;
  }
}

export function serviceCredentialsFromEnv(env: NodeJS.ProcessEnv): ServiceCredentials | null {
  const email = env.PB_SERVICE_EMAIL?.trim();
  const password = env.PB_SERVICE_PASSWORD;
  if (!email || !password) return null;
  return { email, password };
}

export class ServiceTokenCache {
  private token: string | null = null;
  private inflight: Promise<string | null> | null = null;

  constructor(
    private readonly baseUrl: string,
    private readonly creds: ServiceCredentials | null,
    private readonly fetcher: Fetcher = (u, i) => fetch(u, i),
    private readonly nowS: () => number = () => Math.floor(Date.now() / 1000),
  ) {}

  /** Token válido da conta de serviço, ou null (sem conta ou servidor fora). */
  async get(): Promise<string | null> {
    if (!this.creds) return null;
    const exp = this.token ? tokenExpiry(this.token) : null;
    if (this.token && exp !== null && exp - this.nowS() > RENEW_BEFORE_S) return this.token;
    if (!this.inflight) {
      this.inflight = this.login().finally(() => {
        this.inflight = null;
      });
    }
    return this.inflight;
  }

  private async login(): Promise<string | null> {
    const creds = this.creds!;
    try {
      const res = await this.fetcher(`${this.baseUrl.replace(/\/$/, '')}/api/collections/users/auth-with-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: creds.email, password: creds.password }),
        cache: 'no-store',
      });
      if (!res.ok) {
        console.error(`[pb-service] login da conta de serviço falhou (HTTP ${res.status})`);
        this.token = null;
        return null;
      }
      const body = (await res.json()) as { token?: unknown };
      this.token = typeof body.token === 'string' ? body.token : null;
      return this.token;
    } catch {
      // Servidor fora: segue anônimo nesta chamada e tenta de novo na próxima.
      return null;
    }
  }
}

/** Mescla o header Authorization sem sobrescrever um já presente. */
export function withAuthorization(
  headers: Record<string, string> | undefined,
  token: string | null,
): Record<string, string> | undefined {
  if (!token) return headers;
  const current = headers ?? {};
  const has = Object.keys(current).some((k) => k.toLowerCase() === 'authorization');
  return has ? current : { ...current, Authorization: token };
}
