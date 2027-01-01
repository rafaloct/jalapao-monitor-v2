/**
 * Autocadastro do atrativo (captação automatizada).
 *
 * Dono entra com conta PocketBase (Google OAuth quando o provedor estiver
 * habilitado no PB, ou e-mail/senha), reivindica um perfil existente ou
 * cria um novo e assume a alimentação do perfil DEPOIS de verificação
 * mínima anti-fraude. Nada nasce `active` por autocadastro: a
 * reivindicação nasce `pending`, o place novo nasce `pending` e o vínculo
 * conta↔place só é gravado na aprovação (gestão). Isso impede que um
 * terceiro "roube" o perfil de um fervedouro já cadastrado só criando
 * conta — o risco central de abrir cadastro público.
 *
 * Padrões comerciais já decididos (2026-12-20): sem conta Mercado Pago
 * própria, o atrativo cai no checkout acumulado TrioVia, repasse em
 * 7/15/30 dias a 2,5%/1,75%/1% (substitui o 1% líquido). O autocadastro
 * grava esse padrão; trocar para seller próprio é ato posterior.
 *
 * Lib pura (sem I/O): quem fala com o PocketBase são as rotas
 * `hub/src/app/api/autocadastro/*` com a conta de serviço.
 */

export const PLACE_TYPES = [
  'fervedouro',
  'cachoeira',
  'praia_fluvial',
  'restaurante',
  'pousada',
  'fazenda',
  'chacaras',
  'loja',
  'atrativo_cultural',
] as const;
export type AutocadastroPlaceType = (typeof PLACE_TYPES)[number];

export const PAYOUT_TERMS = [7, 15, 30] as const;
export type PayoutTermDays = (typeof PAYOUT_TERMS)[number];

/** Checkout acumulado TrioVia é o padrão de quem entra pelo autocadastro. */
export const DEFAULT_PAYOUT_METHOD = 'triovia_checkout' as const;
/** Prazo padrão do repasse acumulado (menor taxa; dono pode trocar). */
export const DEFAULT_PAYOUT_TERM_DAYS: PayoutTermDays = 30;
/** Trial emitido na aprovação da reivindicação. */
export const TRIAL_DAYS = 14;

export interface AutocadastroInput {
  /** 'claim_existing' reivindica perfil já no guia; 'create_new' cria. */
  mode: 'claim_existing' | 'create_new';
  /** Obrigatório em claim_existing: id do place no PocketBase. */
  placeId?: string;
  /** Nome do atrativo (obrigatório em create_new; conferência no claim). */
  placeName?: string;
  placeType?: string;
  municipality?: string;
  ownerName: string;
  whatsapp: string;
  /** Relação declarada com o local: proprietario|gerente|familia|outro. */
  declaredRole: string;
  /** Declaração de responsabilidade pelo perfil (anti-fraude mínimo). */
  declaresResponsibility: boolean;
  payoutTermDays?: number;
}

export interface ValidatedAutocadastro {
  mode: 'claim_existing' | 'create_new';
  placeId: string | null;
  placeName: string;
  placeType: AutocadastroPlaceType | null;
  municipality: string;
  ownerName: string;
  whatsapp: string; // só dígitos, com DDI 55
  declaredRole: string;
  payoutMethod: typeof DEFAULT_PAYOUT_METHOD;
  payoutTermDays: PayoutTermDays;
}

/** Normaliza WhatsApp BR: só dígitos, DDI 55, DDD + 8/9 dígitos. */
export function normalizeWhatsapp(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (!/^55[1-9]\d\d{8,9}$/.test(digits)) return null;
  return digits;
}

function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

/** Campo que falhou; a página traduz pelo código (`SITE_I18N[lang].signup.errors`). */
export type AutocadastroErrorCode =
  | 'mode'
  | 'owner_name'
  | 'whatsapp'
  | 'role'
  | 'declaration'
  | 'place_id'
  | 'place_name'
  | 'municipality'
  | 'place_type';

/** Valida a entrada; retorna {ok} ou o código do campo + mensagem em português. */
export function validateAutocadastro(
  raw: unknown,
): { ok: true; value: ValidatedAutocadastro } | { ok: false; code: AutocadastroErrorCode; error: string } {
  const p = (raw ?? {}) as Record<string, unknown>;
  const mode = p.mode === 'claim_existing' ? 'claim_existing' : p.mode === 'create_new' ? 'create_new' : null;
  if (!mode) return { ok: false, code: 'mode', error: 'Escolha reivindicar um atrativo existente ou cadastrar um novo.' };
  const ownerName = cleanText(p.ownerName, 120);
  if (ownerName.length < 3) return { ok: false, code: 'owner_name', error: 'Informe seu nome completo.' };
  const whatsapp = normalizeWhatsapp(p.whatsapp);
  if (!whatsapp) return { ok: false, code: 'whatsapp', error: 'Informe um WhatsApp válido com DDD.' };
  const declaredRole = cleanText(p.declaredRole, 32);
  if (!['proprietario', 'gerente', 'familia', 'outro'].includes(declaredRole)) {
    return { ok: false, code: 'role', error: 'Informe sua relação com o atrativo.' };
  }
  if (p.declaresResponsibility !== true) {
    return { ok: false, code: 'declaration', error: 'É preciso declarar responsabilidade pelo perfil.' };
  }
  const placeId = mode === 'claim_existing' ? cleanText(p.placeId, 64) : null;
  if (mode === 'claim_existing' && !placeId) {
    return { ok: false, code: 'place_id', error: 'Escolha o atrativo que você quer reivindicar.' };
  }
  const placeName = cleanText(p.placeName, 160);
  const municipality = cleanText(p.municipality, 80);
  let placeType: AutocadastroPlaceType | null = null;
  if (mode === 'create_new') {
    if (placeName.length < 3) return { ok: false, code: 'place_name', error: 'Informe o nome do atrativo.' };
    if (municipality.length < 2) return { ok: false, code: 'municipality', error: 'Informe o município.' };
    if (!(PLACE_TYPES as readonly string[]).includes(String(p.placeType))) {
      return { ok: false, code: 'place_type', error: 'Escolha o tipo do atrativo.' };
    }
    placeType = p.placeType as AutocadastroPlaceType;
  }
  const term = PAYOUT_TERMS.includes(p.payoutTermDays as PayoutTermDays)
    ? (p.payoutTermDays as PayoutTermDays)
    : DEFAULT_PAYOUT_TERM_DAYS;
  return {
    ok: true,
    value: {
      mode,
      placeId,
      placeName,
      placeType,
      municipality,
      ownerName,
      whatsapp,
      declaredRole,
      payoutMethod: DEFAULT_PAYOUT_METHOD,
      payoutTermDays: term,
    },
  };
}

/** Normaliza nome para comparar duplicidade (sem acento/caixa/pontuação). */
export function normalizePlaceName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Suspeita de duplicidade: nome normalizado igual ou um contido no outro
 * (ex.: "Fervedouro Bela Vista" × "Bela Vista"). Não bloqueia o cadastro;
 * marca a reivindicação para revisão humana antes de aprovar.
 */
export function isDuplicateSuspect(candidate: string, existingNames: string[]): boolean {
  const c = normalizePlaceName(candidate);
  if (c.length < 4) return false;
  return existingNames.some((n) => {
    const e = normalizePlaceName(n);
    return e.length >= 4 && (e === c || e.includes(c) || c.includes(e));
  });
}

export interface VerificationSignals {
  /** Conta PocketBase com e-mail verificado (Google OAuth já vem verificado). */
  emailVerified: boolean;
  /** Conta já vinculada a outro place (não pode capturar segundo perfil). */
  alreadyLinkedToOtherPlace: boolean;
  duplicateSuspect: boolean;
  /** Já existe reivindicação pendente desta conta para este place. */
  hasPendingClaim: boolean;
}

export type ClaimDecision =
  | { allowed: true; status: 'pending'; flags: string[] }
  | { allowed: false; reason: string };

/**
 * Verificação mínima anti-fraude. Autocadastro NUNCA aprova sozinho:
 * toda reivindicação nasce `pending` e a alimentação do perfil só é
 * liberada na aprovação da gestão (que emite a chave trial e vincula a
 * conta). Sinais fracos viram flags para quem revisa, não bloqueio seco —
 * dono de fervedouro com e-mail novo não pode ficar de fora da captação.
 */
export function evaluateClaim(signals: VerificationSignals): ClaimDecision {
  if (signals.alreadyLinkedToOtherPlace) {
    return { allowed: false, reason: 'already_linked' };
  }
  if (signals.hasPendingClaim) {
    return { allowed: false, reason: 'pending_claim_exists' };
  }
  const flags: string[] = [];
  if (!signals.emailVerified) flags.push('email_unverified');
  if (signals.duplicateSuspect) flags.push('duplicate_suspect');
  return { allowed: true, status: 'pending', flags };
}

/** Taxa do checkout acumulado por prazo (substitui o 1% líquido). */
export function payoutFeePercent(termDays: PayoutTermDays): number {
  return termDays === 7 ? 2.5 : termDays === 15 ? 1.75 : 1;
}
