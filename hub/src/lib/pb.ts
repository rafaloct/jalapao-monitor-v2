import PocketBase from 'pocketbase';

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
pb.beforeSend = (url, options) => ({
  url,
  options: { ...options, cache: 'no-store' },
});

export default pb;
