'use client';

/**
 * Bloco "Na região agora" / "Para onde agora" (PROX-01) — spec
 * `docs/contracts/nearby-attractions.md` §5.2.
 *
 * Lista os atrativos do corredor da âncora com distância/tempo de estrada,
 * faixa de fluxo e janela de entrada — linha de dados, nunca botão de rota
 * (listar ≠ recomendar: anti-concentração por design, §1-3 da spec).
 * Âncora = atrativo do ticket, jamais geolocalização do browser (P8).
 */

import type { SituationLevel } from '@/lib/public-attractions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NearbyRegionEnvelope, NearbyPlaceView } from '@/lib/nearby-places';
import type { MapMarkerProjection, MapProjectionEnvelope } from '@/lib/map-projection';
import {
  clusterRegionLabel,
  formatFilaDistanceKm,
  nearbySituationLabel,
  nearbyStateLabel,
  nearbySurfaceLabel,
  nearbyWindowLabel,
  territoryMapLabels,
  type FilaDictionary,
  type FilaLang,
} from '@/lib/fila-i18n';
import { useFilaLang } from './useFilaLang';
import { resolveCanonicalRoadSlug } from '@/lib/jalapao-roads';
import { attractionPageHref } from '@/lib/public-attraction-types';
import TerritoryMap from '@/components/mapa/TerritoryMap';

const REFRESH_MS = 60_000;

interface Props {
  /** Nome do atrativo âncora (placeLabel da posição na fila). */
  anchorPlace: string;
  /** Estado do ticket: exited vira "Para onde agora" (modo suggest). */
  ticketStatus: 'queued' | 'visiting' | 'exited' | string;
}

/** Mesmas cores de situação da lista pública (selo de texto + fundo claro). */
const SITUATION_BADGE: Record<SituationLevel, string> = {
  livre: 'bg-jalapao-okBg text-jalapao-ok ring-1 ring-jalapao-ok',
  movimentado: 'bg-jalapao-warnBg text-jalapao-warn ring-1 ring-jalapao-warn',
  lotado: 'bg-jalapao-dangerBg text-jalapao-danger ring-1 ring-jalapao-danger',
  sem_registro: 'bg-jalapao-terra text-jalapao-textMuted border border-dashed border-jalapao-borderStrong',
  fechado: 'bg-slate-100 text-slate-800 ring-1 ring-slate-500',
};

function NearbyRow({
  place,
  highlighted,
  lang,
  t,
}: {
  place: NearbyPlaceView;
  highlighted: boolean;
  lang: FilaLang;
  t: FilaDictionary;
}) {
  const windowLabel = nearbyWindowLabel(t, place);
  const pageHref = attractionPageHref(place.placeId, place.type);
  return (
    <li
      className={`flex flex-col gap-1 rounded-2xl bg-white px-5 py-4 shadow-sm transition-shadow ${
        highlighted ? 'ring-2 ring-blue-500' : ''
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        {/* IMG-1: foto do atrativo quando cadastrada — ausencia e estado
            normal na primeira implantacao, a linha nunca quebra por isso. */}
        {place.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- miniatura externa do PocketBase com thumb sob demanda
          <img
            src={place.imageUrl}
            alt={place.name}
            width={40}
            height={40}
            loading="lazy"
            className="h-10 w-10 shrink-0 self-center rounded-xl object-cover"
          />
        )}
        <p className="font-display text-lg font-semibold text-jalapao-text">
          {pageHref ? (
            <a
              href={pageHref}
              className="underline decoration-jalapao-borderStrong underline-offset-4 hover:decoration-jalapao-primaryDeep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
              title={t.viewAttractionPage}
            >
              {place.name}
            </a>
          ) : (
            place.name
          )}
        </p>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${SITUATION_BADGE[place.situation] ?? SITUATION_BADGE.sem_registro}`}
        >
          {nearbySituationLabel(t, place.situation)}
        </span>
      </div>
      {/* Duas medidas lado a lado; a estrada só quando a matriz curada é coerente. */}
      {place.straightKm !== null && (
        <p className="text-base text-jalapao-text">
          {formatFilaDistanceKm(place.straightKm, lang)} km {t.straightLine}
        </p>
      )}
      {place.roadReliable ? (
        <p className="text-base font-semibold text-jalapao-text">
          {formatFilaDistanceKm(place.roadDistanceKm, lang)} km {t.byRoad} {place.travelTimeMin} min ·{' '}
          <span className="font-normal text-jalapao-textMuted">{nearbySurfaceLabel(t, place.surface)}</span>
        </p>
      ) : (
        // Sem tempo de estrada confiável: só a linha reta (acima) e o aviso
        // de estrada de areia — nunca o jargão interno da matriz (#268).
        <p className="text-base text-jalapao-textMuted">{t.sandRoadWarn}</p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {/* Só o que a situação não diz: entrada encerrada/pausada até a chegada. */}
        {(place.operatingState === 'closed' || place.operatingState === 'paused') && (
          <span className="font-medium text-jalapao-danger">{nearbyStateLabel(t, place.operatingState)}</span>
        )}
        {windowLabel && (
          <span className="text-jalapao-textMuted">{windowLabel}</span>
        )}
        {place.nightExclusive && (
          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-900">
            {t.guestsOnly}
          </span>
        )}
      </div>
    </li>
  );
}

export default function NearbyRegionBlock({ anchorPlace, ticketStatus }: Props) {
  const [lang, , t] = useFilaLang();
  const [envelope, setEnvelope] = useState<NearbyRegionEnvelope | null>(null);
  const [markers, setMarkers] = useState<MapMarkerProjection[]>([]);
  const [failed, setFailed] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const mode = ticketStatus === 'exited' ? 'suggest' : 'discovery';
  const title = ticketStatus === 'exited' ? t.whereNext : t.regionNow;
  const anchorSlug = useMemo(() => resolveCanonicalRoadSlug(anchorPlace), [anchorPlace]);

  const load = useCallback(async () => {
    try {
      const [res, resMap] = await Promise.all([
        fetch(`/api/fila/regiao?place=${encodeURIComponent(anchorPlace)}&mode=${mode}`, {
          cache: 'no-store',
        }),
        fetch('/api/mapa/atrativos', { cache: 'no-store' }),
      ]);
      if (!res.ok) {
        setFailed(true);
        return;
      }
      setEnvelope((await res.json()) as NearbyRegionEnvelope);
      if (resMap.ok) {
        const proj = (await resMap.json()) as MapProjectionEnvelope;
        setMarkers(proj.markers ?? []);
      }
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [anchorPlace, mode]);

  useEffect(() => {
    // Bateria/dados: como o polling da posição, o refresh da região pausa com
    // a aba oculta e recarrega imediato ao voltar — a página da fila é longa
    // e o turista alterna entre apps enquanto espera.
    void load();
    let id: ReturnType<typeof setInterval> | null = setInterval(() => void load(), REFRESH_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void load();
        if (id === null) id = setInterval(() => void load(), REFRESH_MS);
      } else if (id !== null) {
        clearInterval(id);
        id = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (id !== null) clearInterval(id);
    };
  }, [load]);

  // Omissão honesta: sem cluster/dados o bloco simplesmente não existe (spec §2.1).
  if (failed || !envelope || envelope.places.length === 0) return null;

  const regionLabel = envelope.region ? clusterRegionLabel(t, envelope.region.cluster_id) : null;

  // Enquadramento coerente com a lista (M5): entram no mapa do corredor os
  // marcadores que a LISTA já elegeu (mesmos gates de estrada) + a âncora —
  // evita que outliers geográficos do cluster estiquem o zoom para o vazio.
  const listSlugs = new Set(envelope.places.map((p) => resolveCanonicalRoadSlug(p.name)));
  const clusterMarkers = markers.filter((m) => listSlugs.has(m.slug) || m.slug === anchorSlug);

  return (
    <section className="mt-8 w-full max-w-md">
      <h2 className="mb-1 text-center font-display text-xl font-bold text-jalapao-text">
        {title}
      </h2>
      {regionLabel && (
        <p className="mb-4 text-center text-sm text-jalapao-textMuted">{regionLabel}</p>
      )}
      {clusterMarkers.length > 0 && (
        <div className="mb-4">
          {/* tapToExplore: a página da fila é longa e o turista usa uma mão —
              o mapa embutido não pode sequestrar o gesto de rolagem. */}
          <TerritoryMap
            markers={clusterMarkers}
            anchorSlug={anchorSlug}
            height={300}
            onMarkerClick={(slug) => setSelectedSlug(slug)}
            tapToExplore
            labels={territoryMapLabels(lang)}
            lang={lang}
          />
          <p className="mt-1 text-center text-xs text-jalapao-textMuted">
            {t.mapHint}
          </p>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {envelope.places.map((p) => (
          <NearbyRow
            key={p.placeId}
            place={p}
            highlighted={resolveCanonicalRoadSlug(p.name) === selectedSlug}
            lang={lang}
            t={t}
          />
        ))}
      </ul>
      <p className="mt-3 text-center text-xs text-jalapao-textMuted">
        {t.regionFootnote}
      </p>
    </section>
  );
}
