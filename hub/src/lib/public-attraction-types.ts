/**
 * Tipos de local que ganham página pública em `/atrativos` (módulo leve,
 * sem JSON nem PocketBase — pode ir para o bundle do cliente).
 * Pousadas e restaurantes ficam fora nesta entrega.
 */
import type { PlaceType } from './types';

export const PUBLIC_ATTRACTION_TYPES = [
  'fervedouro',
  'cachoeira',
  'praia_fluvial',
  'atrativo_cultural',
  'fazenda',
  'chacaras',
] as const satisfies readonly PlaceType[];

export type PublicAttractionType = (typeof PUBLIC_ATTRACTION_TYPES)[number];

const PUBLIC_TYPE_SET = new Set<string>(PUBLIC_ATTRACTION_TYPES);

export function isPublicAttractionType(t: string | null | undefined): t is PublicAttractionType {
  return typeof t === 'string' && PUBLIC_TYPE_SET.has(t);
}

/** Link da página pública — só para tipo de visita (a governança é checada na própria página). */
export function attractionPageHref(placeId: string, type: string): string | null {
  return isPublicAttractionType(type) ? `/atrativos/${encodeURIComponent(placeId)}` : null;
}
