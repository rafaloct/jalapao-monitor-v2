// T17: captacao real do inventario de estacoes hidrometeorologicas (ANA / SNIRH)
// no recorte do Jalapao (Mateiros 1712702, Ponte Alta do Tocantins 1717909 e
// Sao Felix do Tocantins 1720150) via servico oficial publico sem credencial.
//
// Regras de privacidade, seguranca e integridade:
// - Consulta exclusiva no servidor (workflow captacao-mapa, fonte=ana); a tela
//   publica nunca consulta API externa da ANA/SNIRH ao vivo.
// - Allowlist estrita de metadados publicos da estacao; coordenadas arredondadas
//   para 3 casas decimais (~110 m), sem dados operacionais sensiveis.
// - Leituras telemetricas (chuva/nivel/vazao) NAO sao coletadas: a API oficial
//   vigente (HidroWebService REST) exige credencial/token OAuth (HTTP 401 sem
//   autenticacao) e nenhum segredo deve ser embutido.
// - Falha estrita sem gravar arquivos parciais em caso de erro de rede, esquema,
//   codigo duplicado, municipio/tipo invalido, coordenada implausivel ou teto de
//   tamanho.
//
// Uso: node scripts/captar-ana.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const URL_SERVICO_ANA =
  'https://portal1.snirh.gov.br/server/rest/services/Esta%C3%A7%C3%B5es_Hidrometeorol%C3%B3gicas/MapServer/0/query';

// Endpoints oficiais documentados no manual publico da ANA HidroWebService
// (https://www.gov.br/ana/pt-br/assuntos/monitoramento-e-eventos-criticos/monitoramento-hidrologico/orientacoes-manuais/manuais/manual-hidrowebservice_publica.pdf).
export const URL_HIDROWEB_BASE =
  'https://www.ana.gov.br/hidrowebservice/EstacoesTelemetricas';
export const URL_HIDROWEB_OAUTH = `${URL_HIDROWEB_BASE}/OAUth/v1`;
export const URL_HIDROWEB_TELEMETRIA = `${URL_HIDROWEB_BASE}/HidroinfoanaSerieTelemetricaAdotada/v1`;

export const ENV_ANA_IDENTIFICADOR = 'ANA_HIDROWEB_IDENTIFICADOR';
export const ENV_ANA_SENHA = 'ANA_HIDROWEB_SENHA';

export const TTL_HORAS = 720; // 30 dias (inventario cadastral muda raramente)
export const TELEMETRIA_TTL_HORAS = 48; // 48h (resumo telemetrico agregado)
export const TELEMETRIA_JANELA_HORAS = 72; // janela recente (24h/72h em UTC)
export const TELEMETRIA_RANGE_ANA = 'DIAS_7';
export const TELEMETRIA_CONCORRENCIA = 2;
export const TELEMETRIA_MAX_BYTES = 32_768;

export const CASAS_COORDENADA = 3; // ~110 m de precisao
export const MAX_BYTES = 32_768; // 32 KB (inventario Jalapao ~ 6 KB)
export const ARQUIVO_SAIDA = 'hub/public/geo/ana-estacoes-jalapao.json';
export const ARQUIVO_MANIFESTO = 'hub/public/geo/manifest-ana.json';
// Artefato telemetrico fica FORA de hub/public/: lido somente no servidor
// autenticado (/painel/fontes), nunca servido estaticamente sem login.
export const ARQUIVO_TELEMETRIA_SAIDA = 'hub/data/geo/ana-telemetria-jalapao.json';
export const ARQUIVO_TELEMETRIA_MANIFESTO = 'hub/data/geo/manifest-ana-telemetria.json';

// Codigos IBGE oficiais dos 3 municipios do recorte Jalapao.
export const MUNICIPIOS_JALAPAO = Object.freeze([
  Object.freeze({ ibge: '1712702', nome: 'Mateiros', uf: 'TO' }),
  Object.freeze({ ibge: '1717909', nome: 'Ponte Alta do Tocantins', uf: 'TO' }),
  Object.freeze({ ibge: '1720150', nome: 'São Félix do Tocantins', uf: 'TO' }),
]);

// Envelope geografico plausivel dos 3 municipios do Jalapao (derivado da malha
// IBGE em ibge-municipios-to.geojson com margem de ~0.05 grau). Descarta erros
// cadastrais conhecidos na base ANA (ex.: estacoes em -11.93 ou -13.53 marcadas
// erroneamente como Ponte Alta do Tocantins / Sao Felix do Tocantins).
export const BBOX_JALAPAO = Object.freeze({
  minLon: -47.9,
  minLat: -11.3,
  maxLon: -45.65,
  maxLat: -9.8,
});

export const TIPOS_ESTACAO_VALIDOS = Object.freeze(['fluviometrica', 'pluviometrica']);

const IBGE_SET = new Set(MUNICIPIOS_JALAPAO.map((m) => m.ibge));

export const CHAVES_PROIBIDAS = new Set([
  'token',
  'tokenautenticacao',
  'identificador',
  'senha',
  'password',
  'secret',
  'apikey',
  'authorization',
  'bearer',
  'jwt',
  'cookie',
  'operadora',
  'operadorasigla',
  'operadoracodigo',
  'operadoraunidade',
  'operadoraroteiro',
  'responsavel',
  'responsavelsigla',
  'responsavelcodigo',
  'responsavelunidade',
  'codigoadicional',
  'descricao',
  'leituras',
  'series',
]);

export const NOTA_TELEMETRIA_BLOQUEADA =
  'Leituras telemetricas (chuva/nivel/vazao) nao coletadas: a API oficial vigente HidroWebService exige credencial/token OAuth (HTTP 401 sem autenticacao); o endpoint SOAP legado opera apenas em HTTP sem TLS.';

/**
 * Remove acentos, normaliza espacos e converte para maiusculas para comparacao
 * deterministica de nomes de municipios e tipos.
 */
export function normalizarChaveTexto(valor) {
  if (typeof valor !== 'string') return '';
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const MUNICIPIO_POR_CHAVE = new Map(
  MUNICIPIOS_JALAPAO.map((m) => [normalizarChaveTexto(m.nome), m]),
);

/**
 * Monta a URL oficial de consulta ArcGIS REST (SNIRH/ANA) filtrando por UF e
 * envelope espacial do Jalapao, retornando apenas campos publicos da allowlist.
 */
export function montarUrlConsultaAna() {
  const params = new URLSearchParams({
    where: "UF='TOCANTINS'",
    geometry: `${BBOX_JALAPAO.minLon},${BBOX_JALAPAO.minLat},${BBOX_JALAPAO.maxLon},${BBOX_JALAPAO.maxLat}`,
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: [
      'Codigo',
      'Nome',
      'TipoEstacao',
      'TipoEstacaoCodigo',
      'Operando',
      'Latitude',
      'Longitude',
      'Bacia',
      'Rio',
      'UF',
      'Municipio',
      'EstacaoTelemetrica',
    ].join(','),
    returnGeometry: 'false',
    f: 'json',
  });
  return `${URL_SERVICO_ANA}?${params.toString()}`;
}

function arredondarCoordenada(valor, casas = CASAS_COORDENADA) {
  const fator = 10 ** casas;
  return Math.round(valor * fator) / fator;
}

function dentroBboxJalapao(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lon >= BBOX_JALAPAO.minLon &&
    lon <= BBOX_JALAPAO.maxLon &&
    lat >= BBOX_JALAPAO.minLat &&
    lat <= BBOX_JALAPAO.maxLat
  );
}

function normalizarTipoEstacao(tipoRaw, codigoRaw) {
  const chave = normalizarChaveTexto(String(tipoRaw ?? ''));
  if (chave === 'FLUVIOMETRICA' || codigoRaw === 1) return 'fluviometrica';
  if (chave === 'PLUVIOMETRICA' || codigoRaw === 2) return 'pluviometrica';
  throw new Error(`tipo de estacao ANA implausivel: ${String(tipoRaw)} (codigo=${String(codigoRaw)})`);
}

function normalizarBooleanoSnirh(valor, campo, { permitirNulo = false } = {}) {
  if (valor === null || valor === undefined || String(valor).trim() === '') {
    if (permitirNulo) return null;
    throw new Error(`campo booleano obrigatorio ausente: ${campo}`);
  }
  const chave = normalizarChaveTexto(String(valor));
  if (chave === 'SIM' || chave === 'S' || chave === '1' || chave === 'TRUE') return true;
  if (chave === 'NAO' || chave === 'N' || chave === '0' || chave === 'FALSE') return false;
  throw new Error(`valor invalido para ${campo}: ${String(valor)}`);
}

function limparTextoOpcional(valor) {
  if (typeof valor !== 'string') return null;
  const limpo = valor.replace(/\s+/g, ' ').trim();
  return limpo.length > 0 ? limpo : null;
}

function verificarSemChavesProibidas(valor, caminho = 'raiz') {
  if (valor === null || typeof valor !== 'object') return;
  if (Array.isArray(valor)) {
    for (let i = 0; i < valor.length; i++) {
      verificarSemChavesProibidas(valor[i], `${caminho}[${i}]`);
    }
    return;
  }
  for (const [k, v] of Object.entries(valor)) {
    if (CHAVES_PROIBIDAS.has(k.toLowerCase())) {
      throw new Error(`campo proibido encontrado em ${caminho}: ${k}`);
    }
    verificarSemChavesProibidas(v, `${caminho}.${k}`);
  }
}

function contarCasasDecimais(num) {
  const s = String(num);
  const idx = s.indexOf('.');
  return idx === -1 ? 0 : s.length - idx - 1;
}

/**
 * Valida estritamente o inventario ANA antes de qualquer gravacao em disco.
 */
export function validarInventarioAna(payload, { maxBytes = MAX_BYTES } = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('payload de inventario ANA invalido');
  }

  verificarSemChavesProibidas(payload);

  if (payload.fonte !== 'ana-estacoes') {
    throw new Error(`fonte invalida: ${payload.fonte}`);
  }

  const geradoMs = Date.parse(payload.geradoEm);
  const validoMs = Date.parse(payload.validoAte);
  if (!Number.isFinite(geradoMs) || !Number.isFinite(validoMs) || validoMs <= geradoMs) {
    throw new Error('geradoEm/validoAte invalidos ou expiracao anterior a geracao');
  }

  if (!Array.isArray(payload.estacoes) || payload.estacoes.length === 0) {
    throw new Error('inventario ANA sem estacoes no recorte Jalapao');
  }

  const codigosVistos = new Set();
  const porMunicipio = Object.fromEntries(MUNICIPIOS_JALAPAO.map((m) => [m.ibge, 0]));
  const porTipo = { fluviometrica: 0, pluviometrica: 0, telemetrica: 0 };
  let operandoSim = 0;
  let operandoNao = 0;
  let operandoDesconhecido = 0;

  for (const est of payload.estacoes) {
    if (!est || typeof est !== 'object') {
      throw new Error('item de estacao invalido');
    }
    if (typeof est.codigo !== 'string' || !/^\d{5,12}$/.test(est.codigo)) {
      throw new Error(`codigo de estacao ANA invalido: ${String(est.codigo)}`);
    }
    if (codigosVistos.has(est.codigo)) {
      throw new Error(`codigo de estacao ANA duplicado: ${est.codigo}`);
    }
    codigosVistos.add(est.codigo);

    if (typeof est.nome !== 'string' || est.nome.trim().length === 0) {
      throw new Error(`estacao ${est.codigo} sem nome`);
    }

    if (!TIPOS_ESTACAO_VALIDOS.includes(est.tipo)) {
      throw new Error(`estacao ${est.codigo} com tipo invalido: ${String(est.tipo)}`);
    }
    if (typeof est.telemetrica !== 'boolean') {
      throw new Error(`estacao ${est.codigo} com flag telemetrica invalida`);
    }

    if (!est.municipio || !IBGE_SET.has(est.municipio.ibge)) {
      throw new Error(`estacao ${est.codigo} fora dos municipios do Jalapao: ${String(est.municipio?.ibge)}`);
    }

    if (est.operando !== true && est.operando !== false && est.operando !== null) {
      throw new Error(`estacao ${est.codigo} com campo operando invalido`);
    }

    const coord = est.coordenadaAproximada;
    if (
      !coord ||
      typeof coord.lat !== 'number' ||
      typeof coord.lon !== 'number' ||
      !dentroBboxJalapao(coord.lat, coord.lon)
    ) {
      throw new Error(`estacao ${est.codigo} com coordenada fora do recorte Jalapao`);
    }
    if (
      contarCasasDecimais(coord.lat) > CASAS_COORDENADA ||
      contarCasasDecimais(coord.lon) > CASAS_COORDENADA
    ) {
      throw new Error(`estacao ${est.codigo} com coordenada acima de ${CASAS_COORDENADA} casas decimais`);
    }

    porMunicipio[est.municipio.ibge]++;
    porTipo[est.tipo]++;
    if (est.telemetrica) porTipo.telemetrica++;
    if (est.operando === true) operandoSim++;
    else if (est.operando === false) operandoNao++;
    else operandoDesconhecido++;
  }

  // Confere consistencia do resumo agregado
  const r = payload.resumo;
  if (!r || r.totalEstacoes !== payload.estacoes.length) {
    throw new Error('resumo.totalEstacoes inconsistente');
  }
  for (const mun of MUNICIPIOS_JALAPAO) {
    if (r.porMunicipio?.[mun.ibge] !== porMunicipio[mun.ibge]) {
      throw new Error(`resumo.porMunicipio inconsistente em ${mun.ibge}`);
    }
  }
  if (
    r.porTipo?.fluviometrica !== porTipo.fluviometrica ||
    r.porTipo?.pluviometrica !== porTipo.pluviometrica ||
    r.porTipo?.telemetrica !== porTipo.telemetrica
  ) {
    throw new Error('resumo.porTipo inconsistente');
  }
  if (
    r.operando?.sim !== operandoSim ||
    r.operando?.nao !== operandoNao ||
    r.operando?.desconhecido !== operandoDesconhecido
  ) {
    throw new Error('resumo.operando inconsistente');
  }

  const texto = JSON.stringify(payload, null, 2);
  const bytes = Buffer.byteLength(texto, 'utf8');
  if (bytes > maxBytes) {
    throw new Error(`arquivo acima de ${maxBytes} bytes: ${bytes}`);
  }

  return { payload, texto, bytes };
}

/**
 * Processa a resposta JSON do servico ArcGIS REST (SNIRH/ANA), filtrando pelo
 * recorte Jalapao (3 municipios + bbox), aplicando allowlist estrita e
 * arredondamento de coordenadas.
 */
export function processarEstacoesAna(
  respostaArcgis,
  { referencia = new Date(), ttlHoras = TTL_HORAS, maxBytes = MAX_BYTES } = {},
) {
  if (!(referencia instanceof Date) || Number.isNaN(referencia.getTime())) {
    throw new Error('data de referencia invalida');
  }
  if (!respostaArcgis || typeof respostaArcgis !== 'object' || Array.isArray(respostaArcgis)) {
    throw new Error('resposta ANA/SNIRH invalida');
  }
  if (respostaArcgis.error) {
    throw new Error(
      `erro retornado pelo servico ANA/SNIRH: ${respostaArcgis.error.message ?? JSON.stringify(respostaArcgis.error)}`,
    );
  }
  if (respostaArcgis.exceededTransferLimit === true) {
    throw new Error('resposta ANA/SNIRH truncada (exceededTransferLimit=true)');
  }
  if (!Array.isArray(respostaArcgis.features)) {
    throw new Error('resposta ANA/SNIRH sem lista features');
  }

  const estacoes = [];
  const codigosVistos = new Set();
  let registrosBrutosLidos = 0;
  let descartadasOutroMunicipio = 0;
  let descartadasForaBbox = 0;

  for (const feat of respostaArcgis.features) {
    registrosBrutosLidos++;
    const attrs = feat?.attributes;
    if (!attrs || typeof attrs !== 'object') {
      throw new Error('feature ANA/SNIRH sem attributes');
    }

    const ufChave = normalizarChaveTexto(String(attrs.UF ?? ''));
    if (ufChave !== 'TOCANTINS' && ufChave !== 'TO') {
      descartadasOutroMunicipio++;
      continue;
    }

    const munChave = normalizarChaveTexto(String(attrs.Municipio ?? ''));
    const municipioOficial = MUNICIPIO_POR_CHAVE.get(munChave);
    if (!municipioOficial) {
      descartadasOutroMunicipio++;
      continue;
    }

    const latRaw = Number(attrs.Latitude);
    const lonRaw = Number(attrs.Longitude);
    if (!dentroBboxJalapao(latRaw, lonRaw)) {
      descartadasForaBbox++;
      continue;
    }

    const codigo = String(attrs.Codigo ?? '').trim();
    if (!/^\d{5,12}$/.test(codigo)) {
      throw new Error(`codigo de estacao ANA invalido na origem: ${String(attrs.Codigo)}`);
    }
    if (codigosVistos.has(codigo)) {
      throw new Error(`codigo de estacao ANA duplicado na origem: ${codigo}`);
    }
    codigosVistos.add(codigo);

    const nome = limparTextoOpcional(attrs.Nome);
    if (!nome) {
      throw new Error(`estacao ANA ${codigo} sem nome na origem`);
    }

    const tipo = normalizarTipoEstacao(attrs.TipoEstacao, attrs.TipoEstacaoCodigo);
    const telemetrica = normalizarBooleanoSnirh(attrs.EstacaoTelemetrica, 'EstacaoTelemetrica');
    const operando = normalizarBooleanoSnirh(attrs.Operando, 'Operando', { permitirNulo: true });
    const situacao = operando === true ? 'operando' : operando === false ? 'inativa' : 'desconhecida';

    estacoes.push({
      codigo,
      nome,
      tipo,
      telemetrica,
      municipio: {
        ibge: municipioOficial.ibge,
        nome: municipioOficial.nome,
        uf: municipioOficial.uf,
      },
      rio: limparTextoOpcional(attrs.Rio),
      bacia: limparTextoOpcional(attrs.Bacia),
      operando,
      situacao,
      coordenadaAproximada: {
        lat: arredondarCoordenada(latRaw, CASAS_COORDENADA),
        lon: arredondarCoordenada(lonRaw, CASAS_COORDENADA),
        precisaoCasas: CASAS_COORDENADA,
      },
    });
  }

  // Ordenacao deterministica por municipio (IBGE) e codigo da estacao.
  estacoes.sort((a, b) => {
    if (a.municipio.ibge !== b.municipio.ibge) {
      return a.municipio.ibge.localeCompare(b.municipio.ibge);
    }
    return a.codigo.localeCompare(b.codigo, 'en', { numeric: true });
  });

  const porMunicipio = Object.fromEntries(MUNICIPIOS_JALAPAO.map((m) => [m.ibge, 0]));
  const porTipo = { fluviometrica: 0, pluviometrica: 0, telemetrica: 0 };
  const operandoResumo = { sim: 0, nao: 0, desconhecido: 0 };

  for (const est of estacoes) {
    porMunicipio[est.municipio.ibge]++;
    porTipo[est.tipo]++;
    if (est.telemetrica) porTipo.telemetrica++;
    if (est.operando === true) operandoResumo.sim++;
    else if (est.operando === false) operandoResumo.nao++;
    else operandoResumo.desconhecido++;
  }

  const geradoEm = referencia.toISOString();
  const validoAte = new Date(referencia.getTime() + ttlHoras * 3_600_000).toISOString();

  const payload = {
    fonte: 'ana-estacoes',
    orgao: 'ANA - Agencia Nacional de Aguas e Saneamento Basico (SNIRH)',
    atribuicao: 'ANA - HidroWeb/SNIRH (inventario publico de estacoes)',
    escopo: 'inventario_estacoes_hidrometeorologicas_jalapao',
    recorteBbox: { ...BBOX_JALAPAO },
    coordenadasArredondadasCasas: CASAS_COORDENADA,
    telemetria: {
      disponivel: false,
      motivo: NOTA_TELEMETRIA_BLOQUEADA,
    },
    geradoEm,
    validoAte,
    ttlHoras,
    resumo: {
      totalEstacoes: estacoes.length,
      porMunicipio,
      porTipo,
      operando: operandoResumo,
    },
    estacoes,
  };

  const validado = validarInventarioAna(payload, { maxBytes });
  return {
    ...validado,
    registrosBrutosLidos,
    descartadasOutroMunicipio,
    descartadasForaBbox,
  };
}

const REGEX_JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const REGEX_BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;

function arredondar2(valor) {
  return Math.round(valor * 100) / 100;
}

/**
 * Le credenciais oficiais da ANA HidroWebService exclusivamente do ambiente
 * (GitHub Actions Secrets injetados no step ANA). Retorna null se ausentes.
 */
export function lerCredenciaisHidroweb(env = process.env) {
  const identificador =
    typeof env?.[ENV_ANA_IDENTIFICADOR] === 'string'
      ? env[ENV_ANA_IDENTIFICADOR].trim()
      : '';
  const senha =
    typeof env?.[ENV_ANA_SENHA] === 'string' ? env[ENV_ANA_SENHA].trim() : '';
  if (!identificador || !senha) return null;
  return { identificador, senha };
}

/**
 * Remove segredos conhecidos, padroes Bearer e JWT de qualquer mensagem de erro
 * ou log antes de expor ao stdout/stderr.
 */
export function sanitizarTextoSeguro(texto, segredos = []) {
  let limpo = String(texto ?? '');
  for (const seg of segredos) {
    if (typeof seg === 'string' && seg.length >= 4) {
      limpo = limpo.split(seg).join('[REDACTED]');
    }
  }
  limpo = limpo.replace(REGEX_BEARER, 'Bearer [REDACTED]');
  limpo = limpo.replace(REGEX_JWT, '[REDACTED_JWT]');
  return limpo;
}

/**
 * Falha estritamente se um artefato serializado contiver JWT, Bearer ou
 * qualquer segredo conhecido da execucao.
 */
export function verificarSemVazamentoSegredo(texto, segredos = []) {
  const s = String(texto ?? '');
  REGEX_JWT.lastIndex = 0;
  if (REGEX_JWT.test(s)) {
    throw new Error('vazamento bloqueado: padrao JWT detectado na saida');
  }
  REGEX_BEARER.lastIndex = 0;
  if (REGEX_BEARER.test(s)) {
    throw new Error('vazamento bloqueado: padrao Bearer detectado na saida');
  }
  for (const seg of segredos) {
    if (typeof seg === 'string' && seg.length >= 4 && s.includes(seg)) {
      throw new Error('vazamento bloqueado: credencial detectada na saida');
    }
  }
}

export const TELEMETRIA_TIPO_FILTRO_DATA_VALIDOS = Object.freeze([
  'DATA_LEITURA',
  'DATA_ULTIMA_ATUALIZACAO',
]);

export const TELEMETRIA_RANGES_VALIDOS = Object.freeze([
  'MINUTO_15',
  'MINUTO_30',
  'HORA_1',
  'HORA_2',
  'HORA_3',
  'HORA_4',
  'HORA_6',
  'HORA_12',
  'HORA_24',
  'DIAS_2',
  'DIAS_7',
  'DIAS_14',
  'DIAS_21',
  'DIAS_30',
]);

/**
 * Formata uma data de referencia como yyyy-MM-dd no fuso oficial de Brasilia
 * (America/Sao_Paulo), conforme exigido pelo parametro
 * "Data de Busca (yyyy-MM-dd)" da API HidroWebService.
 */
export function formatarDataBuscaBRT(referencia = new Date()) {
  if (!(referencia instanceof Date) || Number.isNaN(referencia.getTime())) {
    throw new Error('data de referencia invalida para Data de Busca (yyyy-MM-dd)');
  }
  const formatada = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(referencia);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(formatada)) {
    throw new Error(`formato inesperado de Data de Busca BRT: ${formatada}`);
  }
  return formatada;
}

/**
 * Monta a URL oficial HidroinfoanaSerieTelemetricaAdotada/v1 com os nomes
 * literais do contrato Swagger da ANA (em portugues com acentos/espacos,
 * codificados com %20) e Data de Busca obrigatoria em yyyy-MM-dd (BRT),
 * sem jamais incluir credencial ou token em querystring.
 */
export function montarUrlTelemetriaEstacao(
  codigoEstacao,
  {
    referencia = new Date(),
    dataBusca,
    tipoFiltroData = 'DATA_LEITURA',
    range = TELEMETRIA_RANGE_ANA,
  } = {},
) {
  const codigo = String(codigoEstacao ?? '').trim();
  if (!/^\d{5,12}$/.test(codigo)) {
    throw new Error(`codigo de estacao ANA invalido para telemetria: ${codigo}`);
  }
  if (!TELEMETRIA_TIPO_FILTRO_DATA_VALIDOS.includes(tipoFiltroData)) {
    throw new Error(`Tipo Filtro Data invalido para HidroWebService: ${String(tipoFiltroData)}`);
  }
  if (!TELEMETRIA_RANGES_VALIDOS.includes(range)) {
    throw new Error(`Range Intervalo de busca invalido para HidroWebService: ${String(range)}`);
  }
  const data = dataBusca !== undefined ? String(dataBusca).trim() : formatarDataBuscaBRT(referencia);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    throw new Error(`Data de Busca (yyyy-MM-dd) invalida: ${data}`);
  }

  // Usa encodeURIComponent (%20 para espacos) para preservar os nomes literais
  // exigidos pelo Swagger/Spring da ANA sem '+' ambiguo em chaves de query.
  const entradas = [
    ['Código da Estação', codigo],
    ['Tipo Filtro Data', tipoFiltroData],
    ['Data de Busca (yyyy-MM-dd)', data],
    ['Range Intervalo de busca', range],
  ];
  const qs = entradas
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${URL_HIDROWEB_TELEMETRIA}?${qs}`;
}

/**
 * Seleciona apenas estacoes telemetricas em operacao do inventario (ignora
 * convencionais e inativas para evitar falsas falhas e desperdicio de cota).
 */
export function selecionarEstacoesTelemetricasOperando(estacoes) {
  const selecionadas = [];
  let ignoradasConvencionais = 0;
  let ignoradasInativas = 0;
  for (const est of estacoes ?? []) {
    if (!est?.telemetrica) {
      ignoradasConvencionais++;
      continue;
    }
    if (est.operando !== true) {
      ignoradasInativas++;
      continue;
    }
    selecionadas.push(est);
  }
  return { selecionadas, ignoradasConvencionais, ignoradasInativas };
}

/**
 * Obtem bearer token em memoria via GET /EstacoesTelemetricas/OAUth/v1 com
 * headers oficiais Identificador e Senha. Reutilizado em toda a execucao
 * (validade oficial: 60 min; evita bloqueio de IP por auth repetida).
 */
export async function obterTokenHidroweb({
  identificador,
  senha,
  fetchFn = fetch,
  timeoutMs = 30_000,
}) {
  const segredos = [identificador, senha];
  let res;
  try {
    res = await fetchFn(URL_HIDROWEB_OAUTH, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Identificador: identificador,
        Senha: senha,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error(
      sanitizarTextoSeguro(
        `[etapa=oauth] falha de rede no HidroWebService OAuth: ${err?.message ?? 'erro desconhecido'}`,
        segredos,
      ),
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `[etapa=oauth] HidroWebService OAuth recusado (HTTP ${res.status}): verifique os secrets ${ENV_ANA_IDENTIFICADOR} e ${ENV_ANA_SENHA}`,
    );
  }
  if (res.status === 429) {
    throw new Error('[etapa=oauth] HidroWebService OAuth bloqueado por limite de taxa (HTTP 429)');
  }
  if (!res.ok) {
    throw new Error(`[etapa=oauth] HidroWebService OAuth falhou (HTTP ${res.status})`);
  }

  let corpo;
  try {
    corpo = JSON.parse(await res.text());
  } catch {
    throw new Error('[etapa=oauth] resposta OAuth HidroWebService nao e JSON valido');
  }

  const token =
    typeof corpo?.items?.tokenautenticacao === 'string'
      ? corpo.items.tokenautenticacao.trim()
      : '';
  if (!token) {
    throw new Error('[etapa=oauth] HidroWebService OAuth retornou sem tokenautenticacao');
  }
  return token;
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Consulta a serie telemetrica adotada de uma estacao usando Authorization: Bearer.
 * Retenta em 429/5xx com backoff curto; falha imediata em 401/403 (token invalido).
 * Erros sanitizados distinguem etapa=serie e codigo HTTP sem expor token/corpo.
 */
export async function consultarSerieTelemetricaEstacao({
  codigoEstacao,
  token,
  referencia = new Date(),
  dataBusca,
  tipoFiltroData = 'DATA_LEITURA',
  fetchFn = fetch,
  sleepFn = defaultSleep,
  maxRetries = 2,
  range = TELEMETRIA_RANGE_ANA,
  timeoutMs = 30_000,
  segredos = [],
}) {
  const url = montarUrlTelemetriaEstacao(codigoEstacao, {
    referencia,
    dataBusca,
    tipoFiltroData,
    range,
  });
  const todosSegredos = [token, ...segredos];

  for (let tentativa = 0; tentativa <= maxRetries; tentativa++) {
    let res;
    try {
      res = await fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (tentativa < maxRetries) {
        await sleepFn(250 * (tentativa + 1));
        continue;
      }
      return {
        ok: false,
        etapa: 'serie',
        status: 'erro_rede',
        httpStatus: null,
        items: [],
        detalhe: sanitizarTextoSeguro(err?.message ?? 'falha de rede', todosSegredos),
      };
    }

    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `[etapa=serie] HidroWebService recusou token na estacao ${codigoEstacao} (HTTP ${res.status})`,
      );
    }

    if (res.status === 429 || res.status >= 500) {
      if (tentativa < maxRetries) {
        await sleepFn(300 * (tentativa + 1));
        continue;
      }
      return {
        ok: false,
        etapa: 'serie',
        status: res.status === 429 ? 'rate_limited' : 'erro_http',
        httpStatus: res.status,
        items: [],
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        etapa: 'serie',
        status: 'erro_http',
        httpStatus: res.status,
        items: [],
      };
    }

    let corpo;
    try {
      corpo = JSON.parse(await res.text());
    } catch {
      return {
        ok: false,
        status: 'erro_json',
        httpStatus: res.status,
        items: [],
      };
    }

    const items = Array.isArray(corpo?.items) ? corpo.items : [];
    return {
      ok: true,
      status: items.length > 0 ? 'ok' : 'sem_dados',
      httpStatus: res.status,
      items,
    };
  }

  return { ok: false, status: 'erro_http', httpStatus: null, items: [] };
}

/**
 * Converte Data_Hora_Medicao da ANA ("YYYY-MM-DD HH:mm:ss.S" em BRT/-03:00 ou
 * ISO com offset/Z) para Date UTC valido, ou null se invalido.
 */
export function parsearDataHoraMedicaoAna(raw) {
  if (typeof raw !== 'string') return null;
  const limpo = raw.trim();
  if (!limpo) return null;
  // ISO ja com Z ou offset explicito
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(limpo)) {
    const d = new Date(limpo);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // Formato padrao HidroWebService: "2024-01-01 23:15:00.0" (horario de Brasilia, -03:00)
  const m = limpo.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/);
  if (!m) return null;
  const frac = m[3] ? `.${m[3].slice(0, 3).padEnd(3, '0')}` : '';
  const d = new Date(`${m[1]}T${m[2]}${frac}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parsearNumeroValido(raw, qcStatus, { permitirNegativo = false } = {}) {
  // QC oficial ANA: 0 = ok, 1 = suspeito, 2 = ruim (descartado).
  if (qcStatus !== undefined && qcStatus !== null && String(qcStatus).trim() === '2') {
    return null;
  }
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  if (!permitirNegativo && n < 0) return null;
  return n;
}

/**
 * Agrega as medicoes recentes (janela 72h/24h UTC) de uma estacao telemetrica
 * em resumo numerico enxuto (sem serie bruta de 15 em 15 min).
 */
export function agregarTelemetriaEstacao(
  estacao,
  items,
  { referencia = new Date(), janelaHoras = TELEMETRIA_JANELA_HORAS } = {},
) {
  const refMs = referencia.getTime();
  const inicioJanelaMs = refMs - janelaHoras * 3_600_000;
  const inicio24hMs = refMs - 24 * 3_600_000;

  let totalMedicoesJanela = 0;
  let ultimaMedicaoMs = -Infinity;
  let chuva24hSoma = 0;
  let temChuva24h = false;
  let chuva72hSoma = 0;
  let temChuva72h = false;
  let ultimaCotaCm = null;
  let ultimaCotaMs = -Infinity;
  let ultimaVazaoM3s = null;
  let ultimaVazaoMs = -Infinity;

  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object') continue;
    const dt = parsearDataHoraMedicaoAna(item.Data_Hora_Medicao);
    if (!dt) continue;
    const ms = dt.getTime();
    if (ms < inicioJanelaMs || ms > refMs + 15 * 60_000) continue;

    totalMedicoesJanela++;
    if (ms > ultimaMedicaoMs) ultimaMedicaoMs = ms;

    const chuva = parsearNumeroValido(item.Chuva_Adotada, item.Chuva_Adotada_Status);
    if (chuva !== null) {
      chuva72hSoma += chuva;
      temChuva72h = true;
      if (ms >= inicio24hMs) {
        chuva24hSoma += chuva;
        temChuva24h = true;
      }
    }

    const cota = parsearNumeroValido(item.Cota_Adotada, item.Cota_Adotada_Status, {
      permitirNegativo: true,
    });
    if (cota !== null && ms >= ultimaCotaMs) {
      ultimaCotaMs = ms;
      ultimaCotaCm = arredondar2(cota);
    }

    const vazao = parsearNumeroValido(item.Vazao_Adotada, item.Vazao_Adotada_Status);
    if (vazao !== null && ms >= ultimaVazaoMs) {
      ultimaVazaoMs = ms;
      ultimaVazaoM3s = arredondar2(vazao);
    }
  }

  return {
    codigo: estacao.codigo,
    nome: estacao.nome,
    tipo: estacao.tipo,
    municipio: {
      ibge: estacao.municipio.ibge,
      nome: estacao.municipio.nome,
      uf: estacao.municipio.uf,
    },
    rio: estacao.rio ?? null,
    status: totalMedicoesJanela > 0 ? 'ok' : 'sem_dados',
    totalMedicoesJanela,
    ultimaMedicaoUtc: Number.isFinite(ultimaMedicaoMs)
      ? new Date(ultimaMedicaoMs).toISOString()
      : null,
    chuva24hMm: temChuva24h ? arredondar2(chuva24hSoma) : null,
    chuva72hMm: temChuva72h ? arredondar2(chuva72hSoma) : null,
    ultimaCotaCm,
    ultimaVazaoM3s,
  };
}

/**
 * Valida estritamente o artefato agregado de telemetria ANA (somente servidor
 * autenticado) antes de gravar em disco, incluindo guarda anti-vazamento.
 */
export function validarTelemetriaAna(
  payload,
  { maxBytes = TELEMETRIA_MAX_BYTES, segredos = [] } = {},
) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('payload de telemetria ANA invalido');
  }

  verificarSemChavesProibidas(payload);

  if (payload.fonte !== 'ana-telemetria') {
    throw new Error(`fonte de telemetria invalida: ${String(payload.fonte)}`);
  }
  if (payload.acesso !== 'gestao_servidor') {
    throw new Error(`escopo de acesso de telemetria invalido: ${String(payload.acesso)}`);
  }

  const geradoMs = Date.parse(payload.geradoEm);
  const validoMs = Date.parse(payload.validoAte);
  if (!Number.isFinite(geradoMs) || !Number.isFinite(validoMs) || validoMs <= geradoMs) {
    throw new Error('geradoEm/validoAte de telemetria invalidos');
  }

  if (!Array.isArray(payload.estacoes)) {
    throw new Error('payload de telemetria sem lista de estacoes');
  }

  const codigosVistos = new Set();
  let comDados = 0;
  let semDados = 0;
  let comFalha = 0;

  for (const est of payload.estacoes) {
    if (!est || typeof est !== 'object') {
      throw new Error('item de estacao telemetrica invalido');
    }
    if (typeof est.codigo !== 'string' || !/^\d{5,12}$/.test(est.codigo)) {
      throw new Error(`codigo de estacao telemetrica invalido: ${String(est.codigo)}`);
    }
    if (codigosVistos.has(est.codigo)) {
      throw new Error(`codigo de estacao telemetrica duplicado: ${est.codigo}`);
    }
    codigosVistos.add(est.codigo);

    if (!est.municipio || !IBGE_SET.has(est.municipio.ibge)) {
      throw new Error(`estacao telemetrica ${est.codigo} fora do recorte Jalapao`);
    }

    if (est.status === 'ok') comDados++;
    else if (est.status === 'sem_dados') semDados++;
    else comFalha++;
  }

  const r = payload.resumo;
  if (
    !r ||
    r.estacoesConsultadas !== payload.estacoes.length ||
    r.estacoesComDados !== comDados ||
    r.estacoesSemDados !== semDados ||
    r.estacoesComFalha !== comFalha
  ) {
    throw new Error('resumo de telemetria ANA inconsistente');
  }

  const texto = JSON.stringify(payload, null, 2);
  verificarSemVazamentoSegredo(texto, segredos);
  const bytes = Buffer.byteLength(texto, 'utf8');
  if (bytes > maxBytes) {
    throw new Error(`arquivo de telemetria ANA acima de ${maxBytes} bytes: ${bytes}`);
  }

  return { payload, texto, bytes };
}

/**
 * Orquestra a captacao de telemetria ANA HidroWebService:
 * - Sem credenciais em env: degrada explicitamente (disponivel=false) sem gravar parcial.
 * - Com credenciais: autentica uma vez via OAUth/v1, consulta apenas estacoes
 *   telemetricas operando com concorrencia limitada, agrega por estacao e municipio
 *   e valida anti-vazamento antes de retornar os artefatos de hub/data/geo/.
 */
export async function captarTelemetriaAna({
  inventario,
  env = process.env,
  fetchFn = fetch,
  sleepFn = defaultSleep,
  referencia = new Date(),
  ttlHoras = TELEMETRIA_TTL_HORAS,
  janelaHoras = TELEMETRIA_JANELA_HORAS,
  maxBytes = TELEMETRIA_MAX_BYTES,
  concorrencia = TELEMETRIA_CONCORRENCIA,
} = {}) {
  const credenciais = lerCredenciaisHidroweb(env);
  if (!credenciais) {
    return {
      disponivel: false,
      motivo: NOTA_TELEMETRIA_BLOQUEADA,
    };
  }

  const segredos = [credenciais.identificador, credenciais.senha];
  const { selecionadas, ignoradasConvencionais, ignoradasInativas } =
    selecionarEstacoesTelemetricasOperando(inventario?.estacoes ?? []);

  if (selecionadas.length === 0) {
    return {
      disponivel: false,
      motivo: 'Nenhuma estacao telemetrica em operacao encontrada no inventario do Jalapao.',
    };
  }

  const token = await obterTokenHidroweb({
    identificador: credenciais.identificador,
    senha: credenciais.senha,
    fetchFn,
  });
  segredos.push(token);

  const resultados = new Array(selecionadas.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(Math.max(1, concorrencia), selecionadas.length) },
    async () => {
      while (cursor < selecionadas.length) {
        const idx = cursor++;
        const est = selecionadas[idx];
        const consulta = await consultarSerieTelemetricaEstacao({
          codigoEstacao: est.codigo,
          token,
          referencia,
          fetchFn,
          sleepFn,
          segredos,
        });
        if (!consulta.ok) {
          resultados[idx] = {
            codigo: est.codigo,
            nome: est.nome,
            tipo: est.tipo,
            municipio: { ...est.municipio },
            rio: est.rio ?? null,
            status: consulta.status,
            httpStatus: consulta.httpStatus,
            totalMedicoesJanela: 0,
            ultimaMedicaoUtc: null,
            chuva24hMm: null,
            chuva72hMm: null,
            ultimaCotaCm: null,
            ultimaVazaoM3s: null,
          };
        } else {
          resultados[idx] = agregarTelemetriaEstacao(est, consulta.items, {
            referencia,
            janelaHoras,
          });
        }
      }
    },
  );
  await Promise.all(workers);

  const falhasTotais = resultados.filter(
    (r) => r.status !== 'ok' && r.status !== 'sem_dados',
  ).length;
  if (falhasTotais === resultados.length) {
    const statuses = [...new Set(resultados.map((r) => `${r.status}(HTTP ${r.httpStatus ?? 'net'})`))];
    throw new Error(
      `[etapa=serie] HidroWebService falhou em todas as ${resultados.length} estacoes telemetricas (OAuth OK): ${statuses.join(', ')}`,
    );
  }

  // Agregado por municipio do recorte Jalapao
  const porMunicipio = {};
  for (const mun of MUNICIPIOS_JALAPAO) {
    const doMun = resultados.filter((r) => r.municipio.ibge === mun.ibge);
    const chuvas24h = doMun
      .map((r) => r.chuva24hMm)
      .filter((v) => typeof v === 'number' && Number.isFinite(v));
    const ultimasDatas = doMun
      .map((r) => (r.ultimaMedicaoUtc ? Date.parse(r.ultimaMedicaoUtc) : Number.NaN))
      .filter((ms) => Number.isFinite(ms));

    porMunicipio[mun.ibge] = {
      nome: mun.nome,
      estacoesConsultadas: doMun.length,
      estacoesComDados: doMun.filter((r) => r.status === 'ok').length,
      chuvaMedia24hMm:
        chuvas24h.length > 0
          ? arredondar2(chuvas24h.reduce((a, b) => a + b, 0) / chuvas24h.length)
          : null,
      chuvaMax24hMm: chuvas24h.length > 0 ? arredondar2(Math.max(...chuvas24h)) : null,
      ultimaMedicaoUtc:
        ultimasDatas.length > 0
          ? new Date(Math.max(...ultimasDatas)).toISOString()
          : null,
    };
  }

  const ultimasGlobais = resultados
    .map((r) => (r.ultimaMedicaoUtc ? Date.parse(r.ultimaMedicaoUtc) : Number.NaN))
    .filter((ms) => Number.isFinite(ms));

  const geradoEm = referencia.toISOString();
  const validoAte = new Date(referencia.getTime() + ttlHoras * 3_600_000).toISOString();

  const payload = {
    fonte: 'ana-telemetria',
    orgao: 'ANA - Agencia Nacional de Aguas e Saneamento Basico (HidroWebService)',
    atribuicao: 'ANA - HidroWebService (resumo telemetrico agregado, uso restrito a gestao)',
    acesso: 'gestao_servidor',
    janelaHoras,
    geradoEm,
    validoAte,
    ttlHoras,
    resumo: {
      estacoesConsultadas: resultados.length,
      estacoesComDados: resultados.filter((r) => r.status === 'ok').length,
      estacoesSemDados: resultados.filter((r) => r.status === 'sem_dados').length,
      estacoesComFalha: falhasTotais,
      ignoradasConvencionais,
      ignoradasInativas,
      ultimaMedicaoUtc:
        ultimasGlobais.length > 0
          ? new Date(Math.max(...ultimasGlobais)).toISOString()
          : null,
      porMunicipio,
    },
    estacoes: resultados,
  };

  const validado = validarTelemetriaAna(payload, { maxBytes, segredos });

  const manifest = {
    fonte: 'ana-telemetria',
    orgao: payload.orgao,
    acesso: payload.acesso,
    arquivoServidor: ARQUIVO_TELEMETRIA_SAIDA,
    urlBase: URL_HIDROWEB_TELEMETRIA,
    geradoEm: payload.geradoEm,
    validoAte: payload.validoAte,
    ttlHoras: payload.ttlHoras,
    janelaHoras: payload.janelaHoras,
    resumo: payload.resumo,
    bytes: validado.bytes,
    sha256: createHash('sha256').update(validado.texto).digest('hex'),
    atribuicao: payload.atribuicao,
    nota: 'Resumo telemetrico agregado (chuva/cota/vazao) apenas das estacoes telemetricas operando no recorte Jalapao; armazenado fora de hub/public para leitura exclusiva no servidor autenticado.',
  };

  verificarSemChavesProibidas(manifest);
  const manifestTexto = JSON.stringify(manifest, null, 2);
  verificarSemVazamentoSegredo(manifestTexto, segredos);

  return {
    disponivel: true,
    ...validado,
    manifest,
    manifestTexto,
  };
}

async function consultarSnirh(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    throw new Error(`ANA/SNIRH HTTP ${res.status} em ${url}`);
  }
  const texto = await res.text();
  try {
    return JSON.parse(texto);
  } catch (err) {
    throw new Error(`resposta ANA/SNIRH nao e JSON valido: ${err.message}`);
  }
}

async function main() {
  const agora = new Date();
  const urlConsultada = montarUrlConsultaAna();
  const resposta = await consultarSnirh(urlConsultada);

  let {
    payload,
    texto,
    bytes,
    registrosBrutosLidos,
    descartadasOutroMunicipio,
    descartadasForaBbox,
  } = processarEstacoesAna(resposta, {
    referencia: agora,
    ttlHoras: TTL_HORAS,
    maxBytes: MAX_BYTES,
  });

  const telemetriaRes = await captarTelemetriaAna({
    inventario: payload,
    env: process.env,
    referencia: agora,
  });

  if (telemetriaRes.disponivel) {
    payload = {
      ...payload,
      telemetria: {
        disponivel: true,
        escopo: 'gestao_servidor',
        ttlHoras: telemetriaRes.payload.ttlHoras,
        janelaHoras: telemetriaRes.payload.janelaHoras,
        estacoesConsultadas: telemetriaRes.payload.resumo.estacoesConsultadas,
        estacoesComDados: telemetriaRes.payload.resumo.estacoesComDados,
        geradoEm: telemetriaRes.payload.geradoEm,
        validoAte: telemetriaRes.payload.validoAte,
      },
    };
    const revalidado = validarInventarioAna(payload, { maxBytes: MAX_BYTES });
    payload = revalidado.payload;
    texto = revalidado.texto;
    bytes = revalidado.bytes;
  }

  const manifest = {
    fonte: 'ana-estacoes',
    orgao: payload.orgao,
    urlBase: URL_SERVICO_ANA,
    urlsConsultadas: [urlConsultada],
    geradoEm: payload.geradoEm,
    validoAte: payload.validoAte,
    ttlHoras: payload.ttlHoras,
    contagens: {
      totalEstacoes: payload.resumo.totalEstacoes,
      porMunicipio: payload.resumo.porMunicipio,
      porTipo: payload.resumo.porTipo,
      operando: payload.resumo.operando,
      registrosBrutosLidos,
      descartadasOutroMunicipio,
      descartadasForaBbox,
    },
    telemetria: payload.telemetria,
    coordenadasArredondadasCasas: CASAS_COORDENADA,
    bytes,
    sha256: createHash('sha256').update(texto).digest('hex'),
    atribuicao: payload.atribuicao,
    nota: telemetriaRes.disponivel
      ? 'Inventario oficial publico ANA/SNIRH no recorte Jalapao com coordenadas arredondadas (3 casas decimais); resumo telemetrico agregado gravado fora de hub/public para leitura exclusiva na gestao autenticada.'
      : 'Inventario oficial publico ANA/SNIRH no recorte Jalapao com coordenadas arredondadas (3 casas decimais) e sem dados operacionais sensiveis; leituras telemetricas bloqueadas por exigencia de credencial HidroWebService.',
  };

  // Gravacao ocorre somente apos toda validacao passar (evita arquivos parciais).
  mkdirSync('hub/public/geo', { recursive: true });
  writeFileSync(ARQUIVO_SAIDA, texto);
  writeFileSync(ARQUIVO_MANIFESTO, JSON.stringify(manifest, null, 2));

  if (telemetriaRes.disponivel) {
    mkdirSync('hub/data/geo', { recursive: true });
    writeFileSync(ARQUIVO_TELEMETRIA_SAIDA, telemetriaRes.texto);
    writeFileSync(ARQUIVO_TELEMETRIA_MANIFESTO, telemetriaRes.manifestTexto);
  }

  console.log(
    JSON.stringify({
      inventario: manifest,
      telemetria: telemetriaRes.disponivel ? telemetriaRes.manifest : telemetriaRes,
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
