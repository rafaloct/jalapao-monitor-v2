/**
 * "Perto de mim" (ADR 0003): ordena os atrativos pela posição do aparelho.
 *
 * Funções puras, executadas SÓ no navegador. A posição nunca é enviada,
 * guardada nem posta na URL: quem chama recebe a lista ordenada e descarta
 * a coordenada ao sair da página. Distância é sempre em linha reta — não
 * há rota do turista, então nunca há tempo pela estrada aqui.
 */

export interface DevicePosition {
  lat: number;
  lon: number;
  /** Raio de incerteza informado pelo navegador, em metros. */
  accuracyM: number;
}

/** Acima disso a posição é "imprecisa" e a interface diz isso. */
export const IMPRECISE_ACCURACY_M = 1000;

export type PertoState =
  | { kind: 'idle' }
  | { kind: 'pedindo' }
  | { kind: 'ativa'; position: DevicePosition }
  | { kind: 'imprecisa'; position: DevicePosition }
  | { kind: 'negada' }
  | { kind: 'indisponivel' };

export function stateFromPosition(position: DevicePosition): PertoState {
  return position.accuracyM > IMPRECISE_ACCURACY_M
    ? { kind: 'imprecisa', position }
    : { kind: 'ativa', position };
}

/** Códigos do GeolocationPositionError: 1 = negada; 2/3 = indisponível/tempo. */
export function stateFromGeoError(code: number): PertoState {
  return code === 1 ? { kind: 'negada' } : { kind: 'indisponivel' };
}

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const q = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(q));
}

/**
 * Ordena por linha reta (1 casa decimal). Empate mantém a ordem de entrada;
 * itens sem coordenada válida ficam fora (a interface conta quantos).
 */
export function sortByDistance<T extends { lat: number; lon: number }>(
  items: readonly T[],
  from: { lat: number; lon: number },
): { item: T; km: number }[] {
  return items
    .filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lon))
    .map((item, idx) => ({ item, km: Math.round(haversineKm(from, item) * 10) / 10, idx }))
    .sort((a, b) => a.km - b.km || a.idx - b.idx)
    .map(({ item, km }) => ({ item, km }));
}
