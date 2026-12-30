import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FONTES_MAPA } from '../src/lib/mapa-fontes';

// Resolve scripts/captar-icmbio.mjs a partir da raiz do repositorio
// (este teste compila para hub/.next/test-dist/tests/mapa-fontes.test.js).
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const CAPTAR_ICMBIO_URL = pathToFileURL(
  path.join(REPO_ROOT, 'scripts', 'captar-icmbio.mjs'),
).href;
const CAPTAR_INPE_URL = pathToFileURL(
  path.join(REPO_ROOT, 'scripts', 'captar-inpe.mjs'),
).href;
const CAPTAR_ANA_URL = pathToFileURL(
  path.join(REPO_ROOT, 'scripts', 'captar-ana.mjs'),
).href;

// Dynamic import sem reescrita para require() pelo tsc (module: commonjs).
const importEsm = new Function('u', 'return import(u)') as (u: string) => Promise<{
  CAMADA_ICMBIO: string;
  URL_ICMBIO: string;
  ehUcJalapao: (props: Record<string, unknown>) => boolean;
  simplificarAnel: (anel: number[][], tolerancia?: number, contexto?: string) => number[][];
  processarGeoJsonIcmbio: (
    geo: unknown,
    opts?: { tolerancia?: number; maxBytes?: number },
  ) => { geojson: { type: string; features: Array<{ properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }> }; texto: string };
}>;

type AgregadoInpe = {
  fonte: string;
  agregacao: string;
  janela: { inicio: string; fim: string; dias: number; timezone: string };
  geradoEm: string;
  validoAte: string;
  ttlHoras: number;
  totalFocos: number;
  municipios: Array<{
    ibge: string;
    nome: string;
    uf: string;
    totalFocos: number;
    porDia: Array<{ data: string; focos: number }>;
  }>;
};

const importInpe = new Function('u', 'return import(u)') as (u: string) => Promise<{
  URL_BASE_INPE: string;
  JANELA_DIAS: number;
  TTL_HORAS: number;
  MUNICIPIOS_JALAPAO: ReadonlyArray<{ ibge: string; nome: string; uf: string }>;
  calcularJanelaDias: (ref?: Date, dias?: number) => {
    inicio: string;
    fim: string;
    dias: number;
    timezone: string;
    datas: string[];
  };
  urlCsvDiarioInpe: (dataIso: string) => string;
  validarAgregadoInpe: (
    payload: unknown,
    opts?: { maxBytes?: number },
  ) => { payload: AgregadoInpe; texto: string; bytes: number };
  agregarCsvsInpe: (
    entradas: Array<{ data: string; csv: string }>,
    opts?: { referencia?: Date; dias?: number; ttlHoras?: number; maxBytes?: number },
  ) => { payload: AgregadoInpe; texto: string; bytes: number; linhasBrutasLidas: number };
}>;

type InventarioAna = {
  fonte: string;
  geradoEm: string;
  validoAte: string;
  ttlHoras: number;
  coordenadasArredondadasCasas: number;
  telemetria: { disponivel: boolean; motivo: string };
  resumo: {
    totalEstacoes: number;
    porMunicipio: Record<string, number>;
    porTipo: { fluviometrica: number; pluviometrica: number; telemetrica: number };
    operando: { sim: number; nao: number; desconhecido: number };
  };
  estacoes: Array<{
    codigo: string;
    nome: string;
    tipo: 'fluviometrica' | 'pluviometrica';
    telemetrica: boolean;
    municipio: { ibge: string; nome: string; uf: string };
    rio: string | null;
    bacia: string | null;
    operando: boolean | null;
    situacao: 'operando' | 'inativa' | 'desconhecida';
    coordenadaAproximada: { lat: number; lon: number; precisaoCasas: number };
  }>;
};

const importAna = new Function('u', 'return import(u)') as (u: string) => Promise<{
  URL_SERVICO_ANA: string;
  TTL_HORAS: number;
  CASAS_COORDENADA: number;
  MUNICIPIOS_JALAPAO: ReadonlyArray<{ ibge: string; nome: string; uf: string }>;
  montarUrlConsultaAna: () => string;
  validarInventarioAna: (
    payload: unknown,
    opts?: { maxBytes?: number },
  ) => { payload: InventarioAna; texto: string; bytes: number };
  processarEstacoesAna: (
    respostaArcgis: unknown,
    opts?: { referencia?: Date; ttlHoras?: number; maxBytes?: number },
  ) => {
    payload: InventarioAna;
    texto: string;
    bytes: number;
    registrosBrutosLidos: number;
    descartadasOutroMunicipio: number;
    descartadasForaBbox: number;
  };
}>;

const quadradoJalapao = [
  [-46.8, -10.6],
  [-46.4, -10.6],
  [-46.4, -10.2],
  [-46.8, -10.2],
  [-46.8, -10.6],
];

describe('registro de fontes do mapa (T13/T15/T16/T17)', () => {
  it('todas as fontes nascem desligadas por padrao', () => {
    assert.ok(FONTES_MAPA.length >= 4);
    for (const fonte of FONTES_MAPA) {
      assert.equal(fonte.ligadaPorPadrao, false, `fonte ${fonte.id} deve nascer desligada`);
    }
  });

  it('icmbio-uc esta em preview, nao sensivel e aponta para /geo/icmbio-uc-jalapao.geojson', () => {
    const icmbio = FONTES_MAPA.find((f) => f.id === 'icmbio-uc');
    assert.ok(icmbio);
    assert.equal(icmbio.estado, 'preview');
    assert.equal(icmbio.sensivel, false);
    assert.equal(icmbio.ligadaPorPadrao, false);
    assert.equal(icmbio.arquivoLocal, '/geo/icmbio-uc-jalapao.geojson');
  });

  it('inpe-queimadas-agregado esta em preview, sensivel (gestao), desligada e aponta para /geo/inpe-queimadas-jalapao.json', () => {
    const inpe = FONTES_MAPA.find((f) => f.id === 'inpe-queimadas-agregado');
    assert.ok(inpe);
    assert.equal(inpe.estado, 'preview');
    assert.equal(inpe.sensivel, true);
    assert.equal(inpe.ligadaPorPadrao, false);
    assert.equal(inpe.arquivoLocal, '/geo/inpe-queimadas-jalapao.json');
  });

  it('ana-estacoes esta em preview, sensivel (gestao), desligada e aponta para /geo/ana-estacoes-jalapao.json', () => {
    const ana = FONTES_MAPA.find((f) => f.id === 'ana-estacoes');
    assert.ok(ana);
    assert.equal(ana.estado, 'preview');
    assert.equal(ana.sensivel, true);
    assert.equal(ana.ligadaPorPadrao, false);
    assert.equal(ana.arquivoLocal, '/geo/ana-estacoes-jalapao.json');
  });
});

describe('captacao ICMBio (T15): validacao, recorte, simplificacao e sanitizacao', () => {
  it('aponta para camada publica limiteucsfederais_a no WFS oficial da INDE', async () => {
    const mod = await importEsm(CAPTAR_ICMBIO_URL);
    assert.equal(mod.CAMADA_ICMBIO, 'ICMBio:limiteucsfederais_a');
    assert.match(mod.URL_ICMBIO, /^https:\/\/geoservicos\.inde\.gov\.br\/geoserver\/ICMBio\/ows\?/);
    assert.match(mod.URL_ICMBIO, /outputFormat=application\/json/);
  });

  it('filtra apenas UCs federais relevantes ao Jalapao e aplica allowlist de propriedades', async () => {
    const mod = await importEsm(CAPTAR_ICMBIO_URL);
    const entrada = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            cd_cnuc: '0000.00.0076',
            nome_uc: 'ESTAÇÃO ECOLÓGICA SERRA GERAL DO TOCANTINS',
            categoria: 'Estação Ecológica',
            grupo: 'Proteção Integral',
            esfera: 'Federal',
            uf: 'BAHIA, TOCANTINS',
            municipio: 'MATEIROS (TO), PONTE ALTA DO TOCANTINS (TO)',
            ppgr: 'Mosaico Jalapão',
            campo_operacional_interno: 'nao-deve-vazar',
          },
          geometry: { type: 'Polygon', coordinates: [quadradoJalapao] },
        },
        {
          type: 'Feature',
          properties: {
            cd_cnuc: '0000.00.0168',
            nome_uc: 'PARQUE NACIONAL DO ARAGUAIA',
            categoria: 'Parque',
            esfera: 'Federal',
            municipio: 'LAGOA DA CONFUSÃO (TO), PIUM (TO)',
            ppgr: 'Sítio Ramsar Araguaia - Bananal',
          },
          geometry: { type: 'Polygon', coordinates: [quadradoJalapao] },
        },
      ],
    };

    const { geojson } = mod.processarGeoJsonIcmbio(entrada);
    assert.equal(geojson.type, 'FeatureCollection');
    assert.equal(geojson.features.length, 1);
    assert.equal(geojson.features[0].properties.cd_cnuc, '0000.00.0076');
    assert.equal(
      'campo_operacional_interno' in geojson.features[0].properties,
      false,
      'propriedades fora da allowlist nao podem vazar',
    );
  });

  it('rejeita geometria fora de Polygon/MultiPolygon, coordenadas implausiveis e atributos ausentes', async () => {
    const mod = await importEsm(CAPTAR_ICMBIO_URL);
    const baseProps = {
      cd_cnuc: '0000.00.0012',
      nome_uc: 'APA SERRA DA TABATINGA',
      categoria: 'Área de Proteção Ambiental',
      esfera: 'Federal',
      municipio: 'MATEIROS (TO)',
    };

    assert.throws(
      () =>
        mod.processarGeoJsonIcmbio({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: baseProps,
              geometry: { type: 'Point', coordinates: [-46.5, -10.5] },
            },
          ],
        }),
      /geometria nao suportada/,
    );

    assert.throws(
      () =>
        mod.processarGeoJsonIcmbio({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: baseProps,
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [0, 0],
                    [1, 0],
                    [1, 1],
                    [0, 0],
                  ],
                ],
              },
            },
          ],
        }),
      /coordenada fora do recorte plausivel/,
    );

    assert.throws(
      () =>
        mod.processarGeoJsonIcmbio({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { ...baseProps, categoria: '' },
              geometry: { type: 'Polygon', coordinates: [quadradoJalapao] },
            },
          ],
        }),
      /sem categoria/,
    );
  });

  it('simplifica anel denso mantendo fechamento e rejeita acima do teto de tamanho', async () => {
    const mod = await importEsm(CAPTAR_ICMBIO_URL);
    // Anel com pontos colineares redundantes ao longo de uma aresta.
    const anelDenso = [
      [-46.8, -10.6],
      [-46.7, -10.60001],
      [-46.6, -10.6],
      [-46.5, -10.60001],
      [-46.4, -10.6],
      [-46.4, -10.2],
      [-46.8, -10.2],
      [-46.8, -10.6],
    ];
    const simplificado = mod.simplificarAnel(anelDenso, 0.0005);
    assert.ok(simplificado.length < anelDenso.length);
    assert.ok(simplificado.length >= 4);
    assert.deepEqual(simplificado[0], simplificado[simplificado.length - 1]);

    assert.throws(
      () =>
        mod.processarGeoJsonIcmbio(
          {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {
                  cd_cnuc: '0000.00.0012',
                  nome_uc: 'APA SERRA DA TABATINGA',
                  categoria: 'Área de Proteção Ambiental',
                  esfera: 'Federal',
                  municipio: 'MATEIROS (TO)',
                },
                geometry: { type: 'Polygon', coordinates: [quadradoJalapao] },
              },
            ],
          },
          { maxBytes: 50 },
        ),
      /arquivo acima de 50 bytes/,
    );
  });
});

describe('captacao INPE agregada (T16): janela, agregacao municipal/diaria, privacidade e validacao', () => {
  const HEADER_INPE =
    'id,lat,lon,data_hora_gmt,satelite,municipio,estado,pais,municipio_id,estado_id,pais_id,numero_dias_sem_chuva,precipitacao,risco_fogo,bioma,frp';

  it('usa fonte oficial INPE/COIDS sem credencial e os 3 codigos IBGE corretos do Jalapao', async () => {
    const mod = await importInpe(CAPTAR_INPE_URL);
    assert.equal(
      mod.URL_BASE_INPE,
      'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/',
    );
    assert.equal(
      mod.urlCsvDiarioInpe('2026-12-29'),
      'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/focos_diario_br_20261229.csv',
    );
    assert.deepEqual(
      mod.MUNICIPIOS_JALAPAO.map((m) => m.ibge),
      ['1712702', '1717909', '1720150'],
    );
  });

  it('calcula janela de 7 dias fechados anteriores a referencia em UTC', async () => {
    const mod = await importInpe(CAPTAR_INPE_URL);
    const janela = mod.calcularJanelaDias(new Date('2026-12-30T15:00:00Z'), 7);
    assert.equal(janela.inicio, '2026-12-23');
    assert.equal(janela.fim, '2026-12-29');
    assert.equal(janela.dias, 7);
    assert.equal(janela.timezone, 'UTC');
    assert.deepEqual(janela.datas, [
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
    ]);
  });

  it('agrega focos por municipio/dia sem emitir coordenadas precisas, pontos individuais ou FRP', async () => {
    const mod = await importInpe(CAPTAR_INPE_URL);
    const ref = new Date('2026-12-30T12:00:00.000Z');
    const janela = mod.calcularJanelaDias(ref, 7);

    const entradas = janela.datas.map((data) => {
      if (data === '2026-12-28') {
        return {
          data,
          csv: [
            HEADER_INPE,
            'uuid-1,-10.55123,-46.42111,2026-12-28 14:10:00,NOAA-21,MATEIROS,TOCANTINS,Brasil,1712702,17,33,2,0,0.4,Cerrado,18.5',
            'uuid-2,-10.55222,-46.42222,2026-12-28 16:20:00,AQUA_M-T,MATEIROS,TOCANTINS,Brasil,1712702,17,33,2,0,0.5,Cerrado,22.1',
            'uuid-3,-10.16000,-46.63000,2026-12-28 17:00:00,NOAA-20,"SÃO FÉLIX DO TOCANTINS",TOCANTINS,Brasil,1720150,17,33,1,0,0.3,Cerrado,9.2',
            'uuid-4,-11.36628,-49.73079,2026-12-28 18:00:00,NOAA-21,LAGOA DA CONFUSÃO,TOCANTINS,Brasil,1711902,17,33,2,0.8,0.2,Cerrado,1.5',
          ].join('\n'),
        };
      }
      if (data === '2026-12-29') {
        return {
          data,
          csv: [
            HEADER_INPE,
            'uuid-5,-10.74000,-47.53000,2026-12-29 05:00:00,NOAA-21,PONTE ALTA DO TOCANTINS,TOCANTINS,Brasil,1717909,17,33,0,0.1,0.1,Cerrado,4.7',
          ].join('\n'),
        };
      }
      return { data, csv: HEADER_INPE + '\n' };
    });

    const { payload, texto, linhasBrutasLidas } = mod.agregarCsvsInpe(entradas, {
      referencia: ref,
      dias: 7,
      ttlHoras: 48,
    });

    assert.equal(linhasBrutasLidas, 5);
    assert.equal(payload.totalFocos, 4);
    assert.equal(payload.geradoEm, '2026-12-30T12:00:00.000Z');
    assert.equal(payload.validoAte, '2027-01-01T12:00:00.000Z');
    assert.equal(payload.ttlHoras, 48);

    const mateiros = payload.municipios.find((m) => m.ibge === '1712702');
    const ponteAlta = payload.municipios.find((m) => m.ibge === '1717909');
    const saoFelix = payload.municipios.find((m) => m.ibge === '1720150');
    assert.equal(mateiros?.totalFocos, 2);
    assert.equal(ponteAlta?.totalFocos, 1);
    assert.equal(saoFelix?.totalFocos, 1);
    assert.equal(mateiros?.porDia.find((d) => d.data === '2026-12-28')?.focos, 2);
    assert.equal(mateiros?.porDia.find((d) => d.data === '2026-12-29')?.focos, 0);

    // Garantia estrita de privacidade: nenhum dado bruto/ponto/coordenada/FRP vaza.
    for (const proibido of ['"lat"', '"lon"', '"frp"', '"coordinates"', '"geometry"', 'uuid-1', '-10.55123', '18.5']) {
      assert.equal(texto.includes(proibido), false, `saida nao pode conter ${proibido}`);
    }
  });

  it('rejeita cabecalho invalido, data fora da janela, municipio faltando, contagem negativa, campo proibido e teto de tamanho', async () => {
    const mod = await importInpe(CAPTAR_INPE_URL);
    const ref = new Date('2026-12-30T12:00:00.000Z');
    const janela = mod.calcularJanelaDias(ref, 7);

    // 1) Cabecalho invalido (ex.: pagina HTML de erro)
    const entradasHtml = janela.datas.map((data, idx) => ({
      data,
      csv: idx === 0 ? '<html>502 Bad Gateway</html>' : HEADER_INPE + '\n',
    }));
    assert.throws(() => mod.agregarCsvsInpe(entradasHtml, { referencia: ref }), /cabecalho CSV INPE invalido/);

    // 2) Foco com data fora da janela declarada
    const entradasForaJanela = janela.datas.map((data, idx) => ({
      data,
      csv:
        idx === 0
          ? `${HEADER_INPE}\nuuid-x,-10.5,-46.4,2026-11-01 12:00:00,NOAA-21,MATEIROS,TOCANTINS,Brasil,1712702,17,33,0,0,0.1,Cerrado,5.0`
          : HEADER_INPE + '\n',
    }));
    assert.throws(
      () => mod.agregarCsvsInpe(entradasForaJanela, { referencia: ref }),
      /foco com data fora da janela/,
    );

    // Base valida para testar validacao estrita de payload
    const base = mod.agregarCsvsInpe(
      janela.datas.map((data) => ({ data, csv: HEADER_INPE + '\n' })),
      { referencia: ref },
    ).payload;

    // 3) Municipio faltando
    assert.throws(
      () => mod.validarAgregadoInpe({ ...base, municipios: base.municipios.slice(0, 2) }),
      /quantidade de municipios invalida/,
    );

    // 4) Contagem negativa
    const comNegativo = structuredClone(base);
    comNegativo.municipios[0].porDia[0].focos = -1;
    assert.throws(() => mod.validarAgregadoInpe(comNegativo), /contagem invalida/);

    // 5) Campo proibido (lat/frp) injetado
    const comLat = structuredClone(base) as unknown as Record<string, unknown>;
    comLat.lat = -10.5;
    assert.throws(() => mod.validarAgregadoInpe(comLat), /campo proibido/);

    // 6) Acima do teto de tamanho
    assert.throws(() => mod.validarAgregadoInpe(base, { maxBytes: 100 }), /arquivo acima de 100 bytes/);
  });
});

describe('captacao ANA (T17): inventario publico SNIRH, recorte Jalapao, privacidade e validacao', () => {
  it('usa servico oficial publico SNIRH/ANA em HTTPS sem credencial e os 3 municipios do Jalapao', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    assert.match(mod.URL_SERVICO_ANA, /^https:\/\/portal1\.snirh\.gov\.br\/server\/rest\/services\//);
    const url = mod.montarUrlConsultaAna();
    assert.match(url, /f=json/);
    assert.match(url, /returnGeometry=false/);
    assert.match(url, /inSR=4326/);
    assert.deepEqual(
      mod.MUNICIPIOS_JALAPAO.map((m) => m.ibge),
      ['1712702', '1717909', '1720150'],
    );
  });

  it('filtra estacoes no recorte Jalapao, descarta outro municipio e erro cadastral fora do bbox, arredonda coordenadas e aplica allowlist', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    const ref = new Date('2026-12-30T17:00:00.000Z');
    const resposta = {
      features: [
        {
          attributes: {
            Codigo: 22670000,
            Nome: 'RIO NOVO',
            TipoEstacao: 'Fluviométrica',
            TipoEstacaoCodigo: 1,
            Operando: 'Sim',
            Latitude: -10.548612,
            Longitude: -46.758944,
            Bacia: 'RIO TOCANTINS',
            Rio: 'RIO NOVO',
            UF: 'TOCANTINS',
            Municipio: 'MATEIROS',
            EstacaoTelemetrica: 'Sim',
            OperadoraSigla: 'SEMARH-TO',
            OperadoraRoteiro: 99,
            CodigoAdicional: 'INTERNO',
          },
        },
        {
          attributes: {
            Codigo: 1046007,
            Nome: 'POVOADO PRATA',
            TipoEstacao: 'Pluviométrica',
            TipoEstacaoCodigo: 2,
            Operando: 'Não',
            Latitude: -10.1314,
            Longitude: -46.4892,
            Bacia: 'RIO SÃO FRANCISCO',
            Rio: '',
            UF: 'TOCANTINS',
            Municipio: 'SÃO FÉLIX DO TOCANTINS',
            EstacaoTelemetrica: 'Não',
          },
        },
        {
          attributes: {
            Codigo: 22735056,
            Nome: 'PONTE ALTA',
            TipoEstacao: 'Fluviométrica',
            TipoEstacaoCodigo: 1,
            Operando: 'Sim',
            Latitude: -10.7406,
            Longitude: -47.5361,
            Bacia: 'RIO TOCANTINS',
            Rio: 'RIO PONTE ALTA',
            UF: 'TOCANTINS',
            Municipio: 'PONTE ALTA DO TOCANTINS',
            EstacaoTelemetrica: 'Sim',
          },
        },
        // Vizinho fora dos 3 municipios do Jalapao
        {
          attributes: {
            Codigo: 1047001,
            Nome: 'NOVO ACORDO',
            TipoEstacao: 'Pluviométrica',
            TipoEstacaoCodigo: 2,
            Operando: 'Sim',
            Latitude: -9.9606,
            Longitude: -47.6747,
            Bacia: 'RIO TOCANTINS',
            Rio: '',
            UF: 'TOCANTINS',
            Municipio: 'NOVO ACORDO',
            EstacaoTelemetrica: 'Não',
          },
        },
        // Erro cadastral ANA: marcada como Sao Felix do Tocantins, mas em -13.53 (sul do TO)
        {
          attributes: {
            Codigo: 1348002,
            Nome: 'PCH ENGENHO NOVO SÃO FÉLIX',
            TipoEstacao: 'Pluviométrica',
            TipoEstacaoCodigo: 2,
            Operando: 'Não',
            Latitude: -13.5331,
            Longitude: -48.1381,
            Bacia: 'RIO TOCANTINS',
            Rio: '',
            UF: 'TOCANTINS',
            Municipio: 'SÃO FÉLIX DO TOCANTINS',
            EstacaoTelemetrica: 'Não',
          },
        },
      ],
    };

    const res = mod.processarEstacoesAna(resposta, { referencia: ref, ttlHoras: 720 });
    assert.equal(res.registrosBrutosLidos, 5);
    assert.equal(res.descartadasOutroMunicipio, 1);
    assert.equal(res.descartadasForaBbox, 1);
    assert.equal(res.payload.resumo.totalEstacoes, 3);
    assert.deepEqual(res.payload.resumo.porMunicipio, {
      '1712702': 1,
      '1717909': 1,
      '1720150': 1,
    });
    assert.deepEqual(res.payload.resumo.porTipo, {
      fluviometrica: 2,
      pluviometrica: 1,
      telemetrica: 2,
    });
    assert.deepEqual(res.payload.resumo.operando, { sim: 2, nao: 1, desconhecido: 0 });
    assert.equal(res.payload.telemetria.disponivel, false);
    assert.match(res.payload.telemetria.motivo, /HidroWebService/);

    const rioNovo = res.payload.estacoes.find((e) => e.codigo === '22670000');
    assert.ok(rioNovo);
    assert.equal(rioNovo.coordenadaAproximada.lat, -10.549);
    assert.equal(rioNovo.coordenadaAproximada.lon, -46.759);
    assert.equal(rioNovo.coordenadaAproximada.precisaoCasas, 3);

    // Garantia estrita de allowlist: campos operacionais nao vazam
    for (const proibido of ['OperadoraSigla', 'OperadoraRoteiro', 'CodigoAdicional', 'SEMARH-TO', 'INTERNO']) {
      assert.equal(res.texto.includes(proibido), false, `saida nao pode conter ${proibido}`);
    }
  });

  it('rejeita erro ArcGIS, resposta truncada, codigo duplicado, tipo implausivel, vazio, campo proibido e teto de tamanho', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    const ref = new Date('2026-12-30T17:00:00.000Z');
    const estacaoBase = {
      attributes: {
        Codigo: 22670000,
        Nome: 'RIO NOVO',
        TipoEstacao: 'Fluviométrica',
        TipoEstacaoCodigo: 1,
        Operando: 'Sim',
        Latitude: -10.5486,
        Longitude: -46.7589,
        Bacia: 'RIO TOCANTINS',
        Rio: 'RIO NOVO',
        UF: 'TOCANTINS',
        Municipio: 'MATEIROS',
        EstacaoTelemetrica: 'Sim',
      },
    };

    // 1) Erro retornado pelo ArcGIS
    assert.throws(
      () => mod.processarEstacoesAna({ error: { code: 500, message: 'Service unavailable' } }, { referencia: ref }),
      /erro retornado pelo servico ANA\/SNIRH/,
    );

    // 2) Resposta truncada
    assert.throws(
      () => mod.processarEstacoesAna({ exceededTransferLimit: true, features: [estacaoBase] }, { referencia: ref }),
      /truncada/,
    );

    // 3) Codigo duplicado
    assert.throws(
      () => mod.processarEstacoesAna({ features: [estacaoBase, estacaoBase] }, { referencia: ref }),
      /codigo de estacao ANA duplicado/,
    );

    // 4) Tipo implausivel
    assert.throws(
      () =>
        mod.processarEstacoesAna(
          {
            features: [
              {
                attributes: { ...estacaoBase.attributes, TipoEstacao: 'Desconhecida', TipoEstacaoCodigo: 99 },
              },
            ],
          },
          { referencia: ref },
        ),
      /tipo de estacao ANA implausivel/,
    );

    // 5) Lista vazia apos filtragem
    assert.throws(
      () => mod.processarEstacoesAna({ features: [] }, { referencia: ref }),
      /sem estacoes no recorte Jalapao/,
    );

    const valido = mod.processarEstacoesAna({ features: [estacaoBase] }, { referencia: ref }).payload;

    // 6) Campo proibido injetado
    const comSegredo = structuredClone(valido) as unknown as Record<string, unknown>;
    comSegredo.token = 'nao-permitido';
    assert.throws(() => mod.validarInventarioAna(comSegredo), /campo proibido/);

    // 7) Acima do teto de tamanho
    assert.throws(() => mod.validarInventarioAna(valido, { maxBytes: 100 }), /arquivo acima de 100 bytes/);
  });
});
