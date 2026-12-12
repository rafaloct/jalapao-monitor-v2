/**
 * Carga (somente leitura) dos dados ao vivo das páginas públicas de atrativos.
 * Mesmo conjunto de consultas do telão/mapa: `places` ativos + visitas do dia
 * (v2 e legado) + reservas + limites normativos, enriquecidos por
 * `enrichPlacesWithStats`. Datas sempre por `tz.ts` (BRT) dentro do service.
 */

import {
  convertLegacyVisits,
  enrichPlacesWithStats,
  fetchActivePlaces,
  fetchActiveReservations,
  fetchAllPlaceVisits,
  fetchNormativeCapacities,
  fetchTodayLegacyVisits,
  fetchTodayReservations,
  filterActiveVisits,
} from './places-service';
import type { PlaceVisit, PlaceWithStats } from './types';

export interface PublicAttractionsSnapshot {
  places: PlaceWithStats[];
  /** Visitas do dia (v2 + legado convertido) — usado para fila agregada. */
  todayVisits: PlaceVisit[];
  generatedAt: Date;
}

export async function loadPublicAttractionsSnapshot(): Promise<PublicAttractionsSnapshot> {
  const [rawP, normativeCaps, todayPv, activeRes, todayRes, legacy] = await Promise.all([
    fetchActivePlaces(),
    fetchNormativeCapacities(),
    fetchAllPlaceVisits(true),
    fetchActiveReservations(),
    fetchTodayReservations(),
    fetchTodayLegacyVisits(),
  ]);

  const legacyAsVisits = convertLegacyVisits(legacy, rawP);
  const todayVisits = [...todayPv, ...legacyAsVisits];
  const activeVisits = [
    ...filterActiveVisits(todayPv),
    ...legacyAsVisits.filter((v) => v.status === 'visiting'),
  ];

  const places = enrichPlacesWithStats(
    rawP,
    todayVisits,
    activeVisits,
    activeRes,
    todayRes,
    normativeCaps,
  );

  return { places, todayVisits, generatedAt: new Date() };
}
