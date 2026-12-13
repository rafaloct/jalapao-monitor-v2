/** Resolução de projeto do telão: todo o layout é desenhado para ela. */
export const TV_STAGE_W = 1920;
export const TV_STAGE_H = 1080;

/** Escala que faz o palco 1920×1080 caber inteiro na janela, sem cortar. */
export function tvStageScale(viewportW: number, viewportH: number): number {
  if (!(viewportW > 0) || !(viewportH > 0)) return 1;
  return Math.min(viewportW / TV_STAGE_W, viewportH / TV_STAGE_H);
}
