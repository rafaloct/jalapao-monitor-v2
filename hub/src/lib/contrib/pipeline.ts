/**
 * Pipeline de envio de foto do visitante (sem login) —
 * docs/product/CONTRIBUICOES-PUBLICAS.md §5. Do mais barato ao mais caro.
 * Tudo que toca rede/armazenamento vem em `deps` (testável sem PocketBase,
 * sem Vision e sem Turnstile). Foto recusada não é gravada.
 */
import { blurBoxes, dhash, prepareImage } from './image';
import {
  LICENSE,
  MAX_AGE_H,
  MAX_DISTANCE_M,
  MAX_PER_DAY,
  MAX_PER_PLACE_PER_DAY,
  MAX_TEXT_RATIO,
  MAX_UPLOAD_BYTES,
  ageHours,
  checkCaption,
  distanceM,
  exifCaptureDate,
  faceBoxes,
  findDuplicate,
  safeSearchFlags,
  safeSearchRejects,
  textCoverage,
  type RejectReason,
} from './rules';
import type { VisionResult } from './vision';

export interface PhotoInput {
  placeId: string;
  file: Uint8Array;
  caption: string | null;
  /** ISO enviado pelo aparelho (EXIF lido no aparelho ou data do arquivo). */
  capturedAtClient: string | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  deviceId: string;
  turnstileToken: string;
  ip: string | null;
}

export interface PlaceRef {
  id: string;
  latitude: number;
  longitude: number;
  /** coordenada repetida em 3+ locais: distância não é confiável */
  approximate: boolean;
}

export interface NewMediaRecord {
  place: string;
  source: 'visitante';
  kind: 'photo';
  device_hash: string;
  captured_at: string | null;
  distance_m: number | null;
  accuracy_m: number | null;
  caption: string;
  status: 'recebida';
  checks: Record<string, unknown>;
  phash: string;
  license: typeof LICENSE;
  reports: 0;
}

export interface PipelineDeps {
  now: () => Date;
  verifyTurnstile: (token: string, ip: string | null) => Promise<boolean>;
  /** registra a tentativa e diz se o IP ainda pode enviar hoje */
  allowIp: (ip: string | null) => boolean;
  hashDevice: (deviceId: string) => string;
  findPlace: (placeId: string) => Promise<PlaceRef | null>;
  /** envios do aparelho hoje (BRT): no local e no total */
  countDeviceToday: (deviceHash: string, placeId: string) => Promise<{ place: number; total: number }>;
  recentHashes: (placeId: string) => Promise<{ id: string; phash: string }[]>;
  /** null = Vision não configurado ou fora do ar */
  vision: (jpeg: Uint8Array) => Promise<VisionResult | null>;
  save: (record: NewMediaRecord, jpeg: Buffer) => Promise<string>;
}

export type PipelineError =
  | 'turnstile'
  | 'limite_ip'
  | 'aparelho_invalido'
  | 'local_invalido'
  | 'arquivo_grande'
  | 'limite_local'
  | 'limite_dia'
  | 'legenda'
  | 'armazenamento';

export type PipelineResult =
  | { ok: true; id: string; status: 'recebida'; facesBlurred: number; visionOk: boolean }
  | { ok: false; code: PipelineError | RejectReason; http: number };

const DEVICE_RE = /^[A-Za-z0-9-]{16,64}$/;

function coord(v: number | null, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
}

export async function processPhoto(input: PhotoInput, deps: PipelineDeps): Promise<PipelineResult> {
  // 1. Portão: robô, IP, aparelho, local, tamanho, limites.
  if (!(await deps.verifyTurnstile(input.turnstileToken, input.ip))) return { ok: false, code: 'turnstile', http: 403 };
  if (!deps.allowIp(input.ip)) return { ok: false, code: 'limite_ip', http: 429 };
  if (!DEVICE_RE.test(input.deviceId)) return { ok: false, code: 'aparelho_invalido', http: 400 };
  const place = await deps.findPlace(input.placeId);
  if (!place) return { ok: false, code: 'local_invalido', http: 404 };
  if (input.file.byteLength === 0 || input.file.byteLength > MAX_UPLOAD_BYTES) {
    return { ok: false, code: 'arquivo_grande', http: 413 };
  }
  const deviceHash = deps.hashDevice(input.deviceId);
  const used = await deps.countDeviceToday(deviceHash, place.id);
  if (used.place >= MAX_PER_PLACE_PER_DAY) return { ok: false, code: 'limite_local', http: 429 };
  if (used.total >= MAX_PER_DAY) return { ok: false, code: 'limite_dia', http: 429 };
  const caption = checkCaption(input.caption);
  if (!caption.ok) return { ok: false, code: 'legenda', http: 422 };

  // 2. Re-codificação (sem EXIF/GPS) e tamanho mínimo.
  const prepared = await prepareImage(input.file);
  if (!prepared) return { ok: false, code: 'baixa_qualidade', http: 422 };

  // 3. Data de captura: EXIF do original, senão a do aparelho.
  const now = deps.now();
  const exif = exifCaptureDate(input.file);
  const client = input.capturedAtClient ? new Date(input.capturedAtClient) : null;
  const captured = exif ?? (client && !Number.isNaN(client.getTime()) ? client : null);
  if (captured && ageHours(captured, now) > MAX_AGE_H) return { ok: false, code: 'antiga', http: 422 };

  // 4. Distância (D1: 1 km). Sem localização: aceita e marca para revisão.
  const lat = coord(input.lat, -90, 90);
  const lng = coord(input.lng, -180, 180);
  const dist = lat !== null && lng !== null ? Math.round(distanceM(lat, lng, place.latitude, place.longitude)) : null;
  if (dist !== null && dist > MAX_DISTANCE_M && !place.approximate) return { ok: false, code: 'fora_do_local', http: 422 };

  // 5. Repetida.
  const hash = await dhash(prepared.jpeg);
  const dupOf = findDuplicate(hash, await deps.recentHashes(place.id));
  if (dupOf) return { ok: false, code: 'repetida', http: 409 };

  // 6. Conteúdo (Vision). Falha do serviço não publica nem recusa: fica
  //    para a moderação, que não consegue aprovar sem reanalisar.
  let vision: VisionResult | null = null;
  try {
    vision = await deps.vision(prepared.jpeg);
  } catch {
    vision = null;
  }
  let jpeg = prepared.jpeg;
  let faces = 0;
  let textRatio: number | null = null;
  if (vision) {
    if (safeSearchRejects(vision.safe)) return { ok: false, code: 'impropria', http: 422 };
    textRatio = textCoverage(vision.text, prepared.width, prepared.height);
    if (textRatio > MAX_TEXT_RATIO) return { ok: false, code: 'print_texto', http: 422 };
    const boxes = faceBoxes(vision.faces, prepared.width, prepared.height);
    faces = boxes.length;
    jpeg = await blurBoxes(prepared.jpeg, boxes);
  }

  // 7. Grava como recebida (visitante nunca publica sozinho).
  const record: NewMediaRecord = {
    place: place.id,
    source: 'visitante',
    kind: 'photo',
    device_hash: deviceHash,
    captured_at: captured ? captured.toISOString() : null,
    distance_m: dist,
    accuracy_m: dist !== null ? coord(input.accuracyM, 0, 100_000) : null,
    caption: caption.caption,
    status: 'recebida',
    phash: hash,
    license: LICENSE,
    reports: 0,
    checks: {
      vision: vision ? 'ok' : 'indisponivel',
      safe: vision ? vision.safe : null,
      flag_safe: vision ? safeSearchFlags(vision.safe) : null,
      faces_blurred: vision ? faces : null,
      text_ratio: textRatio,
      captured_from: exif ? 'exif' : captured ? 'aparelho' : 'desconhecida',
      age_h: captured ? Math.round(ageHours(captured, now) * 10) / 10 : null,
      sem_localizacao: dist === null,
      coordenada_aproximada: place.approximate,
      width: prepared.width,
      height: prepared.height,
    },
  };
  try {
    const id = await deps.save(record, jpeg);
    return { ok: true, id, status: 'recebida', facesBlurred: faces, visionOk: vision !== null };
  } catch {
    return { ok: false, code: 'armazenamento', http: 503 };
  }
}
