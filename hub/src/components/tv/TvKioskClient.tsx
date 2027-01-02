'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MapPin, RefreshCw, Tv } from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { Rich } from '@/components/Rich';
import { interpolate } from '@/lib/atrativos-i18n';
import { TV_I18N } from '@/lib/tv-i18n';
import { resolveNearbyPlaces } from '@/lib/nearby-places';
import { projectHospitalityMarkers, projectMapMarkers } from '@/lib/map-projection';
import { resolveCanonicalRoadSlug } from '@/lib/jalapao-roads';
import {
  buildHourlyFlowData,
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
import { TV_HISTORY_REFRESH_MS } from '@/lib/tv-history';
import type { ArrivalRecord } from '@/lib/tv-insights';
import type { PublicDailyOffer } from '@/lib/daily-offers';
import type { TvSnapshotPayload } from '@/lib/tv-server';
export function TvKioskSkeleton() {
  const t = TV_I18N[useAtrativosLang().lang];
  return (
    <div
      className="min-h-screen flex flex-col bg-[#08090A] text-[#F4F1EA]"
      aria-busy="true"
      aria-label={t.loadingLabel}
    >
      <div className="w-full border-b border-[#2E2723] bg-[#13100E] h-20" />
      <div className="w-full flex-1 max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex items-center gap-3 text-[#CFC3BC]">
          <RefreshCw
            className="w-5 h-5 text-[#E8925C] motion-safe:animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <p className="font-display text-lg font-semibold">
            {t.syncing}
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
      <TvCredits />
    </div>
  );
}

export function TvKioskClient() {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang];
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
  const [demo, setDemo] = useState(false);
  const [offers, setOffers] = useState<PublicDailyOffer[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/tv', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as TvSnapshotPayload;
      if (!mountedRef.current) return;

      setDemo(data.demo === true);
      setRawPlaces(data.rawPlaces);
      setOffers(data.offers);
      setTodayVisits(data.todayVisits);
      setActiveVisits(data.activeVisits);
      setActiveReservations(data.activeReservations);
      setTodayReservations(data.todayReservations);
      setLegacyToday(data.legacyToday);
      setPlaces(data.places);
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

  // Polling resiliente (20s) + relay SSE server-side (/api/tv/stream) com debounce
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

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource('/api/tv/stream');
      eventSource.addEventListener('ready', () => {
        if (mountedRef.current) setRealtimeConnected(true);
      });
      eventSource.addEventListener('refresh', scheduleRealtimeRefresh);
      eventSource.onerror = () => {
        if (mountedRef.current) setRealtimeConnected(false);
      };
    }

    return () => {
      mountedRef.current = false;
      clearInterval(pollInterval);
      clearInterval(clockInterval);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [fetchData]);

  // Histórico de 30 dias para as cenas de origem e fluxo: leve, a cada 5 min.
  const haveRawPlaces = rawPlaces.length > 0;
  useEffect(() => {
    if (!haveRawPlaces) return;
    let alive = true;
    const load = () =>
      fetch('/api/tv/history', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data: { arrivals?: ArrivalRecord[] }) => {
          if (alive && Array.isArray(data.arrivals)) setArrivals(data.arrivals);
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
        lang,
      ),
    [
      places,
      todayVisits,
      activeVisits,
      activeReservations,
      todayReservations,
      legacyToday,
      clockNow,
      lang,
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
        demo={demo}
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
            {syncError ? t.offlineTitle : t.emptyTitle}
          </h1>
          <p className="text-base text-[#CFC3BC] max-w-xl">
            {interpolate(syncError ? t.offlineBody : t.emptyBody, { seconds: pollIntervalSeconds })}
          </p>
        </main>
      ) : hasPlaceParam && !focusedSummary ? (
        <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-12 space-y-6">
          <div className="rounded-2xl bg-[#171412] border border-[#F7C948]/45 p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-3 text-[#FDE047]">
              <MapPin className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6F3]">
                {t.notFoundTitle}
              </h1>
            </div>
            <p className="text-base text-[#CFC3BC] [&_code]:break-all [&_code]:bg-[#26201D] [&_code]:px-2 [&_code]:text-[#FAF6F3]">
              <Rich text={t.notFoundBody} values={{ place: placeParam ?? '' }} />
            </p>
          </div>

          <section aria-labelledby="titulo-atrativos-disponiveis" className="space-y-3">
            <h2
              id="titulo-atrativos-disponiveis"
              className="font-display text-lg font-bold text-[#FAF6F3]"
            >
              {interpolate(t.availableTitle, { count: snapshot.places.length })}
            </h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {snapshot.places.map(({ place }) => (
                <li
                  key={place.id}
                  className="rounded-xl bg-[#171412] border border-[#2E2723] px-4 py-3 flex items-center justify-between gap-3"
                >
                  <span className="font-semibold text-[#FAF6F3] truncate">{place.name}</span>
                  <code className="text-xs sm:text-sm text-[#38D1E6] shrink-0">
                    {`/tv?place=${place.id}`}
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
      <TvCredits palco={Boolean(isScreen)} />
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
