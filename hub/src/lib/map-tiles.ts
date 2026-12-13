export type TerritoryTileKind = 'osm' | 'dark' | 'voyager' | 'positron';

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DARK_TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const POSITRON_TILE_URL = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
const VOYAGER_TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

function withCartoKey(url: string, cartoKey?: string): string {
  const key = cartoKey?.trim();
  return key ? `${url}?key=${encodeURIComponent(key)}` : url;
}

export function buildTerritoryTileUrl(tiles: TerritoryTileKind, cartoKey?: string): string {
  if (tiles === 'dark') return withCartoKey(DARK_TILE_URL, cartoKey);
  if (tiles === 'voyager') return withCartoKey(VOYAGER_TILE_URL, cartoKey);
  if (tiles === 'positron') return withCartoKey(POSITRON_TILE_URL, cartoKey);
  return OSM_TILE_URL;
}

// ── Adaptador de camadas (MAP-02) ──────────────────────────────────────────
//
// Base = escolha única; sobreposições (estradas, divisa, atrativos) são
// vetores locais e nunca dependem de tile externo. Satélite e relevo só
// existem com fonte configurada (URL + atribuição/licença por variável de
// ambiente): sem fornecedor assumido, a opção simplesmente não aparece.

export type BaseLayerId = 'claro' | 'escuro' | 'satelite' | 'relevo';

export interface BaseLayerOption {
  id: BaseLayerId;
  label: string;
  url: string;
  attribution: string;
  /** Camada condicional (fornecedor externo): falha volta ao mapa claro. */
  conditional: boolean;
}

export interface MapLayerEnv {
  cartoKey?: string;
  satelliteUrl?: string;
  satelliteAttribution?: string;
  reliefUrl?: string;
  reliefAttribution?: string;
}

const OSM_CARTO_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

/** Só aceita https com {z}/{x}/{y} — evita camada quebrada por env malformado. */
function validTemplate(url?: string): url is string {
  const u = url?.trim();
  return Boolean(u && u.startsWith('https://') && u.includes('{z}') && u.includes('{x}') && u.includes('{y}'));
}

export function availableBaseLayers(env: MapLayerEnv): BaseLayerOption[] {
  const out: BaseLayerOption[] = [
    {
      id: 'claro',
      label: 'Mapa claro',
      // Base neutra (Positron): a cor fica com as camadas TrioVia por cima.
      // Sem chave CARTO o tile vem com marca d'água "API KEY REQUIRED": usa OSM.
      url: env.cartoKey?.trim() ? buildTerritoryTileUrl('positron', env.cartoKey) : buildTerritoryTileUrl('osm'),
      attribution: env.cartoKey?.trim()
        ? OSM_CARTO_ATTRIBUTION
        : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      conditional: false,
    },
    {
      id: 'escuro',
      label: 'Mapa escuro',
      url: buildTerritoryTileUrl('dark', env.cartoKey),
      attribution: OSM_CARTO_ATTRIBUTION,
      conditional: false,
    },
  ];
  // Sem atribuição declarada não há licença conhecida: não publica a camada.
  if (validTemplate(env.satelliteUrl) && env.satelliteAttribution?.trim()) {
    out.push({
      id: 'satelite',
      label: 'Imagem de satélite',
      url: env.satelliteUrl.trim(),
      attribution: env.satelliteAttribution.trim(),
      conditional: true,
    });
  }
  if (validTemplate(env.reliefUrl) && env.reliefAttribution?.trim()) {
    out.push({
      id: 'relevo',
      label: 'Relevo',
      url: env.reliefUrl.trim(),
      attribution: env.reliefAttribution.trim(),
      conditional: true,
    });
  }
  return out;
}

/** Variáveis públicas lidas no navegador (Next inlines NEXT_PUBLIC_* no build). */
export function publicMapLayerEnv(): MapLayerEnv {
  return {
    cartoKey: process.env.NEXT_PUBLIC_CARTO_BASEMAPS_KEY,
    satelliteUrl: process.env.NEXT_PUBLIC_MAP_SATELLITE_URL,
    satelliteAttribution: process.env.NEXT_PUBLIC_MAP_SATELLITE_ATTRIBUTION,
    reliefUrl: process.env.NEXT_PUBLIC_MAP_RELIEF_URL,
    reliefAttribution: process.env.NEXT_PUBLIC_MAP_RELIEF_ATTRIBUTION,
  };
}

/**
 * Agrupa marcadores pelo corredor (clusterId) para o zoom baixo: grupos de 2+
 * viram um ponto com contagem — nunca cor agregada. Sem corredor fica solto.
 */
export function groupMarkersByCluster<T extends { clusterId: string | null; lat: number; lon: number }>(
  markers: readonly T[],
): { singles: T[]; groups: { clusterId: string; members: T[]; lat: number; lon: number }[] } {
  const by = new Map<string, T[]>();
  const singles: T[] = [];
  for (const m of markers) {
    if (!m.clusterId) {
      singles.push(m);
      continue;
    }
    const arr = by.get(m.clusterId) ?? [];
    arr.push(m);
    by.set(m.clusterId, arr);
  }
  const groups: { clusterId: string; members: T[]; lat: number; lon: number }[] = [];
  by.forEach((members, clusterId) => {
    if (members.length < 2) {
      singles.push(...members);
      return;
    }
    const lat = members.reduce((s, m) => s + m.lat, 0) / members.length;
    const lon = members.reduce((s, m) => s + m.lon, 0) / members.length;
    groups.push({ clusterId, members, lat, lon });
  });
  return { singles, groups };
}
