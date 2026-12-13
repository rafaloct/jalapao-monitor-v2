'use client';

/**
 * Mapa geográfico real do território (MAP-01) — implementação leaflet.
 * Carregado somente no cliente via `next/dynamic` (ssr:false) pelo wrapper
 * `TerritoryMap.tsx` — leaflet referencia `window` na importação.
 *
 * Camadas (spec §3): tiles OSM online → divisa PEJ → estradas por superfície
 * → marcadores públicos com faixa de fluxo ao vivo. Fallback honesto (M3):
 * sem tiles, os vetores territoriais continuam renderizando sobre fundo
 * neutro com aviso — nunca spinner eterno.
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, GeoJSON, CircleMarker, Marker, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapMarkerProjection } from '@/lib/map-projection';
import { buildTerritoryTileUrl } from '@/lib/map-tiles';
import { placeIconUrl, placeSubtitle } from '@/lib/place-media';

export interface TerritoryMapProps {
  markers: MapMarkerProjection[];
  /**
   * placeId → miniatura da foto do lugar (ver markerPhotoIndex). Com foto,
   * o marcador mostra a foto; sem, o ícone; sem ícone, o círculo. Fica fora
   * de MapMarkerProjection para não mudar o contrato público do mapa.
   */
  markerPhotos?: Record<string, string>;
  /** Slug canônico da âncora ("você está aqui") — destaque, nunca GPS do turista. */
  anchorSlug?: string;
  /** Se presente, enquadra somente os marcadores do cluster + âncora. */
  focusClusterId?: string;
  /** Altura em px (número) ou qualquer medida CSS ('52vh') — kiosk usa vh para escalar com a TV. */
  height?: number | string;
  /**
   * 'kiosk' escala a leitura para distância (TV/painel operacional):
   * marcadores maiores + rótulos permanentes com nome/estado — ninguém
   * interage com uma TV, então o marcador precisa se explicar sozinho.
   */
  variant?: 'default' | 'kiosk';
  /**
   * 'dark' usa tiles CartoDB Dark Matter — contraste para tela escura de
   * kiosk. 'osm' (padrão) mantém os tiles claros do turista/mobile.
   */
  tiles?: 'osm' | 'dark' | 'voyager';
  /** Toque no marcador — destaca linha da lista, NUNCA navega (listar ≠ recomendar). */
  onMarkerClick?: (slug: string) => void;
  /**
   * Padrão "toque para explorar" para mapas embutidos em páginas longas
   * (mobile): em dispositivos touch o mapa nasce inerte sob uma sobreposição
   * "Toque para explorar o mapa" — o arraste que queria rolar a página rola a
   * página; o primeiro toque desbloqueia pan/zoom definitivamente. Sem touch
   * (desktop) a interação já nasce livre. Ausente/falso → mapa totalmente
   * estático (comportamento original, usado em TVs e painéis).
   */
  tapToExplore?: boolean;
}

const FLOW_COLOR: Record<string, string> = {
  calm: '#059669',
  moderate: '#d97706',
  busy: '#ea580c',
  at_limit: '#dc2626',
};

const FLOW_LABEL: Record<string, string> = {
  calm: 'tranquilo',
  moderate: 'moderado',
  busy: 'movimentado',
  at_limit: 'no limite',
};

const STATE_LABEL: Record<string, string> = {
  open: 'Aberto',
  full: 'Lotado',
  closed: 'Entrada encerrada',
  paused: 'Pausado',
  unknown: 'Sem dados',
};

interface GeoJsonData {
  type: string;
  features: unknown[];
  [k: string]: unknown;
}

/**
 * Círculo SVG do Leaflet não recebe foco: sem isto, o telão operado por
 * teclado ou controle remoto não alcança os marcadores sem foto. Foco
 * visível = contorno amarelo grosso (o contorno CSS em <path> não é confiável).
 */
function makePathKeyboardTarget(layer: L.CircleMarker, label: string, activate: () => void) {
  const el = layer.getElement() as SVGElement | undefined;
  if (!el || el.getAttribute('tabindex') === '0') return;
  const base = { color: layer.options.color, weight: layer.options.weight };
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', label);
  el.addEventListener('keydown', (ev) => {
    const k = (ev as KeyboardEvent).key;
    if (k === 'Enter' || k === ' ') {
      ev.preventDefault();
      activate();
    }
  });
  el.addEventListener('focus', () => layer.setStyle({ color: '#FFC83D', weight: 6 }));
  el.addEventListener('blur', () => layer.setStyle(base));
}

function roadStyle(feature?: GeoJSON.Feature): L.PathOptions {
  const sc = (feature?.properties as { surface_class?: string } | undefined)?.surface_class;
  switch (sc) {
    case 'asfalto':
      return { color: '#3f3f46', weight: 4, opacity: 0.85 };
    case 'terra':
      return { color: '#a06b32', weight: 3, opacity: 0.8, dashArray: '6 4' };
    case 'areia':
      return { color: '#d99a2b', weight: 3, opacity: 0.85, dashArray: '2 5' };
    default:
      return { color: '#8a8a8a', weight: 2, opacity: 0.55, dashArray: '2 4' };
  }
}

const PEJ_STYLE: L.PathOptions = {
  color: '#166534',
  weight: 2.5,
  opacity: 0.9,
  dashArray: '8 5',
  fillColor: '#16a34a',
  fillOpacity: 0.07,
};

const PEJ_STYLE_DARK: L.PathOptions = {
  color: '#4ade80',
  weight: 2.5,
  opacity: 0.95,
  dashArray: '8 5',
  fillColor: '#16a34a',
  fillOpacity: 0.05,
};

/** Estradas legíveis sobre tiles escuros — cinza-asfalto claro, terra âmbar. */
function roadStyleDark(feature?: GeoJSON.Feature): L.PathOptions {
  const base = roadStyle(feature);
  const sc = (feature?.properties as { surface_class?: string } | undefined)?.surface_class;
  if (sc === 'asfalto') return { ...base, color: '#c9c9d1' };
  if (sc === 'terra') return { ...base, color: '#d99a5b' };
  if (sc === 'areia') return { ...base, color: '#f0c75e' };
  return { ...base, color: '#a8a8a8' };
}

/**
 * Mapa ilustrado: o marcador mostra a foto do lugar; sem foto, o ícone
 * próprio do pacote de mídia; sem nenhum dos dois, o círculo colorido de
 * sempre. O contorno leva a cor do fluxo. Se a foto falhar ao carregar,
 * o <img> troca para o ícone (ou some, deixando o fundo neutro). Cache por combinação — o refresh periódico
 * recria os marcadores e não deve recriar DOM de ícone à toa.
 */
const ICON_CACHE = new Map<string, L.DivIcon>();

function illustratedIcon(
  url: string,
  fallbackUrl: string | null,
  color: string,
  size: number,
  anchor: boolean,
  dimmed: boolean,
): L.DivIcon {
  const key = `${url}|${fallbackUrl}|${color}|${size}|${anchor}|${dimmed}`;
  const hit = ICON_CACHE.get(key);
  if (hit) return hit;
  const ring = anchor ? '#1d4ed8' : color;
  const icon = L.divIcon({
    className: 'territory-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2],
    html:
      `<div style="width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.28)}px;` +
      `box-shadow:0 0 0 ${anchor ? 4 : 3}px ${ring},0 2px 6px rgba(0,0,0,.35);overflow:hidden;` +
      `background:#e7e1dc;opacity:${dimmed ? 0.55 : 1}">` +
      `<img src="${url}" alt="" loading="lazy" decoding="async" ` +
      `onerror="${
        fallbackUrl
          ? `this.onerror=null;this.src='${fallbackUrl}'`
          : `this.style.display='none'`
      }" style="width:100%;height:100%;display:block;object-fit:cover"/></div>`,
  });
  ICON_CACHE.set(key, icon);
  return icon;
}

/** Rótulos conscientes de zoom: reporta o zoom corrente para o pai. */
function ZoomTracker({ onChange }: { onChange: (z: number) => void }) {
  const map = useMap();
  useEffect(() => {
    const cb = () => onChange(map.getZoom());
    cb();
    map.on('zoomend', cb);
    return () => {
      map.off('zoomend', cb);
    };
  }, [map, onChange]);
  return null;
}

/** Detecção de touch conforme contrato do padrão "toque para explorar". */
function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

/**
 * Liga/desliga os manipuladores de interação do leaflet imperativamente.
 * Necessário porque react-leaflet v4 passa `dragging`/`touchZoom`/etc. ao
 * leaflet somente na criação do mapa — mudanças posteriores da prop React são
 * ignoradas — enquanto `map.dragging.enable()` é API oficial e ainda
 * adiciona/remove dinamicamente as classes `leaflet-touch-drag/zoom` que
 * controlam o `touch-action` do container (sem elas o pan no touch briga com
 * o scroll do navegador). O duplo-toque/clique (`doubleClickZoom`) entra no
 * pacote: pinça exige duas mãos e o uso-alvo é uma mão só.
 */
function InteractionControl({ active }: { active: boolean }) {
  const map = useMap();
  useEffect(() => {
    const handlers = [
      map.dragging,
      map.touchZoom,
      map.scrollWheelZoom,
      map.doubleClickZoom,
    ];
    for (const handler of handlers) {
      if (!handler) continue;
      if (active) {
        handler.enable();
      } else {
        handler.disable();
      }
    }
  }, [map, active]);
  return null;
}

/** Enquadra o mapa nos marcadores relevantes quando eles chegam/mudam. */
function FitBounds({
  markers,
  anchorSlug,
  focusClusterId,
}: {
  markers: MapMarkerProjection[];
  anchorSlug?: string;
  focusClusterId?: string;
}) {
  const map = useMap();
  const fittedKeyRef = useRef<string | null>(null);
  const [sizeTick, setSizeTick] = useState(0);
  // Container com altura relativa (TV: 100% de uma célula flex) só tem
  // tamanho final depois do layout: reenquadra quando ele muda.
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
      fittedKeyRef.current = null;
      setSizeTick((t) => t + 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  useEffect(() => {
    const scoped = focusClusterId
      ? markers.filter((m) => m.clusterId === focusClusterId || m.slug === anchorSlug)
      : markers;
    if (scoped.length === 0) return;
    // Reenquadra somente quando o conjunto/geometria muda de verdade: o
    // refresh periódico do bloco de proximidade recria o array `markers` com
    // os mesmos pontos — sem esta trava, cada ciclo roubaria o pan/zoom de
    // quem já desbloqueou e está explorando o mapa.
    const key = scoped
      .map((m) => `${m.slug}@${m.lat.toFixed(4)},${m.lon.toFixed(4)}`)
      .sort()
      .join('|');
    if (key === fittedKeyRef.current) return;
    fittedKeyRef.current = key;
    const bounds = L.latLngBounds(scoped.map((m) => [m.lat, m.lon] as [number, number]));
    // Âncora fora do cluster continua visível no enquadramento.
    map.fitBounds(bounds.pad(0.12), { maxZoom: 14 });
  }, [map, markers, anchorSlug, focusClusterId, sizeTick]);
  return null;
}

export default function TerritoryMapInner({
  markers,
  anchorSlug,
  focusClusterId,
  height = 320,
  variant = 'default',
  tiles = 'osm',
  onMarkerClick,
  tapToExplore = false,
  markerPhotos,
}: TerritoryMapProps) {
  const [pej, setPej] = useState<GeoJsonData | null>(null);
  const [roads, setRoads] = useState<GeoJsonData | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  // "Toque para explorar": touch nasce bloqueado sob a sobreposição e o
  // primeiro toque explora definitivamente (uma vez explorável, segue
  // explorável); sem touch, nasce explorável — desktop não sequestra scroll.
  // Componente é client-only (ssr:false no wrapper), então `window` existe
  // já na primeira renderização e o estado inicial não oscila.
  const [exploring, setExploring] = useState(() => !detectTouchDevice());
  const interactive = variant === 'kiosk' ? true : tapToExplore && exploring;
  const [zoom, setZoom] = useState(10);
  const guardVisible = tapToExplore && !exploring;

  // Geometrias estáticas públicas — assets cacheáveis, fetch único por montagem.
  useEffect(() => {
    let alive = true;
    fetch('/geo/pej_boundary_v1.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && d && setPej(d))
      .catch(() => {});
    fetch('/geo/jalapao_roads_v1.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && d && setRoads(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const center = useMemo<[number, number]>(() => {
    const anchor = markers.find((m) => m.slug === anchorSlug);
    if (anchor) return [anchor.lat, anchor.lon];
    return [-10.45, -46.65]; // coração do território
  }, [markers, anchorSlug]);

  const anchor = markers.find((m) => m.slug === anchorSlug);

  return (
    <div className="relative w-full overflow-hidden rounded-2xl shadow-sm" style={{ height }}>
      <MapContainer
        center={center}
        zoom={10}
        // Enquadramento justo (níveis fracionados) — com zoom inteiro o
        // território ocupava ~1/3 do telão.
        zoomSnap={0.25}
        zoomDelta={0.5}
        style={{ height: '100%', width: '100%', background: tiles === 'dark' ? '#171412' : '#e8e4d8' }}
        scrollWheelZoom={false}
        dragging={false}
        touchZoom={false}
        doubleClickZoom={false}
        boxZoom={false}
        keyboard={false}
        zoomControl={variant === 'kiosk'}
        attributionControl
      >
        <TileLayer
          url={buildTerritoryTileUrl(tiles, process.env.NEXT_PUBLIC_CARTO_BASEMAPS_KEY)}
          attribution={
            tiles === 'osm'
              ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
          }
          maxZoom={18}
          eventHandlers={{
            tileerror: () => setTilesFailed(true),
          }}
        />
        {pej && <GeoJSON data={pej as never} style={tiles === 'dark' ? PEJ_STYLE_DARK : PEJ_STYLE} />}
        {roads && <GeoJSON data={roads as never} style={tiles === 'dark' ? roadStyleDark : roadStyle} />}
        {markers.map((m) => {
          const isAnchor = m.slug === anchorSlug;
          const dimmed = m.operatingState === 'closed' || m.operatingState === 'full';
          const iconUrl = placeIconUrl(m.placeId);
          const photoUrl = markerPhotos?.[m.placeId] ?? null;
          const subtitle = placeSubtitle(m.placeId);
          const color = FLOW_COLOR[m.flowBand] ?? '#6b7280';
          const label = (
              <Tooltip
                direction="top"
                offset={[0, -8]}
                className="territory-label"
                permanent={
                  variant === 'kiosk'
                    ? isAnchor || zoom >= 12 || m.operatingState === 'full' || m.operatingState === 'paused'
                    : isAnchor
                }
              >
                <span className={variant === 'kiosk' ? 'text-xs font-semibold tracking-wide' : 'text-xs font-semibold'}>
                  {isAnchor ? 'Você está aqui — ' : ''}
                  {m.name} · {STATE_LABEL[m.operatingState] ?? m.operatingState} ·{' '}
                  {FLOW_LABEL[m.flowBand] ?? m.flowBand}
                  {variant !== 'kiosk' && subtitle && (
                    <span className="block font-normal opacity-80 max-w-[16rem] whitespace-normal">
                      {subtitle}
                    </span>
                  )}
                </span>
              </Tooltip>
          );
          if (photoUrl || iconUrl) {
            // Foto precisa de um pouco mais de área para ser reconhecível.
            const bump = photoUrl ? (variant === 'kiosk' ? 8 : 6) : 0;
            const size = (variant === 'kiosk' ? (isAnchor ? 56 : 40) : isAnchor ? 40 : 30) + bump;
            return (
              <Marker
                key={m.placeId}
                position={[m.lat, m.lon]}
                icon={illustratedIcon(
                  (photoUrl ?? iconUrl) as string,
                  photoUrl ? iconUrl : null,
                  color,
                  size,
                  isAnchor,
                  dimmed,
                )}
                zIndexOffset={isAnchor ? 1000 : m.flowBand === 'at_limit' ? 500 : 0}
                eventHandlers={{
                  click: () => onMarkerClick?.(m.slug),
                  add: (e) => {
                    // Leaflet já torna o ícone focável e converte Enter em clique;
                    // aqui só damos nome ao alvo para leitor de tela e controle remoto.
                    if (!onMarkerClick) return;
                    const el = (e.target as L.Marker).getElement();
                    el?.setAttribute('aria-label', `${m.name} — ver de perto`);
                    el?.setAttribute('role', 'button');
                  },
                }}
              >
                {label}
              </Marker>
            );
          }
          return (
            <CircleMarker
              key={m.placeId}
              center={[m.lat, m.lon]}
              radius={variant === 'kiosk' ? (isAnchor ? 16 : 11) : isAnchor ? 11 : 7}
              pathOptions={{
                color: isAnchor ? '#1d4ed8' : '#ffffff',
                weight: isAnchor ? 3 : 2,
                fillColor: FLOW_COLOR[m.flowBand] ?? '#6b7280',
                fillOpacity: dimmed ? 0.45 : 0.95,
                opacity: dimmed ? 0.5 : 1,
              }}
              eventHandlers={{
                click: () => onMarkerClick?.(m.slug),
                add: (e) => {
                  if (!onMarkerClick) return;
                  makePathKeyboardTarget(e.target as L.CircleMarker, `${m.name} — ver de perto`, () =>
                    onMarkerClick(m.slug),
                  );
                },
              }}
            >
              <Tooltip
                direction="top"
                offset={[0, -8]}
                className="territory-label"
                permanent={
                  variant === 'kiosk'
                    ? isAnchor || zoom >= 12 || m.operatingState === 'full' || m.operatingState === 'paused'
                    : isAnchor
                }
              >
                <span className={variant === 'kiosk' ? 'text-xs font-semibold tracking-wide' : 'text-xs font-semibold'}>
                  {isAnchor ? 'Você está aqui — ' : ''}
                  {m.name} · {STATE_LABEL[m.operatingState] ?? m.operatingState} ·{' '}
                  {FLOW_LABEL[m.flowBand] ?? m.flowBand}
                </span>
              </Tooltip>
            </CircleMarker>
          );
        })}
        <FitBounds markers={markers} anchorSlug={anchorSlug} focusClusterId={focusClusterId} />
        <InteractionControl active={interactive} />
        <ZoomTracker onChange={setZoom} />
      </MapContainer>
      {/*
        Sobreposição do "toque para explorar": cobre o mapa inteiro como um
        `<button>` (foco/teclado/leitor de tela de graça) e é DOM comum, sem
        preventDefault nem `touch-action` restritivo — por isso o arraste de
        rolagem que começa sobre ela rola a página normalmente, e o primeiro
        toque a desmonta para sempre. Fundo escuro translúcido mantém o mapa
        visível; a pílula clara com texto escuro preserva leitura ao sol.
        z-[1000] empata com os controles do leaflet e o overlay vence por ser
        o último elemento do wrapper no DOM — inclusive sobre o aviso de
        tiles, para que nenhum ponto do mapa deixe de responder ao toque.
      */}
      {tilesFailed && (
        <div className="absolute inset-x-0 bottom-0 z-[1000] bg-amber-50/95 px-3 py-1.5 text-center text-xs text-amber-900">
          Mapa base indisponível no momento — limites do parque e estradas do território
          continuam visíveis.
        </div>
      )}
      {guardVisible && (
        <button
          type="button"
          onClick={() => setExploring(true)}
          className="absolute inset-0 z-[1000] flex cursor-pointer items-center justify-center bg-black/40 px-6"
        >
          <span className="rounded-full bg-white/95 px-5 py-2.5 text-center font-display text-base font-semibold text-jalapao-text shadow-lg">
            Toque para explorar o mapa
          </span>
        </button>
      )}
    </div>
  );
}
