/**
 * ACT-1 — chave de ativação trial/demo (docs/operations/ATIVACAO_CHAVE_TRIAL.md).
 *
 * Substitui a instalação manual de MDM no local para o primeiro contato:
 * o atrativo instala o app pela Play Store (faixa de teste), cria/usa a
 * conta dele e digita uma chave curta entregue pela TrioVia (demo day,
 * WhatsApp, presencial). A chave vincula a conta ao `place_id` em período
 * de teste, com expiração, limite de aparelhos e revogação — sem MDM.
 *
 * Segurança:
 * - Formato `JM-XXXX-XXXX-XXXX-XXXX`: 15 símbolos Crockford base32
 *   (75 bits) + 1 símbolo de checksum. Curta para ditar/digitar, longa
 *   demais para força bruta com rate-limit no endpoint.
 * - O servidor NUNCA guarda a chave em claro: só `key_hash`
 *   (sha256, ou HMAC-sha256 com `ACTIVATION_KEY_PEPPER` do ambiente do
 *   Hub — o pepper nunca vai ao repo nem ao cliente) e `key_prefix`
 *   (4 primeiros símbolos, para suporte/auditoria sem revelar a chave).
 * - Erro de resgate é genérico no endpoint (anti-enumeração); o motivo
 *   detalhado fica só no evento de auditoria server-side.
 * - Revogação e expiração são avaliadas no servidor a cada resgate;
 *   o trial expira no menor entre `expires_at` da chave e
 *   resgate + `trial_days`.
 *
 * Lib pura (sem I/O): quem fala com o PocketBase é a rota
 * `hub/src/app/api/ativacao/route.ts` com a conta de serviço.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Alfabeto Crockford base32 (sem I, L, O, U — evita confusão ao ditar). */
export const ACTIVATION_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ACTIVATION_PREFIX = 'JM';
const BODY_LEN = 15; // 15 * 5 bits = 75 bits de entropia
const TOTAL_LEN = BODY_LEN + 1; // + checksum

export type ActivationPlan = 'trial' | 'demo';
export type ActivationKeyStatus = 'active' | 'revoked';
export type HashAlg = 'sha256' | 'hmac-sha256';

export interface ActivationKeyRecord {
  id: string;
  key_hash: string;
  hash_alg: HashAlg;
  key_prefix: string;
  label: string;
  place_id: string;
  plan: ActivationPlan;
  status: ActivationKeyStatus;
  max_devices: number;
  trial_days: number;
  expires_at: string; // ISO UTC
  revoked_at?: string;
}

export interface ActivationRedemptionRecord {
  id: string;
  key_id: string;
  user_id: string;
  place_id: string;
  device_label: string;
  status: 'active' | 'revoked';
  redeemed_at: string;
  trial_expires_at: string;
}

function checksum(body: string): string {
  let acc = 0;
  for (let i = 0; i < body.length; i++) {
    acc = (acc + ACTIVATION_ALPHABET.indexOf(body[i]) * (i + 1)) % 32;
  }
  return ACTIVATION_ALPHABET[acc];
}

/** Gera uma chave nova formatada. Só o servidor/CLI chama; exibida uma vez. */
export function generateActivationKey(rand: (n: number) => Buffer = randomBytes): string {
  const bytes = rand(BODY_LEN);
  let body = '';
  for (let i = 0; i < BODY_LEN; i++) body += ACTIVATION_ALPHABET[bytes[i] % 32];
  return formatActivationKey(body + checksum(body));
}

export function formatActivationKey(compact: string): string {
  const groups = compact.match(/.{1,4}/g) ?? [];
  return `${ACTIVATION_PREFIX}-${groups.join('-')}`;
}

/**
 * Normaliza o que o operador digitou: maiúsculas, sem espaços/hífens,
 * sem o prefixo JM e com O→0, I/L→1 (confusões clássicas ao ditar).
 * Retorna os 16 símbolos compactos ou null se o formato não fecha.
 */
export function normalizeActivationKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.startsWith(ACTIVATION_PREFIX)) s = s.slice(ACTIVATION_PREFIX.length);
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== TOTAL_LEN) return null;
  for (const ch of s) if (!ACTIVATION_ALPHABET.includes(ch)) return null;
  if (checksum(s.slice(0, BODY_LEN)) !== s[BODY_LEN]) return null;
  return s;
}

export function keyPrefix(compact: string): string {
  return compact.slice(0, 4);
}

export function hashActivationKey(
  compact: string,
  pepper?: string | null,
): { hash: string; alg: HashAlg } {
  if (pepper) {
    return {
      hash: createHmac('sha256', pepper).update(compact, 'utf8').digest('hex'),
      alg: 'hmac-sha256',
    };
  }
  return { hash: createHash('sha256').update(compact, 'utf8').digest('hex'), alg: 'sha256' };
}

/** Hashes candidatos para lookup: com pepper (se houver) e sem (legado/CLI). */
export function candidateHashes(compact: string, pepper?: string | null): string[] {
  const out = [hashActivationKey(compact, pepper).hash];
  if (pepper) out.push(hashActivationKey(compact, null).hash);
  return out;
}

export function hashEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}

export type RedeemDenial =
  | 'not_found'
  | 'revoked'
  | 'expired'
  | 'device_limit'
  | 'place_mismatch';

export type RedeemDecision =
  | { allowed: true; idempotent: boolean; trialExpiresAt: string }
  | { allowed: false; reason: RedeemDenial };

/**
 * Decide um resgate. `redemptions` são os resgates ativos da chave.
 * Mesmo usuário + mesmo aparelho = idempotente (reinstalar o app ou
 * trocar de celular no demo não consome vaga nem reinicia o trial).
 * Conta já vinculada a outro place não é roubada pela chave.
 */
export function evaluateRedemption(args: {
  key: ActivationKeyRecord | null;
  redemptions: ActivationRedemptionRecord[];
  userId: string;
  userPlaceId?: string | null;
  deviceLabel: string;
  now: Date;
}): RedeemDecision {
  const { key, redemptions, userId, deviceLabel, now } = args;
  if (!key) return { allowed: false, reason: 'not_found' };
  if (key.status === 'revoked' || key.revoked_at) return { allowed: false, reason: 'revoked' };
  const keyExpiry = Date.parse(key.expires_at);
  if (!Number.isFinite(keyExpiry) || now.getTime() >= keyExpiry) {
    return { allowed: false, reason: 'expired' };
  }
  if (args.userPlaceId && args.userPlaceId !== key.place_id) {
    return { allowed: false, reason: 'place_mismatch' };
  }
  const active = redemptions.filter((r) => r.status === 'active');
  const mine = active.find((r) => r.user_id === userId && r.device_label === deviceLabel);
  if (mine) {
    if (now.getTime() >= Date.parse(mine.trial_expires_at)) {
      return { allowed: false, reason: 'expired' };
    }
    return { allowed: true, idempotent: true, trialExpiresAt: mine.trial_expires_at };
  }
  const maxDevices = Math.max(1, Math.floor(key.max_devices) || 1);
  if (active.length >= maxDevices) return { allowed: false, reason: 'device_limit' };
  const trialDays = Math.max(1, Math.floor(key.trial_days) || 1);
  const trialExpiry = Math.min(keyExpiry, now.getTime() + trialDays * 86_400_000);
  return {
    allowed: true,
    idempotent: false,
    trialExpiresAt: new Date(trialExpiry).toISOString(),
  };
}

/** Trial vigente? Usado para o app/Hub mostrarem "teste até dd/mm". */
export function trialState(
  redemption: Pick<ActivationRedemptionRecord, 'status' | 'trial_expires_at'>,
  now: Date,
): 'active' | 'expired' | 'revoked' {
  if (redemption.status === 'revoked') return 'revoked';
  return now.getTime() < Date.parse(redemption.trial_expires_at) ? 'active' : 'expired';
}
