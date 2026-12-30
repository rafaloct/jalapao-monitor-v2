/**
 * Páginas públicas dos atrativos (`/atrativos` e `/atrativos/[id]`).
 *
 * Lógica pura — sem acesso a rede — para montar o índice, a página do
 * atrativo e a "situação agora". A carga dos dados vive em
 * `public-attractions-data.ts`.
 *
 * Salvaguardas:
 * - Governança CLPI: só entra local que passa em
 *   `passesPublicGovernanceFilter` (mesmo filtro do mapa e do "Perto daqui").
 *   Aprovação comunitária `pending`/`rejected` ou visibilidade bloqueada →
 *   sem página e fora do índice.
 * - Limite operacional não é capacidade ambiental: o teto aparece como
 *   "limite de visitação" (`docs/contracts/public-place-content.md` §1-3).
 * - Coordenada exata só vira link de mapa para atrativo da lista curada do
 *   mapa público (`map-public-places.ts`); os demais recebem busca textual
 *   por nome + município (contrato §3: geo não é campo público por padrão).
 * - Texto convidativo vem de `data/place-copy.json` (curado; ver README).
 */

import media from '../data/place-media.json';
import municipios from '../data/place-municipio.json';
import copy from '../data/place-copy.json';
import { isSyntheticPlace, passesPublicGovernanceFilter } from './nearby-places';
import { resolveCanonicalRoadSlug, isValidJalapaoCoordinate } from './jalapao-roads';
import { JALAPAO_PLACE_CLUSTER_ENTRIES, type VisitWindowHint } from './jalapao-clusters';
import { isCuratedMapPlace } from './map-public-places';
import { approximateCoordinateKeys } from './map-projection';
import {
  placeGalleryUrls,
  placeIconUrl,
  placePhotoCredit,
  placePhotoUrl,
} from './place-media';
import {
  PLACE_TYPE_CONFIG,
  type PlaceType,
  type PlaceVisit,
  type PlaceWithStats,
  type Reservation,
} from './types';
import { minutesSinceMidnightBRT } from './tz';
import {
  PUBLIC_ATTRACTION_TYPES,
  attractionPageHref,
  isPublicAttractionType,
  type PublicAttractionType,
} from './public-attraction-types';

// ── Tipos de visita publicados nesta entrega ───────────────────────────────

export { PUBLIC_ATTRACTION_TYPES, attractionPageHref, isPublicAttractionType, isSyntheticPlace };
export type { PublicAttractionType };

/** Normaliza texto para busca tolerante a acentos, caixa e pontuação (issue #495). */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Verifica se `haystack` contém todos os termos da busca `query` (sem acento/caixa). */
export function matchesSearchQuery(haystack: string, query: string): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const target = normalizeSearchText(haystack);
  return q.split(' ').every((token) => target.includes(token));
}

function slugifyText(value: string): string {
  return normalizeSearchText(value).replace(/\s+/g, '-');
}

/** Slug legível estável a partir do título público do atrativo. */
export function attractionSlug(place: { id: string; name: string }): string {
  return slugifyText(attractionTitle(place)) || slugifyText(place.name) || place.id;
}

/** Tipo de visita + filtro de governança pública (CLPI, status, visibilidade). */
export function isPublicAttraction(place: PlaceWithStats): boolean {
  return isPublicAttractionType(place.type) && passesPublicGovernanceFilter(place);
}

function normalizedPlaceKey(place: PlaceWithStats): string {
  const title = attractionTitle(place)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return `${place.type}|${municipioFor(place.id) ?? ''}|${title}`;
}

/**
 * Duplicado conhecido (ex.: Beija-Flor) não some do banco nem é apagado:
 * quando há outro registro publicável com mesmo título/tipo/município e o
 * copy curado marca este id para revisão, ele fica fora da vitrine v1.
 * Se for o único registro, continua visível para não esconder o atrativo.
 */
export function hiddenDuplicateAttractionIds(
  places: readonly PlaceWithStats[],
): ReadonlySet<string> {
  const publicPlaces = places.filter(isPublicAttraction);
  const byKey = new Map<string, PlaceWithStats[]>();
  for (const place of publicPlaces) {
    const key = normalizedPlaceKey(place);
    byKey.set(key, [...(byKey.get(key) ?? []), place]);
  }
  const hidden = new Set<string>();
  for (const group of Array.from(byKey.values())) {
    if (group.length < 2) continue;
    for (const place of group) {
      if (COPY[place.id]?.revisar) hidden.add(place.id);
    }
  }
  return hidden;
}

export function visiblePublicAttractions(
  places: readonly PlaceWithStats[],
): PlaceWithStats[] {
  const hidden = hiddenDuplicateAttractionIds(places);
  return places.filter((place) => isPublicAttraction(place) && !hidden.has(place.id));
}

// ── Conteúdo estático ───────────────────────────────────────────────────────

interface MediaEntry {
  titulo?: string | null;
  subtitulo?: string | null;
  descricao?: string | null;
  foto?: { autor?: string | null; fonte_nome?: string | null; licenca?: string | null } | null;
}

export interface PlaceCopy {
  chamada: string;
  proposta_valor: string;
  experiencias: string[];
  para_quem: string;
  convite: string;
  revisar?: boolean;
  nota_revisao?: string;
}

const MEDIA = media as Record<string, MediaEntry>;
const MUNICIPIOS = municipios as Record<string, { municipio?: string | null }>;
const COPY = copy as Record<string, PlaceCopy>;

export function placeCopyFor(placeId: string): PlaceCopy | null {
  const c = COPY[placeId];
  if (!c || !c.chamada || !c.convite) return null;
  return c;
}

export function allPlaceCopyIds(): string[] {
  return Object.keys(COPY);
}

export function municipioFor(placeId: string): string | null {
  return MUNICIPIOS[placeId]?.municipio ?? null;
}

export function attractionTitle(place: { id: string; name: string }): string {
  return MEDIA[place.id]?.titulo?.trim() || place.name;
}

export function attractionDescription(placeId: string): string | null {
  return MEDIA[placeId]?.descricao?.trim() || null;
}

export function photoLicense(placeId: string): string | null {
  return MEDIA[placeId]?.foto?.licenca ?? null;
}

export function typeLabel(type: PlaceType): string {
  return PLACE_TYPE_CONFIG[type]?.singular ?? type;
}

export function typePluralLabel(type: PlaceType): string {
  return PLACE_TYPE_CONFIG[type]?.label ?? type;
}

// ── Visual: foto, ícone ou gradiente ───────────────────────────────────────

export type AttractionVisual =
  | { kind: 'photo'; url: string; credit: string | null }
  | { kind: 'icon'; url: string }
  | { kind: 'gradient' };

/** Foto principal; senão a 1ª da galeria do cadastro (#323); senão ícone; senão gradiente. */
export function pickAttractionVisual(
  place: { id: string; image?: string | null; gallery?: string[] | null },
  thumb?: string,
): AttractionVisual {
  const url = placePhotoUrl(place, thumb) ?? placeGalleryUrls(place, thumb)[0];
  if (url) return { kind: 'photo', url, credit: placePhotoCredit(place.id) };
  const icon = placeIconUrl(place.id);
  if (icon) return { kind: 'icon', url: icon };
  return { kind: 'gradient' };
}

// ── Situação agora ─────────────────────────────────────────────────────────

export type SituationLevel = 'livre' | 'movimentado' | 'lotado' | 'sem_registro' | 'fechado';

export interface AttractionSituation {
  level: SituationLevel;
  label: string;
  /** Pessoas no local agora (agregado). */
  occupancy: number;
  /** Limite de visitação simultânea; null quando não há teto vigente. */
  limit: number | null;
  queueGroups: number;
  queuePax: number;
  /** Cota do dia esgotada (limite diário normativo). */
  dailyQuotaReached: boolean;
  /** Último movimento registrado, em ISO UTC, ou null quando não há registro. */
  lastActivityAt: string | null;
}

/**
 * Houve medição hoje? Movimento registrado no dia (lastActivityAt vem só das
 * visitas/reservas de hoje) ou gente contada agora. Sem isso, ocupação e fila
 * zeradas não são medida de "vazio": são ausência de registro, e a página
 * esconde os zeros em vez de publicá-los como número (#268).
 */
export function hasMeasurementToday(
  s: Pick<AttractionSituation, 'occupancy' | 'queueGroups' | 'queuePax' | 'lastActivityAt'>,
): boolean {
  return s.occupancy > 0 || s.queueGroups > 0 || s.queuePax > 0 || s.lastActivityAt !== null;
}

export const SITUATION_LABEL: Record<SituationLevel, string> = {
  livre: 'Livre',
  movimentado: 'Movimentado',
  lotado: 'Lotado',
  sem_registro: 'Sem registro recente',
  fechado: 'Fechado agora',
};

/**
 * Sem nenhum movimento registrado há mais que isto, "Livre" deixa de ser
 * medida e vira suposição (o monitor pode ter ido embora ou o local fechou).
 */
export const FRESH_ACTIVITY_MIN = 90;

type ReservationActivity = Pick<Reservation, 'place_id' | 'arrival_time' | 'exit_time'>;

/**
 * Último movimento por atrativo, em ms: chegada, entrada ou saída de
 * visitas, e check-in ou check-out de reservas. Fazendas e chácaras operam
 * por reservas: sem elas, a ocupação viria das reservas e o "último
 * movimento" diria que não houve nenhum.
 */
export function lastActivityByPlace(
  visits: readonly PlaceVisit[],
  reservations: readonly ReservationActivity[] = [],
): Map<string, number> {
  const out = new Map<string, number>();
  const note = (placeId: string, t: string | null | undefined) => {
    if (!t) return;
    const ms = Date.parse(t.replace(' ', 'T'));
    if (Number.isFinite(ms) && ms > (out.get(placeId) ?? -Infinity)) out.set(placeId, ms);
  };
  for (const v of visits) {
    for (const t of [v.arrival_time, v.entry_time, v.exit_time]) note(v.place_id, t);
  }
  for (const r of reservations) {
    for (const t of [r.arrival_time, r.exit_time]) note(r.place_id, t);
  }
  return out;
}

const HOUR_TOKEN = String.raw`(\d{1,2})(?:[:h](\d{2}))?h?`;
const RANGE_RE = new RegExp(`^${HOUR_TOKEN}\\s*(?:-|–|—|às|as|a|até|ate)\\s*${HOUR_TOKEN}$`, 'i');

function toMinutes(h: string, m: string | undefined): number | null {
  const hour = Number(h);
  const minute = m === undefined ? 0 : Number(m);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 ? hour * 60 + minute : null;
}

/**
 * Faixas HH:MM-HH:MM do cadastro de funcionamento (texto livre).
 * Basta um trecho não reconhecido para o horário inteiro virar desconhecido
 * ([]): ler só parte dele encurtaria o expediente e diria "Fechado" com o
 * local aberto.
 */
export function operatingTimeRanges(operatingHours: string | null | undefined): [number, number][] {
  const ranges: [number, number][] = [];
  for (const raw of (operatingHours ?? '').split(/[;,]/)) {
    const part = raw.trim();
    if (!part) continue;
    // "08:00-17:00", "8h às 17h", "08h-17h30", "06:00–18:30".
    const match = RANGE_RE.exec(part);
    const start = match ? toMinutes(match[1], match[2]) : null;
    const end = match ? toMinutes(match[3], match[4]) : null;
    if (start === null || end === null || start === end) return [];
    ranges.push([start, end]);
  }
  return ranges;
}

/** "08:00" a partir de minutos desde a meia-noite. */
export function hhmmFromMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Horário legível para a página ("08:00–12:00 e 14:00–18:00"), ou null. */
export function operatingHoursLabel(operatingHours: string | null | undefined): string | null {
  const ranges = operatingTimeRanges(operatingHours);
  if (ranges.length === 0) return null;
  return ranges.map(([a, b]) => `${hhmmFromMinutes(a)}–${hhmmFromMinutes(b)}`).join(' e ');
}

export function isOutsideOperatingHours(operatingHours: string | null | undefined, nowMs: number): boolean {
  const ranges = operatingTimeRanges(operatingHours);
  if (ranges.length === 0) return false;
  const now = minutesSinceMidnightBRT(new Date(nowMs));
  return !ranges.some(([start, end]) => (start < end ? now >= start && now < end : now >= start || now < end));
}

/** Ocupação a partir da qual o local deixa de ser "Livre" (faixa 50% do contrato §5). */
export const BUSY_RATIO = 0.5;

export interface QueueSummary {
  groups: number;
  pax: number;
}

/**
 * Grupo na fila há mais que isso é registro esquecido (o monitor não tirou
 * da fila), não espera real: sai da espera e da situação e vira alerta.
 * Visto em 12/12/2026: "espera de até 556 min" no telão.
 */
export const QUEUE_STALE_MIN = 180;

/** Grupo na fila desde antes de QUEUE_STALE_MIN: registro esquecido. */
export function isStaleQueued(v: Pick<PlaceVisit, 'status' | 'arrival_time'>, nowMs: number): boolean {
  if (v.status !== 'queued' || !v.arrival_time) return false;
  const ms = Date.parse(v.arrival_time.replace(' ', 'T'));
  return Number.isFinite(ms) && nowMs - ms > QUEUE_STALE_MIN * 60000;
}

/**
 * Fila agregada por atrativo (place_visits `queued` + legado `fila` convertido).
 * Com `nowMs`, grupos esquecidos (isStaleQueued) ficam fora: a situação
 * pública é a mesma do telão.
 */
export function queueByPlace(visits: readonly PlaceVisit[], nowMs?: number): Map<string, QueueSummary> {
  const out = new Map<string, QueueSummary>();
  for (const v of visits) {
    if (v.status !== 'queued') continue;
    if (nowMs !== undefined && isStaleQueued(v, nowMs)) continue;
    const cur = out.get(v.place_id) ?? { groups: 0, pax: 0 };
    cur.groups += 1;
    cur.pax += Number.isFinite(v.pax_qty) ? v.pax_qty : 0;
    out.set(v.place_id, cur);
  }
  return out;
}

export function computeSituation(
  place: PlaceWithStats,
  queue: QueueSummary = { groups: 0, pax: 0 },
  activity: { lastMs: number | undefined; nowMs: number } | null = null,
): AttractionSituation {
  const limit = place.capacity_total > 0 ? place.capacity_total : null;
  const occupancy = Math.max(0, place.currentOccupancy);
  const dailyQuotaReached = place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 1;
  const lastActivityAt =
    activity?.lastMs !== undefined && Number.isFinite(activity.lastMs)
      ? new Date(activity.lastMs).toISOString()
      : null;
  const base = {
    occupancy,
    limit,
    queueGroups: queue.groups,
    queuePax: queue.pax,
    dailyQuotaReached,
    lastActivityAt,
  };

  const nowMs = activity?.nowMs ?? Date.now();
  const freshActivity =
    activity?.lastMs !== undefined && nowMs - activity.lastMs <= FRESH_ACTIVITY_MIN * 60000;

  let level: SituationLevel;
  if (
    activity !== null &&
    occupancy === 0 &&
    queue.groups === 0 &&
    !freshActivity &&
    isOutsideOperatingHours(place.operating_hours, nowMs)
  ) {
    // Só o horário cadastrado não basta: com gente no local, fila ou
    // movimento recente, o que vale é o registro do monitor.
    level = 'fechado';
  } else if ((limit !== null && occupancy >= limit) || dailyQuotaReached) {
    level = 'lotado';
  } else if (place.todayVisitsCount === 0 && occupancy === 0 && queue.groups === 0) {
    // Sem nenhum registro hoje não dá para afirmar "Livre": o local pode
    // estar sem monitor ou fechado. Omissão honesta.
    level = 'sem_registro';
  } else if (queue.groups > 0 || (limit !== null && occupancy / limit >= BUSY_RATIO)) {
    level = 'movimentado';
  } else if (
    activity &&
    occupancy === 0 &&
    (activity.lastMs === undefined || activity.nowMs - activity.lastMs > FRESH_ACTIVITY_MIN * 60000)
  ) {
    // Houve registro hoje, mas nada recente e ninguém no local: dizer
    // "Livre" seria repetir o passado como se fosse agora.
    level = 'sem_registro';
  } else {
    level = 'livre';
  }
  return { ...base, level, label: SITUATION_LABEL[level] };
}

// ── Índice ─────────────────────────────────────────────────────────────────

export interface AttractionCard {
  id: string;
  name: string;
  title: string;
  subtitle: string | null;
  type: PublicAttractionType;
  typeLabel: string;
  municipio: string | null;
  visual: AttractionVisual;
  situation: AttractionSituation;
}

export const CARD_PHOTO_THUMB = '600x400';
// Precisa estar em places.image.thumbs (migration 1797200000): tamanho fora
// da lista faz o PocketBase devolver a foto original inteira.
export const HERO_PHOTO_THUMB = '800x0';

export function buildAttractionCard(
  place: PlaceWithStats,
  queue?: QueueSummary,
  activity: { lastMs: number | undefined; nowMs: number } | null = null,
): AttractionCard {
  return {
    id: place.id,
    name: place.name,
    title: attractionTitle(place),
    subtitle: MEDIA[place.id]?.subtitulo?.trim() || null,
    type: place.type as PublicAttractionType,
    typeLabel: typeLabel(place.type),
    municipio: municipioFor(place.id),
    visual: pickAttractionVisual(place, CARD_PHOTO_THUMB),
    situation: computeSituation(place, queue, activity),
  };
}

/** Lista pública do índice: só tipos de visita que passam na governança, em ordem alfabética. */
export function buildAttractionIndex(
  places: readonly PlaceWithStats[],
  visits: readonly PlaceVisit[] = [],
  nowMs: number = Date.now(),
  reservations: readonly ReservationActivity[] = [],
): AttractionCard[] {
  const queues = queueByPlace(visits, nowMs);
  const last = lastActivityByPlace(visits, reservations);
  return visiblePublicAttractions(places)
    .map((p) => buildAttractionCard(p, queues.get(p.id), { lastMs: last.get(p.id), nowMs }))
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
}

// ── Hospedagem e gastronomia (aba própria: sem situação ao vivo nem página de atrativo) ──

export const PUBLIC_HOSPITALITY_TYPES = ['pousada', 'restaurante'] as const;
export type PublicHospitalityType = (typeof PUBLIC_HOSPITALITY_TYPES)[number];

export interface HospitalityCard {
  id: string;
  title: string;
  type: PublicHospitalityType;
  typeLabel: string;
  municipio: string | null;
  contactPhone: string | null;
  operatingHours: string | null;
  description: string | null;
  mapUrl: string;
  mapExact: boolean;
}

export function isPublicHospitality(place: PlaceWithStats): boolean {
  return (
    (place.type === 'pousada' || place.type === 'restaurante') &&
    place.status === 'active' &&
    passesPublicGovernanceFilter(place)
  );
}

export type AtrativosTab = 'atrativos' | 'hospedagem';

/** Lê `?aba=`; qualquer valor desconhecido cai na aba de atrativos. */
export function parseAtrativosTab(value: string | string[] | undefined): AtrativosTab {
  const v = Array.isArray(value) ? value[0] : value;
  return v === 'hospedagem' ? 'hospedagem' : 'atrativos';
}

function hospitalityMapLink(
  place: PlaceWithStats,
  municipio: string | null,
  approximateCoords: ReadonlySet<string>,
): { url: string; exact: boolean } {
  const hasOwnCoord =
    typeof place.latitude === 'number' &&
    typeof place.longitude === 'number' &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0) &&
    isValidJalapaoCoordinate(place.latitude, place.longitude) &&
    !approximateCoords.has(`${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}`);

  if (hasOwnCoord) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`,
      exact: true,
    };
  }
  const q = [attractionTitle(place), municipio ? `${municipio} - TO` : 'Jalapão - TO'].join(', ');
  return {
    url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
    exact: false,
  };
}

/** Lista da aba de hospedagem e gastronomia: acionável com dado existente, sem inventar contato/preço. */
export function buildHospitalityIndex(places: readonly PlaceWithStats[]): HospitalityCard[] {
  const approximateCoords = approximateCoordinateKeys(places);
  const seen = new Set<string>();
  const out: HospitalityCard[] = [];
  for (const p of places) {
    if (!isPublicHospitality(p)) continue;
    const title = attractionTitle(p).trim();
    const municipio = municipioFor(p.id);
    const dedupKey = `${p.type}|${normalizeSearchText(municipio ?? '')}|${normalizeSearchText(title)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const map = hospitalityMapLink(p, municipio, approximateCoords);
    const phone = p.contact_phone?.trim() || null;
    const hours = operatingHoursLabel(p.operating_hours) ?? (p.operating_hours?.trim() || null);
    const description = p.description?.trim() || null;
    out.push({
      id: p.id,
      title,
      type: p.type as PublicHospitalityType,
      typeLabel: typeLabel(p.type),
      municipio,
      contactPhone: phone,
      operatingHours: hours,
      description,
      mapUrl: map.url,
      mapExact: map.exact,
    });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
}

/** id → situação, só para atrativos publicáveis (payload do polling ao vivo). */
export function buildSituationMap(
  places: readonly PlaceWithStats[],
  visits: readonly PlaceVisit[] = [],
  nowMs: number = Date.now(),
  reservations: readonly ReservationActivity[] = [],
): Record<string, AttractionSituation> {
  const queues = queueByPlace(visits, nowMs);
  const last = lastActivityByPlace(visits, reservations);
  const out: Record<string, AttractionSituation> = {};
  for (const p of visiblePublicAttractions(places)) {
    out[p.id] = computeSituation(p, queues.get(p.id), { lastMs: last.get(p.id), nowMs });
  }
  return out;
}

export interface IndexFilters {
  tipo: PublicAttractionType | null;
  municipio: string | null;
  q?: string | null;
}

/** Lê `?tipo=` e `?municipio=` aceitando só valores conhecidos. */
export function parseIndexFilters(
  params: Record<string, string | string[] | undefined>,
  knownMunicipios: readonly string[],
): IndexFilters {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const tipo = first(params.tipo);
  const municipio = first(params.municipio);
  const q = first(params.q)?.trim() || null;
  return {
    tipo: isPublicAttractionType(tipo) ? tipo : null,
    municipio: municipio && knownMunicipios.includes(municipio) ? municipio : null,
    ...(q ? { q } : {}),
  };
}

export function filterAttractionCards(
  cards: readonly AttractionCard[],
  filters: IndexFilters,
): AttractionCard[] {
  const query = filters.q?.trim() ?? '';
  return cards.filter(
    (c) =>
      (!filters.tipo || c.type === filters.tipo) &&
      (!filters.municipio || c.municipio === filters.municipio) &&
      (!query || matchesSearchQuery(`${c.title} ${c.name} ${c.municipio ?? ''}`, query)),
  );
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

export function attractionFacets(cards: readonly AttractionCard[]): {
  tipos: FacetOption[];
  municipios: FacetOption[];
} {
  const tipos = new Map<string, number>();
  const muns = new Map<string, number>();
  for (const c of cards) {
    tipos.set(c.type, (tipos.get(c.type) ?? 0) + 1);
    if (c.municipio) muns.set(c.municipio, (muns.get(c.municipio) ?? 0) + 1);
  }
  return {
    tipos: PUBLIC_ATTRACTION_TYPES.filter((t) => tipos.has(t)).map((t) => ({
      value: t,
      label: typePluralLabel(t),
      count: tipos.get(t) ?? 0,
    })),
    municipios: Array.from(muns.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
      .map(([m, n]) => ({ value: m, label: m, count: n })),
  };
}

// ── Página do atrativo ─────────────────────────────────────────────────────

/** Encontra o atrativo publicável pelo id ou slug legível (ex.: dunas-do-jalapao); null = 404 neutro. */
export function findPublicAttraction(
  places: readonly PlaceWithStats[],
  idOrSlug: string,
): PlaceWithStats | null {
  const visible = visiblePublicAttractions(places);
  let decoded = idOrSlug;
  try {
    decoded = decodeURIComponent(idOrSlug);
  } catch {
    decoded = idOrSlug;
  }
  const exact = visible.find((x) => x.id === decoded);
  if (exact) return exact;
  const targetSlug = slugifyText(decoded);
  if (!targetSlug) return null;
  return (
    visible.find(
      (x) =>
        attractionSlug(x) === targetSlug ||
        slugifyText(x.name) === targetSlug ||
        resolveCanonicalRoadSlug(x.name) === targetSlug,
    ) ?? null
  );
}

export const VISIT_WINDOW_LABEL: Record<VisitWindowHint, string> = {
  early_morning: 'Início da manhã',
  morning: 'Manhã',
  afternoon: 'Tarde',
  sunset: 'Fim de tarde, perto do pôr do sol',
  night_exclusive: 'Banho noturno, exclusivo para hóspedes',
  all_day: 'Bom em qualquer horário de funcionamento',
};

export function visitWindowFor(
  placeName: string,
): { hint: VisitWindowHint; label: string } | null {
  const slug = resolveCanonicalRoadSlug(placeName);
  const entry = JALAPAO_PLACE_CLUSTER_ENTRIES.find((e) => e.place_slug === slug);
  if (!entry) return null;
  return { hint: entry.visit_window_hint, label: VISIT_WINDOW_LABEL[entry.visit_window_hint] };
}

const COMMON_TIPS = [
  'Respeite o limite de visitação e a ordem da fila.',
  'Siga a orientação do monitor ou do condutor do local.',
  'Leve todo o seu lixo de volta.',
  'Fique nas trilhas e áreas indicadas; não retire plantas, pedras ou areia.',
  'Respeite moradores e comunidades: peça licença antes de fotografar pessoas e casas.',
];

const TYPE_TIPS: Partial<Record<PublicAttractionType, string[]>> = {
  fervedouro: [
    'Não use protetor solar, repelente ou cremes antes de entrar no fervedouro.',
    'Respeite o tempo de permanência na água definido pelo local.',
  ],
  cachoeira: [
    'Prefira não usar protetor solar ou repelente antes de entrar na água.',
    'Observe a correnteza e as orientações de segurança antes do banho.',
  ],
  praia_fluvial: [
    'Prefira não usar protetor solar ou repelente antes de entrar na água.',
    'Observe a correnteza e as orientações de segurança antes do banho.',
  ],
  atrativo_cultural: ['Valorize o trabalho de quem vive no território, como condutores e comunidades locais.'],
  fazenda: ['Respeite as regras da propriedade e as áreas de uso privado.'],
  chacaras: ['Respeite as regras da propriedade e as áreas de uso privado.'],
};

/** Regras genéricas e verdadeiras para o tipo — nunca regra específica inventada. */
export function responsibleVisitTips(type: PlaceType): string[] {
  const specific = isPublicAttractionType(type) ? TYPE_TIPS[type] ?? [] : [];
  return [...specific, ...COMMON_TIPS];
}

export interface MapLink {
  url: string;
  /** true = ponto exato (atrativo da lista curada do mapa público). */
  exact: boolean;
}

export function mapLinkFor(place: {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}): MapLink {
  const slug = resolveCanonicalRoadSlug(place.name);
  if (isCuratedMapPlace(slug) && isValidJalapaoCoordinate(place.latitude, place.longitude)) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`,
      exact: true,
    };
  }
  const mun = municipioFor(place.id);
  const q = [attractionTitle(place), mun ? `${mun} - TO` : 'Jalapão - TO'].join(', ');
  return {
    url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
    exact: false,
  };
}

/** Texto curto para `<meta name="description">`. */
export function attractionMetaDescription(place: { id: string; name: string; type: PlaceType }): string {
  const c = placeCopyFor(place.id);
  const mun = municipioFor(place.id);
  const lead = c?.proposta_valor ?? attractionDescription(place.id) ?? MEDIA[place.id]?.subtitulo ?? '';
  const where = `${typeLabel(place.type)}${mun ? ` em ${mun}` : ''}, Território do Jalapão (TO).`;
  return `${lead} ${where}`.trim().slice(0, 300);
}
