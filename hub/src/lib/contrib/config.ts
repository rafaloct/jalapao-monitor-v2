/**
 * Configuração das contribuições públicas (variáveis do serviço no Dokploy;
 * segredos guardados no Secret Manager). Sem Turnstile ou sem conta de
 * serviço, o envio fica desligado e o botão nem aparece.
 */
import { createHash } from 'node:crypto';

export interface ContribConfig {
  turnstileSiteKey: string;
  turnstileSecret: string;
  visionApiKey: string | null;
  salt: string;
}

export function contribConfig(env: NodeJS.ProcessEnv = process.env): ContribConfig | null {
  const site = env.TURNSTILE_SITE_KEY?.trim();
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const service = env.PB_SERVICE_EMAIL?.trim() && env.PB_SERVICE_PASSWORD;
  if (!site || !secret || !service) return null;
  return {
    turnstileSiteKey: site,
    turnstileSecret: secret,
    visionApiKey: env.GOOGLE_VISION_API_KEY?.trim() || null,
    salt: env.CONTRIB_SALT?.trim() || `jm:${env.PB_SERVICE_PASSWORD}`,
  };
}

/** Só a chave pública do Turnstile, para a página (null = envio desligado). */
export function publicContribSiteKey(env: NodeJS.ProcessEnv = process.env): string | null {
  return contribConfig(env)?.turnstileSiteKey ?? null;
}

export function hashDevice(salt: string, deviceId: string): string {
  return createHash('sha256').update(`${salt}:${deviceId}`).digest('hex');
}

/** Limite por IP em memória (por processo; o limite por aparelho é o principal). */
export class IpLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly max: number,
    private readonly windowMs = 24 * 3600 * 1000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  allow(ip: string | null): boolean {
    const key = ip ?? 'sem-ip';
    const t = this.now();
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      return false;
    }
    list.push(t);
    this.hits.set(key, list);
    if (this.hits.size > 50_000) this.hits.clear();
    return true;
  }
}

export function clientIp(headers: Headers): string | null {
  const xff = headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim() || null;
  return headers.get('x-real-ip');
}
