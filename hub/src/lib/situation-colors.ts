import { TRIOVIA } from './triovia-palette';
import type { SituationLevel } from './public-attractions';

/**
 * Cor do marcador = mesma situação da lista, do detalhe e do telão
 * (computeSituation). "Sem registro" é claro com borda tracejada — nunca
 * verde, nunca cor de capacidade por falta de dado.
 */
export const SITUATION_MARKER: Record<SituationLevel, { fill: string; stroke: string; dash?: string }> = {
  livre: { fill: TRIOVIA.sage, stroke: TRIOVIA.mineral },
  movimentado: { fill: TRIOVIA.quartz, stroke: TRIOVIA.mineral },
  lotado: { fill: TRIOVIA.copper, stroke: TRIOVIA.mineral },
  sem_registro: { fill: TRIOVIA.surface, stroke: TRIOVIA.mineral, dash: '3 3' },
  fechado: { fill: TRIOVIA.tealDeep, stroke: TRIOVIA.mineral },
};

/**
 * Símbolo de cada situação (Figma "Marcador"): a situação nunca depende só
 * da cor. Caminhos SVG num viewBox 24×24, desenhados com traço.
 */
export const SITUATION_GLYPH: Record<SituationLevel, string> = {
  livre: 'M6 12.5l4 4 8-9',
  movimentado: 'M3 12h4l2.5-5 5 10 2.5-5h4',
  lotado: 'M6.5 12h11',
  sem_registro: 'M12 6.5v7M12 17.2v.3',
  fechado: 'M12 6v6l3.5 2.5',
};

/** Cor do símbolo sobre o fundo do marcador. */
export function situationGlyphColor(level: SituationLevel): string {
  // Quartzo e superfície são claros: símbolo em mineral para contraste AA.
  return level === 'sem_registro' || level === 'movimentado' ? TRIOVIA.mineral : '#FFFFFF';
}

/** SVG inline (string) do marcador com símbolo — para divIcon do Leaflet. */
export function situationMarkerSvg(level: SituationLevel, size: number, ring: string | null, onDark = false): string {
  const t = SITUATION_MARKER[level];
  const g = SITUATION_GLYPH[level];
  const c = situationGlyphColor(level);
  const pad = ring ? 3 : 0;
  const r = size / 2 - pad - 1;
  const ringEl = ring
    ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1.5}" fill="${TRIOVIA.quartz}" stroke="${ring}" stroke-width="2"/>`
    : '';
  const edge = onDark ? TRIOVIA.alabaster : t.stroke;
  const stroke = t.dash
    ? `stroke="${edge}" stroke-width="2" stroke-dasharray="${t.dash}"`
    : `stroke="${edge}" stroke-width="2"`;
  const s = (r * 2 * 0.62) / 24;
  const o = size / 2 - 12 * s;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">` +
    ringEl +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="${t.fill}" ${stroke}/>` +
    (level === 'fechado' ? `<circle cx="${size / 2}" cy="${size / 2}" r="${7.5 * s}" fill="none" stroke="${c}" stroke-width="${2.2 * s}"/>` : '') +
    `<path d="${g}" transform="translate(${o} ${o}) scale(${s})" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</svg>`
  );
}
