/**
 * Fiação de produção do watcher realtime do push da fila (#324).
 *
 * Chamado uma única vez no boot do servidor via `src/instrumentation.ts`
 * (`register()`), nunca em rota nem no navegador. Singleton em `globalThis`
 * para sobreviver a HMR em dev e a chamadas repetidas de `register()`
 * sem abrir duas conexões realtime no mesmo processo. (Com múltiplas
 * réplicas do Hub, cada processo mantém seu watcher; a idempotência por
 * `queue_push_deliveries.event_key` impede push duplicado entre réplicas.)
 *
 * Desliga sem ruído quando: push não configurado (sem VAPID/conta de
 * serviço) ou `QUEUE_PUSH_WATCHER=off` (escape operacional — o envio volta
 * ao gatilho oportunista/cron sem deploy de código).
 */

import { PB_URL, serviceAuthToken } from './pb';
import { dispatchQueuePushesFromWatcher, pushEnabled } from './push-queue';
import { startQueuePushWatcher, type QueuePushWatcherHandle } from './push-watcher';

const GLOBAL_KEY = Symbol.for('jalapao.queuePushWatcher');

type GlobalWithWatcher = typeof globalThis & {
  [GLOBAL_KEY]?: QueuePushWatcherHandle | null;
};

/** `true` se o watcher foi desligado explicitamente por ambiente. */
export function queuePushWatcherDisabled(env: Record<string, string | undefined>): boolean {
  return env.QUEUE_PUSH_WATCHER?.trim().toLowerCase() === 'off';
}

/**
 * Sobe o watcher se o push estiver configurado. Idempotente por processo.
 * Retorna o handle ativo ou `null` quando desligado/sem configuração.
 */
export function ensureQueuePushWatcher(
  env: Record<string, string | undefined> = process.env,
): QueuePushWatcherHandle | null {
  const globalRef = globalThis as GlobalWithWatcher;
  if (globalRef[GLOBAL_KEY]) return globalRef[GLOBAL_KEY];

  if (queuePushWatcherDisabled(env)) {
    console.log('[push-watcher] desligado por QUEUE_PUSH_WATCHER=off; push só oportunista/cron');
    return null;
  }
  if (!pushEnabled(env)) {
    console.log('[push-watcher] push não configurado (VAPID/conta de serviço); watcher não sobe');
    return null;
  }

  const handle = startQueuePushWatcher({
    pbBaseUrl: PB_URL,
    getAuthToken: serviceAuthToken,
    onQueueChange: () => dispatchQueuePushesFromWatcher(env),
  });
  globalRef[GLOBAL_KEY] = handle;
  return handle;
}
