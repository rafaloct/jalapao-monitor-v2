'use client';

/**
 * Mapa do índice /atrativos (modo Explorar — Figma M01/M09/M10/M17).
 *
 * - Mesmos atrativos da lista (interseção: público + posição pública), mesma
 *   situação e mesma atualização (LiveSituationProvider) — o marcador nunca
 *   diz uma coisa e o cartão outra.
 * - Toque no marcador mostra um cartão curto com link para a página; listar
 *   não é recomendar e o mapa nunca navega sozinho.
 * - "Perto de mim" (ADR 0003): a posição do aparelho só é pedida depois de
 *   um toque, fica só em memória neste componente e nunca sai do navegador
 *   (nenhum fetch, URL, storage ou log a recebe). Um pedido por toque, sem
 *   acompanhamento contínuo. Distância só em linha reta.
 */

import { useMemo, useState } from 'react';
import { sortByDistance, stateFromGeoError, stateFromPosition, type PertoState } from '@/lib/perto-de-mim';
import Link from 'next/link';
import TerritoryMap from '@/components/mapa/TerritoryMap';
import type { HospitalityMarker, MapMarkerProjection } from '@/lib/map-projection';
import { atrativosLocale, formatAtrativosKm, interpolate } from '@/lib/atrativos-i18n';
import { SituationGlyph } from './LiveSituation';
import { useLiveSituations } from './LiveSituation';
import { useAtrativosLang } from './AtrativosLang';

interface Props {
  markers: MapMarkerProjection[];
  /** Total de atrativos da lista — para dizer quantos estão no mapa. */
  total: number;
  /** Pousadas e restaurantes com coordenada própria (camada à parte). */
  hospitality?: HospitalityMarker[];
}

export function AtrativosMapa({ markers, total, hospitality = [] }: Props) {
  const live = useLiveSituations();
  const { lang, t } = useAtrativosLang();
  const [selected, setSelected] = useState<string | null>(null);

  const liveMarkers = useMemo(
    () =>
      markers.map((m) => ({
        ...m,
        situation: live?.situacoes[m.placeId]?.level ?? m.situation,
      })),
    [markers, live],
  );
  const sel = liveMarkers.find((m) => m.slug === selected) ?? null;
  const [modo, setModo] = useState<'explorar' | 'perto' | 'regiao'>('explorar');
  const [perto, setPerto] = useState<PertoState>({ kind: 'idle' });
  const position = perto.kind === 'ativa' || perto.kind === 'imprecisa' ? perto.position : null;
  const ordered = useMemo(() => (position ? sortByDistance(liveMarkers, position) : []), [liveMarkers, position]);
  const orderedHospitality = useMemo(
    () => (position ? sortByDistance(hospitality, position).slice(0, 8) : []),
    [hospitality, position],
  );

  const pedirLocalizacao = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPerto({ kind: 'indisponivel' });
      return;
    }
    setPerto({ kind: 'pedindo' });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setPerto(
          stateFromPosition({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
          }),
        ),
      (err) => setPerto(stateFromGeoError(err.code)),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  if (markers.length === 0) return null;

  const trocarModo = (m: typeof modo) => {
    setModo(m);
    // Sair de "Perto de mim" descarta a posição (ADR 0003: nada fica guardado).
    if (m !== 'perto') setPerto({ kind: 'idle' });
  };

  return (
    <section aria-labelledby="mapa-titulo" className="mt-6">
      <h2 id="mapa-titulo" className="sr-only">
        {t.index.mapTitle}
      </h2>
      <div role="tablist" aria-label={t.map.modeLabel} className="grid grid-cols-3 border-2 border-[#161D22] bg-[#F1ECE2] shadow-[4px_4px_0_#161D22]">
        {(
          [
            ['explorar', t.map.explore],
            ['perto', t.map.nearMe],
            ['regiao', t.map.region],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={modo === id}
            onClick={() => trocarModo(id)}
            className={`min-h-[48px] border-l-2 border-[#161D22] px-1 font-mono text-[11px] font-extrabold uppercase tracking-wider first:border-l-0 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-5px] focus-visible:outline-[#D99B26] sm:text-xs ${
              modo === id ? 'bg-[#161D22] text-[#FBF9F5]' : 'text-[#161D22] hover:bg-[#FBF9F5]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {modo === 'perto' && (
        <PertoDeMimBar state={perto} onRequest={pedirLocalizacao} onStop={() => setPerto({ kind: 'idle' })} />
      )}
      {modo === 'regiao' && <EscolherRegiao markers={liveMarkers} />}

      <div className="mt-4">
        <TerritoryMap
          devicePosition={position}
          markers={liveMarkers}
          hospitality={hospitality}
          height={380}
          tiles="voyager"
          tapToExplore
          legend
          layerControl
          clusterBelowZoom={10.5}
          onMarkerClick={setSelected}
          labels={{
            territoryMap: t.map.territoryMap,
            legendButton: t.map.legendButton,
            layersButton: t.map.layersButton,
            legendRoads: t.map.legendRoads,
            legendDirt: t.map.legendDirt,
            legendSand: t.map.legendSand,
            legendAsphalt: t.map.legendAsphalt,
            legendParkBoundary: t.map.legendParkBoundary,
            legendSituation: t.map.legendSituation,
            legendEstimate: t.map.legendEstimate,
            layersBase: t.map.layersBase,
            layersOverlays: t.map.layersOverlays,
            layerRoads: t.map.layerRoads,
            layerBoundary: t.map.layerBoundary,
            layerAttractions: t.map.layerAttractions,
            layerHospitality: t.map.layerHospitality,
            you: t.map.you,
            situation: {
              livre: t.situation.livre,
              movimentado: t.situation.movimentado,
              lotado: t.situation.lotado,
              sem_registro: t.situation.sem_registro,
              fechado: t.situation.fechado,
            },
          }}
        />
      </div>

      {sel && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 border-2 border-[#161D22] bg-[#FFFDF8] shadow-[4px_4px_0_#161D22] p-4"
        >
          <div>
            <p className="font-display text-lg font-bold text-[#161D22]">{sel.name}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#161D22]">
              <SituationGlyph level={sel.situation} />
              {t.situation[sel.situation]}
            </p>
          </div>
          <Link
            href={`/atrativos/${sel.placeId}`}
            className="inline-flex min-h-[48px] items-center border-2 border-[#161D22] bg-[#C85A17] px-4 font-mono text-xs font-extrabold uppercase tracking-wider text-white shadow-[3px_3px_0_#161D22] hover:translate-x-[1px] hover:translate-y-[1px]"
          >
            {t.map.viewAttraction}
          </Link>
        </div>
      )}

      {position && (
        <section aria-labelledby="perto-de-voce" className="mt-4">
          <h3 id="perto-de-voce" className="font-display text-lg font-bold text-[#161D22]">
            {t.map.nearYou}
          </h3>
          <p className="text-sm text-[#667069]">
            {t.map.orderNote}
            {markers.length < total && ` ${interpolate(t.map.withoutPosition, { count: total - markers.length })}`}
          </p>
          <ol className="mt-3 space-y-3">
            {ordered.map(({ item, km }) => (
              <li key={item.slug}>
                <Link
                  href={`/atrativos/${item.placeId}`}
                  className="flex min-h-[56px] items-center justify-between gap-3 border-2 border-[#161D22] bg-[#FFFDF8] shadow-[4px_4px_0_#161D22] px-4 py-3 hover:bg-[#FBF9F5]"
                >
                  <span>
                    <span className="block font-semibold text-[#161D22]">{item.name}</span>
                    <span className="block text-sm text-[#667069]">
                      {interpolate(t.map.straightKm, { km: formatAtrativosKm(km, lang) })}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#161D22]">
                    <SituationGlyph level={item.situation} />
                    {t.situation[item.situation]}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      {position && orderedHospitality.length > 0 && (
        <section aria-labelledby="hospedagem-perto" className="mt-4">
          <h3 id="hospedagem-perto" className="font-display text-lg font-bold text-[#161D22]">
            {t.map.hospitalityNearYou}
          </h3>
          <p className="text-sm text-[#667069]">{t.map.hospitalityNote}</p>
          <ol className="mt-3 space-y-2">
            {orderedHospitality.map(({ item, km }) => (
              <li
                key={item.placeId}
                className="flex min-h-[48px] items-center justify-between gap-3 border-2 border-[#161D22] bg-[#FFFDF8] px-4 py-2"
              >
                <span>
                  <span className="block font-semibold text-[#161D22]">{item.name}</span>
                  <span className="block text-sm text-[#667069]">
                    {interpolate(t.map.straightKm, { km: formatAtrativosKm(km, lang) })}
                  </span>
                </span>
                <span className="text-sm font-semibold text-[#161D22]">
                  {item.type === 'pousada' ? t.map.lodging : t.map.restaurant}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-[#161D22]">
          {markers.length === total
            ? interpolate(t.map.countAll, { total })
            : interpolate(t.map.countPartial, { shown: markers.length, total })}
        </p>
        <a href="#lista" className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#C85A17] underline-offset-4 hover:underline">
          {t.map.seeList}
        </a>
      </div>
      <p className="mt-1 text-xs text-[#667069]">
        {t.map.sameSituation}
      </p>
    </section>
  );
}

/** "Na região" no índice: a âncora é sempre um atrativo escolhido (P8). */
function EscolherRegiao({ markers }: { markers: { placeId: string; name: string }[] }) {
  const { lang, t } = useAtrativosLang();
  const sorted = [...markers].sort((a, b) => a.name.localeCompare(b.name, atrativosLocale(lang)));
  return (
    <form
      action="#"
      onSubmit={(e) => {
        e.preventDefault();
        const id = new FormData(e.currentTarget).get('atrativo');
        if (typeof id === 'string' && id) window.location.assign(`/atrativos/${id}#perto`);
      }}
      className="mt-4 border-2 border-[#161D22] bg-[#FFFDF8] shadow-[4px_4px_0_#161D22] p-4"
    >
      <label htmlFor="regiao-atrativo" className="block font-semibold text-[#161D22]">
        {t.map.regionPick}
      </label>
      <p className="text-sm text-[#667069]">{t.map.regionHelp}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <select
          id="regiao-atrativo"
          name="atrativo"
          required
          defaultValue=""
          className="min-h-[48px] flex-1 border-2 border-[#161D22] bg-[#FFFDF8] px-3 text-base text-[#161D22]"
        >
          <option value="" disabled>
            {t.map.regionChoose}
          </option>
          {sorted.map((m) => (
            <option key={m.placeId} value={m.placeId}>
              {m.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="inline-flex min-h-[48px] items-center border-2 border-[#161D22] bg-[#C85A17] px-4 font-mono text-xs font-extrabold uppercase tracking-wider text-white shadow-[3px_3px_0_#161D22]"
        >
          {t.map.regionSubmit}
        </button>
      </div>
    </form>
  );
}

function PertoDeMimBar({
  state,
  onRequest,
  onStop,
}: {
  state: PertoState;
  onRequest: () => void;
  onStop: () => void;
}) {
  const { lang, t } = useAtrativosLang();
  const btn =
    'inline-flex min-h-[48px] items-center border-2 border-[#161D22] bg-[#FFFDF8] px-4 font-mono text-xs font-extrabold uppercase tracking-wider text-[#161D22] shadow-[3px_3px_0_#161D22] hover:translate-x-[1px] hover:translate-y-[1px]';
  return (
    <div className="mt-4 border-2 border-[#161D22] bg-[#FFFDF8] shadow-[4px_4px_0_#161D22] p-4" aria-live="polite">
      {(state.kind === 'idle' || state.kind === 'negada' || state.kind === 'indisponivel') && (
        <button type="button" onClick={onRequest} className={btn}>
          {t.map.useLocation}
        </button>
      )}
      {state.kind === 'idle' && (
        <p className="mt-2 text-xs text-[#667069]">
          {t.map.privacyNote}
        </p>
      )}
      {state.kind === 'pedindo' && <p className="text-sm text-[#667069]">{t.map.locating}</p>}
      {(state.kind === 'ativa' || state.kind === 'imprecisa') && (
        <>
          <p className="flex items-start gap-2 font-display text-lg font-bold leading-snug text-[#161D22]">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 shrink-0 text-[#0B4F59]">
              <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="2.5" fill="currentColor" />
              <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" stroke="currentColor" strokeWidth="2" />
            </svg>
            {state.kind === 'ativa'
              ? interpolate(t.map.precision, { meters: Math.max(5, Math.round(state.position.accuracyM / 5) * 5) })
              : interpolate(t.map.imprecise, { km: Math.round(state.position.accuracyM / 1000) })}
          </p>
          <p className="mt-1 text-sm text-[#667069]">{t.map.processedLocally}</p>
          <button type="button" onClick={onStop} className={`${btn} mt-3 w-full justify-center`}>
            {t.map.stop}
          </button>
        </>
      )}
      {state.kind === 'negada' && (
        <p className="text-sm text-[#667069]">
          {t.map.denied}
        </p>
      )}
      {state.kind === 'indisponivel' && (
        <p className="text-sm text-[#667069]">
          {t.map.unavailable}
        </p>
      )}
    </div>
  );
}
