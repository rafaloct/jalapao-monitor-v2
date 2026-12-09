/**
 * Artefato curado de elegibilidade de marcadores públicos do mapa (MAP-01).
 *
 * Espelho 1:1 de `data/geo/map_public_places_v1.json` — slugs na forma
 * canônica da matriz viária (`resolveCanonicalRoadSlug`).
 * Regra de ouro da spec `docs/contracts/park-map.md` §1: o mapa mostra o que
 * já é de conhecimento público consolidado (tier-1 OSM/Wikidata); quando há
 * dúvida, o atrativo fica fora até revisão. Os filtros dinâmicos de runtime
 * (status, barreira, visibilidade restrita, CLPI pendente/rejeitado)
 * continuam obrigatórios e prevalecem sobre esta lista.
 */

export const MAP_PUBLIC_PLACES_VERSION = '2026.12.09';

export interface MapPublicPlaceEntry {
  place_slug: string;
  evidence: string;
}

export const MAP_PUBLIC_PLACES: MapPublicPlaceEntry[] = [
  { place_slug: 'cachoeira-da-fumaca', evidence: 'Wikimedia Commons geotag + OSM' },
  { place_slug: 'cachoeira-da-velha', evidence: 'Wikidata Q124393182/OSM' },
  { place_slug: 'cachoeira-da-formiga', evidence: 'OSM convergente' },
  { place_slug: 'cachoeira-do-lajeado', evidence: 'OSM node 3552773070' },
  { place_slug: 'canion-sussuapara', evidence: 'outdooractive/exa' },
  { place_slug: 'dunas-do-jalapao', evidence: 'OSM node 2463111591' },
  { place_slug: 'fervedouro-bela-vista', evidence: 'OSM convergente' },
  { place_slug: 'fervedouro-encontro-das-aguas', evidence: 'OSM/supertur' },
  { place_slug: 'fervedouro-rio-sono', evidence: 'outdooractive' },
  { place_slug: 'fervedouro-macaubas', evidence: 'OSM/supertur' },
  { place_slug: 'fervedouro-do-alecrim', evidence: 'OSM way 955166219' },
  { place_slug: 'fervedouro-do-buritizinho', evidence: 'OSM' },
  { place_slug: 'fervedouro-da-ceica', evidence: 'OSM/supertur' },
  { place_slug: 'fervedouro-do-soninho', evidence: 'OSM/supertur' },
  { place_slug: 'fervedouro-buritis', evidence: 'OSM/supertur' },
  { place_slug: 'memorial-quilombo-mumbuca-capim-dourado', evidence: 'MuseusBr/Ibram oficial' },
  { place_slug: 'pedra-furada', evidence: 'OSM node 2978426209' },
  { place_slug: 'poco-azul', evidence: 'exa.ai' },
  { place_slug: 'poco-encantado', evidence: 'exa.ai/PEJ' },
  { place_slug: 'praia-do-alecrim', evidence: 'OSM way 354606075' },
  { place_slug: 'recepcao-e-controle-as-dunas-naturatins', evidence: 'exa.ai/Naturatins' },
  { place_slug: 'serra-do-espirito-santo', evidence: 'outdooractive trailhead' },
];

const SLUG_SET = new Set(MAP_PUBLIC_PLACES.map((p) => p.place_slug));

/** Elegibilidade estática curada (a filtros dinâmicos de runtime se somam). */
export function isCuratedMapPlace(placeSlug: string): boolean {
  return SLUG_SET.has(placeSlug);
}
