/**
 * Boot do servidor do Hub (Next.js instrumentation, requer
 * `experimental.instrumentationHook` em next.config.mjs).
 *
 * Sobe o watcher realtime do push da fila (#324). O import dinâmico dentro
 * do guard NEXT_RUNTIME é o padrão documentado do Next para manter código
 * só-Node (web-push, node:crypto) fora do bundle edge da instrumentation:
 * `instrumentation-node.ts` só é empacotado para o runtime Node.js.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
