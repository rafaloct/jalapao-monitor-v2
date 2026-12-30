/**
 * Lado Node.js da instrumentation (importado só com NEXT_RUNTIME=nodejs):
 * sobe o watcher realtime do push da fila (#324), que assina `visits/*` no
 * PocketBase e aciona a varredura de push a cada mudança, sem depender de
 * polling da página do turista. Sem VAPID/conta de serviço (ou com
 * QUEUE_PUSH_WATCHER=off) é um no-op logado.
 */
import { ensureQueuePushWatcher } from './lib/push-watcher-runtime';

ensureQueuePushWatcher();
