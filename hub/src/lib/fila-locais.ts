/**
 * Locais do select de `/fila` (funil hub, item 4).
 *
 * O select lista os fervedouros ATIVOS cadastrados (`places.status=active`
 * e `type=fervedouro`), não só os que já têm visita hoje: o turista com
 * ticket na mão precisa achar o atrativo mesmo antes do primeiro sync do
 * monitor. O status do monitor entra como `hasQueueToday` — derivado das
 * visitas de hoje (BRT, via `tz.ts` na rota) — para a UI sinalizar
 * "sem fila registrada hoje" sem esconder o local.
 *
 * Mesma seleção da lista pública: governança comunitária (CLPI) e sintéticos
 * isolados. Assim o select tem os mesmos fervedouros de `/atrativos`.
 */
import { passesCommunityGovernance } from './nearby-places';
import { isSyntheticPlace, isolateSynthetic } from './synthetic';
import type { Place } from './types';

export interface FilaLocal {
  name: string;
  /** Monitor já registrou visita hoje (BRT) neste atrativo. */
  hasQueueToday: boolean;
}

function normalize(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Fervedouros ativos que podem aparecer no select público. */
export function selectFilaPlaces(places: readonly Place[]): { names: string[]; demo: boolean } {
  const { places: shown, demo } = isolateSynthetic(
    places.filter((p) => p.type === 'fervedouro' && passesCommunityGovernance(p)),
  );
  return { names: shown.map((p) => p.name).filter(Boolean), demo };
}

/**
 * Monta a lista do select: ativos primeiro (ordenados), deduplicados por
 * nome normalizado (cadastro duplicado não vira duas opções). Nomes com
 * visita hoje que não estão entre os ativos (legado/sem cadastro) entram
 * ao final com `hasQueueToday=true` — ticket emitido não some do select.
 * Dado de teste não entra, salvo em base só de teste (`demo`).
 */
export function buildFilaLocais(
  activeFervedouroNames: readonly string[],
  todayVisitNames: readonly string[],
  demo = false,
): FilaLocal[] {
  const hidden = (name: string) => !demo && isSyntheticPlace({ name });
  const todayKeys = new Set(todayVisitNames.map(normalize).filter(Boolean));
  const seen = new Set<string>();
  const locais: FilaLocal[] = [];

  for (const name of [...activeFervedouroNames].sort((a, b) => a.localeCompare(b, 'pt-BR'))) {
    const key = normalize(name);
    if (!key || seen.has(key) || hidden(name)) continue;
    seen.add(key);
    locais.push({ name, hasQueueToday: todayKeys.has(key) });
  }
  for (const name of [...todayVisitNames].sort((a, b) => a.localeCompare(b, 'pt-BR'))) {
    const key = normalize(name);
    if (!key || seen.has(key) || hidden(name)) continue;
    seen.add(key);
    locais.push({ name, hasQueueToday: true });
  }
  return locais;
}
