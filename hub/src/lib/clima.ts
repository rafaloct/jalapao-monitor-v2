// Clima do viajante — somente fontes oficiais (decisão Rafael 2026-12-31, #503):
// CPTEC/INPE (previsão por município, serviço XML público) e INMET (avisos
// vigentes). O CPTEC não fornece mm de chuva nem probabilidade neste serviço;
// nada aqui inventa esses campos nem infere transitabilidade de estrada.

export interface MunicipioClima {
  nome: string;
  /** Código da cidade no serviço XML do CPTEC/INPE (conferido em listaCidades). */
  cptecId: number;
  /** Geocódigo IBGE, usado para casar avisos do INMET. */
  ibge: string;
}

export const MUNICIPIOS_CLIMA: MunicipioClima[] = [
  { nome: 'Mateiros', cptecId: 3194, ibge: '1712702' },
  { nome: 'Novo Acordo', cptecId: 3582, ibge: '1715101' },
  // 4101 conferido em listaCidades (3972 é Pimenta Bueno/RO).
  { nome: 'Ponte Alta do Tocantins', cptecId: 4101, ibge: '1717909' },
  { nome: 'São Félix do Tocantins', cptecId: 4802, ibge: '1720150' },
];

export interface DiaClima {
  dia: string; // AAAA-MM-DD (data da previsão, rotulada na tela)
  condicao: string; // rótulo oficial do código CPTEC
  maxima: number | null;
  minima: number | null;
  /** Índice UV; null quando a fonte manda 0 (ausente, não "UV zero"). */
  uv: number | null;
}

export interface PrevisaoMunicipio {
  municipio: string;
  atualizacao: string | null; // data de atualização declarada pelo CPTEC
  dias: DiaClima[];
}

export interface AvisoInmet {
  id: number;
  descricao: string;
  severidade: string;
  inicio: string; // "AAAA-MM-DD HH:MM" como publicado pelo INMET
  fim: string;
  municipios: string[]; // nomes dos municípios do Jalapão atingidos
  riscos: string | null;
}

export interface ClimaSnapshot {
  /** Quando o servidor buscou as fontes (ISO UTC). */
  buscadoEm: string;
  /** true quando servido de cache velho por falha das fontes. */
  desatualizado: boolean;
  previsoes: PrevisaoMunicipio[];
  avisos: AvisoInmet[];
  /** Fontes que falharam nesta busca (degradação honesta, sem banner fabricado). */
  falhas: string[];
}

// Tabela oficial de códigos do serviço XML CPTEC/INPE
// (https://servicos.cptec.inpe.br/XML/, seção de condições do tempo).
const CONDICOES: Record<string, string> = {
  ec: 'Encoberto com chuvas isoladas',
  ci: 'Chuvas isoladas',
  c: 'Chuva',
  in: 'Instável',
  pp: 'Possibilidade de pancadas de chuva',
  cm: 'Chuva pela manhã',
  cn: 'Chuva à noite',
  pt: 'Pancadas de chuva à tarde',
  pm: 'Pancadas de chuva pela manhã',
  np: 'Nublado e pancadas de chuva',
  pc: 'Pancadas de chuva',
  pn: 'Parcialmente nublado',
  cv: 'Chuvisco',
  ch: 'Chuvoso',
  t: 'Tempestade',
  ps: 'Predomínio de sol',
  e: 'Encoberto',
  n: 'Nublado',
  cl: 'Céu claro',
  nv: 'Nevoeiro',
  g: 'Geada',
};

export function rotuloCondicao(codigo: string): string {
  return CONDICOES[codigo.trim().toLowerCase()] ?? `Condição ${codigo.trim()}`;
}

function tag(xml: string, nome: string): string | null {
  const m = xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`));
  return m ? m[1].trim() : null;
}

function numero(valor: string | null): number | null {
  if (valor == null || valor === '') return null;
  const n = Number(valor.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Parse do XML de previsao.xml do CPTEC. Retorna null se não reconhecer. */
export function parsePrevisaoCptec(xml: string, municipio: string): PrevisaoMunicipio | null {
  if (!xml.includes('<cidade>')) return null;
  const dias: DiaClima[] = [];
  for (const bloco of Array.from(xml.matchAll(/<previsao>([\s\S]*?)<\/previsao>/g))) {
    const b = bloco[1];
    const dia = tag(b, 'dia');
    const tempo = tag(b, 'tempo');
    if (!dia || !tempo) continue;
    const uv = numero(tag(b, 'iuv'));
    dias.push({
      dia,
      condicao: rotuloCondicao(tempo),
      maxima: numero(tag(b, 'maxima')),
      minima: numero(tag(b, 'minima')),
      uv: uv != null && uv > 0 ? uv : null,
    });
  }
  if (dias.length === 0) return null;
  return { municipio, atualizacao: tag(xml, 'atualizacao'), dias };
}

interface AvisoBruto {
  id_aviso?: number;
  descricao?: string;
  severidade?: string;
  inicio?: string;
  fim?: string;
  geocodes?: string;
  riscos?: string[];
}

/**
 * Avisos do INMET vigentes para os municípios do Jalapão.
 * `agora` no formato "AAAA-MM-DD HH:MM" (horário de Brasília, como o INMET
 * publica inicio/fim). Deduplica hoje/futuro pelo id do aviso.
 */
export function avisosVigentes(
  payload: { hoje?: AvisoBruto[]; futuro?: AvisoBruto[] },
  agora: string,
): AvisoInmet[] {
  const vistos = new Set<number>();
  const saida: AvisoInmet[] = [];
  for (const bruto of [...(payload.hoje ?? []), ...(payload.futuro ?? [])]) {
    if (bruto.id_aviso == null || vistos.has(bruto.id_aviso)) continue;
    vistos.add(bruto.id_aviso);
    if (!bruto.inicio || !bruto.fim || !bruto.descricao) continue;
    if (agora < bruto.inicio || agora > bruto.fim) continue;
    const geocodes = new Set((bruto.geocodes ?? '').split(',').map((g) => g.trim()));
    const atingidos = MUNICIPIOS_CLIMA.filter((m) => geocodes.has(m.ibge)).map((m) => m.nome);
    if (atingidos.length === 0) continue;
    saida.push({
      id: bruto.id_aviso,
      descricao: bruto.descricao,
      severidade: bruto.severidade ?? '',
      inicio: bruto.inicio,
      fim: bruto.fim,
      municipios: atingidos,
      riscos: bruto.riscos?.[0]?.trim() || null,
    });
  }
  return saida.sort((a, b) => a.fim.localeCompare(b.fim));
}

/** "2027-01-01" -> "01/01" para rotular o dia da previsão. */
export function rotuloDia(dia: string): string {
  const [, mes, d] = dia.split('-');
  return d && mes ? `${d}/${mes}` : dia;
}

/** Idade legível do snapshot: "há 25 min", "há 3 h", "há 2 d". */
export function idadeSnapshot(buscadoEm: string, agora: Date): string {
  const ms = agora.getTime() - new Date(buscadoEm).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return 'agora há pouco';
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

export function previsaoDoMunicipio(
  snapshot: ClimaSnapshot,
  municipio: string | null,
): PrevisaoMunicipio | null {
  if (!municipio) return null;
  const alvo = municipio.trim().toLowerCase();
  return snapshot.previsoes.find((p) => p.municipio.toLowerCase() === alvo) ?? null;
}

/** Falha do INMET, no formato de `ClimaSnapshot.falhas`. */
export const FALHA_INMET = 'INMET avisos';

/** true quando o INMET não respondeu e os avisos são os da leitura anterior. */
export function avisosDeLeituraAnterior(snapshot: ClimaSnapshot): boolean {
  return snapshot.avisos.length > 0 && snapshot.falhas.includes(FALHA_INMET);
}

export function avisosDoMunicipio(snapshot: ClimaSnapshot, municipio: string | null): AvisoInmet[] {
  if (!municipio) return [];
  const alvo = municipio.trim().toLowerCase();
  return snapshot.avisos.filter((a) => a.municipios.some((m) => m.toLowerCase() === alvo));
}
