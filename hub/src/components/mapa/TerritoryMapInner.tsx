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
import {
  MapContainer,
  TileLayer,
  GeoJSON,
  Circle,
  CircleMarker,
  Marker,
  Tooltip,
  ZoomControl,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { HospitalityMarker, MapMarkerProjection } from '@/lib/map-projection';
import { SITUATION_LABEL } from '@/lib/public-attractions';
import { SITUATION_MARKER, situationMarkerSvg } from '@/lib/situation-colors';
import { TRIOVIA } from '@/lib/triovia-palette';
import {
  availableBaseLayers,
  buildTerritoryTileUrl,
  groupMarkersByCluster,
  publicMapLayerEnv,
  type BaseLayerId,
} from '@/lib/map-tiles';
import { type SituationLevel } from '@/lib/public-attractions';
import { placeIconUrl, placeSubtitle } from '@/lib/place-media';

export interface TerritoryMapLabels {
  territoryMap: string;
  legendButton: string;
  layersButton: string;
  legendRoads: string;
  legendDirt: string;
  legendSand: string;
  legendAsphalt: string;
  legendParkBoundary: string;
  legendSituation: string;
  legendEstimate: string;
  layersBase: string;
  layersOverlays: string;
  layerRoads: string;
  layerBoundary: string;
  layerAttractions: string;
  layerHospitality: string;
  you: string;
  situation: Record<SituationLevel, string>;
}

const PT_LABELS: TerritoryMapLabels = {
  territoryMap: 'Mapa do território',
  legendButton: 'Legenda',
  layersButton: 'Camadas',
  legendRoads: 'Estradas',
  legendDirt: 'Terra',
  legendSand: 'Areia (4×4)',
  legendAsphalt: 'Asfalto',
  legendParkBoundary: 'Divisa do Parque Estadual',
  legendSituation: 'Situação (a mesma da lista)',
  legendEstimate: 'Estimativa operacional, não uma reserva.',
  layersBase: 'Base',
  layersOverlays: 'Sobreposições',
  layerRoads: 'Estradas por superfície',
  layerBoundary: 'Divisa do parque',
  layerAttractions: 'Atrativos',
  layerHospitality: 'Hospedagem e gastronomia',
  you: 'Você',
  situation: SITUATION_LABEL,
};

export interface TerritoryMapProps {
  /** Rótulos i18n da legenda/camadas; padrão PT (telão/painel). */
  labels?: TerritoryMapLabels;
  markers: MapMarkerProjection[];
  /**
   * Camada "Hospedagem e gastronomia": pousadas e restaurantes com
   * coordenada própria. Sem situação ao vivo, fora do enquadramento
   * automático (o mapa continua centrado nos atrativos).
   */
  hospitality?: HospitalityMarker[];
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
  /** Rótulo do marcador âncora. Padrão: "Você está aqui — " (fila/telão no próprio atrativo). */
  anchorLabel?: string;
  /** Abaixo deste zoom, marcadores do mesmo corredor viram um ponto com contagem. */
  clusterBelowZoom?: number;
  /** Botão "Camadas": base (claro/escuro/satélite/relevo se configurados) + sobreposições. */
  layerControl?: boolean;
  /** Botão "Legenda": superfícies de estrada + situação dos marcadores. */
  legend?: boolean;
  /**
   * Posição do aparelho ("Perto de mim", ADR 0003). Só desenhada: o mapa
   * nunca a envia nem a guarda. Círculo = raio de incerteza do navegador.
   */
  devicePosition?: { lat: number; lon: number; accuracyM: number } | null;
}

interface GeoJsonData {
  type: string;
  features: unknown[];
  [k: string]: unknown;
}

function roadStyle(feature?: GeoJSON.Feature): L.PathOptions {
  const sc = (feature?.properties as { surface_class?: string } | undefined)?.surface_class;
  switch (sc) {
    case 'asfalto':
      return { color: TRIOVIA.mineral, weight: 4, opacity: 0.85 };
    case 'terra':
      return {
        color: TRIOVIA.copper,
        weight: 3,
        opacity: 0.85,
        dashArray: '6 4',
      };
    case 'areia':
      return {
        color: TRIOVIA.quartz,
        weight: 3.5,
        opacity: 0.95,
        dashArray: '1 6',
        lineCap: 'round',
      };
    default:
      return {
        color: TRIOVIA.muted,
        weight: 2,
        opacity: 0.55,
        dashArray: '2 4',
      };
  }
}

const PEJ_STYLE: L.PathOptions = {
  color: TRIOVIA.sage,
  weight: 2.5,
  opacity: 0.9,
  dashArray: '8 5',
  fillColor: TRIOVIA.sage,
  fillOpacity: 0.08,
};

const PEJ_STYLE_DARK: L.PathOptions = {
  color: '#2ED598',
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
  level: SituationLevel,
): L.DivIcon {
  const key = `${url}|${fallbackUrl}|${color}|${size}|${anchor}|${dimmed}|${level}`;
  const hit = ICON_CACHE.get(key);
  if (hit) return hit;
  const ring = anchor ? TRIOVIA.quartz : color;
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
        fallbackUrl ? `this.onerror=null;this.src='${fallbackUrl}'` : `this.style.display='none'`
      }" style="width:100%;height:100%;display:block;object-fit:cover"/></div>` +
      // Símbolo da situação no canto: a foto nunca esconde o estado.
      `<div style="position:absolute;right:-7px;bottom:-7px">${situationMarkerSvg(level, Math.max(18, Math.round(size * 0.5)), null)}</div>`,
  });
  ICON_CACHE.set(key, icon);
  return icon;
}

const GLYPH_CACHE = new Map<string, L.DivIcon>();

/** Marcador do Figma: círculo da situação com símbolo; âncora ganha anel. */
function situationIcon(
  level: SituationLevel,
  size: number,
  anchor: boolean,
  dimmed: boolean,
  onDark = false,
): L.DivIcon {
  const key = `${level}|${size}|${anchor}|${dimmed}|${onDark}`;
  const hit = GLYPH_CACHE.get(key);
  if (hit) return hit;
  const icon = L.divIcon({
    className: 'territory-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2],
    // Fundo escuro (telão): contorno alabastro para todo marcador se destacar.
    html: `<div style="opacity:${dimmed ? 0.75 : 1};filter:drop-shadow(2px 2px 0 ${
      onDark ? '#000' : TRIOVIA.mineral
    })">${situationMarkerSvg(level, size, anchor ? (onDark ? TRIOVIA.alabaster : TRIOVIA.mineral) : null, onDark)}</div>`,
  });
  GLYPH_CACHE.set(key, icon);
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
    const handlers = [map.dragging, map.touchZoom, map.scrollWheelZoom, map.doubleClickZoom];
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

/** Ponto de corredor com contagem — nunca cor agregada. Toque aproxima. */
function ClusterMarkers({
  groups,
}: {
  groups: {
    clusterId: string;
    members: MapMarkerProjection[];
    lat: number;
    lon: number;
  }[];
}) {
  const map = useMap();
  return (
    <>
      {groups.map((g) => {
        const label = `${g.members.length} atrativos neste corredor — aproximar`;
        return (
          <Marker
            key={g.clusterId}
            position={[g.lat, g.lon]}
            icon={L.divIcon({
              className: '',
              html: `<span style="display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:9999px;background:${TRIOVIA.mineral};border:2px solid ${TRIOVIA.mineral};font:700 16px/1 ui-monospace,'JetBrains Mono',monospace;color:${TRIOVIA.quartz};box-shadow:3px 3px 0 ${TRIOVIA.copper}">${g.members.length}</span>`,
              iconSize: [40, 40],
              iconAnchor: [20, 20],
            })}
            title={label}
            alt={label}
            eventHandlers={{
              add: (e) => (e.target as L.Marker).getElement()?.setAttribute('aria-label', label),
              click: () =>
                map.fitBounds(L.latLngBounds(g.members.map((m) => [m.lat, m.lon] as [number, number])).pad(0.3), {
                  maxZoom: 13,
                }),
            }}
          />
        );
      })}
    </>
  );
}

const LEGEND_LEVELS: SituationLevel[] = ['livre', 'movimentado', 'lotado', 'sem_registro', 'fechado'];

function MapLegendPanel({ labels }: { labels: TerritoryMapLabels }) {
  return (
    <div className="w-64 border-2 border-[#161D22] bg-[#FFFDF8] p-3 text-sm text-[#161D22] shadow-[5px_5px_0_#161D22]">
      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C85A17]">{labels.legendRoads}</p>
      <ul className="mt-1 space-y-1">
        {[
           [labels.legendDirt, TRIOVIA.copper, '6 4'],
          [labels.legendSand, TRIOVIA.quartz, '1 6'],
          [labels.legendAsphalt, TRIOVIA.mineral, ''],
        ].map(([label, color, dash]) => (
          <li key={label} className="flex items-center gap-2">
            <svg width="28" height="10" aria-hidden="true">
              <line
                x1="0"
                y1="5"
                x2="28"
                y2="5"
                stroke={color}
                strokeWidth="3.5"
                strokeDasharray={dash}
                strokeLinecap={dash === '1 6' ? 'round' : 'butt'}
              />
            </svg>
            {label}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <span
            className="inline-block h-3 w-7 border-2 border-dashed border-[#1F7A5C] bg-[#1F7A5C]/15"
            aria-hidden="true"
          />
          {labels.legendParkBoundary}
        </li>
      </ul>
      <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C85A17]">
        {labels.legendSituation}
      </p>
      <ul className="mt-1 space-y-1">
        {LEGEND_LEVELS.map((lvl) => (
          <li key={lvl} className="flex items-center gap-2">
            <span
              className="inline-block h-5 w-5"
              aria-hidden="true"
              dangerouslySetInnerHTML={{
                __html: situationMarkerSvg(lvl, 20, null),
              }}
            />
            {labels.situation[lvl]}
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t-2 border-[#161D22] pt-2 text-xs text-[#667069]">
        {labels.legendEstimate}
      </p>
    </div>
  );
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
    map.fitBounds(bounds.pad(0.2), { maxZoom: 14 });
  }, [map, markers, anchorSlug, focusClusterId, sizeTick]);
  return null;
}

/** Marcador discreto de pousada/restaurante: quadrado neutro com glifo. */
function hospitalityIcon(type: 'pousada' | 'restaurante', size: number): L.DivIcon {
  const glyph = type === 'pousada' ? '🛏' : '🍴';
  const bg = type === 'pousada' ? TRIOVIA.mineral : TRIOVIA.copper;
  return L.divIcon({
    className: '',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:6px;background:${bg};border:2px solid ${TRIOVIA.paper};box-shadow:0 1px 3px rgba(0,0,0,.35);font-size:${Math.round(size * 0.55)}px;line-height:1">${glyph}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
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
  anchorLabel = 'Você está aqui — ',
  clusterBelowZoom,
  layerControl = false,
  legend = false,
  devicePosition = null,
  hospitality = [],
  labels = PT_LABELS,
}: TerritoryMapProps) {
  const baseLayers = useMemo(() => availableBaseLayers(publicMapLayerEnv()), []);
  const [baseId, setBaseId] = useState<BaseLayerId>(tiles === 'dark' ? 'escuro' : 'claro');
  const [overlays, setOverlays] = useState({
    estradas: true,
    divisa: true,
    atrativos: true,
    hospedagem: true,
  });
  const [panel, setPanel] = useState<'camadas' | 'legenda' | null>(null);
  const [layerLoading, setLayerLoading] = useState(false);
  const [layerError, setLayerError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  const base = baseLayers.find((b) => b.id === baseId) ?? baseLayers[0];
  const effectiveTiles = layerControl ? (baseId === 'escuro' ? 'dark' : 'voyager') : tiles;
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
  const clustered = clusterBelowZoom !== undefined && zoom < clusterBelowZoom ? groupMarkersByCluster(markers) : null;

  return (
    <div
      className={
        variant === 'kiosk'
          ? // Telão passa altura relativa (100%): o invólucro precisa ocupar a célula.
            'h-full w-full'
          : 'triovia-map border-2 border-[#161D22] bg-[#FFFDF8] shadow-[6px_6px_0_#161D22]'
      }
    >
      {(layerControl || legend) && (
        <div className="flex items-stretch justify-between border-b-2 border-[#161D22] bg-[#F1ECE2]">
          <p className="flex items-center px-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C85A17]">
            {labels.territoryMap}
          </p>
          <div className="flex">
            {legend && (
              <button
                type="button"
                onClick={() => setPanel((p) => (p === 'legenda' ? null : 'legenda'))}
                aria-expanded={panel === 'legenda'}
                className="inline-flex min-h-[48px] items-center border-l-2 border-[#161D22] bg-[#FFFDF8] px-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#161D22] hover:bg-[#FBF9F5] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-5px] focus-visible:outline-[#D99B26] aria-expanded:bg-[#161D22] aria-expanded:text-[#FBF9F5]"
              >
                {labels.legendButton}
              </button>
            )}
            {layerControl && (
              <button
                type="button"
                onClick={() => setPanel((p) => (p === 'camadas' ? null : 'camadas'))}
                aria-expanded={panel === 'camadas'}
                className="inline-flex min-h-[48px] items-center border-l-2 border-[#161D22] bg-[#FFFDF8] px-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#161D22] hover:bg-[#FBF9F5] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-5px] focus-visible:outline-[#D99B26] aria-expanded:bg-[#161D22] aria-expanded:text-[#FBF9F5]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="mr-1.5">
                  <path
                    d="M12 3 2 8.5 12 14l10-5.5L12 3Z M2 15.5 12 21l10-5.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </svg>
                {labels.layersButton}
              </button>
            )}
          </div>
        </div>
      )}
      <div
        className={
          variant === 'kiosk'
            ? 'relative w-full overflow-hidden rounded-2xl shadow-sm'
            : 'relative w-full overflow-hidden'
        }
        style={{ height }}
      >
        <MapContainer
          center={center}
          zoom={10}
          // Enquadramento justo (níveis fracionados) — com zoom inteiro o
          // território ocupava ~1/3 do telão.
          zoomSnap={0.25}
          zoomDelta={0.5}
          style={{
            height: '100%',
            width: '100%',
            background: effectiveTiles === 'dark' ? TRIOVIA.mineral : TRIOVIA.surface,
          }}
          scrollWheelZoom={false}
          dragging={false}
          touchZoom={false}
          doubleClickZoom={false}
          boxZoom={false}
          keyboard={false}
          zoomControl={variant === 'kiosk'}
          attributionControl
        >
          {layerControl ? (
            <TileLayer
              key={base.url}
              url={base.url}
              attribution={base.attribution}
              maxZoom={18}
              eventHandlers={{
                loading: () => setLayerLoading(true),
                load: () => setLayerLoading(false),
                tileerror: () => {
                  if (base.conditional) {
                    // Camada de fornecedor externo falhou: volta ao claro e diz por quê.
                    setLayerError(`${base.label} indisponível agora. Voltamos ao mapa claro.`);
                    setLayerLoading(false);
                    setBaseId('claro');
                  } else {
                    setTilesFailed(true);
                  }
                },
              }}
            />
          ) : (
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
          )}

          {overlays.divisa && pej && (
            <GeoJSON data={pej as never} style={effectiveTiles === 'dark' ? PEJ_STYLE_DARK : PEJ_STYLE} />
          )}
          {overlays.estradas && roads && (
            <GeoJSON data={roads as never} style={effectiveTiles === 'dark' ? roadStyleDark : roadStyle} />
          )}
          {devicePosition && (
            <>
              <Circle
                center={[devicePosition.lat, devicePosition.lon]}
                radius={devicePosition.accuracyM}
                interactive={false}
                pathOptions={{
                  color: TRIOVIA.teal,
                  weight: 1.5,
                  fillColor: TRIOVIA.teal,
                  fillOpacity: 0.1,
                }}
              />
              <CircleMarker
                center={[devicePosition.lat, devicePosition.lon]}
                radius={9}
                interactive={false}
                pathOptions={{
                  color: TRIOVIA.paper,
                  weight: 3,
                  fillColor: TRIOVIA.teal,
                  fillOpacity: 1,
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -10]}>
                  {labels.you}
                </Tooltip>
              </CircleMarker>
            </>
          )}
          {overlays.hospedagem &&
            hospitality.map((h) => {
              const kind = h.type === 'pousada' ? 'Hospedagem' : 'Restaurante';
              const size = variant === 'kiosk' ? 26 : 24;
              return (
                <Marker
                  key={`hosp-${h.placeId}`}
                  position={[h.lat, h.lon]}
                  icon={hospitalityIcon(h.type, size)}
                  zIndexOffset={-200}
                  eventHandlers={{
                    add: (e) => {
                      const el = (e.target as L.Marker).getElement();
                      el?.setAttribute('aria-label', `${h.name} · ${kind}`);
                      el?.setAttribute('role', 'img');
                    },
                  }}
                >
                  <Tooltip direction="top" offset={[0, -8]} className="territory-label">
                    <span className="text-xs font-semibold">
                      {h.name} · {kind}
                    </span>
                  </Tooltip>
                </Marker>
              );
            })}
          {overlays.atrativos && clustered && <ClusterMarkers groups={clustered.groups} />}
          {(overlays.atrativos ? (clustered ? clustered.singles : markers) : []).map((m) => {
            const isAnchor = m.slug === anchorSlug;
            const dimmed = m.situation === 'fechado';
            const tone = SITUATION_MARKER[m.situation] ?? SITUATION_MARKER.sem_registro;
            const iconUrl = placeIconUrl(m.placeId);
            const photoUrl = markerPhotos?.[m.placeId] ?? null;
            const subtitle = placeSubtitle(m.placeId);
            const color = m.situation === 'sem_registro' ? TRIOVIA.muted : tone.fill;
            const label = (
              <Tooltip
                direction="top"
                offset={[0, -8]}
                className="territory-label"
                permanent={variant === 'kiosk' ? isAnchor || zoom >= 12 || m.situation === 'lotado' : isAnchor}
              >
                <span className={variant === 'kiosk' ? 'text-xs font-semibold tracking-wide' : 'text-xs font-semibold'}>
                  {isAnchor ? anchorLabel : ''}
                  {m.name} · {SITUATION_LABEL[m.situation]}
                  {variant !== 'kiosk' && subtitle && (
                    <span className="block font-normal opacity-80 max-w-[16rem] whitespace-normal">{subtitle}</span>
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
                    m.situation,
                  )}
                  zIndexOffset={isAnchor ? 1000 : m.situation === 'lotado' ? 500 : 0}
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
            const glyphSize = variant === 'kiosk' ? (isAnchor ? 44 : 32) : isAnchor ? 36 : 28;
            return (
              <Marker
                key={m.placeId}
                position={[m.lat, m.lon]}
                icon={situationIcon(m.situation, glyphSize, isAnchor, dimmed, effectiveTiles === 'dark')}
                zIndexOffset={isAnchor ? 1000 : m.situation === 'lotado' ? 500 : 0}
                keyboard={Boolean(onMarkerClick)}
                eventHandlers={{
                  click: () => onMarkerClick?.(m.slug),
                  add: (e) => {
                    const el = (e.target as L.Marker).getElement();
                    if (!el) return;
                    if (onMarkerClick) {
                      el.setAttribute('aria-label', `${m.name} — ver de perto`);
                      el.setAttribute('role', 'button');
                    } else {
                      el.setAttribute('aria-label', `${m.name} · ${SITUATION_LABEL[m.situation]}`);
                      el.setAttribute('role', 'img');
                    }
                  },
                }}
              >
                {label}
              </Marker>
            );
          })}
          {variant !== 'kiosk' && <ZoomControl position="bottomright" />}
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
        {(layerControl || legend) && panel && (
          <div className="absolute right-2 top-2 z-[1001] flex flex-col items-end gap-2">
            {panel === 'legenda' && <MapLegendPanel labels={labels} />}
            {panel === 'camadas' && (
              <fieldset className="w-64 border-2 border-[#161D22] bg-[#FFFDF8] p-3 text-sm text-[#161D22] shadow-[5px_5px_0_#161D22]">
                <legend className="sr-only">{labels.layersButton}</legend>
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C85A17]">{labels.layersBase}</p>
                {baseLayers.map((b) => (
                  <label key={b.id} className="flex min-h-[40px] items-center gap-2">
                    <input
                      type="radio"
                      name="base-layer"
                      checked={baseId === b.id}
                      onChange={() => {
                        setLayerError(null);
                        setBaseId(b.id);
                      }}
                    />
                    {b.label}
                  </label>
                ))}
                <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C85A17]">
                  {labels.layersOverlays}
                </p>
                {(
                  [
                    ['estradas', labels.layerRoads],
                    ['divisa', labels.layerBoundary],
                    ['atrativos', labels.layerAttractions],
                    ...(hospitality.length > 0
                      ? ([['hospedagem', labels.layerHospitality]] as const)
                      : []),
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex min-h-[40px] items-center gap-2">
                    <input
                      type="checkbox"
                      checked={overlays[k]}
                      onChange={(e) => setOverlays((o) => ({ ...o, [k]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}
        <div
          className="pointer-events-none absolute left-14 top-2 z-[1000] flex max-w-[60%] flex-col gap-2"
          role="status"
        >
          {!online && (
            <p className="rounded-lg border border-dashed border-jalapao-warn bg-jalapao-warnBg px-3 py-2 text-xs text-jalapao-warn">
              Sem conexão. O mapa mostra o que já tinha carregado; a situação pode estar desatualizada.
            </p>
          )}
          {layerControl && layerLoading && base.conditional && (
            <p className="rounded-lg border border-jalapao-border bg-white px-3 py-2 text-xs text-jalapao-textMuted">
              Carregando {base.label.toLowerCase()}… o mapa continua utilizável.
            </p>
          )}
          {layerError && (
            <p className="rounded-lg border border-dashed border-jalapao-warn bg-jalapao-warnBg px-3 py-2 text-xs text-jalapao-warn">
              {layerError}
            </p>
          )}
        </div>
        {tilesFailed && (
          <div className="absolute inset-x-0 bottom-0 z-[1000] border-t-2 border-[#161D22] bg-[#FBF9F5]/95 px-3 py-1.5 text-center text-xs text-[#161D22]">
            Mapa base indisponível no momento — limites do parque e estradas do território continuam visíveis.
          </div>
        )}
        {guardVisible && (
          <button
            type="button"
            onClick={() => setExploring(true)}
            className="absolute inset-0 z-[1000] flex cursor-pointer items-center justify-center bg-[#161D22]/45 px-6"
          >
            <span className="border-2 border-[#161D22] bg-[#FFFDF8] px-5 py-3 text-center font-mono text-xs font-extrabold uppercase tracking-wider text-[#161D22] shadow-[4px_4px_0_#C85A17]">
              Toque para explorar o mapa
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
