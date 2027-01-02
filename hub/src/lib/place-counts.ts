/**
 * Quantos locais existem, dito do mesmo jeito em toda tela de gestão.
 *
 * O total cru do banco mistura atrativo, pousada, restaurante, barreira e
 * cadastro de teste. Aqui cada parcela tem nome, e a diferença para a lista
 * pública (aprovação comunitária pendente, duplicado) fica à vista.
 */
import { visiblePublicAttractions } from './public-attractions';
import { isolateSynthetic } from './synthetic';
import { isAttraction } from './territory-totals';
import type { PlaceWithStats } from './types';

export interface PlaceCounts {
  /** Atrativos de visita cadastrados, sem os de teste. */
  attractions: number;
  /** Quantos deles aparecem em `/atrativos`. */
  publicAttractions: number;
  /** Pousada, restaurante, loja e barreira. */
  others: number;
  /** Cadastros de teste fora das contas (0 em base só de teste). */
  synthetic: number;
}

export function countPlaces(all: readonly PlaceWithStats[]): PlaceCounts {
  const { places } = isolateSynthetic(all);
  const attractions = places.filter((p) => isAttraction(p.type));
  return {
    attractions: attractions.length,
    publicAttractions: visiblePublicAttractions(attractions).length,
    others: places.length - attractions.length,
    synthetic: all.length - places.length,
  };
}

/** Ex.: "36 atrativos (33 na página pública) · 67 outros locais · 3 de teste, fora das contas". */
export function describePlaceCounts(all: readonly PlaceWithStats[]): string {
  const c = countPlaces(all);
  const parts = [
    `${c.attractions} ${c.attractions === 1 ? 'atrativo' : 'atrativos'} (${c.publicAttractions} na página pública)`,
  ];
  if (c.others > 0) parts.push(`${c.others} ${c.others === 1 ? 'outro local' : 'outros locais'}`);
  if (c.synthetic > 0) parts.push(`${c.synthetic} de teste, fora das contas`);
  return parts.join(' · ');
}
