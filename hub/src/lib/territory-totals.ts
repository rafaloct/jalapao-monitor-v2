/**
 * Totais do território — decisão do coordenador (12/12/2026):
 * o indicador oficial é a LOTAÇÃO DE CADA ATRATIVO (pessoas distintas no
 * local). Pousada e restaurante no mesmo lugar são segmentos independentes
 * (podem ter donos diferentes): têm a ocupação própria, mas não entram no
 * total de pessoas nos atrativos — senão o hóspede que está na água do
 * fervedouro contaria duas vezes, e leitos/mesas inflariam as "vagas".
 */
export const ATTRACTION_TYPES: ReadonlySet<string> = new Set([
  'fervedouro',
  'cachoeira',
  'praia_fluvial',
  'atrativo_cultural',
  'fazenda',
  'chacaras',
]);

export function isAttraction(type: string): boolean {
  return ATTRACTION_TYPES.has(type);
}

export interface AttractionTotals {
  /** Lotação agora nos atrativos (recurso + fila do local). */
  now: number;
  /** Soma da capacidade simultânea dos atrativos. */
  capacity: number;
  /** Visitas do dia nos atrativos. */
  today: number;
  attractions: number;
}

export function attractionTotals(
  places: ReadonlyArray<{
    type: string;
    capacity_total: number;
    currentOccupancy: number;
    peopleOnSite?: number;
    todayPax: number;
  }>,
): AttractionTotals {
  let now = 0;
  let capacity = 0;
  let today = 0;
  let attractions = 0;
  for (const p of places) {
    if (!isAttraction(p.type)) continue;
    // Lotação = recurso + fila do local (decisão 12/12).
    now += p.peopleOnSite ?? p.currentOccupancy;
    capacity += p.capacity_total || 0;
    today += p.todayPax;
    attractions += 1;
  }
  return { now, capacity, today, attractions };
}
