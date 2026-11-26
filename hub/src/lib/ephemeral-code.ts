/**
 * Sanitização de códigos efêmeros de grupo no Hub público (AUD-3) e
 * identificadores de projeção pública/pesquisa (PRIV-01).
 *
 * Fundamentação:
 * - LGPD (Lei nº 13.709/2018, art. 6º, III — necessidade/minimização):
 *   nenhum rótulo livre com nome ou sobrenome ("Família Veredas", "Casal Mangaba"
 *   etc.) é exibido ou exportado pelo painel público.
 * - LGPD art. 13 §4º (pesquisa): identificadores públicos não podem ser
 *   reversíveis por tabela arco-íris. FNV-1a (hash não criptográfico) foi
 *   substituído por HMAC-SHA256 com salt rotativo diário (PRIV-01).
 * - Decreto Municipal de Mateiros nº 099/2026, art. 16.
 * - k-anonymity (Sweeney): atrativos de baixa capacidade (fervedouros ~10
 *   vagas) não expõem timestamps individuais exatos na camada pública —
 *   horários são agregados em janelas de 30 min (PUBLIC_TIME_BUCKET_MIN).
 *
 * Comportamento:
 * - `G-###` permanece apenas como rótulo efêmero diário de operação (guarita).
 * - Códigos canônicos (`G-001`, `G-014`) e mascarados legados já persistidos
 *   (`G-L042`) passam intactos.
 * - Qualquer outro rótulo vira identificador público `P-xxxxxxxxxx`
 *   (10 hex iniciais de HMAC-SHA256(seed) sob o salt do dia). O salt é
 *   aleatório, gerado por dia BRT e nunca sai do dispositivo do visualizador:
 *   o mesmo registro projeta o mesmo `P-...` durante o dia e um `P-...`
 *   diferente no dia seguinte, sem vínculo determinístico reversível.
 */

import { TZ, todayBRT } from './tz';

const CANONICAL_RE = /^G-\d{3,}$/;
const MASKED_LEGACY_RE = /^G-L\d{3}$/;
const PUBLIC_ID_RE = /^P-[0-9a-f]{10}$/i;

/**
 * Capacidade instantânea máxima (pax) para um atrativo ser tratado como
 * "baixa capacidade" na projeção pública (janela de agregação temporal).
 */
export const PUBLIC_LOW_CAPACITY_MAX_PAX = 15;

/** Janela de agregação temporal (min) para atrativos de baixa capacidade. */
export const PUBLIC_TIME_BUCKET_MIN = 30;

export function isEphemeralGroupCode(value: string | null | undefined): boolean {
  if (!value) return false;
  return CANONICAL_RE.test(value.trim().toUpperCase());
}

/** `true` quando a capacidade instantânea exige agregação temporal pública. */
export function isLowCapacityAttraction(
  capacity: number | null | undefined,
): boolean {
  return typeof capacity === 'number' && capacity > 0 && capacity <= PUBLIC_LOW_CAPACITY_MAX_PAX;
}

// ── SHA-256 + HMAC-SHA256 (implementação síncrona, isomórfica browser/Node) ──

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Bytes(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const paddedLen = (((data.length + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[data.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000));
  dv.setUint32(paddedLen - 4, bitLen >>> 0);

  const w = new Int32Array(64);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

  for (let block = 0; block < paddedLen; block += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getInt32(block + i * 4);
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 =
        (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) | 0;
      const s1 =
        (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) | 0;
      w[i] = (s1 + w[i - 7] + s0 + w[i - 16]) | 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 =
        (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) | 0;
      const ch = ((e & f) ^ (~e & g)) | 0;
      const t1 = (h + s1 + ch + SHA256_K[i] + w[i]) | 0;
      const s0 =
        (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) | 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) | 0;
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }

    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }

  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < 8; i++) odv.setInt32(i * 4, hs[i]);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** HMAC-SHA256(key=utf8(key), msg=utf8(message)) em hex — paridade com Dart `package:crypto`. */
export function hmacSha256Hex(key: string, message: string): string {
  const enc = new TextEncoder();
  let k: Uint8Array = new Uint8Array(enc.encode(key));
  if (k.length > 64) k = sha256Bytes(k);
  const pad = new Uint8Array(64);
  pad.set(k);
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    ipad[i] = pad[i] ^ 0x36;
    opad[i] = pad[i] ^ 0x5c;
  }
  const msg = enc.encode(message);
  const inner = new Uint8Array(64 + msg.length);
  inner.set(ipad);
  inner.set(msg, 64);
  const innerHash = sha256Bytes(inner);
  const outer = new Uint8Array(96);
  outer.set(opad);
  outer.set(innerHash, 64);
  return bytesToHex(sha256Bytes(outer));
}

// ── Salt público rotativo diário (PRIV-01) ────────────────────────────────────

const PUBLIC_SALT_STORAGE_KEY = 'jalapao_pub_salt_v1';
const saltCache = new Map<string, string>();

function secureRandomHex(byteCount = 16): string {
  const buf = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

/**
 * Salt diário (BRT) da projeção pública. No navegador persiste em
 * `localStorage` (estável entre reloads do mesmo dia); fora do navegador
 * (SSR/testes) usa cache em memória por dia. Gerado com entropia segura e
 * nunca transmitido — cada visualizador tem seu próprio salt.
 */
export function getPublicIdSalt(dayKey: string = todayBRT()): string {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(PUBLIC_SALT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { date?: string; salt?: string };
        if (
          parsed.date === dayKey &&
          typeof parsed.salt === 'string' &&
          parsed.salt.length >= 32
        ) {
          return parsed.salt;
        }
      }
      const salt = secureRandomHex();
      localStorage.setItem(
        PUBLIC_SALT_STORAGE_KEY,
        JSON.stringify({ date: dayKey, salt }),
      );
      return salt;
    } catch {
      // storage indisponível → cai no cache em memória por dia
    }
  }
  const cached = saltCache.get(dayKey);
  if (cached) return cached;
  const salt = secureRandomHex();
  if (saltCache.size >= 8) saltCache.clear();
  saltCache.set(dayKey, salt);
  return salt;
}

// ── Identificadores públicos (PRIV-01) ────────────────────────────────────────

/**
 * Identificador público/pesquisa de um registro: `P-` + 10 hex iniciais de
 * HMAC-SHA256(seed) sob o salt diário. Não reversível e sem vínculo
 * determinístico entre dias (o salt rota a cada dia BRT).
 */
export function publicGroupId(seed: string, salt: string): string {
  return `P-${hmacSha256Hex(salt, seed).slice(0, 10)}`;
}

/** `publicGroupId` resolvendo o salt do dia automaticamente. */
export function publicRecordId(recordId: string, salt?: string): string {
  return publicGroupId(recordId, salt ?? getPublicIdSalt());
}

/**
 * Converte qualquer rótulo de grupo/hóspede em código seguro para o Hub.
 * `G-###`/`G-L###`/`P-...` passam intactos; rótulos livres recebem
 * identificador `P-...` via HMAC-SHA256 + salt diário (PRIV-01).
 * Retorna `null` somente quando nem rótulo nem `fallbackId` existem.
 */
export function toPublicGroupCode(
  rawLabel: string | null | undefined,
  fallbackId?: string | null,
  opts?: { salt?: string },
): string | null {
  const trimmed = rawLabel?.trim();
  if (trimmed) {
    const upper = trimmed.toUpperCase();
    if (CANONICAL_RE.test(upper) || MASKED_LEGACY_RE.test(upper)) {
      return upper;
    }
    if (PUBLIC_ID_RE.test(trimmed)) {
      return `P-${trimmed.slice(2).toLowerCase()}`;
    }
  }

  const seed = fallbackId?.trim() || trimmed;
  if (!seed) return null;
  return publicGroupId(seed, opts?.salt ?? getPublicIdSalt());
}

// ── Agregação temporal pública (k-anonymity, PRIV-01) ─────────────────────────

const brtHourMinuteFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Rótulo de janela temporal BRT "HH:MM–HH:MM" (30 min por padrão). Usado na
 * camada pública para atrativos de baixa capacidade no lugar de timestamps
 * individuais exatos.
 */
export function publicTimeBucketBRT(
  d: Date | null | undefined,
  bucketMinutes: number = PUBLIC_TIME_BUCKET_MIN,
): string {
  if (!d || isNaN(d.getTime())) return '—';
  const parts = brtHourMinuteFmt.formatToParts(d);
  const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const start = Math.floor((hh * 60 + mm) / bucketMinutes) * bucketMinutes;
  const end = start + bucketMinutes;
  const f = (m: number) => `${pad2(Math.floor(m / 60) % 24)}:${pad2(m % 60)}`;
  return `${f(start)}–${f(end)}`;
}
