/**
 * Google Cloud Vision (D4): conteúdo impróprio, rostos (só para desfocar,
 * nunca para identificar) e texto (print de tela/cartaz). Chave de API
 * restrita à Vision API em GOOGLE_VISION_API_KEY (Secret Manager → Dokploy).
 */
import type { SafeSearch } from './rules';

export interface VisionResult {
  safe: SafeSearch;
  faces: { boundingPoly?: { vertices?: { x?: number; y?: number }[] }; fdBoundingPoly?: { vertices?: { x?: number; y?: number }[] } }[];
  text: { boundingPoly?: { vertices?: { x?: number; y?: number }[] } }[];
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';
export const VISION_TIMEOUT_MS = 10000;

export async function analyzeImage(
  jpeg: Uint8Array,
  apiKey: string,
  fetcher: Fetcher = (u, i) => fetch(u, i),
  timeoutMs: number = VISION_TIMEOUT_MS,
): Promise<VisionResult> {
  const res = await fetcher(`${ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      requests: [
        {
          image: { content: Buffer.from(jpeg).toString('base64') },
          features: [
            { type: 'SAFE_SEARCH_DETECTION' },
            { type: 'FACE_DETECTION', maxResults: 50 },
            { type: 'TEXT_DETECTION' },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Vision HTTP ${res.status}`);
  const body = (await res.json()) as {
    responses?: {
      error?: { message?: string };
      safeSearchAnnotation?: SafeSearch;
      faceAnnotations?: VisionResult['faces'];
      textAnnotations?: VisionResult['text'];
    }[];
  };
  const r = body.responses?.[0];
  if (!r || r.error) throw new Error(`Vision: ${r?.error?.message ?? 'sem resposta'}`);
  return { safe: r.safeSearchAnnotation ?? {}, faces: r.faceAnnotations ?? [], text: r.textAnnotations ?? [] };
}
