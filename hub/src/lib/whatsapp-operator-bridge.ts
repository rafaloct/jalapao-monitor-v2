/**
 * WA-1 — ponte Chatwoot → Jalapão Monitor (orquestração testável).
 *
 * Recebe o evento `message_created` que o Agent Bot do Chatwoot envia,
 * decide com as regras puras de `whatsapp-operator.ts` e conversa com o
 * mundo só através de `BridgeDeps` (PocketBase, Chatwoot, relógio). A
 * rota `/api/whatsapp/operador` injeta as dependências reais; os testes
 * injetam falsas.
 *
 * Garantias desta fatia:
 * - Número desconhecido: nenhuma escrita, nenhuma resposta (a conversa
 *   segue no Chatwoot como captação/suporte).
 * - Escrita só depois do SIM do operador, e só para `fila.chegada`.
 * - Cada mensagem gera no máximo UM evento de auditoria (chave única por
 *   conversa+mensagem): webhook reentregue não responde nem grava de novo.
 * - A visita criada tem id determinístico derivado da proposta: dois SIM
 *   para a mesma proposta não duplicam a fila.
 * - Conversa com humano (status diferente de `pending` no Chatwoot): a
 *   ponte fica calada até a equipe devolver a conversa ao bot.
 */

import {
  type ChegadaFields,
  type Intent,
  READ_INTENTS,
  WHATSAPP_TABLET_ID,
  WRITE_INTENTS_ENABLED,
  classifyReply,
  deterministicRecordId,
  eventKey,
  extractIntent,
  maskPhone,
  nextWhatsappGroupCode,
  normalizePhone,
  normalizeText,
  phoneVariants,
  replies,
} from './whatsapp-operator';

export const PROPOSAL_TTL_MS = 15 * 60 * 1000;
const CLARIFY_WINDOW_MS = 30 * 60 * 1000;
/** Esclarecimentos seguidos antes de passar a conversa a um humano. */
export const MAX_CLARIFY_BEFORE_HANDOFF = 2;
const EXCERPT_MAX = 160;

export type EventKind =
  | 'proposto'
  | 'confirmado'
  | 'gravado'
  | 'recusado'
  | 'erro'
  | 'leitura'
  | 'nao_habilitado'
  | 'esclarecimento'
  | 'ajuda'
  | 'humano';

export interface OperatorLink {
  userId: string;
  placeId: string;
  role: 'operador' | 'gerente';
}

export interface PlaceInfo {
  id: string;
  name: string;
  type: string;
  capacityTotal: number;
}

export interface AuditEventInput {
  key: string;
  kind: EventKind;
  intent: Intent | 'desconhecida' | '';
  placeId: string;
  userId: string;
  phoneMasked: string;
  conversationId: string;
  messageId: string;
  payload: Record<string, unknown> | null;
  refKey: string;
  recordCollection: string;
  recordId: string;
  textExcerpt: string;
  occurredAt: string;
}

export interface StoredEvent {
  key: string;
  kind: EventKind;
  intent: string;
  payload: Record<string, unknown> | null;
  occurredAt: string;
}

export interface QueueVisitInput {
  id: string;
  placeId: string;
  atrativo: string;
  paxQty: number;
  groupName: string;
  originCity: string | null;
  capacityLimit: number;
  arrivalTime: string;
}

export interface QueueCounts {
  fila: { grupos: number; pessoas: number };
  agua: { grupos: number; pessoas: number };
}

export interface BridgeDeps {
  /** Vínculo ativo número→place (cadastrado pela gestão). */
  findLink(phones: string[]): Promise<OperatorLink | null>;
  getPlace(id: string): Promise<PlaceInfo | null>;
  /** Grava evento append-only; `duplicate` quando a chave já existe. */
  recordEvent(e: AuditEventInput): Promise<'created' | 'duplicate'>;
  /** Eventos da conversa desde `sinceIso`, do mais novo para o mais antigo. */
  recentEvents(conversationId: string, sinceIso: string): Promise<StoredEvent[]>;
  /** Códigos `G-…` já usados hoje (BRT) neste atrativo. */
  todayGroupCodes(atrativo: string, placeId: string): Promise<string[]>;
  /** Cria a visita na fila; `exists` quando o id já existe. */
  createQueueVisit(v: QueueVisitInput): Promise<'created' | 'exists'>;
  queueCounts(atrativo: string, placeId: string): Promise<QueueCounts>;
  sendReply(conversationId: string, text: string): Promise<void>;
  /** Passa a conversa para a equipe (bot para de responder nela). */
  handoff(conversationId: string): Promise<void>;
  now(): Date;
}

export interface BridgeConfig {
  accountId: string;
  inboxId: string;
}

export type BridgeResult =
  | { status: 'ignored'; reason: string }
  | { status: 'duplicate' }
  | { status: 'handled'; action: EventKind; recordId?: string };

interface ParsedMessage {
  conversationId: string;
  messageId: string;
  text: string;
  phone: string | null;
  conversationStatus: string;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

/** Lê o payload do Chatwoot (Agent Bot / webhook `message_created`). */
export function parseChatwootEvent(
  body: unknown,
  cfg: BridgeConfig,
): { ok: true; msg: ParsedMessage } | { ok: false; reason: string } {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'payload_invalido' };
  const b = body as Record<string, any>;
  if (b.event !== 'message_created') return { ok: false, reason: 'evento_ignorado' };
  if (b.message_type !== 'incoming' && b.message_type !== 0) return { ok: false, reason: 'nao_e_mensagem_recebida' };
  if (b.private === true) return { ok: false, reason: 'nota_privada' };
  const accountId = str(b.account?.id);
  const inboxId = str(b.inbox?.id ?? b.conversation?.inbox_id);
  if (accountId !== cfg.accountId || inboxId !== cfg.inboxId) return { ok: false, reason: 'conta_ou_inbox_fora_da_lista' };
  const conversationId = str(b.conversation?.id);
  const messageId = str(b.id);
  if (!conversationId || !messageId) return { ok: false, reason: 'sem_ids' };
  const text = typeof b.content === 'string' ? b.content : '';
  if (!text.trim()) return { ok: false, reason: 'sem_texto' };
  const phone = normalizePhone(
    str(b.sender?.phone_number) || str(b.conversation?.meta?.sender?.phone_number) || str(b.sender?.identifier),
  );
  return {
    ok: true,
    msg: { conversationId, messageId, text, phone, conversationStatus: str(b.conversation?.status) },
  };
}

function pendingProposal(events: StoredEvent[], now: Date): StoredEvent | null {
  const decisive = events.find((e) =>
    ['proposto', 'confirmado', 'gravado', 'recusado', 'erro'].includes(e.kind),
  );
  if (!decisive || decisive.kind !== 'proposto') return null;
  const age = now.getTime() - new Date(decisive.occurredAt).getTime();
  return age >= 0 && age <= PROPOSAL_TTL_MS ? decisive : null;
}

function chegadaFrom(payload: Record<string, unknown> | null): ChegadaFields | null {
  if (!payload) return null;
  const pax = payload.pax;
  if (typeof pax !== 'number' || !Number.isInteger(pax) || pax < 1) return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
  return {
    pax,
    adults: n(payload.adults),
    children: n(payload.children),
    origin: typeof payload.origin === 'string' && payload.origin ? payload.origin : null,
  };
}

export async function handleOperatorMessage(
  deps: BridgeDeps,
  cfg: BridgeConfig,
  body: unknown,
): Promise<BridgeResult> {
  const parsed = parseChatwootEvent(body, cfg);
  if (!parsed.ok) return { status: 'ignored', reason: parsed.reason };
  const msg = parsed.msg;
  // Agent Bot do Chatwoot: `pending` = bot no controle; `open` = humano.
  if (msg.conversationStatus !== 'pending') return { status: 'ignored', reason: 'conversa_com_humano' };
  if (!msg.phone) return { status: 'ignored', reason: 'sem_telefone' };

  const link = await deps.findLink(phoneVariants(msg.phone));
  if (!link) return { status: 'ignored', reason: 'numero_desconhecido' };

  const now = deps.now();
  const nowIso = now.toISOString();
  const inboundKey = eventKey('msg', msg.conversationId, msg.messageId);
  const base = {
    placeId: link.placeId,
    userId: link.userId,
    phoneMasked: maskPhone(msg.phone),
    conversationId: msg.conversationId,
    messageId: msg.messageId,
    refKey: '',
    recordCollection: '',
    recordId: '',
    textExcerpt: normalizeText(msg.text).slice(0, EXCERPT_MAX),
    occurredAt: nowIso,
  };

  /** Registra o evento desta mensagem; false = reentrega (não responde de novo). */
  const record = async (
    kind: EventKind,
    intent: AuditEventInput['intent'],
    payload: Record<string, unknown> | null = null,
    extra: Partial<AuditEventInput> = {},
  ) => (await deps.recordEvent({ ...base, key: inboundKey, kind, intent, payload, ...extra })) === 'created';

  const place = await deps.getPlace(link.placeId);
  if (!place) {
    if (!(await record('erro', '', { motivo: 'place_nao_encontrado' }))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.erro());
    return { status: 'handled', action: 'erro' };
  }

  const events = await deps.recentEvents(msg.conversationId, new Date(now.getTime() - CLARIFY_WINDOW_MS).toISOString());
  const pending = pendingProposal(events, now);
  const answer = classifyReply(msg.text);

  if (pending && answer === 'nao') {
    if (!(await record('recusado', pending.intent as Intent, null, { refKey: pending.key }))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.recusado());
    return { status: 'handled', action: 'recusado' };
  }

  if (pending && answer === 'sim') {
    const fields = chegadaFrom(pending.payload);
    if (pending.intent !== 'fila.chegada' || !fields) {
      if (!(await record('erro', '', { motivo: 'proposta_invalida' }, { refKey: pending.key }))) return { status: 'duplicate' };
      await deps.sendReply(msg.conversationId, replies.erro());
      return { status: 'handled', action: 'erro' };
    }
    if (!(await record('confirmado', 'fila.chegada', null, { refKey: pending.key }))) return { status: 'duplicate' };
    const recordId = deterministicRecordId('visit', pending.key);
    try {
      const code = nextWhatsappGroupCode(await deps.todayGroupCodes(place.name, place.id));
      const outcome = await deps.createQueueVisit({
        id: recordId,
        placeId: place.id,
        atrativo: place.name,
        paxQty: fields.pax,
        groupName: code,
        originCity: fields.origin,
        capacityLimit: place.capacityTotal,
        arrivalTime: nowIso,
      });
      if (outcome === 'exists') {
        await deps.sendReply(msg.conversationId, replies.jaGravado());
        return { status: 'handled', action: 'confirmado', recordId };
      }
      await deps.recordEvent({
        ...base,
        key: eventKey('gravado', pending.key),
        kind: 'gravado',
        intent: 'fila.chegada',
        payload: { ...fields, group_name: code },
        refKey: pending.key,
        recordCollection: 'visits',
        recordId,
      });
      await deps.sendReply(msg.conversationId, replies.gravadoChegada(fields.pax, code));
      return { status: 'handled', action: 'gravado', recordId };
    } catch (err) {
      await deps.recordEvent({
        ...base,
        key: eventKey('erro', pending.key),
        kind: 'erro',
        intent: 'fila.chegada',
        payload: { motivo: 'falha_ao_gravar', tipo: err instanceof Error ? err.name : 'desconhecido' },
        refKey: pending.key,
      });
      await deps.sendReply(msg.conversationId, replies.erro());
      return { status: 'handled', action: 'erro' };
    }
  }

  if (!pending && answer !== 'outro') {
    if (!(await record('esclarecimento', '', { motivo: 'sem_pendente' }))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.semPendente());
    return { status: 'handled', action: 'esclarecimento' };
  }

  const extraction = extractIntent(msg.text);
  if (!extraction.ok) {
    if (!(await record('esclarecimento', 'fila.chegada', { motivo: extraction.reason }))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.esclarecer(extraction.reason));
    return { status: 'handled', action: 'esclarecimento' };
  }

  const { intent } = extraction.value;

  const goHuman = async () => {
    if (!(await record('humano', intent === 'desconhecida' ? 'humano' : intent))) return { status: 'duplicate' as const };
    await deps.sendReply(msg.conversationId, replies.humano());
    await deps.handoff(msg.conversationId);
    return { status: 'handled' as const, action: 'humano' as const };
  };

  if (intent === 'desconhecida') {
    const recentClarify = events.filter(
      (e) => e.kind === 'esclarecimento' && now.getTime() - new Date(e.occurredAt).getTime() <= CLARIFY_WINDOW_MS,
    ).length;
    if (recentClarify >= MAX_CLARIFY_BEFORE_HANDOFF) return goHuman();
    if (!(await record('esclarecimento', 'desconhecida', { motivo: 'nao_entendi' }))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.esclarecer('nao_entendi'));
    return { status: 'handled', action: 'esclarecimento' };
  }

  if (intent === 'humano') return goHuman();

  if (intent === 'ajuda') {
    if (!(await record('ajuda', 'ajuda'))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.ajuda());
    return { status: 'handled', action: 'ajuda' };
  }

  if (READ_INTENTS.has(intent)) {
    if (!(await record('leitura', intent))) return { status: 'duplicate' };
    if (place.type !== 'fervedouro') {
      await deps.sendReply(msg.conversationId, replies.naoFervedouro());
      return { status: 'handled', action: 'leitura' };
    }
    const counts = await deps.queueCounts(place.name, place.id);
    await deps.sendReply(msg.conversationId, replies.status(counts.fila, counts.agua, place.name));
    return { status: 'handled', action: 'leitura' };
  }

  if (intent === 'fila.chegada' && WRITE_INTENTS_ENABLED.has(intent)) {
    if (place.type !== 'fervedouro') {
      if (!(await record('nao_habilitado', intent, { motivo: 'nao_fervedouro' }))) return { status: 'duplicate' };
      await deps.sendReply(msg.conversationId, replies.naoFervedouro());
      return { status: 'handled', action: 'nao_habilitado' };
    }
    const fields = extraction.value.fields as ChegadaFields;
    if (!(await record('proposto', intent, { ...fields }))) return { status: 'duplicate' };
    await deps.sendReply(msg.conversationId, replies.proposeChegada(fields, place.name));
    return { status: 'handled', action: 'proposto' };
  }

  // Reconhecida, mas ainda sem escrita nesta fatia (inclui dinheiro).
  if (!(await record('nao_habilitado', intent))) return { status: 'duplicate' };
  await deps.sendReply(msg.conversationId, replies.naoHabilitado(intent));
  return { status: 'handled', action: 'nao_habilitado' };
}

export { WHATSAPP_TABLET_ID };
