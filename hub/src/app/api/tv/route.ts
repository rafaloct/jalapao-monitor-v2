/**
 * GET /api/tv — snapshot operacional sanitizado para o telão (/tv).
 *
 * Lê do PocketBase pelo servidor (com conta de serviço quando configurada)
 * para permitir fechar a leitura anônima sem apagar os telões de recepção.
 */

import { NextResponse } from 'next/server';
import { loadTvSnapshot } from '@/lib/tv-server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    const payload = await loadTvSnapshot();
    return NextResponse.json(payload, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: 'tv_snapshot_unavailable' },
      { status: 503, headers: NO_STORE },
    );
  }
}
