/**
 * Registros sintéticos/de teste: uma regra só para todas as telas.
 *
 * Onde há cadastro real, o sintético fica fora das telas públicas e das
 * contas do território (nada é apagado do banco). Numa base só de teste
 * (staging, cadeia local) ele aparece, mas com `demo: true`: quem mostra
 * precisa dizer na tela que os dados são sintéticos.
 */

const SYNTHETIC_NAME_RE =
  /sintetic|\b(?:teste|test|smoke|e2e|dummy|fixture|mock|qa|staging|sandbox)\b|\bmuse\s*20\d{6}\b/i;

export function isSyntheticPlace(candidate: { id?: string | null; name?: string | null }): boolean {
  const rawName = (candidate.name ?? '').trim();
  if (!rawName) return false;
  const normalized = rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return SYNTHETIC_NAME_RE.test(normalized);
}

export interface IsolatedPlaces<T> {
  places: T[];
  /** Base só de teste: `places` é toda sintética e a tela precisa avisar. */
  demo: boolean;
}

export function isolateSynthetic<T extends { name: string }>(all: readonly T[]): IsolatedPlaces<T> {
  const real = all.filter((p) => !isSyntheticPlace(p));
  if (real.length === 0 && all.length > 0) return { places: [...all], demo: true };
  return { places: real, demo: false };
}
