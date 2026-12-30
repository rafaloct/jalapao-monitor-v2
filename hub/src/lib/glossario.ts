/**
 * Glossário único da interface (#215, achados A03/A08 da revisão de UX):
 * pessoas, grupo, na água, na fila, tempo esgotado. Termos internos de
 * schema/código (`pax_qty`, `dailyTurnover`) não aparecem para quem lê a
 * tela — "pax" vira "pessoas" e "giro" vira "visitas hoje ÷ capacidade".
 */

/** Rótulo do indicador antes chamado de "giro"/"pressão diária (giro)". */
export const VISITAS_HOJE_CAPACIDADE_LABEL = 'Visitas hoje ÷ capacidade';

/** "1 pessoa" / "N pessoas" (nunca "pax"). */
export function pessoasLabel(n: number): string {
  return n === 1 ? '1 pessoa' : `${n} pessoas`;
}

/** Unidade por hora do mapa de calor: "pessoas/h" (nunca "pax/h"). */
export function pessoasPorHoraLabel(n: number): string {
  return `${n} pessoas/h`;
}

/**
 * Leitura por extenso do indicador visitas hoje ÷ capacidade, como pede
 * o achado A08: "o local já recebeu 2 vezes a sua capacidade hoje".
 * `vezes` é a razão (ex.: 2 = o dobro da capacidade); null/sem dado
 * devolve null para a tela mostrar o vazio honesto dela.
 */
export function visitasHojeCapacidadeTexto(vezes: number | null | undefined): string | null {
  if (vezes === null || vezes === undefined || !Number.isFinite(vezes) || vezes < 0) {
    return null;
  }
  if (vezes === 0) return 'ainda sem visitas registradas hoje';
  const fmt = vezes.toFixed(1).replace('.', ',').replace(/,0$/, '');
  return vezes === 1
    ? 'o local já recebeu 1 vez a sua capacidade hoje'
    : `o local já recebeu ${fmt} vezes a sua capacidade hoje`;
}
