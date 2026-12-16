/**
 * GET /api/tv/stream — relay SSE de eventos realtime do PocketBase para o telão (/tv).
 *
 * O servidor autentica no `/api/realtime` do PocketBase com a conta de serviço
 * (PB_SERVICE_EMAIL/PB_SERVICE_PASSWORD) e repassa apenas sinais leves
 * (`event: ready` / `event: refresh`), sem expor registros ou PII no navegador.
 */

import { PB_URL, serviceAuthToken } from '@/lib/pb';

export const dynamic = 'force-dynamic';

const REALTIME_SUBSCRIPTIONS = [
  'places/*',
  'place_visits/*',
  'visits/*',
  'reservations/*',
  'place_offers/*',
];

const KEEPALIVE_MS = 25_000;

export async function GET(request: Request) {
  const upstreamAbort = new AbortController();
  const onAbort = () => upstreamAbort.abort();
  request.signal.addEventListener('abort', onAbort, { once: true });

  const encoder = new TextEncoder();
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Stream já fechado pelo cliente
        }
      };

      const cleanup = () => {
        if (keepaliveTimer) {
          clearInterval(keepaliveTimer);
          keepaliveTimer = null;
        }
        request.signal.removeEventListener('abort', onAbort);
        upstreamAbort.abort();
      };

      keepaliveTimer = setInterval(() => {
        send(': keepalive\n\n');
      }, KEEPALIVE_MS);

      try {
        const base = PB_URL.replace(/\/$/, '');
        const token = await serviceAuthToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = token;

        const res = await fetch(`${base}/api/realtime`, {
          headers,
          cache: 'no-store',
          signal: upstreamAbort.signal,
        });

        if (!res.ok || !res.body) {
          cleanup();
          controller.close();
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = '';
        let currentData = '';

        const handleFrame = async (eventName: string, dataRaw: string) => {
          if (eventName === 'PB_CONNECT') {
            try {
              const parsed = JSON.parse(dataRaw) as { clientId?: string };
              if (!parsed.clientId) return;
              const subToken = await serviceAuthToken();
              const subHeaders: Record<string, string> = {
                'Content-Type': 'application/json',
              };
              if (subToken) subHeaders.Authorization = subToken;

              const subRes = await fetch(`${base}/api/realtime`, {
                method: 'POST',
                headers: subHeaders,
                body: JSON.stringify({
                  clientId: parsed.clientId,
                  subscriptions: REALTIME_SUBSCRIPTIONS,
                }),
                cache: 'no-store',
                signal: upstreamAbort.signal,
              });
              if (subRes.ok) {
                send('event: ready\ndata: {}\n\n');
              }
            } catch {
              // Se falhar a assinatura, o cliente segue com polling de 20s.
            }
            return;
          }

          if (eventName) {
            send('event: refresh\ndata: {}\n\n');
          }
        };

        while (!upstreamAbort.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let nlIdx = buffer.indexOf('\n');
          while (nlIdx !== -1) {
            const line = buffer.slice(0, nlIdx).replace(/\r$/, '');
            buffer = buffer.slice(nlIdx + 1);

            if (line === '') {
              if (currentEvent || currentData) {
                await handleFrame(currentEvent, currentData);
                currentEvent = '';
                currentData = '';
              }
            } else if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              const part = line.slice(5).trim();
              currentData = currentData ? `${currentData}\n${part}` : part;
            }
            nlIdx = buffer.indexOf('\n');
          }
        }
      } catch {
        // Desconexão ou PocketBase indisponível: encerra stream; polling mantém /tv vivo.
      } finally {
        cleanup();
        try {
          controller.close();
        } catch {
          // já fechado
        }
      }
    },
    cancel() {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      request.signal.removeEventListener('abort', onAbort);
      upstreamAbort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
