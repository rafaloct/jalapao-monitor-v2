/**
 * Carga server-side do painel TV Kiosk (/tv).
 *
 * Fase 1 do fechamento do acesso anônimo no PocketBase:
 * lê todas as collections no servidor (usando a conta de serviço quando
 * PB_SERVICE_EMAIL/PB_SERVICE_PASSWORD estão configuradas) e remove PII
 * (nomes de grupos/hóspedes, telefones, notas e ids de tablet) antes de
 * enviar ao navegador.
 */

import type { PublicDailyOffer } from './daily-offers';
import { fetchActivePublicOffers } from './daily-offers';
import {
  enrichPlacesWithStats,
  fetchActivePlaces,
  fetchActiveReservations,
  fetchAllPlaceVisits,
  fetchNormativeCapacities,
  fetchTodayLegacyVisits,
  fetchTodayReservations,
  mergeDayVisits,
  toPublicGroupCode,
  type LegacyVisit,
} from './places-service';
import type { Place, PlaceVisit, PlaceWithStats, Reservation } from './types';

const STRICT = { strict: true } as const;

export interface TvSnapshotPayload {
  generatedAt: string;
  rawPlaces: Place[];
  places: PlaceWithStats[];
  todayVisits: PlaceVisit[];
  activeVisits: PlaceVisit[];
  activeReservations: Reservation[];
  todayReservations: Reservation[];
  legacyToday: LegacyVisit[];
  offers: PublicDailyOffer[];
}

export function sanitizePlaceForTv(place: Place): Place {
  return {
    ...place,
    owner_name: '',
    contact_phone: '',
  };
}

export function sanitizePlaceVisitForTv(visit: PlaceVisit): PlaceVisit {
  return {
    ...visit,
    group_name: toPublicGroupCode(visit.group_name, visit.id),
    notes: null,
    origin_city: null,
    tablet_id: '',
  };
}

export function sanitizeReservationForTv(reservation: Reservation): Reservation {
  return {
    ...reservation,
    guest_name: '',
    contact_phone: null,
    notes: null,
    origin_city: null,
    tablet_id: null,
  };
}

export function sanitizeLegacyVisitForTv(visit: LegacyVisit): LegacyVisit {
  return {
    ...visit,
    group_name: toPublicGroupCode(visit.group_name, visit.group_id || visit.id),
  };
}

export async function loadTvSnapshot(): Promise<TvSnapshotPayload> {
  const [rawPlacesRaw, normativeCaps, todayPvRaw, activeResRaw, todayResRaw, legacyRaw] =
    await Promise.all([
      fetchActivePlaces(STRICT),
      fetchNormativeCapacities(),
      fetchAllPlaceVisits(true, undefined, STRICT),
      fetchActiveReservations(STRICT),
      fetchTodayReservations(undefined, STRICT),
      fetchTodayLegacyVisits(undefined, STRICT),
    ]);

  const rawPlaces = rawPlacesRaw.map(sanitizePlaceForTv);
  const { today: mergedTodayRaw, active: mergedActiveRaw } = mergeDayVisits(
    todayPvRaw,
    legacyRaw,
    rawPlaces,
  );

  const todayVisits = mergedTodayRaw.map(sanitizePlaceVisitForTv);
  const activeVisits = mergedActiveRaw.map(sanitizePlaceVisitForTv);
  const activeReservations = activeResRaw.map(sanitizeReservationForTv);
  const todayReservations = todayResRaw.map(sanitizeReservationForTv);
  const legacyToday = legacyRaw.map(sanitizeLegacyVisitForTv);

  let offers: PublicDailyOffer[] = [];
  try {
    offers = await fetchActivePublicOffers(rawPlaces, 'tv');
  } catch {
    // Ofertas são enriquecimento: a situação operacional nunca some se
    // a collection ainda não estiver migrada ou a consulta falhar.
  }

  const places = enrichPlacesWithStats(
    rawPlaces,
    todayVisits,
    activeVisits,
    activeReservations,
    todayReservations,
    normativeCaps,
  );

  return {
    generatedAt: new Date().toISOString(),
    rawPlaces,
    places,
    todayVisits,
    activeVisits,
    activeReservations,
    todayReservations,
    legacyToday,
    offers,
  };
}
