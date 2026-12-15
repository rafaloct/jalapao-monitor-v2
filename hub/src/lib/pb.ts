import PocketBase from 'pocketbase';

import { rewriteForPainel } from './painel-access';
import { ServiceTokenCache, serviceCredentialsFromEnv, withAuthorization } from './pb-service';

// URL do PocketBase — configure via NEXT_PUBLIC_PB_URL (ver .env.example).
// Sem fallback para endereço de produção: ausente aponta para localhost
// (valor de desenvolvimento não sensível, mesma convenção do app Flutter).
export const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

const pb = new PocketBase(PB_URL);

// Desabilita auto-cancellation para evitar que queries paralelas
// no Promise.all do PlacesTab se cancelem mutuamente.
pb.autoCancellation(false);

// Freshness operacional (bug reproduzido em staging, 2026-12-10): em build
// de produção o Next.js 14 cacheia respostas de `fetch` no Data Cache do
// servidor — inclusive as chamadas do SDK feitas dentro de route handlers.
// Posições de fila e projeções ficavam congeladas na primeira leitura do
// dia mesmo com `export const dynamic = 'force-dynamic'` na rota, porque a
// recomputação usava as respostas cacheadas do PocketBase. `cache:
// 'no-store'` explícito em cada request desliga o Data Cache para todas as
// leituras server-side do SDK; no browser o mesmo comportamento já é o
// desejado para dados operacionais em tempo real.
//
// Conta de serviço (fase 2 do fechamento do acesso anônimo): só no servidor
// e só com PB_SERVICE_EMAIL/PB_SERVICE_PASSWORD definidas, as leituras levam
// o token dessa conta. No navegador essas variáveis não existem (sem
// NEXT_PUBLIC_), então nada muda lá.
const serviceTokens =
  typeof window === 'undefined'
    ? new ServiceTokenCache(PB_URL, serviceCredentialsFromEnv(process.env))
    : null;

pb.beforeSend = async (rawUrl, options) => {
  const next = { ...options, cache: 'no-store' as const };
  // Painel (/painel, com login): leituras passam pelo proxy /api/pb, que
  // envia o token da sessão. Fora do painel, nada muda.
  const url =
    typeof window !== 'undefined'
      ? rewriteForPainel(rawUrl, PB_URL, window.location.origin, window.location.pathname)
      : rawUrl;
  if (serviceTokens) {
    next.headers = withAuthorization(
      next.headers as Record<string, string> | undefined,
      await serviceTokens.get(),
    );
  }
  return { url, options: next };
};

/** Token da conta de serviço (só no servidor; null sem conta ou servidor fora). */
export async function serviceAuthToken(): Promise<string | null> {
  return serviceTokens ? serviceTokens.get() : null;
}

export default pb;
