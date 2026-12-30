/**
 * Push real da fila do turista (Web Push/VAPID) — issue #324.
 *
 * Gatilhos do envio (a chamada é a transição `visits.status: fila → agua`
 * escrita pelo tablet direto no PocketBase):
 * - Principal: watcher realtime (`push-watcher.ts`, subido no boot via
 *   `src/instrumentation.ts`) assinando `visits/*` no `/api/realtime` do
 *   PocketBase; cada evento agenda a varredura com debounce curto, sem
 *   depender de polling de turista. Reconecta com backoff e faz uma
 *   varredura de reconciliação a cada (re)conexão.
 * - Rede de segurança: disparo oportunista com throttle a cada consulta de
 *   `GET /api/fila/posicao` (de qualquer turista — a varredura cobre todas
 *   as inscrições ativas do dia) e a rota protegida
 *   `POST /api/fila/push/dispatch` para cron externo. Se o watcher cair,
 *   o push degrada para esse comportamento, sem quebrar a fila.
 *
 * Privacidade: a inscrição guarda endpoint + chaves do navegador + o
 * `queue_token` apenas hasheado (SHA-256). O token em claro só é relido de
 * `visits` no servidor, no momento do envio, para montar a URL `/fila/<token>`
 * dentro do payload cifrado. Título/corpo não levam nome, código do grupo,
 * atrativo nem qualquer dado pessoal.
 *
 * Idempotência: antes de enviar, o Hub grava um registro em
 * `queue_push_deliveries` com `event_key` único (inscrição + token hasheado
 * + tipo de evento + dia BRT). Quem perde a corrida do índice único não
 * envia. Inscrição expirada/revogada (HTTP 404/410 do serviço de push) é
 * apagada e não afeta os demais envios.
 *
 * Degradação: sem `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`
 * (ou sem a conta de serviço do PocketBase), nada disto roda e a fila segue
 * exatamente como antes.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

// web-push 4 é ESM-only e NÃO tem default export: `import webpush from
// 'web-push'` compila (os @types são da linha 3.x), mas em runtime o
// default é undefined e todo envio morre sem HTTP. Import nomeado é o
// contrato da v4 — regressão coberta em hub/tests/push-queue.test.ts.
import { sendNotification } from 'web-push';

import pb from './pb';
import { serviceCredentialsFromEnv } from './pb-service';
import {
  computeQueuePosition,
  isValidQueueToken,
  type QueueVisitRecord,
} from './queue-position';
import { todayBRT, todayBRTRange } from './tz';

// ── Configuração VAPID ──────────────────────────────────────────────────────

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

function base64UrlBytes(value: string): number {
  try {
    return Buffer.from(value, 'base64url').length;
  } catch {
    return 0;
  }
}

/**
 * Lê a configuração VAPID do ambiente. Qualquer peça ausente ou malformada
 * desliga o push (retorna `null`) em vez de quebrar a fila: chave pública
 * P-256 não comprimida tem 65 bytes, a privada 32, e o subject precisa ser
 * `mailto:` ou URL `https:` (exigência do protocolo VAPID).
 */
export function vapidConfigFromEnv(
  env: Record<string, string | undefined>,
): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const subject = env.VAPID_SUBJECT?.trim() ?? '';
  if (!publicKey || !privateKey || !subject) return null;
  if (base64UrlBytes(publicKey) !== 65) return null;
  if (base64UrlBytes(privateKey) !== 32) return null;
  if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) return null;
  return { publicKey, privateKey, subject };
}

/** Push só liga com VAPID completo E conta de serviço (regras da collection). */
export function pushEnabled(env: Record<string, string | undefined>): VapidConfig | null {
  const vapid = vapidConfigFromEnv(env);
  if (!vapid) return null;
  if (!serviceCredentialsFromEnv(env as NodeJS.ProcessEnv)) return null;
  return vapid;
}

// ── Hashes (nunca persistir o token em claro) ───────────────────────────────

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashQueueToken(token: string): string {
  return sha256Hex(token.trim());
}

export function hashEndpoint(endpoint: string): string {
  return sha256Hex(endpoint.trim());
}

// ── Validação da inscrição vinda do navegador ───────────────────────────────

export type PushLang = 'pt' | 'en' | 'es';

export interface PushSubscriptionInput {
  token: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: PushLang;
}

/**
 * Hosts de push conhecidos. O servidor faz POST para o endpoint guardado;
 * sem allowlist, a rota pública de inscrição viraria um SSRF sob demanda.
 * Navegadores fora desta lista degradam para o alerta local da página.
 */
const PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  '.push.services.mozilla.com',
  'web.push.apple.com',
  '.notify.windows.com',
  '.wns.windows.com',
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix,
  );
}

const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;

/** Valida o corpo de `POST /api/fila/push`; `null` = entrada inválida. */
export function parseSubscriptionInput(body: unknown): PushSubscriptionInput | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const token = typeof b.token === 'string' ? b.token.trim() : '';
  if (!isValidQueueToken(token)) return null;

  const sub = b.subscription as Record<string, unknown> | undefined;
  if (!sub || typeof sub !== 'object') return null;
  const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint.trim() : '';
  if (!endpoint || endpoint.length > 2048 || !isAllowedPushEndpoint(endpoint)) return null;

  const keys = sub.keys as Record<string, unknown> | undefined;
  if (!keys || typeof keys !== 'object') return null;
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';
  // p256dh: ponto P-256 não comprimido (65 bytes); auth: segredo de 16 bytes.
  if (!BASE64URL_RE.test(p256dh) || base64UrlBytes(p256dh) !== 65) return null;
  if (!BASE64URL_RE.test(auth) || base64UrlBytes(auth) < 16) return null;

  const lang: PushLang = b.lang === 'en' || b.lang === 'es' ? b.lang : 'pt';
  return { token, endpoint, p256dh, auth, lang };
}

// ── Evento de chamada ───────────────────────────────────────────────────────

export type QueuePushEventKind = 'approaching' | 'next' | 'called';

export interface QueuePushEvent {
  kind: QueuePushEventKind;
  /** Grupos à frente no evento `approaching` (1–2); 0 nos demais. */
  groupsAhead: number;
}

/**
 * Evento notificável a partir do estado atual do grupo — mesmos limiares do
 * alerta local da página (≤2 grupos, próximo, entrou na água). `null` quando
 * não há nada a avisar (longe na fila, já saiu, estado desconhecido).
 */
export function queuePushEventFor(
  status: string,
  groupsAhead: number,
): QueuePushEvent | null {
  if (status === 'visiting') return { kind: 'called', groupsAhead: 0 };
  if (status !== 'queued') return null;
  if (groupsAhead <= 0) return { kind: 'next', groupsAhead: 0 };
  if (groupsAhead <= 2) return { kind: 'approaching', groupsAhead };
  return null;
}

/** Chave idempotente do evento: uma inscrição, um aviso por evento/dia. */
export function deliveryEventKey(
  subscriptionId: string,
  queueTokenHash: string,
  event: QueuePushEvent,
  dayBRT: string,
): string {
  return sha256Hex(
    [subscriptionId, queueTokenHash, event.kind, String(event.groupsAhead), dayBRT].join('|'),
  );
}

const PUSH_TEXT: Record<PushLang, Record<QueuePushEventKind, string>> = {
  pt: {
    approaching: 'Sua vez está chegando — faltam poucos grupos na sua frente.',
    next: 'Você é o próximo da fila — dirija-se à entrada.',
    called: 'Seu grupo foi chamado. Dirija-se à entrada do atrativo.',
  },
  en: {
    approaching: 'Your turn is coming up — only a few groups are ahead of you.',
    next: "You're next in line — please head to the entrance.",
    called: 'Your group has been called. Please head to the attraction entrance.',
  },
  es: {
    approaching: 'Tu turno se acerca — quedan pocos grupos delante de ti.',
    next: 'Eres el siguiente en la fila — dirígete a la entrada.',
    called: 'Tu grupo ha sido llamado. Dirígete a la entrada del atractivo.',
  },
};

/**
 * Payload do push: sem dado pessoal (sem nome, código, atrativo ou posição
 * exata). A URL abre a página da fila do próprio turista; o token vai só
 * dentro do payload cifrado ponta a ponta do Web Push.
 */
export function buildPushPayload(
  event: QueuePushEvent,
  lang: PushLang,
  queueToken: string,
): string {
  return JSON.stringify({
    title: 'Jalapão Monitor — Fila',
    body: PUSH_TEXT[lang][event.kind],
    tag: 'fila-status',
    url: `/fila/${encodeURIComponent(queueToken)}`,
  });
}

// ── Persistência (PocketBase via conta de serviço) ──────────────────────────

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  queueTokenHash: string;
  lang: PushLang;
  created: string;
}

export interface PushStore {
  upsertSubscription(input: PushSubscriptionInput): Promise<void>;
  deleteByEndpointHash(endpointHash: string): Promise<void>;
  listSubscriptions(limit: number): Promise<StoredPushSubscription[]>;
  deleteSubscription(id: string): Promise<void>;
  /** `true` se este processo ganhou o direito de enviar este evento. */
  claimDelivery(eventKey: string, subscriptionId: string, kind: QueuePushEventKind): Promise<boolean>;
  releaseDelivery(eventKey: string): Promise<void>;
  pruneDeliveriesBefore(isoDate: string): Promise<void>;
}

function escapeFilter(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

interface PbSubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  queue_token_hash: string;
  lang: string;
  created: string;
}

export const pocketbasePushStore: PushStore = {
  async upsertSubscription(input) {
    const endpointHash = hashEndpoint(input.endpoint);
    const data = {
      endpoint: input.endpoint,
      endpoint_hash: endpointHash,
      p256dh: input.p256dh,
      auth: input.auth,
      queue_token_hash: hashQueueToken(input.token),
      lang: input.lang,
    };
    const existing = await pb
      .collection('queue_push_subscriptions')
      .getFirstListItem<{ id: string }>(`endpoint_hash = "${endpointHash}"`)
      .catch(() => null);
    if (existing) {
      await pb.collection('queue_push_subscriptions').update(existing.id, data);
    } else {
      await pb.collection('queue_push_subscriptions').create(data);
    }
  },

  async deleteByEndpointHash(endpointHash) {
    const existing = await pb
      .collection('queue_push_subscriptions')
      .getFirstListItem<{ id: string }>(`endpoint_hash = "${escapeFilter(endpointHash)}"`)
      .catch(() => null);
    if (existing) await pb.collection('queue_push_subscriptions').delete(existing.id);
  },

  async listSubscriptions(limit) {
    const res = await pb
      .collection('queue_push_subscriptions')
      .getList<PbSubscriptionRecord>(1, limit, { sort: 'created' });
    return res.items.map((r) => ({
      id: r.id,
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
      queueTokenHash: r.queue_token_hash,
      lang: r.lang === 'en' || r.lang === 'es' ? r.lang : 'pt',
      created: r.created,
    }));
  },

  async deleteSubscription(id) {
    await pb.collection('queue_push_subscriptions').delete(id);
  },

  async claimDelivery(eventKey, subscriptionId, kind) {
    try {
      await pb.collection('queue_push_deliveries').create({
        event_key: eventKey,
        subscription_id: subscriptionId,
        kind,
      });
      return true;
    } catch (err) {
      // Índice único em event_key: 400 de validação = outro envio já
      // reivindicou este evento. Qualquer outro erro sobe — sem claim
      // confiável, não enviar é o comportamento seguro (sem duplicar).
      const status = (err as { status?: number })?.status;
      if (status === 400) return false;
      throw err;
    }
  },

  async releaseDelivery(eventKey) {
    const existing = await pb
      .collection('queue_push_deliveries')
      .getFirstListItem<{ id: string }>(`event_key = "${escapeFilter(eventKey)}"`)
      .catch(() => null);
    if (existing) await pb.collection('queue_push_deliveries').delete(existing.id);
  },

  async pruneDeliveriesBefore(isoDate) {
    const old = await pb
      .collection('queue_push_deliveries')
      .getList<{ id: string }>(1, 200, { filter: `created < "${escapeFilter(isoDate)}"` })
      .catch(() => null);
    if (!old) return;
    for (const item of old.items) {
      await pb.collection('queue_push_deliveries').delete(item.id).catch(() => {});
    }
  },
};

// ── Envio ───────────────────────────────────────────────────────────────────

export interface PushSender {
  send(sub: StoredPushSubscription, payload: string): Promise<void>;
}

/** Erro de envio com o HTTP do serviço de push, quando houver. */
export function pushErrorStatus(err: unknown): number | null {
  const status = (err as { statusCode?: unknown })?.statusCode;
  return typeof status === 'number' ? status : null;
}

export function createWebPushSender(vapid: VapidConfig): PushSender {
  return {
    async send(sub, payload) {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        {
          vapidDetails: {
            subject: vapid.subject,
            publicKey: vapid.publicKey,
            privateKey: vapid.privateKey,
          },
          TTL: 60 * 60,
          urgency: 'high',
          topic: 'fila-status',
        },
      );
    },
  };
}

// ── Varredura/despacho ──────────────────────────────────────────────────────

export interface DispatchDeps {
  store: PushStore;
  sender: PushSender;
  /** Visitas de hoje (BRT), todos os atrativos, com `queue_token`. */
  fetchTodayVisits: () => Promise<QueueVisitRecord[]>;
  now?: () => Date;
}

export interface DispatchResult {
  subscriptions: number;
  sent: number;
  skippedDuplicate: number;
  removedExpired: number;
  failed: number;
}

const MAX_SUBSCRIPTIONS_PER_DISPATCH = 500;

/**
 * Uma varredura: casa inscrições ativas com as visitas de hoje pelo hash do
 * token, decide o evento pela posição atual e envia no máximo um push por
 * evento/inscrição/dia. Falha de uma inscrição nunca interrompe as demais.
 * Inscrição sem visita hoje e criada antes de hoje é resíduo de outro dia:
 * apagada (retenção mínima — endpoint de push é dado do aparelho).
 */
export async function dispatchQueuePushes(deps: DispatchDeps): Promise<DispatchResult> {
  const result: DispatchResult = {
    subscriptions: 0,
    sent: 0,
    skippedDuplicate: 0,
    removedExpired: 0,
    failed: 0,
  };
  const subscriptions = await deps.store.listSubscriptions(MAX_SUBSCRIPTIONS_PER_DISPATCH);
  result.subscriptions = subscriptions.length;
  if (!subscriptions.length) return result;

  const visits = await deps.fetchTodayVisits();
  const day = todayBRT();
  const dayStart = todayBRTRange()[0].replace(' ', 'T');

  // Agrupa por atrativo para o cálculo de posição e indexa por hash do token.
  const byPlace = new Map<string, QueueVisitRecord[]>();
  const visitByTokenHash = new Map<string, QueueVisitRecord>();
  for (const visit of visits) {
    const list = byPlace.get(visit.atrativo) ?? [];
    list.push(visit);
    byPlace.set(visit.atrativo, list);
    if (visit.queue_token && isValidQueueToken(visit.queue_token)) {
      visitByTokenHash.set(hashQueueToken(visit.queue_token), visit);
    }
  }

  for (const sub of subscriptions) {
    try {
      const visit = visitByTokenHash.get(sub.queueTokenHash);
      if (!visit || !visit.queue_token) {
        // Sem grupo hoje: se a inscrição é de outro dia, limpa o resíduo.
        // Inscrição de hoje sem visita pode ser token ainda não sincronizado
        // do tablet — mantém e tenta na próxima varredura.
        if (sub.created && sub.created.replace(' ', 'T') < dayStart) {
          await deps.store.deleteSubscription(sub.id).catch(() => {});
          result.removedExpired += 1;
        }
        continue;
      }

      const groupId = visit.group_id?.trim() || visit.id;
      const pos = computeQueuePosition(byPlace.get(visit.atrativo) ?? [], groupId);
      const event = queuePushEventFor(pos.status, pos.groupsAhead);
      if (!event) continue;

      const eventKey = deliveryEventKey(sub.id, sub.queueTokenHash, event, day);
      const claimed = await deps.store.claimDelivery(eventKey, sub.id, event.kind);
      if (!claimed) {
        result.skippedDuplicate += 1;
        continue;
      }

      try {
        await deps.sender.send(sub, buildPushPayload(event, sub.lang, visit.queue_token));
        result.sent += 1;
      } catch (err) {
        const status = pushErrorStatus(err);
        // Diagnóstico sem dado do aparelho: só o HTTP do serviço de push
        // (ou o código do erro de rede), nunca endpoint/token/corpo.
        const code = (err as { code?: unknown })?.code;
        console.error(
          `[push-fila] envio falhou status=${status ?? 'sem-http'} code=${typeof code === 'string' ? code : '-'}`,
        );
        if (status === 404 || status === 410) {
          // Inscrição expirada/revogada: limpa e segue para os demais.
          await deps.store.deleteSubscription(sub.id).catch(() => {});
          result.removedExpired += 1;
        } else {
          // Falha transitória: libera o claim para a próxima varredura
          // tentar de novo (o push não foi aceito pelo serviço).
          await deps.store.releaseDelivery(eventKey).catch(() => {});
          result.failed += 1;
        }
      }
    } catch {
      // Uma inscrição quebrada (ex.: claim indisponível) não pode derrubar
      // a varredura inteira nem a consulta de posição que a acionou.
      result.failed += 1;
    }
  }

  // Retenção dos claims: 2 dias bastam para a idempotência do dia.
  const pruneBefore = new Date((deps.now?.() ?? new Date()).getTime() - 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .replace('T', ' ');
  await deps.store.pruneDeliveriesBefore(pruneBefore).catch(() => {});

  return result;
}

async function fetchTodayVisitsFromPocketBase(): Promise<QueueVisitRecord[]> {
  const [start, end] = todayBRTRange();
  return pb.collection('visits').getFullList<QueueVisitRecord>({
    filter: `arrival_time >= "${start}" && arrival_time <= "${end}" && status != "removido"`,
    fields:
      'id,group_id,atrativo,pax_qty,status,arrival_time,entry_time,exit_time,group_name,queue_token',
    sort: 'arrival_time',
  });
}

// Throttle do disparo oportunista: no máximo uma varredura a cada 15 s por
// processo, sem empilhar varreduras concorrentes. O watcher realtime não
// passa pelo throttle (ele já coalesce rajadas com debounce), mas compartilha
// o mesmo runner: se uma varredura está em andamento quando chega um evento
// novo, agenda exatamente uma varredura extra ao final (trailing), para o
// estado que mudou durante a varredura não esperar o próximo gatilho.
const DISPATCH_THROTTLE_MS = 15_000;
let lastDispatchAtMs = 0;
let dispatchInflight: Promise<DispatchResult | null> | null = null;
let dispatchPending = false;

function runDispatchSweep(vapid: VapidConfig): Promise<DispatchResult | null> {
  if (dispatchInflight) {
    dispatchPending = true;
    return dispatchInflight;
  }
  lastDispatchAtMs = Date.now();
  dispatchInflight = (async (): Promise<DispatchResult | null> => {
    let result: DispatchResult | null = null;
    try {
      do {
        dispatchPending = false;
        lastDispatchAtMs = Date.now();
        result = await dispatchQueuePushes({
          store: pocketbasePushStore,
          sender: createWebPushSender(vapid),
          fetchTodayVisits: fetchTodayVisitsFromPocketBase,
        });
      } while (dispatchPending);
      return result;
    } catch (err) {
      console.error('[push-fila] varredura falhou', err instanceof Error ? err.message : err);
      return null;
    } finally {
      dispatchInflight = null;
      dispatchPending = false;
    }
  })();
  return dispatchInflight;
}

/**
 * Disparo oportunista chamado pela rota de posição. Sem VAPID/conta de
 * serviço, ou dentro da janela de throttle, é um no-op silencioso — a fila
 * nunca espera nem quebra por causa do push.
 */
export function maybeDispatchQueuePushes(
  env: Record<string, string | undefined> = process.env,
): Promise<DispatchResult | null> {
  const vapid = pushEnabled(env);
  if (!vapid) return Promise.resolve(null);
  if (dispatchInflight) return runDispatchSweep(vapid);
  if (Date.now() - lastDispatchAtMs < DISPATCH_THROTTLE_MS) return Promise.resolve(null);
  return runDispatchSweep(vapid);
}

/**
 * Disparo do watcher realtime: imediato (sem o throttle de 15 s do
 * oportunista), coalescido com varredura em andamento via trailing.
 * Sem VAPID/conta de serviço é no-op.
 */
export function dispatchQueuePushesFromWatcher(
  env: Record<string, string | undefined> = process.env,
): Promise<DispatchResult | null> {
  const vapid = pushEnabled(env);
  if (!vapid) return Promise.resolve(null);
  return runDispatchSweep(vapid);
}

/** Despacho forçado (rota protegida por segredo, para cron externo). */
export async function forceDispatchQueuePushes(
  env: Record<string, string | undefined> = process.env,
): Promise<DispatchResult | null> {
  const vapid = pushEnabled(env);
  if (!vapid) return null;
  lastDispatchAtMs = Date.now();
  return dispatchQueuePushes({
    store: pocketbasePushStore,
    sender: createWebPushSender(vapid),
    fetchTodayVisits: fetchTodayVisitsFromPocketBase,
  });
}

/** Comparação em tempo constante do segredo da rota de dispatch. */
export function dispatchSecretMatches(
  provided: string | null,
  expected: string | undefined,
): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
