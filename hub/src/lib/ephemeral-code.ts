/**
 * Sanitização de códigos efêmeros de grupo no Hub público (AUD-3).
 *
 * Fundamentação:
 * - LGPD (Lei nº 13.709/2018, art. 6º, III — necessidade/minimização):
 *   nenhum rótulo livre com nome ou sobrenome ("Família Veredas", "Casal Mangaba"
 *   etc.) é exibido ou exportado pelo painel público.
 * - Decreto Municipal de Mateiros nº 099/2026, art. 16.
 *
 * Comportamento:
 * - Códigos efêmeros canônicos (`G-001`, `G-014`, `G-1000`) passam intactos.
 * - Rótulos livres legados recebem um código opaco determinístico `G-L###`
 *   derivado do identificador do registro (FNV-1a 32-bit, idêntico ao Flutter).
 */

const CANONICAL_RE = /^G-\d{3,}$/;
const MASKED_LEGACY_RE = /^G-L\d{3}$/;

export function isEphemeralGroupCode(value: string | null | undefined): boolean {
  if (!value) return false;
  return CANONICAL_RE.test(value.trim().toUpperCase());
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Converte qualquer rótulo de grupo/hóspede em código efêmero seguro para o Hub.
 * Retorna `null` somente quando nem rótulo nem `fallbackId` existem.
 */
export function toPublicGroupCode(
  rawLabel: string | null | undefined,
  fallbackId?: string | null,
): string | null {
  const trimmed = rawLabel?.trim();
  if (trimmed) {
    const upper = trimmed.toUpperCase();
    if (CANONICAL_RE.test(upper) || MASKED_LEGACY_RE.test(upper)) {
      return upper;
    }
  }

  const seed = fallbackId?.trim() || trimmed;
  if (!seed) return null;
  const num = (fnv1a32(seed) % 999) + 1;
  return `G-L${String(num).padStart(3, '0')}`;
}
