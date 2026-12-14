import { buildAssetLinks } from '@/lib/tourist-twa';

/**
 * /.well-known/assetlinks.json — Digital Asset Links da TWA do turista (#268).
 *
 * Lido a cada pedido das variáveis de ambiente do serviço (Dokploy):
 * - `TWA_PACKAGE`: pacote do app do turista (nunca o do app de campo);
 * - `TWA_SHA256_FINGERPRINTS`: impressões digitais SHA-256, separadas por
 *   vírgula (a da chave de assinatura da Play e, se preciso, a de upload).
 *
 * Sem as duas, responde `[]`. Sempre 200, JSON, sem redirecionamento.
 */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const body = JSON.stringify(
    buildAssetLinks({
      TWA_PACKAGE: process.env.TWA_PACKAGE,
      TWA_SHA256_FINGERPRINTS: process.env.TWA_SHA256_FINGERPRINTS,
    }),
  );
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
