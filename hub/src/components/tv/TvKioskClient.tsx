'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MapPin, RefreshCw, Tv } from 'lucide-react';
import pb from '@/lib/pb';
import { resolveNearbyPlaces } from '@/lib/nearby-places';
import { projectHospitalityMarkers, projectMapMarkers } from '@/lib/map-projection';
import { resolveCanonicalRoadSlug } from '@/lib/jalapao-roads';
import {
  buildHourlyFlowData,
  mergeDayVisits,
  enrichPlacesWithStats,
  fetchActivePlaces,
  fetchActiveReservations,
  fetchAllPlaceVisits,
  fetchNormativeCapacities,
  fetchTodayLegacyVisits,
  fetchTodayReservations,
  type LegacyVisit,
} from '@/lib/places-service';
import type { Place, PlaceVisit, PlaceWithStats, Reservation } from '@/lib/types';
import {
  TV_POLL_INTERVAL_MS,
  TV_REALTIME_DEBOUNCE_MS,
  buildTvTerritorySnapshot,
  resolveTvPlace,
} from '@/lib/tv-metrics';
import { TvCredits } from './TvCredits';
import { TvHeader } from './TvHeader';
import { TvStage } from './TvStage';
import { markerPhotoIndex } from '@/lib/place-media';
import { TvTerritoryView } from './TvTerritoryView';
import { TvPlaceView } from './TvPlaceView';
import { TvControls } from './TvControls';
import { parseTvFilters } from '@/lib/tv-filters';
import { TV_HISTORY_REFRESH_MS, fetchArrivalHistory } from '@/lib/tv-history';
import type { ArrivalRecord } from '@/lib/tv-insights';
import {
  fetchActivePublicOffers,
  type PublicDailyOffer,
} from '@/lib/daily-offers';

const REALTIME_COLLECTIONS = [
  'places',
  'place_visits',
  'visits',
  'reservations',
  'place_offers',
] as const;

/** Servidor fora = "Sem conexão", nunca zeros (ver FetchOpts). */
const STRICT = { strict: true } as const;
export function TvKioskSkeleton() {
  return (
    <div
      className="min-h-screen bg-[#08090A] text-[#F4F1EA]"
      aria-busy="true"
      aria-label="Carregando painel TV Kiosk"
    >
      <div className="w-full border-b border-[#2E2723] bg-[#13100E] h-20" />
      <div className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex items-center gap-3 text-[#CFC3BC]">
          <RefreshCw
            className="w-5 h-5 text-[#E8925C] motion-safe:animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <p className="font-display text-lg font-semibold">
            Sincronizando ocupação e fluxo do Território do Jalapão...
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-40 rounded-2xl bg-[#171412] border border-[#2E2723]"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-64 rounded-2xl bg-[#171412] border border-[#2E2723]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function TvKioskClient() {
  const searchParams = useSearchParams();
  const placeParam = searchParams.get('place');
  const hasPlaceParam = Boolean(placeParam && placeParam.trim().length > 0);
  const filtersKey = searchParams.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recalcula só quando a URL muda
  const filters = useMemo(() => parseTvFilters(searchParams), [filtersKey]);

  const [rawPlaces, setRawPlaces] = useState<Place[]>([]);
  const [places, setPlaces] = useState<PlaceWithStats[]>([]);
  const [todayVisits, setTodayVisits] = useState<PlaceVisit[]>([]);
  const [activeVisits, setActiveVisits] = useState<PlaceVisit[]>([]);
  const [activeReservations, setActiveReservations] = useState<Reservation[]>([]);
  const [todayReservations, setTodayReservations] = useState<Reservation[]>([]);
  const [legacyToday, setLegacyToday] = useState<LegacyVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [clockNow, setClockNow] = useState<Date>(() => new Date());

  const [arrivals, setArrivals] = useState<ArrivalRecord[]>([]);
  const [offers, setOffers] = useState<PublicDailyOffer[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const fetchData = useCallback(async () => {
    try {
      const [rawP, normativeCaps, todayPvRaw, activeRes, todayRes, legacy] =
        await Promise.all([
          fetchActivePlaces(STRICT),
          fetchNormativeCapacities(),
          fetchAllPlaceVisits(true, undefined, STRICT),
          fetchActiveReservations(STRICT),
          fetchTodayReservations(undefined, STRICT),
          fetchTodayLegacyVisits(undefined, STRICT),
        ]);
      if (!mountedRef.current) return;

      const { today: mergedToday, active: mergedActive } = mergeDayVisits(todayPvRaw, legacy, rawP);
      let nextOffers: PublicDailyOffer[] = [];
      try {
        nextOffers = await fetchActivePublicOffers(rawP, 'tv');
      } catch {
        // Ofertas são enriquecimento: a situação operacional nunca some se
        // a nova collection ainda não estiver migrada ou a consulta falhar.
      }
      if (!mountedRef.current) return;

      setRawPlaces(rawP);
      setOffers(nextOffers);
      setTodayVisits(mergedToday);
      setActiveVisits(mergedActive);
      setActiveReservations(activeRes);
      setTodayReservations(todayRes);
      setLegacyToday(legacy);
      setPlaces(
        enrichPlacesWithStats(
          rawP,
          mergedToday,
          mergedActive,
          activeRes,
          todayRes,
          normativeCaps,
        ),
      );
      const now = new Date();
      setLastUpdate(now);
      setClockNow(now);
      setSyncError(false);
    } catch {
      if (!mountedRef.current) return;
      setSyncError(true);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // Polling resiliente (20s) + assinatura PocketBase realtime com debounce
  useEffect(() => {
    mountedRef.current = true;
    fetchData();

    const pollInterval = setInterval(fetchData, TV_POLL_INTERVAL_MS);
    const clockInterval = setInterval(() => {
      setClockNow(new Date());
    }, 15_000);

    const scheduleRealtimeRefresh = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        fetchData();
      }, TV_REALTIME_DEBOUNCE_MS);
    };

    let activeSubs = 0;
    const subscribeAll = async () => {
      for (const col of REALTIME_COLLECTIONS) {
        try {
          await pb.collection(col).subscribe('*', scheduleRealtimeRefresh);
          activeSubs += 1;
        } catch {
          // Realtime indisponível: polling de 20s mantém o telão atualizado sem quebrar.
        }
      }
      if (mountedRef.current && activeSubs > 0) {
        setRealtimeConnected(true);
      }
    };
    subscribeAll();

    return () => {
      mountedRef.current = false;
      clearInterval(pollInterval);
      clearInterval(clockInterval);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      for (const col of REALTIME_COLLECTIONS) {
        pb.collection(col).unsubscribe('*').catch(() => {
          // Ignora erro de desconexão no unmount
        });
      }
    };
  }, [fetchData]);

  // Histórico de 30 dias para as cenas de origem e fluxo: leve, a cada 5 min.
  const haveRawPlaces = rawPlaces.length > 0;
  useEffect(() => {
    if (!haveRawPlaces) return;
    let alive = true;
    const load = () =>
      fetchArrivalHistory(rawPlaces)
        .then((a) => {
          if (alive) setArrivals(a);
        })
        .catch(() => {
          // Sem histórico: as cenas mostram o estado vazio; o quadro segue ao vivo.
        });
    load();
    const t = setInterval(load, TV_HISTORY_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // rawPlaces muda a cada poll; o histórico só precisa dos nomes, recarrega no próprio ritmo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [haveRawPlaces]);

  const snapshot = useMemo(
    () =>
      buildTvTerritorySnapshot(
        places,
        todayVisits,
        activeVisits,
        activeReservations,
        todayReservations,
        legacyToday,
        clockNow.getTime(),
      ),
    [
      places,
      todayVisits,
      activeVisits,
      activeReservations,
      todayReservations,
      legacyToday,
      clockNow,
    ],
  );

  // Mesma situação do quadro (TvPlaceSummary.situation) — marcador e linha nunca divergem.
  const situations = useMemo(
    () => Object.fromEntries(snapshot.places.map((s) => [s.place.id, s.situation])),
    [snapshot.places],
  );

  const focusedSummary = useMemo(
    () => (hasPlaceParam ? resolveTvPlace(snapshot.places, placeParam) : null),
    [hasPlaceParam, snapshot.places, placeParam],
  );

  // PROX-01 §5.3 — faixa "Na região agora" do corredor da âncora (modo discovery).
  // Mesmo motor do endpoint público, computado localmente sobre o snapshot já sincronizado.
  const nearbyRegion = useMemo(() => {
    if (!focusedSummary) return [];
    const anchorStats = places.find((p) => p.id === focusedSummary.place.id);
    if (!anchorStats) return [];
    return resolveNearbyPlaces(anchorStats, places, { mode: 'discovery', now: clockNow, situations });
  }, [focusedSummary, places, clockNow, situations]);

  const focusedHourlyFlow = useMemo(() => {
    if (!focusedSummary) return [];
    return buildHourlyFlowData(
      todayVisits,
      focusedSummary.place.id,
      undefined,
      rawPlaces,
      todayReservations,
    );
  }, [focusedSummary, todayVisits, rawPlaces, todayReservations]);

  // MAP-01 §4.2 — marcadores públicos derivados localmente do mesmo snapshot
  // (motor puro, zero fetch extra); faixas de fluxo ao vivo por construção.
  const markerPhotos = useMemo(() => markerPhotoIndex(places), [places]);
  const controlPlaces = useMemo(
    () => places.map((p) => ({ id: p.id, name: p.name, type: p.type })),
    [places],
  );

  const mapMarkers = useMemo(
    () => projectMapMarkers(places, { now: clockNow, situations }),
    [places, clockNow, situations],
  );

  const hospitalityMarkers = useMemo(() => projectHospitalityMarkers(places), [places]);

  const anchorSlug = useMemo(
    () => (focusedSummary ? resolveCanonicalRoadSlug(focusedSummary.place.name) : undefined),
    [focusedSummary],
  );

  const anchorClusterId = useMemo(() => {
    if (!anchorSlug) return undefined;
    return mapMarkers.find((m) => m.slug === anchorSlug)?.clusterId ?? undefined;
  }, [anchorSlug, mapMarkers]);

  if (loading) {
    return <TvKioskSkeleton />;
  }

  const pollIntervalSeconds = Math.round(TV_POLL_INTERVAL_MS / 1000);

  // Telão: palco fixo 1920×1080 escalado para a tela, nunca rola nem corta.
  // Página de configuração (place inválido / sem dados) rola normalmente.
  const isScreen = snapshot.places.length > 0 && (!hasPlaceParam || focusedSummary);

  const page = (
    <div
      className={`flex flex-col bg-[#08090A] text-[#F4F1EA] ${
        isScreen ? 'h-full overflow-hidden' : 'min-h-screen'
      }`}
    >
      <TvHeader
        mode={hasPlaceParam ? 'place' : 'territory'}
        clockNow={clockNow}
        lastUpdate={lastUpdate}
        realtimeConnected={realtimeConnected}
        syncError={syncError}
        pollIntervalSeconds={pollIntervalSeconds}
      />

      {snapshot.places.length === 0 ? (
        <main className="flex-1 w-full max-w-3xl mx-auto px-6 py-16 flex flex-col items-center justify-center text-center gap-4">
          <span
            className="w-16 h-16 rounded-2xl bg-[#171412] border border-[#2E2723] text-[#E8925C] flex items-center justify-center"
            aria-hidden="true"
          >
            <Tv className="w-8 h-8" />
          </span>
          <h1 className="font-display text-3xl font-bold text-[#FAF6F3]">
            {syncError ? 'Sem conexão com o servidor' : 'Nenhum atrativo ativo no momento'}
          </h1>
          <p className="text-base text-[#CFC3BC] max-w-xl">
            {syncError
              ? `Tentando de novo a cada ${pollIntervalSeconds} s. Os dados aparecem assim que a conexão voltar.`
              : `Este painel atualiza sozinho a cada ${pollIntervalSeconds} s.`}
          </p>
        </main>
      ) : hasPlaceParam && !focusedSummary ? (
        <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 space-y-6">
          <div className="rounded-2xl bg-[#171412] border border-[#F7C948]/45 p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-3 text-[#FDE047]">
              <MapPin className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6F3]">
                Atrativo não encontrado para este telão
              </h1>
            </div>
            <p className="text-base text-[#CFC3BC]">
              O parâmetro <code className="px-2 py-0.5 rounded bg-[#26201D] text-[#FAF6F3]">place={placeParam}</code> não corresponde a um atrativo ativo no território. Configure a URL com um dos identificadores abaixo ou abra <code className="px-2 py-0.5 rounded bg-[#26201D] text-[#FAF6F3]">/tv</code> para a visão territorial.
            </p>
          </div>

          <section aria-labelledby="titulo-atrativos-disponiveis" className="space-y-3">
            <h2
              id="titulo-atrativos-disponiveis"
              className="font-display text-lg font-bold text-[#FAF6F3]"
            >
              Atrativos ativos disponíveis ({snapshot.places.length})
            </h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {snapshot.places.map(({ place }) => (
                <li
                  key={place.id}
                  className="rounded-xl bg-[#171412] border border-[#2E2723] px-4 py-3 flex items-center justify-between gap-3"
                >
                  <span className="font-semibold text-[#FAF6F3] truncate">{place.name}</span>
                  <code className="text-xs sm:text-sm text-[#38D1E6] shrink-0">
                    /tv?place={place.id}
                  </code>
                </li>
              ))}
            </ul>
          </section>
        </main>
      ) : hasPlaceParam && focusedSummary ? (
        <TvPlaceView
          summary={focusedSummary}
          hourlyFlow={focusedHourlyFlow}
          nearby={nearbyRegion}
          mapMarkers={mapMarkers}
          anchorSlug={anchorSlug}
          anchorClusterId={anchorClusterId}
          offers={offers.filter((offer) => offer.place.placeId === focusedSummary.place.id)}
        />
      ) : (
        <TvTerritoryView
          snapshot={snapshot}
          filters={filters}
          mapMarkers={mapMarkers}
          hospitalityMarkers={hospitalityMarkers}
          markerPhotos={markerPhotos}
          arrivals={arrivals}
          offers={offers}
          nowMs={clockNow.getTime()}
        />
      )}
      <TvCredits />
      {hasPlaceParam && (
        <TvControls
          filters={filters}
          places={controlPlaces}
          focusedPlaceId={focusedSummary?.place.id ?? null}
        />
      )}
    </div>
  );

  return isScreen ? <TvStage>{page}</TvStage> : page;
}
