// T16: captacao real agregada de focos de queimadas (INPE / BDQueimadas)
// para os 3 municipios do recorte Jalapao (Mateiros, Ponte Alta do Tocantins
// e Sao Felix do Tocantins) numa janela curta de 7 dias fechados (UTC).
//
// Regra de privacidade/seguranca:
// - Agregacao ocorre em memoria; o CSV bruto nunca e gravado em disco.
// - Nenhuma coordenada precisa (lat/lon), ponto individual ou FRP por foco
//   e emitido no JSON agregado ou no manifesto.
// - Falha estrita sem gravar arquivos parciais em caso de erro de rede,
//   esquema, municipio, data fora da janela ou teto de tamanho.
//
// Uso: node scripts/captar-inpe.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const URL_BASE_INPE =
  'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/';

export const JANELA_DIAS = 7;
export const TTL_HORAS = 48;
export const MAX_BYTES = 16_384; // 16 KB (agregado 3 municipios x 7 dias ~ 2 KB)
export const ARQUIVO_SAIDA = 'hub/public/geo/inpe-queimadas-jalapao.json';
export const ARQUIVO_MANIFESTO = 'hub/public/geo/manifest-inpe.json';

// Codigos IBGE oficiais (verificados na API de localidades IBGE e em place-municipio.json):
// 1712702 = Mateiros, 1717909 = Ponte Alta do Tocantins, 1720150 = Sao Felix do Tocantins.
export const MUNICIPIOS_JALAPAO = Object.freeze([
  Object.freeze({ ibge: '1712702', nome: 'Mateiros', uf: 'TO' }),
  Object.freeze({ ibge: '1717909', nome: 'Ponte Alta do Tocantins', uf: 'TO' }),
  Object.freeze({ ibge: '1720150', nome: 'São Félix do Tocantins', uf: 'TO' }),
]);

const IBGE_SET = new Set(MUNICIPIOS_JALAPAO.map((m) => m.ibge));

const CHAVES_PROIBIDAS = new Set([
  'lat',
  'lon',
  'latitude',
  'longitude',
  'coordinates',
  'geometry',
  'frp',
  'pontos',
  'features',
  'focos_individuais',
]);

const RE_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const RE_DATA_HORA_INPE = /^(\d{4}-\d{2}-\d{2})[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z)?$/;

/**
 * Formata uma Date UTC como YYYY-MM-DD.
 */
function formatarDataUtc(d) {
  const ano = d.getUTCFullYear();
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dia = String(d.getUTCDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Calcula a janela de N dias fechados anteriores a `referencia` (D-N .. D-1 em UTC).
 * Ex.: referencia 2026-12-30 com dias=7 -> ['2026-12-23', ..., '2026-12-29'].
 */
export function calcularJanelaDias(referencia = new Date(), dias = JANELA_DIAS) {
  if (!(referencia instanceof Date) || Number.isNaN(referencia.getTime())) {
    throw new Error('data de referencia invalida');
  }
  if (!Number.isInteger(dias) || dias < 1 || dias > 31) {
    throw new Error(`janela de dias invalida: ${dias}`);
  }

  const baseUtc = Date.UTC(
    referencia.getUTCFullYear(),
    referencia.getUTCMonth(),
    referencia.getUTCDate(),
  );
  const datas = [];
  for (let offset = dias; offset >= 1; offset--) {
    const dt = new Date(baseUtc - offset * 86_400_000);
    datas.push(formatarDataUtc(dt));
  }
  return {
    inicio: datas[0],
    fim: datas[datas.length - 1],
    dias,
    timezone: 'UTC',
    datas,
  };
}

/**
 * Monta a URL oficial diaria do INPE COIDS para uma data YYYY-MM-DD.
 */
export function urlCsvDiarioInpe(dataIso) {
  if (!RE_DATA_ISO.test(dataIso)) {
    throw new Error(`data invalida para URL INPE: ${dataIso}`);
  }
  const compacta = dataIso.replaceAll('-', '');
  return `${URL_BASE_INPE}focos_diario_br_${compacta}.csv`;
}

/**
 * Parse simples e deterministico de uma linha CSV (suporta campos entre aspas).
 */
export function parseLinhaCsv(linha) {
  const campos = [];
  let atual = '';
  let emAspas = false;

  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (emAspas) {
      if (ch === '"') {
        if (linha[i + 1] === '"') {
          atual += '"';
          i++;
        } else {
          emAspas = false;
        }
      } else {
        atual += ch;
      }
    } else if (ch === '"') {
      emAspas = true;
    } else if (ch === ',') {
      campos.push(atual);
      atual = '';
    } else {
      atual += ch;
    }
  }
  if (emAspas) {
    throw new Error('linha CSV com aspas nao fechadas');
  }
  campos.push(atual);
  return campos;
}

/**
 * Verifica recursivamente se o objeto contem qualquer chave proibida
 * (coordenadas precisas, FRP, pontos individuais, geometria).
 */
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

/**
 * Valida estritamente o payload agregado antes de qualquer gravacao em disco.
 */
export function validarAgregadoInpe(payload, { maxBytes = MAX_BYTES } = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('payload agregado invalido');
  }

  verificarSemChavesProibidas(payload);

  if (payload.fonte !== 'inpe-queimadas-agregado') {
    throw new Error(`fonte invalida: ${payload.fonte}`);
  }
  if (payload.agregacao !== 'municipio_dia') {
    throw new Error(`agregacao invalida: ${payload.agregacao}`);
  }

  // Valida janela
  const { janela } = payload;
  if (!janela || !RE_DATA_ISO.test(janela.inicio) || !RE_DATA_ISO.test(janela.fim)) {
    throw new Error('janela temporal invalida');
  }
  if (!Number.isInteger(janela.dias) || janela.dias < 1 || janela.dias > 31) {
    throw new Error(`janela.dias invalido: ${janela.dias}`);
  }
  if (janela.inicio > janela.fim) {
    throw new Error('janela.inicio posterior a janela.fim');
  }

  // Valida ciclo de vida / expiracao
  const geradoMs = Date.parse(payload.geradoEm);
  const validoMs = Date.parse(payload.validoAte);
  if (!Number.isFinite(geradoMs) || !Number.isFinite(validoMs) || validoMs <= geradoMs) {
    throw new Error('geradoEm/validoAte invalidos ou expiracao anterior a geracao');
  }

  // Valida municipios esperados (exatamente os 3 do Jalapao, sem extras nem faltas)
  if (!Array.isArray(payload.municipios) || payload.municipios.length !== MUNICIPIOS_JALAPAO.length) {
    throw new Error(
      `quantidade de municipios invalida: ${payload.municipios?.length ?? 0} (esperado ${MUNICIPIOS_JALAPAO.length})`,
    );
  }

  const vistos = new Set();
  let somaGlobal = 0;

  for (const mun of payload.municipios) {
    if (!IBGE_SET.has(mun?.ibge)) {
      throw new Error(`municipio inesperado no agregado: ${mun?.ibge}`);
    }
    if (vistos.has(mun.ibge)) {
      throw new Error(`municipio duplicado no agregado: ${mun.ibge}`);
    }
    vistos.add(mun.ibge);

    if (!Array.isArray(mun.porDia) || mun.porDia.length !== janela.dias) {
      throw new Error(`porDia invalido para ${mun.ibge}`);
    }

    const datasVistas = new Set();
    let somaMun = 0;
    let dataAnterior = '';

    for (const item of mun.porDia) {
      if (!RE_DATA_ISO.test(item?.data)) {
        throw new Error(`data invalida em ${mun.ibge}: ${item?.data}`);
      }
      if (item.data < janela.inicio || item.data > janela.fim) {
        throw new Error(`data fora da janela em ${mun.ibge}: ${item.data}`);
      }
      if (datasVistas.has(item.data)) {
        throw new Error(`data duplicada em ${mun.ibge}: ${item.data}`);
      }
      if (dataAnterior && item.data <= dataAnterior) {
        throw new Error(`datas fora de ordem em ${mun.ibge}: ${item.data}`);
      }
      datasVistas.add(item.data);
      dataAnterior = item.data;

      if (!Number.isInteger(item.focos) || item.focos < 0) {
        throw new Error(`contagem invalida em ${mun.ibge}/${item.data}: ${item.focos}`);
      }
      somaMun += item.focos;
    }

    if (!Number.isInteger(mun.totalFocos) || mun.totalFocos < 0 || mun.totalFocos !== somaMun) {
      throw new Error(`totalFocos inconsistente em ${mun.ibge}: ${mun.totalFocos} vs ${somaMun}`);
    }
    somaGlobal += somaMun;
  }

  for (const esperado of MUNICIPIOS_JALAPAO) {
    if (!vistos.has(esperado.ibge)) {
      throw new Error(`municipio esperado ausente: ${esperado.ibge}`);
    }
  }

  if (!Number.isInteger(payload.totalFocos) || payload.totalFocos !== somaGlobal) {
    throw new Error(`totalFocos global inconsistente: ${payload.totalFocos} vs ${somaGlobal}`);
  }

  const texto = JSON.stringify(payload, null, 2);
  const bytes = Buffer.byteLength(texto, 'utf8');
  if (bytes > maxBytes) {
    throw new Error(`arquivo acima de ${maxBytes} bytes: ${bytes}`);
  }

  return { payload, texto, bytes };
}

/**
 * Agrega em memoria uma lista de arquivos CSV diarios ({ data, csv }) do INPE
 * em contagens por municipio e por dia dentro da janela declarada.
 */
export function agregarCsvsInpe(
  entradasDiarias,
  {
    referencia = new Date(),
    dias = JANELA_DIAS,
    ttlHoras = TTL_HORAS,
    maxBytes = MAX_BYTES,
  } = {},
) {
  const janelaInfo = calcularJanelaDias(referencia, dias);
  const datasPermitidas = new Set(janelaInfo.datas);

  if (!Array.isArray(entradasDiarias) || entradasDiarias.length !== janelaInfo.datas.length) {
    throw new Error(
      `numero de entradas diarias (${entradasDiarias?.length ?? 0}) difere da janela (${janelaInfo.datas.length})`,
    );
  }

  // Inicializa matriz municipio x dia com zeros inteiros.
  const contadores = new Map();
  for (const mun of MUNICIPIOS_JALAPAO) {
    const porDia = new Map();
    for (const d of janelaInfo.datas) {
      porDia.set(d, 0);
    }
    contadores.set(mun.ibge, porDia);
  }

  const datasRecebidas = new Set();
  let linhasBrutasLidas = 0;

  for (const entrada of entradasDiarias) {
    const dataArquivo = entrada?.data;
    const csv = entrada?.csv;
    if (!datasPermitidas.has(dataArquivo)) {
      throw new Error(`entrada diaria fora da janela: ${dataArquivo}`);
    }
    if (datasRecebidas.has(dataArquivo)) {
      throw new Error(`entrada diaria duplicada: ${dataArquivo}`);
    }
    datasRecebidas.add(dataArquivo);

    if (typeof csv !== 'string' || csv.trim().length === 0) {
      throw new Error(`CSV vazio para ${dataArquivo}`);
    }

    const linhas = csv.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const header = parseLinhaCsv(linhas[0]).map((c) => c.trim().toLowerCase());
    const idxMunId = header.indexOf('municipio_id');
    const idxDataHora = header.indexOf('data_hora_gmt');

    if (idxMunId === -1 || idxDataHora === -1) {
      throw new Error(
        `cabecalho CSV INPE invalido em ${dataArquivo}: colunas obrigatorias municipio_id/data_hora_gmt ausentes`,
      );
    }

    for (let i = 1; i < linhas.length; i++) {
      const linha = linhas[i].trim();
      if (!linha) continue;
      linhasBrutasLidas++;

      const colunas = parseLinhaCsv(linha);
      if (colunas.length <= Math.max(idxMunId, idxDataHora)) {
        throw new Error(`linha CSV truncada em ${dataArquivo} (linha ${i + 1})`);
      }

      const munId = colunas[idxMunId].trim();
      if (!IBGE_SET.has(munId)) continue;

      const dataHora = colunas[idxDataHora].trim();
      const match = RE_DATA_HORA_INPE.exec(dataHora);
      if (!match) {
        throw new Error(`data_hora_gmt invalida em ${dataArquivo} (linha ${i + 1}): ${dataHora}`);
      }
      const dataFoco = match[1];
      if (!datasPermitidas.has(dataFoco)) {
        throw new Error(
          `foco com data fora da janela em ${dataArquivo} (linha ${i + 1}): ${dataFoco}`,
        );
      }

      const mapaMun = contadores.get(munId);
      mapaMun.set(dataFoco, mapaMun.get(dataFoco) + 1);
    }
  }

  const geradoEm = referencia.toISOString();
  const validoAte = new Date(referencia.getTime() + ttlHoras * 3_600_000).toISOString();

  let totalFocos = 0;
  const municipios = MUNICIPIOS_JALAPAO.map((mun) => {
    const mapaMun = contadores.get(mun.ibge);
    let totalMun = 0;
    const porDia = janelaInfo.datas.map((data) => {
      const focos = mapaMun.get(data);
      totalMun += focos;
      return { data, focos };
    });
    totalFocos += totalMun;
    return {
      ibge: mun.ibge,
      nome: mun.nome,
      uf: mun.uf,
      totalFocos: totalMun,
      porDia,
    };
  });

  const payload = {
    fonte: 'inpe-queimadas-agregado',
    orgao: 'INPE - Programa Queimadas (BDQueimadas)',
    atribuicao: 'INPE - BDQueimadas (agregado municipal)',
    agregacao: 'municipio_dia',
    escopo_satelites: 'todos_satelites_diario',
    janela: {
      inicio: janelaInfo.inicio,
      fim: janelaInfo.fim,
      dias: janelaInfo.dias,
      timezone: janelaInfo.timezone,
    },
    geradoEm,
    validoAte,
    ttlHoras,
    totalFocos,
    municipios,
  };

  const validado = validarAgregadoInpe(payload, { maxBytes });
  return {
    ...validado,
    linhasBrutasLidas,
  };
}

async function baixarCsvDiario(url) {
  const res = await fetch(url, {
    headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    throw new Error(`INPE HTTP ${res.status} em ${url}`);
  }
  return res.text();
}

async function main() {
  const agora = new Date();
  const janelaInfo = calcularJanelaDias(agora, JANELA_DIAS);
  const urlsConsultadas = [];
  const entradasDiarias = [];

  for (const data of janelaInfo.datas) {
    const url = urlCsvDiarioInpe(data);
    urlsConsultadas.push(url);
    const csv = await baixarCsvDiario(url);
    entradasDiarias.push({ data, csv });
  }

  const { payload, texto, bytes, linhasBrutasLidas } = agregarCsvsInpe(entradasDiarias, {
    referencia: agora,
    dias: JANELA_DIAS,
    ttlHoras: TTL_HORAS,
    maxBytes: MAX_BYTES,
  });

  const porMunicipio = {};
  for (const mun of payload.municipios) {
    porMunicipio[mun.ibge] = mun.totalFocos;
  }

  const manifest = {
    fonte: 'inpe-queimadas-agregado',
    urlBase: URL_BASE_INPE,
    urlsConsultadas,
    janela: payload.janela,
    geradoEm: payload.geradoEm,
    validoAte: payload.validoAte,
    ttlHoras: payload.ttlHoras,
    contagens: {
      totalFocos: payload.totalFocos,
      porMunicipio,
    },
    linhasBrutasLidas,
    bytes,
    sha256: createHash('sha256').update(texto).digest('hex'),
    atribuicao: payload.atribuicao,
    nota: 'Agregado municipal/diario de todos os satelites processados pelo INPE; sem coordenadas precisas, pontos individuais ou FRP.',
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
