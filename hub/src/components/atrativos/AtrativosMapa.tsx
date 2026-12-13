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
import type { MapMarkerProjection } from '@/lib/map-projection';
import { SITUATION_LABEL } from '@/lib/public-attractions';
import { useLiveSituations } from './LiveSituation';

interface Props {
  markers: MapMarkerProjection[];
  /** Total de atrativos da lista — para dizer quantos estão no mapa. */
  total: number;
}

export function AtrativosMapa({ markers, total }: Props) {
  const live = useLiveSituations();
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
  const [perto, setPerto] = useState<PertoState>({ kind: 'idle' });
  const position = perto.kind === 'ativa' || perto.kind === 'imprecisa' ? perto.position : null;
  const ordered = useMemo(() => (position ? sortByDistance(liveMarkers, position) : []), [liveMarkers, position]);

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

  return (
    <section aria-labelledby="mapa-titulo" className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mapa-titulo" className="font-display text-xl font-bold text-jalapao-text">
          No mapa
        </h2>
        <p className="text-sm text-jalapao-textMuted">
          {markers.length === total
            ? `${total} atrativos`
            : `${markers.length} de ${total} atrativos têm localização pública no mapa`}
        </p>
      </div>
      <PertoDeMimBar state={perto} onRequest={pedirLocalizacao} onStop={() => setPerto({ kind: 'idle' })} />
      <div className="mt-3">
        <TerritoryMap
          devicePosition={position}
          markers={liveMarkers}
          height={380}
          tiles="voyager"
          tapToExplore
          legend
          layerControl
          clusterBelowZoom={10.5}
          onMarkerClick={setSelected}
        />
      </div>
      <p className="mt-2 text-xs text-jalapao-textMuted">
        O mapa mostra a mesma situação da lista. A lista abaixo traz todos os atrativos, inclusive os sem
        posição no mapa.
      </p>
      {position && (
        <section aria-labelledby="perto-de-voce" className="mt-4">
          <h3 id="perto-de-voce" className="font-display text-lg font-bold text-jalapao-text">
            Perto de você
          </h3>
          <p className="text-sm text-jalapao-textMuted">
            Ordem por distância em linha reta, não por estrada. Listar não é recomendar.
            {markers.length < total && ` ${total - markers.length} atrativos sem posição pública não entram nesta ordem.`}
          </p>
          <ol className="mt-2 divide-y divide-jalapao-border rounded-xl border border-jalapao-border bg-jalapao-surface">
            {ordered.map(({ item, km }) => (
              <li key={item.slug}>
                <Link
                  href={`/atrativos/${item.placeId}`}
                  className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2"
                >
                  <span>
                    <span className="block font-semibold text-jalapao-text">{item.name}</span>
                    <span className="block text-sm text-jalapao-textMuted">
                      {km.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km em linha reta
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-jalapao-text">{SITUATION_LABEL[item.situation]}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
      {sel && (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-jalapao-border bg-jalapao-surface p-4"
        >
          <div>
            <p className="font-display text-lg font-bold text-jalapao-text">{sel.name}</p>
            <p className="text-sm text-jalapao-textMuted">{SITUATION_LABEL[sel.situation]}</p>
          </div>
          <Link
            href={`/atrativos/${sel.placeId}`}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-jalapao-primaryDeep px-4 font-semibold text-white"
          >
            Ver atrativo
          </Link>
        </div>
      )}
    </section>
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
  const btn =
    'inline-flex min-h-[44px] items-center rounded-lg border border-jalapao-borderStrong bg-jalapao-surface px-4 text-sm font-semibold text-jalapao-text';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3" aria-live="polite">
      {(state.kind === 'idle' || state.kind === 'negada' || state.kind === 'indisponivel') && (
        <button type="button" onClick={onRequest} className={btn}>
          Usar minha localização
        </button>
      )}
      {state.kind === 'idle' && (
        <p className="text-xs text-jalapao-textMuted">
          Fica só no seu celular: não enviamos nem guardamos a sua posição.
        </p>
      )}
      {state.kind === 'pedindo' && <p className="text-sm text-jalapao-textMuted">Procurando sua localização…</p>}
      {(state.kind === 'ativa' || state.kind === 'imprecisa') && (
        <>
          <p className="text-sm font-semibold text-jalapao-text">
            {state.kind === 'ativa'
              ? 'Usando sua localização (só neste aparelho).'
              : `Localização imprecisa (cerca de ${Math.round(state.position.accuracyM / 1000)} km): a ordem pode não ser exata.`}
          </p>
          <button type="button" onClick={onStop} className={btn}>
            Parar de usar
          </button>
        </>
      )}
      {state.kind === 'negada' && (
        <p className="text-sm text-jalapao-textMuted">
          Você não permitiu o acesso à localização. Tudo bem: o mapa e a lista seguem iguais.
        </p>
      )}
      {state.kind === 'indisponivel' && (
        <p className="text-sm text-jalapao-textMuted">
          Não foi possível obter sua localização agora (sinal ou GPS). O mapa e a lista seguem iguais.
        </p>
      )}
    </div>
  );
}
