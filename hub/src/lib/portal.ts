/**
 * Portal por perfil (docs/product/ATORES-E-JORNADAS.md).
 *
 * Cada ator entra por uma porta feita para ele: turista e guia veem a
 * situação pública, quem trabalha num posto baixa o app, a coordenação vai
 * ao painel. Funções puras, testadas em tests/portal.test.ts.
 */
import type { AttractionCard, AttractionSituation, SituationLevel } from './public-attractions';

export type PortalProfileId = 'turista' | 'guia' | 'posto' | 'gestao' | 'telao';

export interface PortalLink {
  href: string;
}

/** Portas de cada perfil; os textos ficam em `SITE_I18N[lang].portal.profiles`. */
export interface PortalProfile {
  id: PortalProfileId;
  /** Porta principal do perfil. */
  primary: PortalLink;
  /** Atalhos do mesmo perfil, na ordem dos rótulos do dicionário. */
  secondary: PortalLink[];
}

export const PORTAL_PROFILES: readonly PortalProfile[] = [
  {
    id: 'turista',
    primary: { href: '/atrativos' },
    secondary: [{ href: '/fila' }, { href: '/atrativos?aba=hospedagem#lista' }],
  },
  {
    id: 'guia',
    primary: { href: '/guia' },
    secondary: [{ href: '/fila' }, { href: '/atrativos#mapa' }],
  },
  { id: 'posto', primary: { href: '/baixar' }, secondary: [] },
  { id: 'gestao', primary: { href: '/painel' }, secondary: [{ href: '/pagamentos' }] },
  { id: 'telao', primary: { href: '/tv' }, secondary: [] },
];

export const PROFILE_STORAGE_KEY = 'jm.perfil';

export function parseStoredProfile(value: unknown): PortalProfile | null {
  if (typeof value !== 'string') return null;
  return PORTAL_PROFILES.find((p) => p.id === value) ?? null;
}

/**
 * Link do APK vindo da configuração do ambiente. Só aceita https e um
 * caminho de verdade; qualquer outra coisa vira "peça à coordenação" em vez
 * de um link quebrado ou inseguro.
 */
export function apkDownloadUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.pathname === '' || url.pathname === '/') return null;
  return url.toString();
}

const GUIDE_LEVEL_ORDER: Record<SituationLevel, number> = {
  lotado: 0,
  movimentado: 1,
  livre: 2,
  sem_registro: 3,
  fechado: 4,
};

/** O que a visão do guia leva ao navegador por atrativo: sem foto nem texto longo (4G fraco). */
export type GuideCard = Pick<AttractionCard, 'id' | 'name' | 'title' | 'type' | 'municipio' | 'situation'>;

export function toGuideCard(c: AttractionCard): GuideCard {
  return { id: c.id, name: c.name, title: c.title, type: c.type, municipio: c.municipio, situation: c.situation };
}

/** Sem registro recente e fechado não são medida: nunca contam como "sem fila". */
export function isMeasured(c: Pick<AttractionCard, 'situation'>): boolean {
  return GUIDE_LEVEL_ORDER[c.situation.level] <= 2;
}

/** Cartões com a situação da última atualização; quem não veio nela mantém a que tinha. */
export function withLiveSituations(
  cards: readonly GuideCard[],
  live: Readonly<Record<string, AttractionSituation>> | undefined,
): GuideCard[] {
  return cards.map((c) => (live?.[c.id] ? { ...c, situation: live[c.id] } : c));
}

/** Grupos por município em ordem alfabética; sem município por último. */
export function groupByMunicipio<T extends Pick<AttractionCard, 'municipio'>>(
  cards: readonly T[],
): { municipio: string | null; cards: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const c of cards) groups.set(c.municipio, [...(groups.get(c.municipio) ?? []), c]);
  return Array.from(groups, ([municipio, list]) => ({ municipio, cards: list })).sort((a, b) => {
    if (a.municipio === null || b.municipio === null) return a.municipio === b.municipio ? 0 : a.municipio === null ? 1 : -1;
    return a.municipio.localeCompare(b.municipio, 'pt-BR');
  });
}

/**
 * Quem sai da visão do guia leva `?de=guia` para a tela de destino oferecer
 * a volta; sem isso ficha e fila devolvem o guia à lista do turista.
 */
export const GUIDE_ORIGIN = 'guia';

/** Ficha do atrativo aberta pelo guia; é também o endereço da cópia para a estrada. */
export function guideCardHref(id: string): string {
  return `/atrativos/${encodeURIComponent(id)}?de=${GUIDE_ORIGIN}`;
}

export function cameFromGuide(de: string | string[] | undefined): boolean {
  return (Array.isArray(de) ? de[0] : de) === GUIDE_ORIGIN;
}

/**
 * Ordem da visão do guia: primeiro onde a fila é maior (é o que muda o
 * roteiro), depois pela situação, e por fim pelo nome. Locais sem registro e
 * fechados ficam no fim para não parecerem opção boa.
 */
export function guideOrder<T extends Pick<AttractionCard, 'title' | 'situation'>>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => {
    const la = GUIDE_LEVEL_ORDER[a.situation.level];
    const lb = GUIDE_LEVEL_ORDER[b.situation.level];
    const aMeasured = isMeasured(a);
    const bMeasured = isMeasured(b);
    if (aMeasured !== bMeasured) return aMeasured ? -1 : 1;
    if (aMeasured && b.situation.queuePax !== a.situation.queuePax) {
      return b.situation.queuePax - a.situation.queuePax;
    }
    if (la !== lb) return la - lb;
    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

export interface GuideSummary {
  total: number;
  withQueue: number;
  queuePax: number;
  full: number;
  unmeasured: number;
}

export function guideSummary(cards: readonly Pick<AttractionCard, 'situation'>[]): GuideSummary {
  let withQueue = 0;
  let queuePax = 0;
  let full = 0;
  let unmeasured = 0;
  for (const c of cards) {
    if (c.situation.queueGroups > 0) withQueue++;
    queuePax += c.situation.queuePax;
    if (c.situation.level === 'lotado') full++;
    if (!isMeasured(c)) unmeasured++;
  }
  return { total: cards.length, withQueue, queuePax, full, unmeasured };
}

/** Host do app do turista (TWA). `TWA_PUBLIC_HOST` vazio desliga. */
export const DEFAULT_TWA_HOST = 'guia.triovia.org';

export function isTouristAppHost(host: string | null | undefined, configured: string | undefined = undefined): boolean {
  const twa = (configured ?? DEFAULT_TWA_HOST).trim().toLowerCase();
  if (!twa || !host) return false;
  return host.trim().toLowerCase().replace(/:\d+$/, '') === twa;
}
