/**
 * Acesso do Hub à coleção place_media com a conta de serviço (só servidor).
 * A coleção é fechada para anônimos (migration CTB-1): o público só vê o que
 * esta camada projeta.
 */
import { PB_URL, serviceAuthToken } from '../pb';
import { todayBRTRange } from '../tz';
import { REPORTS_TO_HIDE } from './rules';
import type { NewMediaRecord } from './pipeline';

const ID_RE = /^[a-z0-9]{15}$/;
const HEX_RE = /^[a-f0-9]{16,64}$/;

export function isRecordId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

async function pbFetch(path: string, init: RequestInit = {}, token?: string | null): Promise<Response> {
  const auth = token ?? (await serviceAuthToken());
  if (!auth) throw new Error('conta de serviço indisponível');
  const headers = new Headers(init.headers);
  headers.set('Authorization', auth);
  return fetch(`${PB_URL.replace(/\/$/, '')}${path}`, { ...init, headers, cache: 'no-store' });
}

async function pbJson<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const res = await pbFetch(path, init, token);
  if (!res.ok) throw new Error(`PocketBase HTTP ${res.status} em ${path.split('?')[0]}`);
  return (await res.json()) as T;
}

function q(filter: string, extra: Record<string, string> = {}): string {
  return new URLSearchParams({ filter, ...extra }).toString();
}

export async function countDeviceToday(deviceHash: string, placeId: string): Promise<{ place: number; total: number }> {
  if (!HEX_RE.test(deviceHash) || !isRecordId(placeId)) throw new Error('parâmetros inválidos');
  const [s, e] = todayBRTRange();
  const base = `device_hash = "${deviceHash}" && received_at >= "${s}" && received_at <= "${e}"`;
  type L = { totalItems: number };
  const [all, here] = await Promise.all([
    pbJson<L>(`/api/collections/place_media/records?${q(base, { perPage: '1', fields: 'id' })}`),
    pbJson<L>(`/api/collections/place_media/records?${q(`${base} && place = "${placeId}"`, { perPage: '1', fields: 'id' })}`),
  ]);
  return { place: here.totalItems, total: all.totalItems };
}

export async function recentHashes(placeId: string): Promise<{ id: string; phash: string }[]> {
  if (!isRecordId(placeId)) return [];
  const r = await pbJson<{ items: { id: string; phash: string }[] }>(
    `/api/collections/place_media/records?${q(`place = "${placeId}" && phash != ""`, { perPage: '500', sort: '-received_at', fields: 'id,phash' })}`,
  );
  return r.items;
}

export async function saveMedia(record: NewMediaRecord, jpeg: Buffer): Promise<string> {
  const form = new FormData();
  for (const [k, v] of Object.entries(record)) {
    if (v === null || v === undefined) continue;
    form.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  form.set('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'foto.jpg');
  const r = await pbJson<{ id: string }>('/api/collections/place_media/records', { method: 'POST', body: form });
  return r.id;
}

export interface PublicPhoto {
  id: string;
  url: string;
  thumbUrl: string;
  source: 'posto' | 'colaborador' | 'visitante';
  capturedAt: string | null;
  caption: string;
  dailyShot: boolean;
}

interface MediaRow {
  id: string;
  collectionId: string;
  file: string;
  source: PublicPhoto['source'];
  captured_at: string;
  received_at: string;
  caption: string;
  is_daily_shot: boolean;
}

export function mediaFileUrl(row: { id: string; file: string }, thumb?: string): string {
  const t = thumb ? `?thumb=${thumb}` : '';
  return `${PB_URL.replace(/\/$/, '')}/api/files/place_media/${row.id}/${encodeURIComponent(row.file)}${t}`;
}

/** Fotos aprovadas mais recentes do local, só com campos públicos. */
export async function listApproved(placeId: string, limit = 12): Promise<PublicPhoto[]> {
  if (!isRecordId(placeId)) return [];
  try {
    const r = await pbJson<{ items: MediaRow[] }>(
      `/api/collections/place_media/records?${q(`place = "${placeId}" && status = "aprovada" && kind = "photo"`, {
        perPage: String(limit),
        sort: '-captured_at,-received_at',
        fields: 'id,collectionId,file,source,captured_at,received_at,caption,is_daily_shot',
      })}`,
    );
    return r.items.map((m) => ({
      id: m.id,
      url: mediaFileUrl(m, '800x0'),
      thumbUrl: mediaFileUrl(m, '480x480'),
      source: m.source,
      capturedAt: m.captured_at || m.received_at || null,
      caption: m.caption ?? '',
      dailyShot: !!m.is_daily_shot,
    }));
  } catch {
    // Sem conta de serviço ou PocketBase fora: a página segue sem galeria.
    return [];
  }
}

/** Denúncia: soma 1; a partir de REPORTS_TO_HIDE a foto aprovada fica oculta. */
export async function reportMedia(id: string): Promise<boolean> {
  if (!isRecordId(id)) return false;
  const res = await pbFetch(`/api/collections/place_media/records/${id}?fields=id,status,reports`);
  if (!res.ok) return false;
  const row = (await res.json()) as { status: string; reports?: number };
  if (row.status !== 'aprovada') return false;
  const reports = (row.reports ?? 0) + 1;
  const patch: Record<string, unknown> = { reports };
  if (reports >= REPORTS_TO_HIDE) patch.status = 'oculta';
  const up = await pbFetch(`/api/collections/place_media/records/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return up.ok;
}
