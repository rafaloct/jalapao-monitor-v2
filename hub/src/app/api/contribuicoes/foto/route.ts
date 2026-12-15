import { NextRequest, NextResponse } from 'next/server';

import { IpLimiter, clientIp, contribConfig, hashDevice } from '@/lib/contrib/config';
import { processPhoto } from '@/lib/contrib/pipeline';
import { MAX_PER_IP_PER_DAY, MAX_UPLOAD_BYTES, isApproximateCoordinate } from '@/lib/contrib/rules';
import { countDeviceToday, recentHashes, saveMedia } from '@/lib/contrib/store';
import { verifyTurnstile } from '@/lib/contrib/turnstile';
import { analyzeImage } from '@/lib/contrib/vision';
import { findPublicAttraction } from '@/lib/public-attractions';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ipLimiter = new IpLimiter(MAX_PER_IP_PER_DAY);

function num(v: FormDataEntryValue | null): number | null {
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: FormDataEntryValue | null): string | null {
  return typeof v === 'string' ? v : null;
}

/**
 * POST /api/contribuicoes/foto — foto de visitante, sem login.
 * multipart: place, file, device, turnstile, [caption, captured_at, lat, lng, acc]
 */
export async function POST(req: NextRequest) {
  const cfg = contribConfig();
  if (!cfg) return NextResponse.json({ code: 'desligado' }, { status: 503 });
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ code: 'arquivo_grande' }, { status: 413 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ code: 'formulario' }, { status: 400 });
  }
  const file = form.get('file');
  if (!(file instanceof Blob)) return NextResponse.json({ code: 'formulario' }, { status: 400 });

  const result = await processPhoto(
    {
      placeId: str(form.get('place')) ?? '',
      file: new Uint8Array(await file.arrayBuffer()),
      caption: str(form.get('caption')),
      capturedAtClient: str(form.get('captured_at')),
      lat: num(form.get('lat')),
      lng: num(form.get('lng')),
      accuracyM: num(form.get('acc')),
      deviceId: str(form.get('device')) ?? '',
      turnstileToken: str(form.get('turnstile')) ?? '',
      ip: clientIp(req.headers),
    },
    {
      now: () => new Date(),
      verifyTurnstile: (token, ip) => verifyTurnstile(token, ip, cfg.turnstileSecret),
      allowIp: (ip) => ipLimiter.allow(ip),
      hashDevice: (id) => hashDevice(cfg.salt, id),
      findPlace: async (id) => {
        const snap = await loadPublicAttractionsSnapshot();
        const p = findPublicAttraction(snap.places, id);
        if (!p || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return null;
        return { id: p.id, latitude: p.latitude, longitude: p.longitude, approximate: isApproximateCoordinate(p, snap.places) };
      },
      countDeviceToday,
      recentHashes,
      vision: async (jpeg) => (cfg.visionApiKey ? analyzeImage(jpeg, cfg.visionApiKey) : null),
      save: saveMedia,
    },
  );
  if (!result.ok) return NextResponse.json({ code: result.code }, { status: result.http });
  return NextResponse.json({ id: result.id, status: result.status, facesBlurred: result.facesBlurred });
}
