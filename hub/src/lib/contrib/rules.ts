/**
 * Regras puras do pipeline de contribuições (fotos), sem rede nem sharp.
 * docs/product/CONTRIBUICOES-PUBLICAS.md §5 e decisões de 15/12/2026:
 * D1 raio 1 km; D2 CC BY 4.0; D4 Cloud Vision + Turnstile.
 */

/** D1: distância máxima até o atrativo para contar como "no local". */
export const MAX_DISTANCE_M = 1000;
/** Foto mais velha que isso é recusada como antiga. */
export const MAX_AGE_H = 48;
/** Limites por aparelho (dia BRT). */
export const MAX_PER_PLACE_PER_DAY = 5;
export const MAX_PER_DAY = 20;
/** Limite por IP (memória do processo, dia corrido). */
export const MAX_PER_IP_PER_DAY = 40;
/** Tamanho máximo do arquivo recebido (antes de re-codificar). */
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
/** Lado maior depois de re-codificar e lado menor mínimo aceito. */
export const MAX_SIDE_PX = 1600;
export const MIN_SIDE_PX = 600;
/** Hamming ≤ isso entre dHash de 64 bits = mesma foto. */
export const DUP_HAMMING = 6;
/** Fração da imagem coberta por texto acima da qual parece print/cartaz. */
export const MAX_TEXT_RATIO = 0.15;
/** Denúncias que ocultam a foto até a revisão. */
export const REPORTS_TO_HIDE = 3;
export const CAPTION_MAX = 140;
export const LICENSE = 'CC-BY-4.0';

export type RejectReason =
  | 'impropria'
  | 'print_texto'
  | 'repetida'
  | 'antiga'
  | 'fora_do_local'
  | 'baixa_qualidade'
  | 'outra';

export type Likelihood = 'UNKNOWN' | 'VERY_UNLIKELY' | 'UNLIKELY' | 'POSSIBLE' | 'LIKELY' | 'VERY_LIKELY';
const LIKELIHOOD_ORDER: Likelihood[] = ['UNKNOWN', 'VERY_UNLIKELY', 'UNLIKELY', 'POSSIBLE', 'LIKELY', 'VERY_LIKELY'];

export function likelihoodAtLeast(value: string | undefined, min: Likelihood): boolean {
  const i = LIKELIHOOD_ORDER.indexOf((value ?? 'UNKNOWN') as Likelihood);
  return i >= LIKELIHOOD_ORDER.indexOf(min);
}

export interface SafeSearch {
  adult?: string;
  violence?: string;
  racy?: string;
  medical?: string;
  spoof?: string;
}

/** Recusa conteúdo impróprio com folga: o restante ainda passa por revisão humana. */
export function safeSearchRejects(s: SafeSearch): boolean {
  return (
    likelihoodAtLeast(s.adult, 'LIKELY') ||
    likelihoodAtLeast(s.violence, 'LIKELY') ||
    likelihoodAtLeast(s.racy, 'VERY_LIKELY')
  );
}

/** Algo para a moderação olhar com atenção, sem recusar. */
export function safeSearchFlags(s: SafeSearch): boolean {
  return (
    likelihoodAtLeast(s.adult, 'POSSIBLE') ||
    likelihoodAtLeast(s.violence, 'POSSIBLE') ||
    likelihoodAtLeast(s.racy, 'LIKELY')
  );
}

/** Distância em metros entre dois pontos (haversine). */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Coordenada do atrativo é confiável para medir distância? Coordenada
 * repetida em 3+ locais (centro da cidade) é tratada como aproximada,
 * mesma regra de projectHospitalityMarkers.
 */
export function isApproximateCoordinate(
  place: { latitude: number; longitude: number },
  all: readonly { latitude: number; longitude: number }[],
): boolean {
  const key = (p: { latitude: number; longitude: number }) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`;
  const k = key(place);
  return all.filter((p) => key(p) === k).length >= 3;
}

/**
 * dHash de 64 bits a partir de 9x8 pixels em tons de cinza (linha a linha).
 * Retorna 16 caracteres hex.
 */
export function dhashFromGray9x8(pixels: ArrayLike<number>): string {
  if (pixels.length !== 72) throw new Error('dHash espera 72 pixels (9x8)');
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits += pixels[y * 9 + x] > pixels[y * 9 + x + 1] ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export function hammingHex(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** Primeiro hash parecido, ou null. */
export function findDuplicate(hash: string, recent: readonly { id: string; phash: string }[]): string | null {
  for (const r of recent) {
    if (r.phash && hammingHex(hash, r.phash) <= DUP_HAMMING) return r.id;
  }
  return null;
}

/**
 * Data de captura no EXIF ("AAAA:MM:DD HH:MM:SS"), lida como hora local do
 * Brasil (BRT, -03:00) — EXIF não tem fuso. Prefere DateTimeOriginal: a
 * última ocorrência costuma ser a original em arquivos de câmera; usamos a
 * mais antiga das datas encontradas, que nunca é a de edição.
 */
export function exifCaptureDate(bytes: Uint8Array): Date | null {
  const head = bytes.subarray(0, Math.min(bytes.length, 128 * 1024));
  let text = '';
  for (let i = 0; i < head.length; i++) {
    const c = head[i];
    text += c >= 0x20 && c < 0x7f ? String.fromCharCode(c) : ' ';
  }
  const re = /(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/g;
  let best: Date | null = null;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}-03:00`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000) continue;
    if (!best || d < best) best = d;
  }
  return best;
}

/** Idade em horas; negativa (relógio adiantado) conta como 0. */
export function ageHours(capturedAt: Date, now: Date): number {
  return Math.max(0, (now.getTime() - capturedAt.getTime()) / 3_600_000);
}

const BLOCKED_TERMS = [
  // pt
  'porra', 'caralho', 'buceta', 'puta', 'viado', 'arrombad', 'merda', 'foder', 'fuder', 'piroca', 'cuzao', 'cuzão',
  // en
  'fuck', 'shit', 'bitch', 'cunt', 'nigger', 'faggot',
  // es
  'mierda', 'puto', 'coño', 'pendejo', 'maricón',
];

export type CaptionResult = { ok: true; caption: string } | { ok: false; reason: 'link' | 'telefone' | 'termo' | 'tamanho' };

/** Legenda curta, sem links, telefones ou termos ofensivos. Vazia é válida. */
export function checkCaption(raw: string | null | undefined): CaptionResult {
  const caption = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (caption.length > CAPTION_MAX) return { ok: false, reason: 'tamanho' };
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|br|net|org|io|me|ly)\b)/i.test(caption)) return { ok: false, reason: 'link' };
  if (/(\d[\s().-]*){8,}/.test(caption)) return { ok: false, reason: 'telefone' };
  const norm = caption.toLowerCase();
  if (BLOCKED_TERMS.some((t) => norm.includes(t))) return { ok: false, reason: 'termo' };
  return { ok: true, caption };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Vertex {
  x?: number;
  y?: number;
}

function polyBox(vertices: Vertex[] | undefined): Box | null {
  if (!vertices || vertices.length === 0) return null;
  const xs = vertices.map((v) => v.x ?? 0);
  const ys = vertices.map((v) => v.y ?? 0);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Caixas de rosto (com folga de 25%) recortadas à imagem. */
export function faceBoxes(
  faces: { boundingPoly?: { vertices?: Vertex[] }; fdBoundingPoly?: { vertices?: Vertex[] } }[] | undefined,
  width: number,
  height: number,
): Box[] {
  const out: Box[] = [];
  for (const f of faces ?? []) {
    const b = polyBox(f.boundingPoly?.vertices) ?? polyBox(f.fdBoundingPoly?.vertices);
    if (!b || b.w <= 0 || b.h <= 0) continue;
    const mx = b.w * 0.25;
    const my = b.h * 0.25;
    const x = Math.max(0, Math.floor(b.x - mx));
    const y = Math.max(0, Math.floor(b.y - my));
    const w = Math.min(width - x, Math.ceil(b.w + 2 * mx));
    const h = Math.min(height - y, Math.ceil(b.h + 2 * my));
    if (w > 0 && h > 0) out.push({ x, y, w, h });
  }
  return out;
}

/** Fração da área coberta por palavras detectadas (textAnnotations[1..]). */
export function textCoverage(
  textAnnotations: { boundingPoly?: { vertices?: Vertex[] } }[] | undefined,
  width: number,
  height: number,
): number {
  if (!textAnnotations || textAnnotations.length < 2 || width <= 0 || height <= 0) return 0;
  let area = 0;
  for (const t of textAnnotations.slice(1)) {
    const b = polyBox(t.boundingPoly?.vertices);
    if (b) area += Math.max(0, b.w) * Math.max(0, b.h);
  }
  return Math.min(1, area / (width * height));
}

/** Motivo da recusa em texto para o visitante (pt; a página traduz pelos códigos). */
export const REJECT_MESSAGE: Record<RejectReason, string> = {
  impropria: 'A foto parece ter conteúdo impróprio.',
  print_texto: 'A imagem parece um print de tela ou tem muito texto.',
  repetida: 'Essa foto já foi enviada antes.',
  antiga: 'A foto é antiga. Envie uma tirada hoje.',
  fora_do_local: 'Você parece estar longe deste atrativo (mais de 1 km).',
  baixa_qualidade: 'A imagem é pequena demais ou não pôde ser lida.',
  outra: 'Não foi possível aceitar esta foto.',
};
