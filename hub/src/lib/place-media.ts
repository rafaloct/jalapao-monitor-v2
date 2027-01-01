/**
 * Mídia pública dos atrativos para telas de exibição (TV/mapa).
 *
 * - Foto principal: arquivo `places.image` no PocketBase (mesma regra pública
 *   de leitura de `places`; ver nearby-places.ts). Sem foto → null.
 * - Ícone próprio: `public/atrativos/<id>.svg`, quando o pacote de mídia trouxe
 *   um (flag `icone` em data/place-media.json, gerado por
 *   ops/places-media/import_pack.py).
 * - Subtítulo e crédito da foto vêm do mesmo JSON.
 */
import { PB_URL } from './pb';
import media from '../data/place-media.json';
import subtitleI18n from '../data/place-subtitle-i18n.json';
import type { AtrativosLang } from './atrativos-i18n';

interface MediaEntry {
  subtitulo?: string | null;
  icone?: boolean;
  foto?: { autor?: string | null; fonte_nome?: string | null } | null;
}

const MEDIA = media as Record<string, MediaEntry>;
const SUBTITLE = subtitleI18n as Record<string, Record<Exclude<AtrativosLang, 'pt'>, string> | undefined>;

export function placePhotoUrl(
  place: { id: string; image?: string | null },
  thumb?: string,
): string | null {
  if (!place.image) return null;
  const q = thumb ? `?thumb=${thumb}` : '';
  return `${PB_URL}/api/files/places/${place.id}/${encodeURIComponent(place.image)}${q}`;
}

/** URLs da galeria do cadastro (`places.gallery`, GAL-1/#323), na ordem gravada. */
export function placeGalleryUrls(
  place: { id: string; gallery?: string[] | null },
  thumb?: string,
): string[] {
  if (!place.gallery?.length) return [];
  const q = thumb ? `?thumb=${thumb}` : '';
  return place.gallery
    .filter((name) => typeof name === 'string' && name.length > 0)
    .slice(0, 5)
    .map(
      (name) =>
        `${PB_URL}/api/files/places/${place.id}/${encodeURIComponent(name)}${q}`,
    );
}

export function placeIconUrl(placeId: string): string | null {
  return MEDIA[placeId]?.icone ? `/atrativos/${placeId}.svg` : null;
}

export function placeSubtitle(placeId: string, lang: AtrativosLang = 'pt'): string | null {
  return (lang === 'pt' ? MEDIA[placeId]?.subtitulo : SUBTITLE[placeId]?.[lang]) ?? null;
}

export function placePhotoCredit(placeId: string): string | null {
  const f = MEDIA[placeId]?.foto;
  return f?.autor || f?.fonte_nome || null;
}

/** Miniatura quadrada da foto para marcador de mapa (PocketBase gera e cacheia). */
export const MARKER_PHOTO_THUMB = '120x120';

/**
 * Índice placeId → miniatura da foto, para o mapa mostrar a foto do lugar
 * no marcador. Locais sem foto ficam fora — o mapa cai para o ícone.
 */
export function markerPhotoIndex(
  places: ReadonlyArray<{ id: string; image?: string | null }>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of places) {
    const url = placePhotoUrl(p, MARKER_PHOTO_THUMB);
    if (url) out[p.id] = url;
  }
  return out;
}
