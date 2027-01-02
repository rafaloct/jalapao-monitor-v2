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

import { useState, useEffect, useMemo, useRef, type CSSProperties } from 'react';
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
import {
  interpolate,
  territoryMapLabels,
  type FilaLang,
  type PublicSourceId,
  type TerritoryMapLabels,
} from '@/lib/fila-i18n';
import { fontesPublicas, type FonteMapa } from '@/lib/mapa-fontes';

// Somente fontes marcadas sensivel=false (IBGE e ICMBio), desligadas por padrao
// e carregadas sob demanda via arquivoLocal em /geo/ ao ligar no controle CAMADAS.
const PUBLIC_GEO_SOURCES: readonly FonteMapa[] = fontesPublicas().filter((f) => Boolean(f.arquivoLocal));

const publicSourceText = (fonte: FonteMapa, labels: TerritoryMapLabels) =>
  labels.publicSources[fonte.id as PublicSourceId];

function publicSourceStyle(id: string, dark: boolean): L.PathOptions {
  if (id === 'icmbio-uc') {
    return dark
      ? { color: TRIOVIA.quartz, weight: 2, dashArray: '6 3', fillColor: TRIOVIA.sage, fillOpacity: 0.2, interactive: false }
      : { color: TRIOVIA.sage, weight: 2, dashArray: '6 3', fillColor: TRIOVIA.sage, fillOpacity: 0.14, interactive: false };
  }
  return dark
    ? { color: TRIOVIA.surface, weight: 1.25, dashArray: '4 4', fillColor: TRIOVIA.surface, fillOpacity: 0.05, interactive: false }
    : { color: TRIOVIA.muted, weight: 1.25, dashArray: '4 4', fillColor: TRIOVIA.muted, fillOpacity: 0.03, interactive: false };
}

export interface TerritoryMapProps {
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
  /**
   * Rótulos do mapa no idioma da página (`hub/src/lib/fila-i18n.ts`, #268).
   * Ausente → português, como sempre foi no painel e na TV.
   */
  labels?: TerritoryMapLabels;
  /** Idioma dos subtítulos editoriais nos marcadores. Ausente → português. */
  lang?: FilaLang;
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

/** Crédito da biblioteca no idioma da página (o padrão do Leaflet é em inglês). */
function LibraryCredit({ title }: { title: string }) {
  const map = useMap();
  useEffect(() => {
    map.attributionControl?.setPrefix(`<a href="https://leafletjs.com" title="${title}">Leaflet</a>`);
  }, [map, title]);
  return null;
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
  labels,
}: {
  groups: {
    clusterId: string;
    members: MapMarkerProjection[];
    lat: number;
    lon: number;
  }[];
  labels: TerritoryMapLabels;
}) {
  const map = useMap();
  return (
    <>
      {groups.map((g) => {
        const label = interpolate(labels.clusterLabel, { count: g.members.length });
        return (
          <Marker
            key={label}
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

const TRIOVIA_VARS = {
  '--triovia-mineral': TRIOVIA.mineral,
  '--triovia-alabaster': TRIOVIA.alabaster,
  '--triovia-surface': TRIOVIA.surface,
  '--triovia-paper': TRIOVIA.paper,
  '--triovia-copper': TRIOVIA.copper,
  '--triovia-sage': TRIOVIA.sage,
  '--triovia-quartz': TRIOVIA.quartz,
  '--triovia-muted': TRIOVIA.muted,
} as CSSProperties;

const LEGEND_LEVELS: SituationLevel[] = ['livre', 'movimentado', 'lotado', 'sem_registro', 'fechado'];

function MapLegendPanel({ labels, activePublicSources = [] }: { labels: TerritoryMapLabels; activePublicSources?: { id: string; label: string }[] }) {
  return (
    <div data-testid="map-panel" className="max-h-full min-h-0 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain text-[13px] leading-tight [&_label]:py-0.5 [&_li]:py-0 border-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] p-3 text-sm text-[color:var(--triovia-mineral)] shadow-[5px_5px_0_var(--triovia-mineral)]">
      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--triovia-copper)]">{labels.roads}</p>
      <ul className="mt-1 space-y-1">
        {[
          [labels.dirt, TRIOVIA.copper, '6 4'],
          [labels.sand4x4, TRIOVIA.quartz, '1 6'],
          [labels.asphalt, TRIOVIA.mineral, ''],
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
            className="inline-block h-3 w-7 border-2 border-dashed border-[color:var(--triovia-sage)] bg-[color-mix(in_srgb,var(--triovia-sage)_15%,transparent)]"
            aria-hidden="true"
          />
          {labels.parkBoundaryLegend}</li>{/* issue 497: legenda acompanha as camadas públicas ativas */}{activePublicSources.map((source) => (<li key={source.id} className="flex items-center gap-2"><span className="inline-block h-3 w-7 border-2 border-dashed border-[color:var(--triovia-sage)]" aria-hidden="true" />{source.label}</li>))}<li className="hidden">
        </li>
      </ul>
      <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--triovia-copper)]">
        {labels.situationSameAsList}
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
      <p className="mt-3 border-t-2 border-[color:var(--triovia-mineral)] pt-2 text-xs text-[color:var(--triovia-muted)]">
        {labels.estimateNote}
      </p>
    </div>
  );
}

/** Enquadra o mapa nos marcadores relevantes quando eles chegam/mudam. */
function FitBounds({
  markers,
  anchorSlug,
  focusClusterId,
  kiosk = false,
}: {
  markers: MapMarkerProjection[];
  anchorSlug?: string;
  focusClusterId?: string;
  /** Telão: o mapa é uma coluna estreita numa tela larga e ninguém arrasta. */
  kiosk?: boolean;
}) {
  const map = useMap();
  const fittedKeyRef = useRef<string | null>(null);

  // Container com altura relativa (TV: 100% de uma célula flex) só tem
  // tamanho final depois do layout: reenquadra quando ele muda.
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
      // issue 497: resize só recalcula o tamanho — nunca move a câmera.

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
    // No telão, outro conjunto de pontos (filtro trocado) pede novo enquadramento.
    const key = `${anchorSlug ?? ''}|${focusClusterId ?? ''}${
      kiosk ? `|${scoped.map((m) => m.placeId).sort().join(',')}` : ''
    }`;
      // issue 497: marcador que chega depois não reenquadra nem rouba a câmera.


    if (key === fittedKeyRef.current) return;
    fittedKeyRef.current = key;
    if (!kiosk && !anchorSlug && !focusClusterId) { const w = window.innerWidth; map.setView([-10.46, -46.95], w >= 900 ? 10 : w >= 600 ? 9 : 8, { animate: false }); return; } const territory = L.latLngBounds([-10.95, -47.7], [-10.0, -46.25]); const inTerritory = scoped.filter((m) => territory.contains([m.lat, m.lon])); const framed = focusClusterId || inTerritory.length < 2 ? scoped : inTerritory; const bounds = L.latLngBounds(framed.map((m) => [m.lat, m.lon] as [number, number]));
    // Âncora fora do cluster continua visível no enquadramento com folga fixa em pixels.
    // Sem animação fora do telão: sair da ficha no meio dela quebrava o Leaflet
    // (o fim da transição procura um mapa que já saiu da página).
    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13, ...(kiosk ? {} : { animate: false }) });
  }, [map, markers, anchorSlug, focusClusterId, kiosk]);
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
  anchorLabel,
  labels: labelsProp,
  lang = 'pt',
  clusterBelowZoom,
  layerControl = false,
  legend = false,
  devicePosition = null,
  hospitality = [],
}: TerritoryMapProps) {
  const labels = labelsProp ?? territoryMapLabels('pt');
  const effectiveAnchorLabel = anchorLabel ?? labels.youAreHere;
  const baseLabel = (id: BaseLayerId, fallback: string): string =>
    id === 'claro'
      ? labels.baseLight
      : id === 'escuro'
        ? labels.baseDark
        : id === 'satelite'
          ? labels.baseSatellite
          : id === 'relevo'
            ? labels.baseRelief
            : fallback;
  const baseLayers = useMemo(() => availableBaseLayers(publicMapLayerEnv()), []);
  const [baseId, setBaseId] = useState<BaseLayerId>(tiles === 'dark' ? 'escuro' : 'claro');
  const [overlays, setOverlays] = useState({
    estradas: true,
    divisa: true,
    atrativos: true,
    hospedagem: true,
  });
  const [publicSourcesOn, setPublicSourcesOn] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(PUBLIC_GEO_SOURCES.map((f) => [f.id, false])),
  );
  const [publicGeoData, setPublicGeoData] = useState<Record<string, GeoJsonData>>({});
  const [publicGeoLoading, setPublicGeoLoading] = useState<Record<string, boolean>>({});
  const [publicGeoError, setPublicGeoError] = useState<Record<string, boolean>>({});
  const publicFetchInFlight = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const togglePublicSource = (fonte: FonteMapa, checked: boolean) => {
    setPublicSourcesOn((prev) => ({ ...prev, [fonte.id]: checked }));
    if (!checked) {
      setPublicGeoError((prev) => ({ ...prev, [fonte.id]: false }));
      return;
    }
    const url = fonte.arquivoLocal;
    if (!url || publicGeoData[fonte.id] || publicFetchInFlight.current.has(fonte.id)) return;
    publicFetchInFlight.current.add(fonte.id);
    setPublicGeoLoading((prev) => ({ ...prev, [fonte.id]: true }));
    setPublicGeoError((prev) => ({ ...prev, [fonte.id]: false }));
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: unknown) => {
        const rec = d && typeof d === 'object' ? (d as Record<string, unknown>) : null;
        if (!rec || rec.type !== 'FeatureCollection' || !Array.isArray(rec.features)) {
          throw new Error('GeoJSON invalido');
        }
        if (mountedRef.current) {
          setPublicGeoData((prev) => ({ ...prev, [fonte.id]: rec as GeoJsonData }));
        }
      })
      .catch(() => {
        if (mountedRef.current) {
          setPublicGeoError((prev) => ({ ...prev, [fonte.id]: true }));
        }
      })
      .finally(() => {
        publicFetchInFlight.current.delete(fonte.id);
        if (mountedRef.current) {
          setPublicGeoLoading((prev) => ({ ...prev, [fonte.id]: false }));
        }
      });
  };

  const activePublicAttributions = PUBLIC_GEO_SOURCES.filter(
    (f) => publicSourcesOn[f.id] && Boolean(publicGeoData[f.id]),
  ).map((f) => publicSourceText(f, labels).attribution);
  const [panel, setPanel] = useState<'camadas' | 'legenda' | null>(null);
  const [layerLoading, setLayerLoading] = useState(false);
  const [layerError, setLayerError] = useState<BaseLayerId | null>(null);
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
      style={TRIOVIA_VARS}
      className={
        variant === 'kiosk'
          ? // Telão passa altura relativa (100%): o invólucro precisa ocupar a célula.
            'h-full w-full'
          : 'triovia-map border-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] shadow-[6px_6px_0_var(--triovia-mineral)]'
      }
    >
      {(layerControl || legend) && (
        <div className="flex items-stretch justify-between border-b-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-surface)]">
          <p className="flex items-center px-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--triovia-copper)]">
            {labels.title}
          </p>
          <div className="flex">
            {legend && (
              <button
                type="button"
                onClick={() => setPanel((p) => (p === 'legenda' ? null : 'legenda'))}
                aria-expanded={panel === 'legenda'}
                className="inline-flex min-h-[48px] items-center border-l-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] px-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[color:var(--triovia-mineral)] hover:bg-[color:var(--triovia-alabaster)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-5px] focus-visible:outline-[color:var(--triovia-quartz)] aria-expanded:bg-[color:var(--triovia-mineral)] aria-expanded:text-[color:var(--triovia-alabaster)]"
              >
                {labels.legend}
              </button>
            )}
            {layerControl && (
              <button
                type="button"
                onClick={() => setPanel((p) => (p === 'camadas' ? null : 'camadas'))}
                aria-expanded={panel === 'camadas'}
                className="inline-flex min-h-[48px] items-center border-l-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] px-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[color:var(--triovia-mineral)] hover:bg-[color:var(--triovia-alabaster)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-5px] focus-visible:outline-[color:var(--triovia-quartz)] aria-expanded:bg-[color:var(--triovia-mineral)] aria-expanded:text-[color:var(--triovia-alabaster)]"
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
                {labels.layers}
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
          zoomControl={false}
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
                    setLayerError(base.id);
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
          {PUBLIC_GEO_SOURCES.map((fonte) =>
            publicSourcesOn[fonte.id] && publicGeoData[fonte.id] ? (
              <GeoJSON
                key={`${fonte.id}-${lang}-${effectiveTiles === 'dark' ? 'dark' : 'light'}`}
                data={publicGeoData[fonte.id] as never}
                style={publicSourceStyle(fonte.id, effectiveTiles === 'dark')}
                attribution={publicSourceText(fonte, labels).attribution}
              />
            ) : null,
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
              const kind = h.type === 'pousada' ? labels.lodging : labels.restaurant;
              const size = variant === 'kiosk' ? 26 : 24;
              return (
                <Marker
                  key={`hosp-${lang}-${h.placeId}`}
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
                  <Tooltip direction="auto" offset={[0, -8]} className="territory-label">
                    <span className="text-xs font-semibold">
                      {h.name} · {kind}
                    </span>
                  </Tooltip>
                </Marker>
              );
            })}
          {overlays.atrativos && clustered && <ClusterMarkers groups={clustered.groups} labels={labels} />}
          {(overlays.atrativos ? (clustered ? clustered.singles : markers) : []).map((m) => {
            const isAnchor = m.slug === anchorSlug;
            const dimmed = m.situation === 'fechado';
            const tone = SITUATION_MARKER[m.situation] ?? SITUATION_MARKER.sem_registro;
            const iconUrl = placeIconUrl(m.placeId);
            const photoUrl = markerPhotos?.[m.placeId] ?? null;
            const subtitle = placeSubtitle(m.placeId, lang);
            const color = m.situation === 'sem_registro' ? TRIOVIA.muted : tone.fill;
            const label = (
              <Tooltip
                direction="auto"
                offset={[0, -8]}
                className="territory-label"
                permanent={variant === 'kiosk' ? isAnchor || zoom >= 12 || m.situation === 'lotado' : isAnchor}
              >
                <span className={variant === 'kiosk' ? 'text-xs font-semibold tracking-wide' : 'text-xs font-semibold'}>
                  {isAnchor ? effectiveAnchorLabel : ''}
                  {m.name} · {labels.situation[m.situation]}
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
                  key={`${lang}-${m.placeId}`}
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
                      el?.setAttribute('aria-label', interpolate(labels.seeCloser, { name: m.name }));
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
                key={`${lang}-${m.placeId}`}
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
                      el.setAttribute('aria-label', interpolate(labels.seeCloser, { name: m.name }));
                      el.setAttribute('role', 'button');
                    } else {
                      el.setAttribute('aria-label', `${m.name} · ${labels.situation[m.situation]}`);
                      el.setAttribute('role', 'img');
                    }
                  },
                }}
              >
                {label}
              </Marker>
            );
          })}
          {variant === 'kiosk' && <ZoomControl key={lang} zoomInTitle={labels.zoomIn} zoomOutTitle={labels.zoomOut} />}
          {variant !== 'kiosk' && <ZoomControl key={lang} position="bottomleft" zoomInTitle={labels.zoomIn} zoomOutTitle={labels.zoomOut} />}
          <FitBounds markers={markers} anchorSlug={anchorSlug} focusClusterId={focusClusterId} kiosk={variant === 'kiosk'} />
          <InteractionControl active={interactive} />
          <LibraryCredit title={labels.mapLibrary} />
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
          <div className="absolute right-2 top-2 z-[1001] flex max-h-[calc(100%-1rem)] flex-col items-end gap-2">
            {panel === 'legenda' && <MapLegendPanel labels={labels} activePublicSources={PUBLIC_GEO_SOURCES.filter((s) => publicSourcesOn[s.id]).map((s) => ({ id: s.id, label: publicSourceText(s, labels).label }))} />}
            {panel === 'camadas' && (
              <fieldset data-testid="map-panel" className="max-h-full min-h-0 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain text-[13px] leading-tight [&_label]:py-0.5 [&_li]:py-0 border-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] p-3 text-sm text-[color:var(--triovia-mineral)] shadow-[5px_5px_0_var(--triovia-mineral)]">
                <legend className="sr-only">{labels.layersAria}</legend>
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--triovia-copper)]">{labels.base}</p>
                {baseLayers.map((b) => (
                  <label key={b.id} className="flex min-h-[32px] items-center gap-2">
                    <input
                      type="radio"
                      name="base-layer"
                      checked={baseId === b.id}
                      onChange={() => {
                        setLayerError(null);
                        setBaseId(b.id);
                      }}
                    />
                    {baseLabel(b.id, b.label)}
                  </label>
                ))}
                <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--triovia-copper)]">
                  {labels.overlays}
                </p>
                {(
                  [
                    ['estradas', labels.roadsBySurface],
                    ['divisa', labels.parkBoundary],
                    ['atrativos', labels.attractions],
                    ...(hospitality.length > 0
                      ? ([['hospedagem', labels.hospitalityDining]] as const)
                      : []),
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex min-h-[32px] items-center gap-2">
                    <input
                      type="checkbox"
                      checked={overlays[k]}
                      onChange={(e) => setOverlays((o) => ({ ...o, [k]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
                {PUBLIC_GEO_SOURCES.map((fonte) => (
                  <div key={fonte.id}>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(publicSourcesOn[fonte.id])}
                        onChange={(e) => togglePublicSource(fonte, e.target.checked)}
                      />
                      <span>{publicSourceText(fonte, labels).label}</span>
                    </label>
                    {publicGeoLoading[fonte.id] && (
                      <p className="pl-6 text-xs text-[color:var(--triovia-copper)]">{labels.publicSourceLoading}</p>
                    )}
                    {publicSourcesOn[fonte.id] && publicGeoError[fonte.id] && (
                      <p className="pl-6 text-xs text-jalapao-warn" role="alert">
                        {interpolate(labels.publicSourceFailed, { label: publicSourceText(fonte, labels).label })}
                      </p>
                    )}
                  </div>
                ))}
              </fieldset>
            )}
          </div>
        )}
        {activePublicAttributions.length > 0 && (
          <div
            data-testid="public-geo-attribution"
            className="pointer-events-none absolute bottom-2 left-16 z-[1000] max-w-[calc(100%-5rem)] rounded border border-[color:var(--triovia-mineral)] bg-[color-mix(in_srgb,var(--triovia-paper)_92%,transparent)] px-2 py-1 text-[11px] font-medium text-[color:var(--triovia-mineral)]"
          >
            {interpolate(labels.publicSourceCredit, { sources: activePublicAttributions.join(' · ') })}
          </div>
        )}
        <div
          className="pointer-events-none absolute left-14 top-2 z-[1000] flex max-w-[60%] flex-col gap-2"
          role="status"
        >
          {!online && (
            <p className="rounded-lg border border-dashed border-jalapao-warn bg-jalapao-warnBg px-3 py-2 text-xs text-jalapao-warn">
              {labels.offlineNotice}
            </p>
          )}
          {layerControl && layerLoading && base.conditional && (
            <p className="rounded-lg border border-jalapao-border bg-white px-3 py-2 text-xs text-jalapao-textMuted">
              {interpolate(labels.loadingLayer, { label: baseLabel(base.id, base.label).toLowerCase() })}
            </p>
          )}
          {layerError && (
            <p className="rounded-lg border border-dashed border-jalapao-warn bg-jalapao-warnBg px-3 py-2 text-xs text-jalapao-warn">
              {interpolate(labels.layerUnavailable, {
                label: baseLabel(layerError, layerError),
              })}
            </p>
          )}
        </div>
        {tilesFailed && (
          <div className="absolute inset-x-0 bottom-0 z-[1000] border-t-2 border-[color:var(--triovia-mineral)] bg-[color-mix(in_srgb,var(--triovia-alabaster)_95%,transparent)] px-3 py-1.5 text-center text-xs text-[color:var(--triovia-mineral)]">
            {labels.tilesUnavailable}
          </div>
        )}
        {guardVisible && (
          <button
            type="button"
            onClick={() => setExploring(true)}
            className="absolute inset-0 z-[1000] flex cursor-pointer items-center justify-center bg-[color-mix(in_srgb,var(--triovia-mineral)_45%,transparent)] px-6"
          >
            <span className="border-2 border-[color:var(--triovia-mineral)] bg-[color:var(--triovia-paper)] px-5 py-3 text-center font-mono text-xs font-extrabold uppercase tracking-wider text-[color:var(--triovia-mineral)] shadow-[4px_4px_0_var(--triovia-copper)]">
              {labels.tapToExplore}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
