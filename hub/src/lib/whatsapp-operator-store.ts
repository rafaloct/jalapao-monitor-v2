/**
 * WA-1 — dependências reais da ponte do WhatsApp (PocketBase + Chatwoot).
 *
 * Só no servidor. O PocketBase é acessado com a conta de serviço do Hub
 * (`PB_SERVICE_*`, via `pb.beforeSend`); as regras da migration
 * `1799400000_wa1_whatsapp_operator.js` deixam essa conta:
 * - ler os vínculos número→place (cadastrados só pela gestão);
 * - criar eventos de auditoria (append-only);
 * - criar visita na fila (`visits`) SOMENTE com `status=fila`,
 *   `tablet_id=WHATSAPP-9`, `place_id` preenchido e 1–60 pessoas.
 *
 * O Chatwoot recebe as respostas pelo token do Agent Bot
 * (`CHATWOOT_BOT_TOKEN`), nunca por token de pessoa.
 */

import type PocketBase from 'pocketbase';

import { dateBRTRange, dateBRTStr } from './tz';
import { WHATSAPP_TABLET_ID } from './whatsapp-operator';
import type {
  AuditEventInput,
  BridgeDeps,
  EventKind,
  OperatorLink,
  QueueCounts,
  StoredEvent,
} from './whatsapp-operator-bridge';

export interface ChatwootConfig {
  baseUrl: string;
  accountId: string;
  botToken: string;
}

interface PbError {
  status?: number;
  response?: { data?: Record<string, { code?: string }> };
  data?: { data?: Record<string, { code?: string }> };
}

function fieldErrorCode(err: unknown, field: string): string | undefined {
  const e = err as PbError;
  return e?.response?.data?.[field]?.code ?? e?.data?.data?.[field]?.code;
}

function isStatus(err: unknown, status: number): boolean {
  return (err as PbError)?.status === status;
}

export function createWhatsappBridgeDeps(
  pb: PocketBase,
  chatwoot: ChatwootConfig,
  fetcher: typeof fetch = fetch,
): BridgeDeps {
  const cw = async (path: string, body: unknown) => {
    const res = await fetcher(
      `${chatwoot.baseUrl.replace(/\/$/, '')}/api/v1/accounts/${encodeURIComponent(chatwoot.accountId)}${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', api_access_token: chatwoot.botToken },
        body: JSON.stringify(body),
        cache: 'no-store',
      },
    );
    if (!res.ok) throw new Error(`chatwoot_http_${res.status}`);
  };

  const todayRange = (now: Date) => dateBRTRange(dateBRTStr(now));

  return {
    now: () => new Date(),

    async findLink(phones: string[]): Promise<OperatorLink | null> {
      if (phones.length === 0) return null;
      const params: Record<string, string> = {};
      const parts = phones.map((p, i) => {
        params[`p${i}`] = p;
        return `whatsapp = {:p${i}}`;
      });
      try {
        const row = await pb
          .collection('whatsapp_operator_links')
          .getFirstListItem(pb.filter(`active = true && (${parts.join(' || ')})`, params), {
            fields: 'user_id,place_id,role',
          });
        const role = row.role === 'gerente' ? 'gerente' : row.role === 'operador' ? 'operador' : null;
        if (!role || typeof row.place_id !== 'string' || !row.place_id) return null;
        return { userId: String(row.user_id ?? ''), placeId: row.place_id, role };
      } catch (err) {
        if (isStatus(err, 404)) return null;
        throw err;
      }
    },

    async getPlace(id: string) {
      try {
        const p = await pb.collection('places').getOne(id, { fields: 'id,name,type,capacity_total' });
        return {
          id: p.id,
          name: String(p.name ?? ''),
          type: String(p.type ?? ''),
          capacityTotal: Number(p.capacity_total ?? 0) || 0,
        };
      } catch (err) {
        if (isStatus(err, 404)) return null;
        throw err;
      }
    },

    async recordEvent(e: AuditEventInput) {
      try {
        await pb.collection('whatsapp_operator_events').create({
          idempotency_key: e.key,
          kind: e.kind,
          intent: e.intent,
          place_id: e.placeId,
          user_id: e.userId,
          phone_masked: e.phoneMasked,
          chatwoot_conversation_id: e.conversationId,
          chatwoot_message_id: e.messageId,
          payload: e.payload,
          ref_key: e.refKey,
          record_collection: e.recordCollection,
          record_id: e.recordId,
          text_excerpt: e.textExcerpt,
          occurred_at: e.occurredAt,
        });
        return 'created';
      } catch (err) {
        if (isStatus(err, 400) && fieldErrorCode(err, 'idempotency_key') === 'validation_not_unique') {
          return 'duplicate';
        }
        throw err;
      }
    },

    async recentEvents(conversationId: string, sinceIso: string): Promise<StoredEvent[]> {
      const list = await pb.collection('whatsapp_operator_events').getList(1, 50, {
        filter: pb.filter('chatwoot_conversation_id = {:c} && occurred_at >= {:s}', {
          c: conversationId,
          s: sinceIso.replace('T', ' '),
        }),
        sort: '-occurred_at,-created',
        fields: 'idempotency_key,kind,intent,payload,occurred_at',
      });
      return list.items.map((r) => ({
        key: String(r.idempotency_key),
        kind: r.kind as EventKind,
        intent: String(r.intent ?? ''),
        payload: (r.payload && typeof r.payload === 'object' ? r.payload : null) as Record<string, unknown> | null,
        occurredAt: new Date(String(r.occurred_at).replace(' ', 'T')).toISOString(),
      }));
    },

    async todayGroupCodes(atrativo: string, placeId: string) {
      const [start, end] = todayRange(new Date());
      const rows = await pb.collection('visits').getFullList({
        filter: pb.filter(
          '(atrativo = {:a} || place_id = {:p}) && arrival_time >= {:s} && arrival_time <= {:e} && group_name ~ "G-9"',
          { a: atrativo, p: placeId, s: start, e: end },
        ),
        fields: 'group_name',
      });
      return rows.map((r) => String(r.group_name ?? ''));
    },

    async createQueueVisit(v) {
      try {
        await pb.collection('visits').create({
          id: v.id,
          pax_qty: v.paxQty,
          status: 'fila',
          arrival_time: v.arrivalTime,
          atrativo: v.atrativo,
          tablet_id: WHATSAPP_TABLET_ID,
          group_id: v.id,
          capacity_limit: v.capacityLimit,
          group_name: v.groupName,
          origin_city: v.originCity,
          place_id: v.placeId,
        });
        return 'created';
      } catch (err) {
        if (isStatus(err, 400)) {
          const existing = await pb
            .collection('visits')
            .getOne(v.id, { fields: 'id' })
            .catch(() => null);
          if (existing) return 'exists';
        }
        throw err;
      }
    },

    async queueCounts(atrativo: string, placeId: string): Promise<QueueCounts> {
      const [start, end] = todayRange(new Date());
      const rows = await pb.collection('visits').getFullList({
        filter: pb.filter(
          '(atrativo = {:a} || place_id = {:p}) && (status = "fila" || status = "agua") && arrival_time >= {:s} && arrival_time <= {:e}',
          { a: atrativo, p: placeId, s: start, e: end },
        ),
        fields: 'status,pax_qty',
      });
      const counts: QueueCounts = { fila: { grupos: 0, pessoas: 0 }, agua: { grupos: 0, pessoas: 0 } };
      for (const r of rows) {
        const bucket = r.status === 'agua' ? counts.agua : counts.fila;
        bucket.grupos += 1;
        bucket.pessoas += Number(r.pax_qty ?? 0) || 0;
      }
      return counts;
    },

    async sendReply(conversationId: string, text: string) {
      await cw(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
        content: text,
        message_type: 'outgoing',
        private: false,
      });
    },

    async handoff(conversationId: string) {
      await cw(`/conversations/${encodeURIComponent(conversationId)}/toggle_status`, { status: 'open' });
    },
  };
}
