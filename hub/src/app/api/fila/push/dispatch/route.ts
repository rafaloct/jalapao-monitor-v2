/**
 * `POST /api/fila/push/dispatch` — varredura forçada de push da fila (#324).
 *
 * O Hub não tem cron/worker: sem isto, o envio depende do disparo
 * oportunista nas consultas de posição. Um cron externo (ex.: a cada 1 min)
 * chamando esta rota com `Authorization: Bearer <PUSH_DISPATCH_SECRET>`
 * torna a chamada independente de qualquer página aberta.
 *
 * Sem `PUSH_DISPATCH_SECRET` configurado a rota não existe (404). A
 * resposta traz só contadores — nenhum endpoint, token ou dado pessoal.
 */

import { NextResponse } from 'next/server';

import { dispatchSecretMatches, forceDispatchQueuePushes } from '@/lib/push-queue';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const expected = process.env.PUSH_DISPATCH_SECRET?.trim();
  if (!expected) {
    return NextResponse.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const auth = req.headers.get('authorization') ?? '';
  const provided = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : null;
  if (!dispatchSecretMatches(provided, expected)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const result = await forceDispatchQueuePushes(process.env);
    return NextResponse.json(
      { enabled: !!result, ...(result ?? {}) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { error: 'dispatch_failed' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
