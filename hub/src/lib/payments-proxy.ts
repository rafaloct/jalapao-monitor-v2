import PocketBase from 'pocketbase';

import { decodeSession } from './auth';
import type { RbacUser } from './payments-rbac';

/**
 * PAY-7c — helpers server-side compartilhados pelas rotas proxy.
 * Não é lib pura (faz I/O contra o PB) — por isso não entra nos testes
 * node; as regras puras vivem em pay-api.ts e payments-rbac.ts.
 */

export interface VerifiedSession {
  token: string;
  user: RbacUser & { email: string; name?: string };
}

/**
 * Valida o cookie de sessão contra o PocketBase. O cookie é input hostil
 * (base64 sem assinatura) — role/place_id JAMAIS vêm dele: o token é
 * apresentado ao PB via authRefresh e o registro fresco do usuário é a
 * única fonte de autoridade. Retorna null em qualquer falha.
 */
export async function verifySessionWithPB(
  cookieValue: string | undefined,
  pbUrl: string,
): Promise<VerifiedSession | null> {
  const session = decodeSession(cookieValue);
  if (!session) return null;
  const nowS = Math.floor(Date.now() / 1000);
  if (nowS >= session.exp) return null;

  const pb = new PocketBase(pbUrl);
  pb.autoCancellation(false);
  pb.authStore.save(session.token, null);
  try {
    const fresh = await pb.collection('users').authRefresh();
    const rec = fresh.record as Record<string, unknown>;
    return {
      token: pb.authStore.token,
      user: {
        id: typeof rec.id === 'string' ? rec.id : '',
        email: typeof rec.email === 'string' ? rec.email : '',
        role: typeof rec.role === 'string' ? rec.role : undefined,
        place_id:
          typeof rec.place_id === 'string' && rec.place_id.length > 0 ? rec.place_id : undefined,
        name: typeof rec.name === 'string' && rec.name.length > 0 ? rec.name : undefined,
      },
    };
  } catch {
    return null;
  }
}

/** fetch com timeout — pay-api é interno, falha rápida é melhor que pendurar. */
export async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Chave de dispositivo do pay-api (server-only; nunca NEXT_PUBLIC_).
    const key = process.env.PAY_API_DEVICE_KEY;
    return await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: key ? { 'X-Device-Key': key } : undefined,
    });
  } finally {
    clearTimeout(timer);
  }
}
