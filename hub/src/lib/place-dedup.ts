/**
 * Deduplicação de cadastro duplicado na camada pública (sem tocar no
 * PocketBase): dois registros ativos com mesmo nome normalizado e mesmo
 * tipo — caso conhecido: "Fervedouro Beija Flor" / "Fervedouro Beija-Flor"
 * (Mateiros) — aparecem uma vez só na lista/mapa. A consolidação do
 * cadastro continua sendo decisão humana no PocketBase; aqui só não
 * mostramos o mesmo lugar duas vezes. Mantém o primeiro (lista vem
 * ordenada por nome do PocketBase).
 */

export function normalizePlaceName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function dedupePlacesByName<T extends { name: string; type: string }>(
  places: readonly T[],
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const place of places) {
    const key = `${place.type}:${normalizePlaceName(place.name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(place);
  }
  return out;
}
