/**
 * WA-1 — operação do atrativo por WhatsApp: regras puras (sem rede).
 *
 * O operador escreve do jeito dele ("chegaram 12 pessoas, 2 crianças")
 * no número oficial da TrioVia. A Evolution entrega a mensagem ao
 * Chatwoot, o Agent Bot do Chatwoot chama `POST /api/whatsapp/operador`
 * e a ponte (`whatsapp-operator-bridge.ts`) decide o que fazer usando as
 * funções deste arquivo:
 *
 * - `extractIntent`: texto → intenção num schema FECHADO. Nesta fatia o
 *   extrator é por regras (determinístico, testável, sem custo). Um
 *   extrator por LLM pode entrar depois, mas a saída dele passa
 *   obrigatoriamente por `validateIntent`: campo fora do schema é
 *   descartado, intenção fora do enum vira `desconhecida`, números fora
 *   dos tetos de sanidade são recusados. Texto livre nunca vira comando.
 * - `classifyReply`: "sim"/"não" para uma proposta pendente.
 * - Respostas curtas em português claro (`replies`).
 * - Telefone: normalização com/sem o nono dígito e máscara para auditoria.
 *
 * Nada aqui grava. Quem grava é a ponte, e só depois do SIM do operador.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

// ---------------------------------------------------------------------------
// Intenções (schema fechado)

export const INTENTS = [
  'fila.chegada',
  'fila.chamar',
  'fila.entrou',
  'fila.saiu',
  'reserva.nova',
  'reserva.cancelar',
  'folio.lancar',
  'caixa.consultar',
  'caixa.fechar',
  'checkout.cobrar',
  'perfil.atualizar',
  'consulta.status',
  'ajuda',
  'humano',
] as const;

export type Intent = (typeof INTENTS)[number];

/** Intenções que gravam algo e já estão habilitadas nesta fatia. */
export const WRITE_INTENTS_ENABLED: ReadonlySet<Intent> = new Set<Intent>(['fila.chegada']);

/** Leitura pura: responde sem pedir confirmação. */
export const READ_INTENTS: ReadonlySet<Intent> = new Set<Intent>(['consulta.status']);

/** Mexem com dinheiro: nunca gravam sem confirmação reforçada com valor (fatia futura). */
export const MONEY_INTENTS: ReadonlySet<Intent> = new Set<Intent>(['caixa.fechar', 'checkout.cobrar']);

/** Tetos de sanidade por mensagem (o LLM ou a regra não podem passar disso). */
export const LIMITS = {
  maxPaxPerMessage: 60,
  maxOriginChars: 60,
} as const;

export interface ChegadaFields {
  pax: number;
  adults: number | null;
  children: number | null;
  origin: string | null;
}

export type ExtractedIntent =
  | { intent: 'fila.chegada'; fields: ChegadaFields }
  | { intent: Exclude<Intent, 'fila.chegada'>; fields: Record<string, never> }
  | { intent: 'desconhecida'; fields: Record<string, never> };

/** Resultado do extrator: intenção válida, ou pedido de esclarecimento. */
export type Extraction =
  | { ok: true; value: ExtractedIntent }
  | { ok: false; reason: 'faltou_quantidade' | 'quantidade_fora_do_limite' | 'criancas_maior_que_total' };

function isIntent(v: unknown): v is Intent {
  return typeof v === 'string' && (INTENTS as readonly string[]).includes(v);
}

function intOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
}

/**
 * Valida a saída de QUALQUER extrator (regras hoje, LLM amanhã) contra o
 * schema fechado. Campos extras são ignorados, tipos errados recusados.
 */
export function validateIntent(raw: unknown): Extraction {
  if (!raw || typeof raw !== 'object') {
    return { ok: true, value: { intent: 'desconhecida', fields: {} } };
  }
  const obj = raw as { intent?: unknown; fields?: unknown };
  if (!isIntent(obj.intent)) return { ok: true, value: { intent: 'desconhecida', fields: {} } };
  if (obj.intent !== 'fila.chegada') {
    return { ok: true, value: { intent: obj.intent, fields: {} } };
  }
  const f = (obj.fields && typeof obj.fields === 'object' ? obj.fields : {}) as Record<string, unknown>;
  let pax = intOrNull(f.pax);
  const adults = intOrNull(f.adults);
  const children = intOrNull(f.children);
  if (pax === null && adults !== null) pax = adults + (children ?? 0);
  if (pax === null) return { ok: false, reason: 'faltou_quantidade' };
  if (pax < 1 || pax > LIMITS.maxPaxPerMessage) return { ok: false, reason: 'quantidade_fora_do_limite' };
  if (children !== null && (children < 0 || children > pax)) {
    return { ok: false, reason: 'criancas_maior_que_total' };
  }
  if (adults !== null && (adults < 0 || adults > pax)) return { ok: false, reason: 'quantidade_fora_do_limite' };
  const resolvedAdults = adults ?? (children !== null ? pax - children : null);
  let origin: string | null = null;
  if (typeof f.origin === 'string') {
    const clean = f.origin.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9 '\-–]/g, '').replace(/\s+/g, ' ').trim();
    origin = clean ? clean.slice(0, LIMITS.maxOriginChars) : null;
  }
  return {
    ok: true,
    value: { intent: 'fila.chegada', fields: { pax, adults: resolvedAdults, children, origin } },
  };
}

// ---------------------------------------------------------------------------
// Extrator por regras (português do dia a dia)

/** Minúsculas, sem acento, espaços simples. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
  sessenta: 60,
};

const NUM = String.raw`(\d{1,3}|${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|')})(?:\s+e\s+(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?`;

function toNumber(word: string, unit?: string): number | null {
  const base = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS[word];
  if (base === undefined || Number.isNaN(base)) return null;
  const extra = unit ? NUMBER_WORDS[unit] ?? 0 : 0;
  return base + extra;
}

function findCount(norm: string, nouns: string): number | null {
  const m = new RegExp(String.raw`\b${NUM}\s+(?:${nouns})\b`).exec(norm);
  return m ? toNumber(m[1], m[2]) : null;
}

const RX = {
  humano: /\b(humano|atendente|falar com (alguem|uma pessoa|a equipe)|pessoa de verdade)\b/,
  ajuda: /^(ajuda|menu|help|\?|oi|ola|bom dia|boa tarde|boa noite|opcoes)[!.?\s]*$/,
  status: /(como (ta|esta)|quantos?|quanto|tem (fila|gente)|situacao|status).*(fila|agua|gente|pessoas|grupos?)|^(status|fila)\??$/,
  chegada: /\b(chegou|chegaram|chegando|acabou de chegar|chegada|grupo de|entrou na fila|entraram na fila|na fila)\b/,
  chamar: /\b(chama|chamar|chame|proximo grupo|pode chamar)\b/,
  entrou: /\b(entrou|entraram) na agua\b/,
  saiu: /\b(saiu|sairam|liberou|liberaram)\b/,
  reservaCancelar: /\bcancela(r)? (a )?reserva\b/,
  reserva: /\breserva\b/,
  folio: /\b(lanca|lancar|lance|na conta do quarto|conta do quarto)\b/,
  caixaFechar: /\bfecha(r)? o caixa\b|\bfechamento do caixa\b/,
  caixa: /\bcaixa\b/,
  checkout: /\b(cobra|cobrar|checkout|link de pagamento|gera o pix|gerar pix)\b/,
  perfil: /\b(horario|capacidade|ciclo do banho|foto)\b/,
};

/**
 * Extrator v1 por regras. Devolve SEMPRE algo do schema fechado (passa
 * por `validateIntent`), ou um pedido de esclarecimento.
 */
export function extractIntent(text: string): Extraction {
  const norm = normalizeText(text);
  if (!norm) return { ok: true, value: { intent: 'desconhecida', fields: {} } };
  if (RX.humano.test(norm)) return validateIntent({ intent: 'humano' });
  if (RX.ajuda.test(norm)) return validateIntent({ intent: 'ajuda' });
  if (RX.entrou.test(norm)) return validateIntent({ intent: 'fila.entrou' });
  if (RX.saiu.test(norm) && /\b(agua|banho|liberou|liberaram)\b/.test(norm)) {
    return validateIntent({ intent: 'fila.saiu' });
  }
  if (RX.caixaFechar.test(norm)) return validateIntent({ intent: 'caixa.fechar' });
  if (RX.checkout.test(norm)) return validateIntent({ intent: 'checkout.cobrar' });
  if (RX.reservaCancelar.test(norm)) return validateIntent({ intent: 'reserva.cancelar' });
  if (RX.reserva.test(norm)) return validateIntent({ intent: 'reserva.nova' });
  if (RX.folio.test(norm)) return validateIntent({ intent: 'folio.lancar' });
  if (RX.caixa.test(norm)) return validateIntent({ intent: 'caixa.consultar' });
  if (RX.status.test(norm)) return validateIntent({ intent: 'consulta.status' });
  if (RX.chamar.test(norm)) return validateIntent({ intent: 'fila.chamar' });
  if (RX.perfil.test(norm)) return validateIntent({ intent: 'perfil.atualizar' });

  const people = findCount(norm, 'pessoas?|turistas?|visitantes?|pax');
  const adults = findCount(norm, 'adultos?');
  const children = findCount(norm, 'criancas?|criancinhas?|menores?');
  const groupOf = /\bgrupo de (\d{1,3}|[a-z]+)\b/.exec(norm);
  const groupCount = groupOf ? toNumber(groupOf[1]) : null;
  const looksLikeArrival = RX.chegada.test(norm) || people !== null || adults !== null;
  if (!looksLikeArrival) return { ok: true, value: { intent: 'desconhecida', fields: {} } };

  // Origem: "um grupo de Palmas", "vindos de Natividade" — no texto
  // original, palavra com inicial maiúscula depois de "de".
  const originMatch = /\b(?:de|vindos? de|vem de|vieram de)\s+((?:[A-ZÀ-Ý][A-Za-zÀ-ÖØ-öø-ÿ]+)(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][A-Za-zÀ-ÖØ-öø-ÿ]+)*)/.exec(text);
  const origin = originMatch ? originMatch[1] : null;

  return validateIntent({
    intent: 'fila.chegada',
    fields: { pax: people ?? groupCount ?? null, adults, children, origin },
  });
}

/** Resposta curta a uma proposta pendente. */
export type ReplyKind = 'sim' | 'nao' | 'outro';

export function classifyReply(text: string): ReplyKind {
  const norm = normalizeText(text).replace(/[!.?,]+$/g, '');
  if (/^(sim|s|isso|confirmo|confirmar|confirma|pode|pode sim|ok|certo|correto|isso mesmo|sim confirmo)$/.test(norm)) {
    return 'sim';
  }
  if (/^(nao|n|cancela|cancelar|errado|esta errado|ta errado|nao confirmo)$/.test(norm)) return 'nao';
  return 'outro';
}

// ---------------------------------------------------------------------------
// Telefone

/** Só dígitos com DDI 55; aceita "+55 (63) 9 9999-0000" e o JID do WhatsApp. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).split('@')[0].replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) return digits;
  return null;
}

/**
 * Variantes do mesmo celular brasileiro: com e sem o nono dígito (o
 * WhatsApp às vezes entrega o JID antigo, sem o 9).
 */
export function phoneVariants(normalized: string): string[] {
  const out = new Set<string>([normalized]);
  const m = /^55(\d{2})(\d{8,9})$/.exec(normalized);
  if (m) {
    const [, ddd, local] = m;
    if (local.length === 9 && local.startsWith('9')) out.add(`55${ddd}${local.slice(1)}`);
    if (local.length === 8) out.add(`55${ddd}9${local}`);
  }
  return Array.from(out);
}

/** Máscara para auditoria: DDI+DDD e os 4 últimos (`5563*****8724`). */
export function maskPhone(normalized: string | null): string {
  if (!normalized) return '';
  if (normalized.length <= 8) return '*'.repeat(normalized.length);
  return `${normalized.slice(0, 4)}${'*'.repeat(normalized.length - 8)}${normalized.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// Idempotência e autenticação

/** Chave estável de evento a partir de partes (ids externos). */
export function eventKey(...parts: Array<string | number>): string {
  return createHash('sha256').update(parts.map(String).join('|'), 'utf8').digest('hex').slice(0, 40);
}

/**
 * Id PocketBase (15 chars, [a-z0-9]) determinístico: a mesma proposta
 * confirmada duas vezes tenta criar o MESMO registro, e o PB recusa o
 * segundo — reentrega e "sim" repetido não duplicam a visita.
 */
export function deterministicRecordId(...parts: Array<string | number>): string {
  const hex = createHash('sha256').update(`wa1|${parts.map(String).join('|')}`, 'utf8').digest('hex');
  return BigInt(`0x${hex.slice(0, 24)}`).toString(36).padStart(15, '0').slice(-15);
}

/** Comparação em tempo constante do segredo do webhook. */
export function secretMatches(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Próximo código efêmero da faixa WhatsApp (`G-9001`…), sem colidir com tablets 1–8. */
export const WHATSAPP_TABLET_ID = 'WHATSAPP-9';
export const WHATSAPP_GROUP_OFFSET = 9000;

export function nextWhatsappGroupCode(existing: Array<string | null | undefined>): string {
  let max = WHATSAPP_GROUP_OFFSET;
  for (const code of existing) {
    const m = /^G-(9\d{3})$/.exec((code ?? '').trim().toUpperCase());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `G-${max + 1}`;
}

// ---------------------------------------------------------------------------
// Textos (curtos, sem jargão, dizendo onde o registro aparece)

const INTENT_LABEL: Record<Intent, string> = {
  'fila.chegada': 'registrar chegada na fila',
  'fila.chamar': 'chamar o próximo grupo',
  'fila.entrou': 'marcar entrada na água',
  'fila.saiu': 'marcar saída da água',
  'reserva.nova': 'registrar reserva',
  'reserva.cancelar': 'cancelar reserva',
  'folio.lancar': 'lançar consumo na conta',
  'caixa.consultar': 'consultar o caixa',
  'caixa.fechar': 'fechar o caixa',
  'checkout.cobrar': 'gerar cobrança',
  'perfil.atualizar': 'atualizar o perfil do atrativo',
  'consulta.status': 'ver a situação da fila',
  ajuda: 'ajuda',
  humano: 'falar com a equipe',
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export const replies = {
  ajuda: () =>
    'Posso registrar a chegada de um grupo na fila e mostrar a situação da fila. ' +
    'Exemplos: "chegaram 12 pessoas, 2 crianças" ou "como tá a fila?". ' +
    'Para falar com alguém da equipe, escreva "atendente".',
  proposeChegada: (f: ChegadaFields, placeName: string) => {
    const detail =
      f.children !== null && f.children > 0
        ? ` (${plural(f.adults ?? f.pax - f.children, 'adulto', 'adultos')}, ${plural(f.children, 'criança', 'crianças')})`
        : '';
    const origin = f.origin ? `, vindos de ${f.origin}` : '';
    return (
      `Registrar a chegada de ${plural(f.pax, 'pessoa', 'pessoas')}${detail}${origin} na fila do ${placeName} agora? ` +
      'Responda SIM para confirmar ou escreva de novo para corrigir.'
    );
  },
  gravadoChegada: (pax: number, code: string) =>
    `Pronto: ${plural(pax, 'pessoa', 'pessoas')} na fila com o código ${code}. ` +
    'Já aparece no app do tablet, no painel e no telão.',
  recusado: () => 'Tudo bem, não registrei nada. Pode mandar de novo do jeito certo.',
  semPendente: () => 'Não há nada esperando confirmação agora. Se quiser registrar algo, me diga o que aconteceu.',
  jaGravado: () => 'Esse registro já foi feito antes, não lancei de novo.',
  status: (fila: { grupos: number; pessoas: number }, agua: { grupos: number; pessoas: number }, placeName: string) =>
    `${placeName} agora: fila com ${plural(fila.grupos, 'grupo', 'grupos')} (${plural(fila.pessoas, 'pessoa', 'pessoas')}); ` +
    `na água, ${plural(agua.grupos, 'grupo', 'grupos')} (${plural(agua.pessoas, 'pessoa', 'pessoas')}).`,
  naoHabilitado: (intent: Intent) =>
    `Ainda não consigo ${INTENT_LABEL[intent]} pelo WhatsApp. Por enquanto, faça isso no app do tablet. ` +
    'Se precisar de ajuda, escreva "atendente".',
  esclarecer: (reason: 'faltou_quantidade' | 'quantidade_fora_do_limite' | 'criancas_maior_que_total' | 'nao_entendi') => {
    switch (reason) {
      case 'faltou_quantidade':
        return 'Quantas pessoas chegaram? Exemplo: "chegaram 8 pessoas, 2 crianças".';
      case 'quantidade_fora_do_limite':
        return `Por aqui eu registro de 1 a ${LIMITS.maxPaxPerMessage} pessoas por mensagem. Pode conferir o número?`;
      case 'criancas_maior_que_total':
        return 'O número de crianças ficou maior que o total. Pode mandar de novo?';
      default:
        return 'Não entendi. Escreva "ajuda" para ver o que eu faço, ou "atendente" para falar com a equipe.';
    }
  },
  humano: () => 'Vou chamar alguém da equipe TrioVia. Até alguém responder, não registro nada por aqui.',
  erro: () => 'Não consegui registrar agora. Nada foi gravado. Tente de novo em instantes ou escreva "atendente".',
  naoFervedouro: () =>
    'A fila por WhatsApp funciona só para fervedouro por enquanto. Use o app do tablet para este local.',
};
