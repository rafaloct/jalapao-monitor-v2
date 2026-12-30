/**
 * Host público do app do turista (TWA de /atrativos, #268). Nesse host a raiz
 * `/` leva direto para `/atrativos`, para o app nunca abrir o portal ou o
 * painel. Pode ser trocado por `TWA_PUBLIC_HOST` no build; vazio desliga.
 */
const TWA_PUBLIC_HOST = (process.env.TWA_PUBLIC_HOST ?? 'guia.triovia.org').trim();

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  compress: true,
  experimental: {
    optimizePackageImports: ['lucide-react'],
    // Boot do servidor (src/instrumentation.ts): watcher realtime do push
    // da fila (#324). Sem isto o register() nunca é chamado.
    instrumentationHook: true,
  },
  async redirects() {
    return [
      // Privacidade/termos canônicos dentro do escopo do TWA (#268); as
      // rotas antigas na raiz (já divulgadas, incl. ficha da Play Store)
      // redirecionam permanentemente. Caminhos duplicados de
      // src/lib/legal-identity.ts (este arquivo é JS puro): manter em sincronia.
      { source: '/privacidade', destination: '/atrativos/privacidade', permanent: true },
      { source: '/termos', destination: '/atrativos/termos', permanent: true },
      ...(TWA_PUBLIC_HOST
        ? [
            {
              source: '/',
              has: [{ type: 'host', value: TWA_PUBLIC_HOST }],
              destination: '/atrativos',
              permanent: false,
            },
          ]
        : []),
    ];
  },
};

export default nextConfig;
