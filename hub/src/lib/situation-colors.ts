import type { SituationLevel } from './public-attractions';

/**
 * Cor do marcador = mesma situação da lista, do detalhe e do telão
 * (computeSituation). "Sem registro" é claro com borda tracejada — nunca
 * verde, nunca cor de capacidade por falta de dado.
 */
export const SITUATION_MARKER: Record<SituationLevel, { fill: string; stroke: string; dash?: string }> = {
  livre: { fill: '#2E7D32', stroke: '#FFFFFF' },
  movimentado: { fill: '#B86E00', stroke: '#FFFFFF' },
  lotado: { fill: '#C62828', stroke: '#FFFFFF' },
  sem_registro: { fill: '#EDE6E1', stroke: '#5D4037', dash: '3 3' },
  fechado: { fill: '#2F4058', stroke: '#FFFFFF' },
};
