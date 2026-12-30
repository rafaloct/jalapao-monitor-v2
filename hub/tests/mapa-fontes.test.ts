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

const quadradoJalapao = [
  [-46.8, -10.6],
  [-46.4, -10.6],
  [-46.4, -10.2],
  [-46.8, -10.2],
  [-46.8, -10.6],
];

describe('registro de fontes do mapa (T13/T15/T16)', () => {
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

  it('ana-rios permanece planejada (fora de escopo T16)', () => {
    const ana = FONTES_MAPA.find((f) => f.id === 'ana-rios');
    assert.ok(ana);
    assert.equal(ana.estado, 'planejada');
    assert.equal(ana.arquivoLocal, null);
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

