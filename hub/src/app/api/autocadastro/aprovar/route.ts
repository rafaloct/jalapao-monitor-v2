/**
 * `POST /api/autocadastro/aprovar` — aprovação da reivindicação (AUT-1).
 *
 * Só gestão (admin/coordenador/gestor). Aprovar faz, numa tacada:
 * claim `approved`, place `active` (se estava pending), vínculo
 * `users.place_id` da conta do dono e emissão da chave trial de 14 dias
 * (só hash no servidor; a chave em claro volta UMA vez nesta resposta
 * para a equipe entregar ao dono). Checkout acumulado TrioVia já ficou
 * gravado na reivindicação como padrão.
 */

import { NextResponse } from 'next/server';
import {
  generateActivationKey,
  hashActivationKey,
  keyPrefix,
  normalizeActivationKey,
} from '@/lib/activation-key';
import { TRIAL_DAYS } from '@/lib/autocadastro';
import pb, { PB_URL } from '@/lib/pb';

export const dynamic = 'force-dynamic';

const GESTAO_ROLES = new Set(['admin', 'coordenador', 'gestor']);

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function verifyGestao(req: Request): Promise<{ id: string } | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const res = await fetch(`${PB_URL.replace(/\/$/, '')}/api/collections/users/auth-refresh`, {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { record?: { id?: unknown; role?: unknown } };
    if (typeof body.record?.id !== 'string') return null;
    if (!GESTAO_ROLES.has(String(body.record.role))) return null;
    return { id: body.record.id };
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const gestao = await verifyGestao(req);
  if (!gestao) return json({ error: 'unauthorized' }, 401);
  let payload: { claimId?: unknown; decision?: unknown };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return json({ error: 'JSON inválido.' }, 400);
  }
  const claimId = typeof payload.claimId === 'string' ? payload.claimId : '';
  const decision = payload.decision === 'rejected' ? 'rejected' : 'approved';
  if (!claimId) return json({ error: 'claimId obrigatório.' }, 400);

  try {
    const claim = await pb.collection('place_claims').getOne(claimId);
    if (claim.status !== 'pending') return json({ error: 'claim_not_pending' }, 409);
    const now = new Date();

    if (decision === 'rejected') {
      await pb.collection('place_claims').update(claimId, {
        status: 'rejected',
        reviewed_by: gestao.id,
        reviewed_at: now.toISOString(),
      });
      return json({ claimId, status: 'rejected' }, 200);
    }

    // Chave trial: gerada aqui, só hash persiste (ACT-1).
    const clearKey = generateActivationKey();
    const compact = normalizeActivationKey(clearKey) as string;
    const { hash, alg } = hashActivationKey(compact, process.env.ACTIVATION_KEY_PEPPER || null);
    const expiresAt = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
    await pb.collection('activation_keys').create({
      key_hash: hash,
      hash_alg: alg,
      key_prefix: keyPrefix(compact),
      label: `Autocadastro ${String(claim.owner_name ?? '')}`.slice(0, 160),
      place_id: claim.place_id,
      plan: 'trial',
      status: 'active',
      max_devices: 3,
      trial_days: TRIAL_DAYS,
      expires_at: expiresAt.toISOString(),
      created_by: gestao.id,
    });

    const place = await pb.collection('places').getOne(String(claim.place_id)).catch(() => null);
    if (place && place.status === 'pending') {
      await pb.collection('places').update(place.id, { status: 'active' });
    }
    await pb.collection('users').update(String(claim.user_id), { place_id: claim.place_id });
    await pb.collection('place_claims').update(claimId, {
      status: 'approved',
      trial_key_prefix: keyPrefix(compact),
      reviewed_by: gestao.id,
      reviewed_at: now.toISOString(),
    });

    return json(
      {
        claimId,
        status: 'approved',
        placeId: claim.place_id,
        payoutMethod: claim.payout_method,
        payoutTermDays: claim.payout_term_days,
        trialDays: TRIAL_DAYS,
        // Exibida uma única vez: entregar ao dono e não guardar.
        activationKey: clearKey,
      },
      200,
    );
  } catch {
    return json({ error: 'autocadastro_unavailable' }, 503);
  }
}
