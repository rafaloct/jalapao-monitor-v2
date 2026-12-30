// Registro oficial de fontes geoespaciais do mapa (lotes T13+).
// Regras: camada nova nasce desligada; tela publica nunca consulta
// API externa ao abrir (so arquivo estatico em /geo, sob demanda
// ao ligar a camada); dado sensivel so na gestao autenticada.
export type FonteMapa = {
  id: string;
  rotulo: string;
  orgao: string;
  urlOficial: string;
  licenca: string;
  atribuicao: string;
  arquivoLocal: string | null;
  ligadaPorPadrao: false;
  sensivel: boolean;
  atualizacao: string;
  estado: 'preview' | 'ativa' | 'planejada';
};

/**
 * Retorna apenas fontes autorizadas para a superficie publica (sensivel === false).
 * Fontes sensiveis (ex.: INPE, ANA) permanecem restritas a area de gestao autenticada.
 */
export function fontesPublicas(fontes: readonly FonteMapa[] = FONTES_MAPA): FonteMapa[] {
  return fontes.filter((f) => !f.sensivel);
}

export const FONTES_MAPA: FonteMapa[] = [
  {
    id: 'ibge-malha-municipal',
    rotulo: 'Malha municipal (IBGE)',
    orgao: 'IBGE',
    urlOficial:
      'https://servicodados.ibge.gov.br/api/v3/malhas/estados/17?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio',
    licenca: 'Dados abertos IBGE, com atribuicao',
    atribuicao: 'IBGE - Malha Municipal',
    arquivoLocal: '/geo/ibge-municipios-to.geojson',
    ligadaPorPadrao: false,
    sensivel: false,
    atualizacao: 'anual (malha) / sob demanda',
    estado: 'preview',
  },
  {
    id: 'icmbio-uc',
    rotulo: 'Unidades de Conservacao (ICMBio)',
    orgao: 'ICMBio',
    urlOficial: 'https://www.gov.br/icmbio/pt-br/assuntos/dados_geoespaciais',
    licenca: 'Dados abertos federais, com atribuicao',
    atribuicao: 'ICMBio - Limites das UCs Federais',
    arquivoLocal: '/geo/icmbio-uc-jalapao.geojson',
    ligadaPorPadrao: false,
    sensivel: false,
    atualizacao: 'semestral / sob demanda',
    estado: 'preview',
  },
  {
    id: 'inpe-queimadas-agregado',
    rotulo: 'Queimadas agregadas (INPE)',
    orgao: 'INPE BDQueimadas',
    urlOficial: 'https://queimadas.dgi.inpe.br/queimadas/bdqueimadas',
    licenca: 'Dados abertos INPE, com atribuicao',
    atribuicao: 'INPE - BDQueimadas (agregado municipal)',
    arquivoLocal: '/geo/inpe-queimadas-jalapao.json',
    ligadaPorPadrao: false,
    sensivel: true,
    atualizacao: 'diaria no servidor (janela 7d, TTL 48h); publico nao consome',
    estado: 'preview',
  },
  {
    id: 'ana-estacoes',
    rotulo: 'Estacoes hidrometeorologicas (ANA)',
    orgao: 'ANA',
    urlOficial: 'https://www.snirh.gov.br/hidroweb/',
    licenca: 'Dados abertos ANA/SNIRH, com atribuicao',
    atribuicao: 'ANA - HidroWeb/SNIRH (inventario publico de estacoes)',
    arquivoLocal: '/geo/ana-estacoes-jalapao.json',
    ligadaPorPadrao: false,
    sensivel: true,
    atualizacao: 'mensal no servidor (TTL 30d, inventario SNIRH); publico nao consome',
    estado: 'preview',
  },
];
