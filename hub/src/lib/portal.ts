/**
 * Portal por perfil (docs/product/ATORES-E-JORNADAS.md).
 *
 * Cada ator entra por uma porta feita para ele: turista e guia veem a
 * situação pública, quem trabalha num posto baixa o app, a coordenação vai
 * ao painel. Funções puras, testadas em tests/portal.test.ts.
 */
import type { AttractionCard, SituationLevel } from './public-attractions';

export type PortalProfileId = 'turista' | 'guia' | 'posto' | 'gestao' | 'telao';

export interface PortalLink {
  label: string;
  href: string;
}

export interface PortalProfile {
  id: PortalProfileId;
  title: string;
  lead: string;
  /** Porta principal do perfil. */
  primary: PortalLink;
  /** Atalhos do mesmo perfil. */
  secondary: PortalLink[];
}

export const PORTAL_PROFILES: readonly PortalProfile[] = [
  {
    id: 'turista',
    title: 'Sou turista',
    lead: 'Veja onde há espaço agora, o que tem perto de você e onde comer ou dormir.',
    primary: { label: 'Ver atrativos agora', href: '/atrativos' },
    secondary: [
      { label: 'Já tenho senha da fila', href: '/fila' },
      { label: 'Pousadas e restaurantes', href: '/atrativos?aba=hospedagem#lista' },
    ],
  },
  {
    id: 'guia',
    title: 'Sou guia ou agência',
    lead: 'Todos os atrativos numa lista curta, filas do momento e ofertas do dia para montar o roteiro.',
    primary: { label: 'Abrir visão do guia', href: '/guia' },
    secondary: [
      { label: 'Consultar senha de um grupo', href: '/fila' },
      { label: 'Mapa dos atrativos', href: '/atrativos#mapa' },
    ],
  },
  {
    id: 'posto',
    title: 'Trabalho num atrativo, pousada ou restaurante',
    lead: 'Baixe o app do posto para registrar grupos, fila, reservas e cobranças, mesmo sem sinal.',
    primary: { label: 'Baixar o app', href: '/baixar' },
    secondary: [],
  },
  {
    id: 'gestao',
    title: 'Gestão e coordenação',
    lead: 'Painel do território: ocupação, alertas, registros e governança. Pagamentos exigem login.',
    primary: { label: 'Abrir painel', href: '/painel' },
    secondary: [{ label: 'Pagamentos (login)', href: '/pagamentos' }],
  },
  {
    id: 'telao',
    title: 'Telão da recepção',
    lead: 'Tela cheia com a situação ao vivo, para TV em recepção ou ponto de apoio.',
    primary: { label: 'Abrir telão', href: '/tv' },
    secondary: [],
  },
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

/**
 * Ordem da visão do guia: primeiro onde a fila é maior (é o que muda o
 * roteiro), depois pela situação, e por fim pelo nome. Locais sem registro e
 * fechados ficam no fim para não parecerem opção boa.
 */
export function guideOrder(cards: readonly AttractionCard[]): AttractionCard[] {
  return [...cards].sort((a, b) => {
    const la = GUIDE_LEVEL_ORDER[a.situation.level];
    const lb = GUIDE_LEVEL_ORDER[b.situation.level];
    const aMeasured = la <= 2;
    const bMeasured = lb <= 2;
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

export function guideSummary(cards: readonly AttractionCard[]): GuideSummary {
  let withQueue = 0;
  let queuePax = 0;
  let full = 0;
  let unmeasured = 0;
  for (const c of cards) {
    if (c.situation.queueGroups > 0) withQueue++;
    queuePax += c.situation.queuePax;
    if (c.situation.level === 'lotado') full++;
    if (c.situation.level === 'sem_registro' || c.situation.level === 'fechado') unmeasured++;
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
