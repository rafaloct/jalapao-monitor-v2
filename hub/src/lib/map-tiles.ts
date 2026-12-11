export type TerritoryTileKind = 'osm' | 'dark' | 'voyager';

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DARK_TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const VOYAGER_TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

function withCartoKey(url: string, cartoKey?: string): string {
  const key = cartoKey?.trim();
  return key ? `${url}?key=${encodeURIComponent(key)}` : url;
}

export function buildTerritoryTileUrl(tiles: TerritoryTileKind, cartoKey?: string): string {
  if (tiles === 'dark') return withCartoKey(DARK_TILE_URL, cartoKey);
  if (tiles === 'voyager') return withCartoKey(VOYAGER_TILE_URL, cartoKey);
  return OSM_TILE_URL;
}
