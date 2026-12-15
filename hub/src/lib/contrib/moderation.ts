/**
 * Moderação das contribuições no /painel (só servidor). Toda escrita usa o
 * token de quem está logado: as regras do PocketBase (CTB-1) decidem o que
 * cada papel modera (gestor/gerente só o próprio local).
 */
import { PB_URL } from '../pb';
import { blurBoxes } from './image';
import { MAX_TEXT_RATIO, faceBoxes, safeSearchFlags, safeSearchRejects, textCoverage, type RejectReason } from './rules';
import { analyzeImage } from './vision';
import sharp from 'sharp';

const BASE = PB_URL.replace(/\/$/, '');
export const MOD_STATUSES = ['recebida', 'aprovada', 'oculta', 'recusada'] as const;
export type ModStatus = (typeof MOD_STATUSES)[number];
export const MOD_ACTIONS = ['aprovar', 'recusar', 'capa', 'reanalisar'] as const;
export type ModAction = (typeof MOD_ACTIONS)[number];
export const REJECT_REASONS: RejectReason[] = ['impropria', 'print_texto', 'repetida', 'antiga', 'fora_do_local', 'baixa_qualidade', 'outra'];

export interface ModItem {
  id: string;
  place: string;
  placeName: string;
  source: string;
  status: string;
  thumbUrl: string;
  fullUrl: string;
  caption: string;
  capturedAt: string | null;
  receivedAt: string;
  distanceM: number | null;
  reports: number;
  rejectReason: string | null;
  checks: Record<string, unknown>;
}

interface Row {
  id: string;
  place: string;
  file: string;
  source: string;
  status: string;
  caption: string;
  captured_at: string;
  received_at: string;
  distance_m: number | null;
  reports: number;
  reject_reason: string;
  checks: Record<string, unknown> | null;
  expand?: { place?: { name?: string } };
}

function fileUrl(r: { id: string; file: string }, thumb?: string) {
  return `${BASE}/api/files/place_media/${r.id}/${encodeURIComponent(r.file)}${thumb ? `?thumb=${thumb}` : ''}`;
}

export async function listForModeration(token: string, status: ModStatus): Promise<{ items: ModItem[]; counts: Record<ModStatus, number> }> {
  const h = { Authorization: token };
  const list = async (st: string, perPage: number) => {
    const qs = new URLSearchParams({
      filter: `status = "${st}"`,
      sort: st === 'recebida' ? 'received_at' : '-received_at',
      perPage: String(perPage),
      expand: 'place',
      fields: 'id,place,file,source,status,caption,captured_at,received_at,distance_m,reports,reject_reason,checks,expand.place.name',
    });
    const res = await fetch(`${BASE}/api/collections/place_media/records?${qs}`, { headers: h, cache: 'no-store' });
    if (!res.ok) throw new Error(`PocketBase HTTP ${res.status}`);
    return (await res.json()) as { items: Row[]; totalItems: number };
  };
  const [main, ...others] = await Promise.all([list(status, 50), ...MOD_STATUSES.map((s) => list(s, 1))]);
  const counts = Object.fromEntries(MOD_STATUSES.map((s, i) => [s, others[i].totalItems])) as Record<ModStatus, number>;
  return {
    counts,
    items: main.items.map((r) => ({
      id: r.id,
      place: r.place,
      placeName: r.expand?.place?.name ?? r.place,
      source: r.source,
      status: r.status,
      thumbUrl: fileUrl(r, '480x480'),
      fullUrl: fileUrl(r),
      caption: r.caption ?? '',
      capturedAt: r.captured_at || null,
      receivedAt: r.received_at,
      distanceM: r.distance_m ?? null,
      reports: r.reports ?? 0,
      rejectReason: r.reject_reason || null,
      checks: r.checks ?? {},
    })),
  };
}

async function getRow(token: string, id: string): Promise<Row> {
  const res = await fetch(`${BASE}/api/collections/place_media/records/${id}`, { headers: { Authorization: token }, cache: 'no-store' });
  if (!res.ok) throw new ModError(res.status === 404 ? 404 : 502, 'nao_encontrada');
  return (await res.json()) as Row;
}

async function patch(token: string, id: string, body: Record<string, unknown> | FormData) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${BASE}/api/collections/place_media/records/${id}`, {
    method: 'PATCH',
    headers: isForm ? { Authorization: token } : { Authorization: token, 'Content-Type': 'application/json' },
    body: isForm ? body : JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) throw new ModError(res.status === 404 ? 404 : 403, 'sem_permissao');
}

export class ModError extends Error {
  constructor(
    readonly http: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export async function moderate(
  token: string,
  reviewerId: string,
  id: string,
  action: ModAction,
  reason: RejectReason | null,
  visionApiKey: string | null,
): Promise<{ status: string }> {
  const row = await getRow(token, id);
  const reviewed = { reviewed_by: reviewerId, reviewed_at: new Date().toISOString() };

  if (action === 'recusar') {
    await patch(token, id, { status: 'recusada', reject_reason: reason ?? 'outra', ...reviewed });
    return { status: 'recusada' };
  }

  if (action === 'reanalisar') {
    if (!visionApiKey) throw new ModError(503, 'vision_desligado');
    const img = Buffer.from(await (await fetch(fileUrl(row), { cache: 'no-store' })).arrayBuffer());
    const meta = await sharp(img).metadata();
    const v = await analyzeImage(img, visionApiKey).catch(() => null);
    if (!v) throw new ModError(502, 'vision_indisponivel');
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    const textRatio = textCoverage(v.text, width, height);
    const checks = { ...(row.checks ?? {}), vision: 'ok', safe: v.safe, flag_safe: safeSearchFlags(v.safe), text_ratio: textRatio };
    if (safeSearchRejects(v.safe) || textRatio > MAX_TEXT_RATIO) {
      await patch(token, id, { status: 'recusada', reject_reason: safeSearchRejects(v.safe) ? 'impropria' : 'print_texto', checks, ...reviewed });
      return { status: 'recusada' };
    }
    const boxes = faceBoxes(v.faces, width, height);
    const form = new FormData();
    form.set('checks', JSON.stringify({ ...checks, faces_blurred: boxes.length }));
    if (boxes.length > 0) form.set('file', new Blob([new Uint8Array(await blurBoxes(img, boxes))], { type: 'image/jpeg' }), 'foto.jpg');
    await patch(token, id, form);
    return { status: row.status };
  }

  // aprovar / capa: sem análise de conteúdo (rostos ainda não desfocados), não publica.
  if ((row.checks ?? {}).vision !== 'ok') throw new ModError(409, 'precisa_reanalisar');
  await patch(token, id, { status: 'aprovada', reject_reason: '', ...reviewed });
  if (action === 'capa') {
    const img = await (await fetch(fileUrl(row), { cache: 'no-store' })).arrayBuffer();
    const form = new FormData();
    form.set('image', new Blob([img], { type: 'image/jpeg' }), 'capa.jpg');
    const res = await fetch(`${BASE}/api/collections/places/records/${row.place}`, {
      method: 'PATCH',
      headers: { Authorization: token },
      body: form,
      cache: 'no-store',
    });
    if (!res.ok) throw new ModError(403, 'capa_sem_permissao');
  }
  return { status: 'aprovada' };
}
