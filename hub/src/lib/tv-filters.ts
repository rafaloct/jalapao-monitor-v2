/**
 * Filtros e preferências do telão, guardados na URL.
 *
 * A configuração de cada TV vira um link (ex.: /tv?tipo=fervedouro&regiao=sao_felix),
 * que o operador salva como página inicial do navegador da TV. Valores padrão
 * não vão para a URL, então /tv puro continua sendo a visão do território.
 *
 * Puro: sem React, sem IO — testável em tests/tv-filters.test.ts.
 */
import placeMunicipios from '../data/place-municipio.json';

export type TvLevel = 'ok' | 'warn' | 'critical';
export type TvSort = 'situacao' | 'nome' | 'pessoas';
export type TvLayout = 'quadro-mapa' | 'quadro';
export type TvScene = 'quadro' | 'pressao' | 'numeros' | 'origem' | 'fluxo';

/** Cenas do telão, na ordem em que alternam. */
export const TV_SCENES: readonly { id: TvScene; label: string }[] = [
  { id: 'quadro', label: 'Quadro de atrativos' },
  { id: 'pressao', label: 'Pressão e capacidade' },
  { id: 'numeros', label: 'Território em números' },
  { id: 'origem', label: 'Origem dos visitantes' },
  { id: 'fluxo', label: 'Fluxo do dia' },
];
const SCENE_IDS = TV_SCENES.map((c) => c.id);

export interface TvFilters {
  /** Tipos de local. Vazio = atrativos de visita + qualquer local com movimento. */
  tipos: string[];
  /** Municípios (slug, ver placeRegion) e/ou OUTRAS_REGIOES. Vazio = todos. */
  regioes: string[];
  /** Situação de lotação. Vazio = todas. */
  situacoes: TvLevel[];
  /** Só locais com gente dentro ou na fila agora. */
  soMovimento: boolean;
  ordem: TvSort;
  layout: TvLayout;
  /** Segundos por página do quadro. */
  ritmo: number;
  /** Cenas que alternam, na ordem de TV_SCENES. Nunca vazio. */
  cenas: TvScene[];
}

export const OUTRAS_REGIOES = 'outras';
export const TV_RITMOS = [8, 12, 20] as const;

export const DEFAULT_TV_FILTERS: TvFilters = {
  tipos: [],
  regioes: [],
  situacoes: [],
  soMovimento: false,
  ordem: 'situacao',
  layout: 'quadro-mapa',
  ritmo: 12,
  cenas: [...SCENE_IDS],
};

/** Tipos que o turista visita: entram no quadro mesmo sem movimento. */
export const TV_VISIT_TYPES: ReadonlySet<string> = new Set([
  'fervedouro',
  'cachoeira',
  'praia_fluvial',
  'atrativo_cultural',
  'fazenda',
  'chacaras',
]);

const LEVELS: readonly TvLevel[] = ['ok', 'warn', 'critical'];
const SORTS: readonly TvSort[] = ['situacao', 'nome', 'pessoas'];
const LAYOUTS: readonly TvLayout[] = ['quadro-mapa', 'quadro'];

interface ParamSource {
  get(key: string): string | null;
}

function list(v: string | null): string[] {
  if (!v) return [];
  return Array.from(new Set(v.split(',').map((s) => s.trim()).filter(Boolean)));
}

export function parseTvFilters(params: ParamSource): TvFilters {
  const ordem = params.get('ordem');
  const layout = params.get('layout');
  const ritmo = Number(params.get('ritmo'));
  return {
    tipos: list(params.get('tipo')),
    regioes: list(params.get('regiao')),
    situacoes: list(params.get('situacao')).filter((s): s is TvLevel =>
      (LEVELS as readonly string[]).includes(s),
    ),
    soMovimento: params.get('movimento') === '1',
    ordem: (SORTS as readonly string[]).includes(ordem ?? '') ? (ordem as TvSort) : DEFAULT_TV_FILTERS.ordem,
    layout: (LAYOUTS as readonly string[]).includes(layout ?? '')
      ? (layout as TvLayout)
      : DEFAULT_TV_FILTERS.layout,
    ritmo: (TV_RITMOS as readonly number[]).includes(ritmo) ? ritmo : DEFAULT_TV_FILTERS.ritmo,
    cenas: parseScenes(params.get('cenas')),
  };
}

function parseScenes(v: string | null): TvScene[] {
  const wanted = new Set(list(v));
  const picked = SCENE_IDS.filter((id) => wanted.has(id));
  return picked.length ? picked : [...SCENE_IDS];
}

/**
 * Escreve os filtros sobre `base` (preserva outros parâmetros, como `place`).
 * Valores padrão são removidos para o link ficar curto.
 */
export function writeTvFilters(f: TvFilters, base?: ParamSource & { toString(): string }): URLSearchParams {
  const out = new URLSearchParams(base ? base.toString() : '');
  const set = (k: string, v: string | null) => (v ? out.set(k, v) : out.delete(k));
  set('tipo', f.tipos.length ? f.tipos.join(',') : null);
  set('regiao', f.regioes.length ? f.regioes.join(',') : null);
  set('situacao', f.situacoes.length ? f.situacoes.join(',') : null);
  set('movimento', f.soMovimento ? '1' : null);
  set('ordem', f.ordem !== DEFAULT_TV_FILTERS.ordem ? f.ordem : null);
  set('layout', f.layout !== DEFAULT_TV_FILTERS.layout ? f.layout : null);
  set('ritmo', f.ritmo !== DEFAULT_TV_FILTERS.ritmo ? String(f.ritmo) : null);
  const cenas = SCENE_IDS.filter((id) => f.cenas.includes(id));
  set('cenas', cenas.length && cenas.length < SCENE_IDS.length ? cenas.join(',') : null);
  return out;
}

/** Quantos filtros de conteúdo estão ativos (para o selo do botão). */
export function activeFilterCount(f: TvFilters): number {
  return f.tipos.length + f.regioes.length + f.situacoes.length + (f.soMovimento ? 1 : 0);
}

interface MunicipioEntry {
  municipio: string | null;
}

const MUNICIPIOS = placeMunicipios as Record<string, MunicipioEntry>;

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** slug → nome oficial do município (IBGE), a partir de data/place-municipio.json. */
const MUNICIPIO_NAMES = new Map<string, string>();
for (const e of Object.values(MUNICIPIOS)) {
  if (e.municipio) MUNICIPIO_NAMES.set(slugify(e.municipio), e.municipio);
}

/**
 * Região do local no telão = município IBGE (ops/geo/build_place_municipios.py:
 * malha IBGE sobre a coordenada, corrigida por OpenStreetMap e Cadastur).
 * Local fora da tabela (cadastrado depois da geração) → OUTRAS_REGIOES.
 */
export function placeRegion(placeId: string): string {
  const m = MUNICIPIOS[placeId]?.municipio;
  return m ? slugify(m) : OUTRAS_REGIOES;
}

/** Rótulo curto do município, para coluna do quadro e chips. */
export function regionShortLabel(regionId: string): string {
  if (regionId === OUTRAS_REGIOES) return 'Outros';
  const full = MUNICIPIO_NAMES.get(regionId) ?? regionId;
  return full.replace(/ do Tocantins$/, '');
}

/** Municípios conhecidos, em ordem alfabética, + OUTRAS_REGIOES no fim. */
export const TV_REGION_IDS: readonly string[] = [
  ...Array.from(MUNICIPIO_NAMES.keys()).sort((a, b) =>
    (MUNICIPIO_NAMES.get(a) ?? a).localeCompare(MUNICIPIO_NAMES.get(b) ?? b, 'pt-BR'),
  ),
  OUTRAS_REGIOES,
];

/** O mínimo que o filtro precisa de um item do quadro (TvPlaceSummary cumpre). */
export interface TvFilterable {
  place: { id: string; name: string; type: string; capacityLevel: TvLevel; occupancyRatio: number | null };
  insidePax: number;
  queuePax: number;
}

const LEVEL_RANK: Record<TvLevel, number> = { critical: 0, warn: 1, ok: 2 };

export function applyTvFilters<T extends TvFilterable>(items: readonly T[], f: TvFilters): T[] {
  const tipos = new Set(f.tipos);
  const regioes = new Set(f.regioes);
  const situacoes = new Set<string>(f.situacoes);
  const out = items.filter((it) => {
    const moving = it.insidePax > 0 || it.queuePax > 0;
    if (tipos.size > 0 ? !tipos.has(it.place.type) : !(TV_VISIT_TYPES.has(it.place.type) || moving)) {
      return false;
    }
    if (regioes.size > 0 && !regioes.has(placeRegion(it.place.id))) return false;
    if (situacoes.size > 0 && !situacoes.has(it.place.capacityLevel)) return false;
    if (f.soMovimento && !moving) return false;
    return true;
  });
  const byName = (a: T, b: T) => a.place.name.localeCompare(b.place.name, 'pt-BR');
  if (f.ordem === 'nome') return out.sort(byName);
  if (f.ordem === 'pessoas') {
    return out.sort((a, b) => b.insidePax - a.insidePax || b.queuePax - a.queuePax || byName(a, b));
  }
  return out.sort(
    (a, b) =>
      LEVEL_RANK[a.place.capacityLevel] - LEVEL_RANK[b.place.capacityLevel] ||
      b.queuePax - a.queuePax ||
      (b.place.occupancyRatio ?? -1) - (a.place.occupancyRatio ?? -1) ||
      byName(a, b),
  );
}
