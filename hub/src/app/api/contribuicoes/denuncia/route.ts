import { NextRequest, NextResponse } from 'next/server';

import { IpLimiter, clientIp } from '@/lib/contrib/config';
import { isRecordId, reportMedia } from '@/lib/contrib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Denúncia anônima: poucas por IP para não virar ferramenta de ocultar fotos.
const limiter = new IpLimiter(20);

/** POST /api/contribuicoes/denuncia — { id } */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ code: 'formulario' }, { status: 400 });
  }
  const id = (body as { id?: unknown })?.id;
  if (!isRecordId(id)) return NextResponse.json({ code: 'formulario' }, { status: 400 });
  if (!limiter.allow(clientIp(req.headers))) return NextResponse.json({ code: 'limite_ip' }, { status: 429 });
  const ok = await reportMedia(id).catch(() => false);
  // Resposta igual com ou sem efeito: não revela estado da foto.
  return NextResponse.json({ ok: true, registered: ok });
}
