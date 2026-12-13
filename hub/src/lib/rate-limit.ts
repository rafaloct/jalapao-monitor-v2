/**
 * H-F01 — limite de taxa por janela fixa, em memória do processo.
 *
 * Lib pura (sem I/O). Protege endpoints públicos contra varredura de códigos
 * (`G-###`) e tokens. Cada instância do hub mantém o próprio contador; em
 * múltiplas réplicas o limite é por réplica.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterS: number;
}

export interface RateLimiter {
  hit(key: string, nowMs: number): RateLimitResult;
}

export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const maxKeys = opts.maxKeys ?? 10_000;
  const windows = new Map<string, { start: number; count: number }>();

  function prune(nowMs: number) {
    windows.forEach((w, k) => {
      if (nowMs - w.start >= opts.windowMs) windows.delete(k);
    });
  }

  return {
    hit(key, nowMs) {
      let w = windows.get(key);
      if (!w || nowMs - w.start >= opts.windowMs) {
        if (!w && windows.size >= maxKeys) prune(nowMs);
        w = { start: nowMs, count: 0 };
        windows.set(key, w);
      }
      w.count += 1;
      const allowed = w.count <= opts.limit;
      return {
        allowed,
        remaining: Math.max(0, opts.limit - w.count),
        retryAfterS: allowed ? 0 : Math.ceil((w.start + opts.windowMs - nowMs) / 1000),
      };
    },
  };
}
