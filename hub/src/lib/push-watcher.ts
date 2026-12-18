/**
 * Watcher realtime do push da fila (#324) — núcleo testável, sem imports.
 *
 * Fecha a lacuna do envio oportunista: em vez de depender de alguém
 * consultar `GET /api/fila/posicao` (throttle de 15 s) ou do cron externo
 * em `POST /api/fila/push/dispatch`, o Hub mantém uma conexão SSE com o
 * `/api/realtime` do PocketBase (mesmo protocolo já usado pelo relay do
 * telão em `src/app/api/tv/stream/route.ts`, autenticado com a conta de
 * serviço) assinando `visits/*`. Qualquer criação/edição/exclusão de
 * visita pode mudar a posição de alguém (chamada `fila → agua`, avanço da
 * fila, remoção), então cada evento agenda uma varredura de push com
 * debounce curto para coalescer rajadas (ex.: tablet sincronizando vários
 * grupos de uma vez).
 *
 * O watcher NÃO decide quem recebe push: ele só aciona a varredura
 * existente (`dispatchQueuePushes`), que mantém a idempotência por
 * `queue_push_deliveries.event_key` e a limpeza de inscrições 404/410.
 * Evento duplicado, reconexão ou varredura extra são inofensivos.
 *
 * Degradação: se a conexão cai, reconecta com backoff exponencial; os
 * gatilhos oportunista/cron continuam como rede de segurança. Sem VAPID
 * ou sem conta de serviço o watcher nem sobe (ver push-watcher-runtime).
 */

export interface SseFrame {
  event: string;
  data: string;
}

/** Parser incremental de frames SSE (`event:`/`data:` separados por linha vazia). */
export class SseFrameParser {
  private buffer = '';
  private currentEvent = '';
  private currentData = '';

  push(chunk: string): SseFrame[] {
    const frames: SseFrame[] = [];
    this.buffer += chunk;
    let nlIdx = this.buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = this.buffer.slice(0, nlIdx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(nlIdx + 1);
      if (line === '') {
        if (this.currentEvent || this.currentData) {
          frames.push({ event: this.currentEvent, data: this.currentData });
          this.currentEvent = '';
          this.currentData = '';
        }
      } else if (line.startsWith('event:')) {
        this.currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const part = line.slice(5).trim();
        this.currentData = this.currentData ? `${this.currentData}\n${part}` : part;
      }
      // Linhas `:` (keepalive/comentário) e demais campos são ignorados.
      nlIdx = this.buffer.indexOf('\n');
    }
    return frames;
  }
}

/**
 * `true` se o frame é um evento de `visits` que pode mudar a fila.
 * O PocketBase nomeia o evento SSE com o tópico assinado (`visits/*`) e o
 * payload é `{ action: 'create'|'update'|'delete', record: {...} }`.
 * Payload ilegível é ignorado (a varredura oportunista cobre o buraco).
 */
export function isQueueVisitEvent(frame: SseFrame): boolean {
  if (!frame.event.startsWith('visits/')) return false;
  try {
    const parsed = JSON.parse(frame.data) as { action?: unknown };
    return parsed.action === 'create' || parsed.action === 'update' || parsed.action === 'delete';
  } catch {
    return false;
  }
}

export type WatcherFetcher = (url: string, init: RequestInit) => Promise<Response>;

export interface QueuePushWatcherDeps {
  /** Base do PocketBase, ex.: `http://127.0.0.1:8090` (sem barra final obrigatória). */
  pbBaseUrl: string;
  /** Token da conta de serviço; chamado a cada (re)conexão e assinatura. */
  getAuthToken: () => Promise<string | null>;
  /** Varredura de push a acionar (idempotente); erros são logados, nunca propagados. */
  onQueueChange: () => Promise<unknown>;
  fetcher?: WatcherFetcher;
  /** Janela de coalescência de rajadas de eventos. Padrão: 500 ms. */
  debounceMs?: number;
  /** Backoff inicial de reconexão. Padrão: 1 s, dobra até `maxBackoffMs`. */
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
}

export interface QueuePushWatcherHandle {
  /** Encerra o watcher: aborta a conexão e cancela debounce/reconexão. */
  stop: () => void;
  /** Resolve quando o loop termina (após `stop()`); útil em testes/shutdown. */
  done: Promise<void>;
}

const WATCHER_SUBSCRIPTIONS = ['visits/*'];

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sobe o loop do watcher. Nunca lança: falha de conexão/assinatura vira
 * reconexão com backoff; `stop()` é a única saída do loop.
 */
export function startQueuePushWatcher(deps: QueuePushWatcherDeps): QueuePushWatcherHandle {
  const base = deps.pbBaseUrl.replace(/\/$/, '');
  const fetcher: WatcherFetcher = deps.fetcher ?? ((url, init) => fetch(url, init));
  const debounceMs = deps.debounceMs ?? 500;
  const initialBackoffMs = deps.initialBackoffMs ?? 1_000;
  const maxBackoffMs = deps.maxBackoffMs ?? 60_000;
  const sleep = deps.sleep ?? defaultSleep;
  const log = deps.log ?? ((message: string) => console.log(message));

  let stopped = false;
  let abort: AbortController | null = null;
  let cancelReader: (() => Promise<void>) | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleDispatch = () => {
    if (stopped || debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (stopped) return;
      void Promise.resolve()
        .then(() => deps.onQueueChange())
        .catch((err) => {
          log(`[push-watcher] varredura acionada falhou: ${err instanceof Error ? err.message : String(err)}`);
        });
    }, debounceMs);
    // Não segurar o processo vivo só pelo debounce (shutdown limpo).
    (debounceTimer as { unref?: () => void }).unref?.();
  };

  /** Uma conexão SSE até cair/encerrar. Resolve `true` se assinou com sucesso. */
  async function connectOnce(): Promise<boolean> {
    abort = new AbortController();
    const { signal } = abort;
    const token = await deps.getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = token;

    const res = await fetcher(`${base}/api/realtime`, {
      headers,
      cache: 'no-store',
      signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`realtime respondeu HTTP ${res.status}`);
    }

    let subscribed = false;
    const reader = res.body.getReader();
    // stop() cancela o reader além de abortar o fetch: garante saída do
    // loop mesmo se a implementação de fetch demorar a propagar o abort.
    cancelReader = () => reader.cancel().catch(() => {});
    const decoder = new TextDecoder();
    const parser = new SseFrameParser();
    try {
      while (!stopped && !signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const frame of parser.push(decoder.decode(value, { stream: true }))) {
          if (frame.event === 'PB_CONNECT') {
            const parsed = JSON.parse(frame.data) as { clientId?: unknown };
            if (typeof parsed.clientId !== 'string' || !parsed.clientId) continue;
            const subToken = await deps.getAuthToken();
            const subHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
            if (subToken) subHeaders.Authorization = subToken;
            const subRes = await fetcher(`${base}/api/realtime`, {
              method: 'POST',
              headers: subHeaders,
              body: JSON.stringify({
                clientId: parsed.clientId,
                subscriptions: WATCHER_SUBSCRIPTIONS,
              }),
              cache: 'no-store',
              signal,
            });
            if (!subRes.ok) throw new Error(`assinatura realtime HTTP ${subRes.status}`);
            subscribed = true;
            log('[push-watcher] conectado ao realtime do PocketBase (visits/*)');
            // Varredura de reconciliação: eventos perdidos enquanto estava
            // desconectado (ou antes do boot) são cobertos agora; a
            // idempotência por event_key evita push duplicado.
            scheduleDispatch();
          } else if (isQueueVisitEvent(frame)) {
            scheduleDispatch();
          }
        }
      }
    } finally {
      cancelReader = null;
      await reader.cancel().catch(() => {});
    }
    return subscribed;
  }

  const done = (async () => {
    let backoffMs = initialBackoffMs;
    while (!stopped) {
      try {
        const subscribed = await connectOnce();
        if (subscribed) backoffMs = initialBackoffMs;
        if (!stopped) log('[push-watcher] conexão realtime encerrada; reconectando');
      } catch (err) {
        if (!stopped) {
          log(
            `[push-watcher] realtime indisponível (${err instanceof Error ? err.message : String(err)}); ` +
              'push segue pelo gatilho oportunista/cron',
          );
        }
      }
      if (stopped) break;
      await sleep(backoffMs);
      backoffMs = Math.min(backoffMs * 2, maxBackoffMs);
    }
  })();

  return {
    stop() {
      stopped = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      abort?.abort();
      void cancelReader?.();
    },
    done,
  };
}
