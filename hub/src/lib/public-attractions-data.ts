/**
 * Carga (somente leitura) dos dados ao vivo das páginas públicas de atrativos.
 * Mesmo conjunto de consultas do telão/mapa: `places` ativos + visitas do dia
 * (v2 e legado) + reservas + limites normativos, enriquecidos por
 * `enrichPlacesWithStats`. Datas sempre por `tz.ts` (BRT) dentro do service.
 */

import {
  enrichPlacesWithStats,
  fetchActivePlaces,
  fetchActiveReservations,
  fetchAllPlaceVisits,
  fetchNormativeCapacities,
  fetchTodayLegacyVisits,
  fetchTodayReservations,
  mergeDayVisits,
} from './places-service';
import type { PlaceVisit, PlaceWithStats, Reservation } from './types';

export interface PublicAttractionsSnapshot {
  places: PlaceWithStats[];
  /** Visitas do dia (v2 + legado convertido) — usado para fila agregada. */
  todayVisits: PlaceVisit[];
  /** Reservas do dia: check-in e check-out também são movimento. */
  todayReservations: Reservation[];
  generatedAt: Date;
}

const STRICT = { strict: true } as const;

export async function loadPublicAttractionsSnapshot(): Promise<PublicAttractionsSnapshot> {
  const [rawP, normativeCaps, todayPv, activeRes, todayRes, legacy] = await Promise.all([
    // Estritas: servidor fora derruba a carga inteira (página de
    // indisponível, API 503) em vez de publicar zeros como se fossem medida.
    fetchActivePlaces(STRICT),
    fetchNormativeCapacities(),
    fetchAllPlaceVisits(true, undefined, STRICT),
    fetchActiveReservations(STRICT),
    fetchTodayReservations(undefined, STRICT),
    fetchTodayLegacyVisits(undefined, STRICT),
  ]);

  const { today: todayVisits, active: activeVisits } = mergeDayVisits(todayPv, legacy, rawP);

  const places = enrichPlacesWithStats(
    rawP,
    todayVisits,
    activeVisits,
    activeRes,
    todayRes,
    normativeCaps,
  );

  return { places, todayVisits, todayReservations: todayRes, generatedAt: new Date() };
}
