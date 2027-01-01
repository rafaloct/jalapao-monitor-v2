/**
 * Marcas e crédito do projeto, num lugar só: o telão e os rodapés usam esta
 * mesma lista. Antes só o telão (`TvCredits`) referenciava as quatro logos e
 * as outras páginas citavam as marcas em texto.
 *
 * `width`/`height` são as dimensões reais do arquivo: reservam o espaço da
 * imagem antes do download (sem salto de layout).
 */

export interface BrandLogo {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export const BRAND_LOGOS = {
  neruds: { src: '/brand/neruds-horizontal.png', alt: 'NERUDS', width: 278, height: 120 },
  uft: { src: '/brand/uft.png', alt: 'Universidade Federal do Tocantins', width: 175, height: 120 },
  fapt: { src: '/brand/fapt.png', alt: 'FAPT', width: 149, height: 50 },
  triovia: { src: '/brand/triovia-horizontal.svg', alt: 'TrioVia', width: 720, height: 220 },
} as const satisfies Record<string, BrandLogo>;

/** Crédito de autoria definido pelo mantenedor (01/01/2027). */
export const PROJECT_CREDIT = {
  pt: 'Idealizado, pesquisado e mantido por Rafael, Cleiton, Juliana — TrioVia',
  en: 'Conceived, researched and maintained by Rafael, Cleiton, Juliana — TrioVia',
  es: 'Ideado, investigado y mantenido por Rafael, Cleiton, Juliana — TrioVia',
} as const;
