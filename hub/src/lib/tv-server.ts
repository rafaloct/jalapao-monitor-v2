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
import { passesCommunityGovernance } from './nearby-places';
import { isolateSynthetic, type IsolatedPlaces } from './synthetic';
import type { Place, PlaceVisit, PlaceWithStats, Reservation } from './types';

const STRICT = { strict: true } as const;

export interface TvSnapshotPayload {
  generatedAt: string;
  /** Base só com dados sintéticos (staging, teste): o telão avisa na tela. */
  demo: boolean;
  rawPlaces: Place[];
  places: PlaceWithStats[];
  todayVisits: PlaceVisit[];
  activeVisits: PlaceVisit[];
  activeReservations: Reservation[];
  todayReservations: Reservation[];
  legacyToday: LegacyVisit[];
  offers: PublicDailyOffer[];
}

/**
 * Locais do telão: a mesma governança comunitária das páginas públicas e os
 * sintéticos isolados. Pousada, restaurante e barreira continuam, porque o
 * telão pode ser configurado para eles.
 */
export function selectTvPlaces(places: readonly Place[]): IsolatedPlaces<Place> {
  return isolateSynthetic(places.filter(passesCommunityGovernance));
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

  const { places: tvPlaces, demo } = selectTvPlaces(rawPlacesRaw);
  const rawPlaces = tvPlaces.map(sanitizePlaceForTv);
  // Registro de local fora do telão não viaja para o navegador.
  const shownIds = new Set(rawPlaces.map((p) => p.id));
  const shown = (r: { place_id: string }) => shownIds.has(r.place_id);
  const { today: mergedTodayRaw, active: mergedActiveRaw } = mergeDayVisits(
    todayPvRaw,
    legacyRaw,
    rawPlaces,
  );

  const todayVisits = mergedTodayRaw.filter(shown).map(sanitizePlaceVisitForTv);
  const activeVisits = mergedActiveRaw.filter(shown).map(sanitizePlaceVisitForTv);
  const activeReservations = activeResRaw.filter(shown).map(sanitizeReservationForTv);
  const todayReservations = todayResRaw.filter(shown).map(sanitizeReservationForTv);
  const shownVisitIds = new Set(todayVisits.map((v) => v.id));
  const legacyToday = legacyRaw
    .filter((v) => shownVisitIds.has(`legacy_${v.id}`))
    .map(sanitizeLegacyVisitForTv);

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
    demo,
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
