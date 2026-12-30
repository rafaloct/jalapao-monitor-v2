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

export const TTL_HORAS = 720; // 30 dias (inventario cadastral muda raramente)
export const CASAS_COORDENADA = 3; // ~110 m de precisao
export const MAX_BYTES = 32_768; // 32 KB (inventario Jalapao ~ 6 KB)
export const ARQUIVO_SAIDA = 'hub/public/geo/ana-estacoes-jalapao.json';
export const ARQUIVO_MANIFESTO = 'hub/public/geo/manifest-ana.json';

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

const CHAVES_PROIBIDAS = new Set([
  'token',
  'senha',
  'password',
  'secret',
  'apikey',
  'authorization',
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

  const {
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
    nota: 'Inventario oficial publico ANA/SNIRH no recorte Jalapao com coordenadas arredondadas (3 casas decimais) e sem dados operacionais sensiveis; leituras telemetricas bloqueadas por exigencia de credencial HidroWebService.',
  };

  // Gravacao ocorre somente apos toda validacao passar (evita arquivos parciais).
  mkdirSync('hub/public/geo', { recursive: true });
  writeFileSync(ARQUIVO_SAIDA, texto);
  writeFileSync(ARQUIVO_MANIFESTO, JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
