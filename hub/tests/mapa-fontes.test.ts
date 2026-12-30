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
  URL_HIDROWEB_BASE: string;
  URL_HIDROWEB_OAUTH: string;
  URL_HIDROWEB_TELEMETRIA: string;
  ENV_ANA_IDENTIFICADOR: string;
  ENV_ANA_SENHA: string;
  TTL_HORAS: number;
  TELEMETRIA_TTL_HORAS: number;
  ARQUIVO_TELEMETRIA_SAIDA: string;
  ARQUIVO_TELEMETRIA_MANIFESTO: string;
  CASAS_COORDENADA: number;
  CHAVES_PROIBIDAS: Set<string>;
  MUNICIPIOS_JALAPAO: ReadonlyArray<{ ibge: string; nome: string; uf: string }>;
  montarUrlConsultaAna: () => string;
  formatarDataBuscaBRT: (referencia?: Date) => string;
  montarUrlTelemetriaEstacao: (
    codigo: string,
    opts?: { referencia?: Date; dataBusca?: string; tipoFiltroData?: string; range?: string },
  ) => string;
  lerCredenciaisHidroweb: (env?: Record<string, string | undefined>) => { identificador: string; senha: string } | null;
  sanitizarTextoSeguro: (texto: string, segredos?: string[]) => string;
  verificarSemVazamentoSegredo: (texto: string, segredos?: string[]) => void;
  selecionarEstacoesTelemetricasOperando: (estacoes: InventarioAna['estacoes']) => {
    selecionadas: InventarioAna['estacoes'];
    ignoradasConvencionais: number;
    ignoradasInativas: number;
  };
  obterTokenHidroweb: (opts: {
    identificador: string;
    senha: string;
    fetchFn?: (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  }) => Promise<string>;
  validarInventarioAna: (
    payload: unknown,
    opts?: { maxBytes?: number },
  ) => { payload: InventarioAna; texto: string; bytes: number };
  validarTelemetriaAna: (
    payload: unknown,
    opts?: { maxBytes?: number; segredos?: string[] },
  ) => { payload: Record<string, unknown>; texto: string; bytes: number };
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
  captarTelemetriaAna: (opts: {
    inventario: Pick<InventarioAna, 'estacoes'>;
    env?: Record<string, string | undefined>;
    fetchFn?: (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
    sleepFn?: (ms: number) => Promise<void>;
    referencia?: Date;
    ttlHoras?: number;
    janelaHoras?: number;
    maxBytes?: number;
    concorrencia?: number;
  }) => Promise<{
    disponivel: boolean;
    motivo?: string;
    payload?: {
      fonte: string;
      acesso: string;
      ttlHoras: number;
      janelaHoras: number;
      geradoEm: string;
      validoAte: string;
      resumo: {
        estacoesConsultadas: number;
        estacoesComDados: number;
        estacoesSemDados: number;
        estacoesComFalha: number;
        ignoradasConvencionais: number;
        ignoradasInativas: number;
        ultimaMedicaoUtc: string | null;
        porMunicipio: Record<
          string,
          {
            nome: string;
            estacoesConsultadas: number;
            estacoesComDados: number;
            chuvaMedia24hMm: number | null;
            chuvaMax24hMm: number | null;
            ultimaMedicaoUtc: string | null;
          }
        >;
      };
      estacoes: Array<{
        codigo: string;
        status: string;
        totalMedicoesJanela: number;
        chuva24hMm: number | null;
        chuva72hMm: number | null;
        ultimaCotaCm: number | null;
        ultimaVazaoM3s: number | null;
        ultimaMedicaoUtc: string | null;
      }>;
    };
    texto?: string;
    bytes?: number;
    manifest?: Record<string, unknown>;
    manifestTexto?: string;
  }>;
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

describe('captacao ANA telemetria HidroWebService OAuth (Lote B): mocks e anti-vazamento', () => {
  const estacoesMock: InventarioAna['estacoes'] = [
    {
      codigo: '1046003',
      nome: 'RIO NOVO',
      tipo: 'pluviometrica',
      telemetrica: true,
      municipio: { ibge: '1712702', nome: 'Mateiros', uf: 'TO' },
      rio: null,
      bacia: 'RIO TOCANTINS',
      operando: true,
      situacao: 'operando',
      coordenadaAproximada: { lat: -10.549, lon: -46.759, precisaoCasas: 3 },
    },
    {
      codigo: '22670000',
      nome: 'PONTE ALTA',
      tipo: 'fluviometrica',
      telemetrica: true,
      municipio: { ibge: '1717909', nome: 'Ponte Alta do Tocantins', uf: 'TO' },
      rio: 'RIO PONTE ALTA',
      bacia: 'RIO TOCANTINS',
      operando: true,
      situacao: 'operando',
      coordenadaAproximada: { lat: -10.744, lon: -47.535, precisaoCasas: 3 },
    },
    {
      codigo: '1046001',
      nome: 'MATEIROS CONVENCIONAL',
      tipo: 'pluviometrica',
      telemetrica: false,
      municipio: { ibge: '1712702', nome: 'Mateiros', uf: 'TO' },
      rio: null,
      bacia: 'RIO TOCANTINS',
      operando: true,
      situacao: 'operando',
      coordenadaAproximada: { lat: -10.546, lon: -46.419, precisaoCasas: 3 },
    },
    {
      codigo: '22510099',
      nome: 'TELEMETRICA INATIVA',
      tipo: 'fluviometrica',
      telemetrica: true,
      municipio: { ibge: '1720150', nome: 'São Félix do Tocantins', uf: 'TO' },
      rio: 'RIO SONO',
      bacia: 'RIO TOCANTINS',
      operando: false,
      situacao: 'inativa',
      coordenadaAproximada: { lat: -10.165, lon: -46.658, precisaoCasas: 3 },
    },
  ];

  // Montado dinamicamente para testar o detector de JWT sem literal estatico.
  const tokenMock = [
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
    'eyJzdWIiOiJ0ZXN0ZS1vZmZsaW5lLW1vY2sifQ',
    'assinatura_ficticia_teste_offline_01',
  ].join('.');

  const noSleep = async () => {};

  it('degrada explicitamente sem env (disponivel=false) e nao chama a rede', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    let chamadas = 0;
    const res = await mod.captarTelemetriaAna({
      inventario: { estacoes: estacoesMock },
      env: {},
      fetchFn: async () => {
        chamadas++;
        throw new Error('nao deveria chamar rede sem credenciais');
      },
    });
    assert.equal(res.disponivel, false);
    assert.match(res.motivo ?? '', /HidroWebService/);
    assert.equal(chamadas, 0);
    assert.equal(mod.ARQUIVO_TELEMETRIA_SAIDA, 'hub/data/geo/ana-telemetria-jalapao.json');
    assert.equal(mod.ARQUIVO_TELEMETRIA_MANIFESTO, 'hub/data/geo/manifest-ana-telemetria.json');
    assert.equal(mod.TELEMETRIA_TTL_HORAS, 48);
  });

  it('trava os parametros exatos do contrato Swagger da HidroinfoanaSerieTelemetricaAdotada/v1 e Data de Busca em BRT', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    // 2026-12-31 01:30 UTC ainda e 2026-12-30 22:30 em America/Sao_Paulo (BRT).
    const viradaUtc = new Date('2026-12-31T01:30:00.000Z');
    assert.equal(mod.formatarDataBuscaBRT(viradaUtc), '2026-12-30');

    const urlStr = mod.montarUrlTelemetriaEstacao('1046003', { referencia: viradaUtc });
    const parsed = new URL(urlStr);

    assert.equal(`${parsed.origin}${parsed.pathname}`, mod.URL_HIDROWEB_TELEMETRIA);
    assert.equal(parsed.searchParams.get('Código da Estação'), '1046003');
    assert.equal(parsed.searchParams.get('Tipo Filtro Data'), 'DATA_LEITURA');
    assert.equal(parsed.searchParams.get('Data de Busca (yyyy-MM-dd)'), '2026-12-30');
    assert.equal(parsed.searchParams.get('Range Intervalo de busca'), 'DIAS_7');

    // Garante codificacao %20 (sem '+' ambiguo) e ausencia dos nomes camelCase que geram HTTP 400
    assert.equal(parsed.search.includes('+'), false);
    assert.equal(parsed.search.includes('%20'), true);
    assert.equal(parsed.searchParams.has('CodigoDaEstacao'), false);
    assert.equal(parsed.searchParams.has('TipoFiltroData'), false);
    assert.equal(parsed.searchParams.has('RangeIntervaloDeBusca'), false);

    // Validacao estrita de parametros invalidos antes de bater na API
    assert.throws(() => mod.montarUrlTelemetriaEstacao('abc'), /codigo de estacao ANA invalido/);
    assert.throws(
      () => mod.montarUrlTelemetriaEstacao('1046003', { tipoFiltroData: 'INVALIDO' }),
      /Tipo Filtro Data invalido/,
    );
    assert.throws(
      () => mod.montarUrlTelemetriaEstacao('1046003', { range: 'DIAS_60' }),
      /Range Intervalo de busca invalido/,
    );
    assert.throws(
      () => mod.montarUrlTelemetriaEstacao('1046003', { dataBusca: '30/12/2026' }),
      /Data de Busca \(yyyy-MM-dd\) invalida/,
    );
  });

  it('autentica uma unica vez via header Identificador/Senha, consulta so telemetricas operando (ignora convencionais e inativas) e agrega 200 + vazio', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    const ref = new Date('2026-12-30T18:00:00.000Z');
    const idTeste = '00000000000191-mock';
    const senhaTeste = 'segredo-mock-nao-vazar-99';
    const chamadas: Array<{ url: string; headers: Record<string, string> }> = [];

    const fetchMock = async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      chamadas.push({ url, headers });
      if (url === mod.URL_HIDROWEB_OAUTH) {
        assert.equal(headers.Identificador, idTeste);
        assert.equal(headers.Senha, senhaTeste);
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 'OK',
              code: 200,
              items: { tokenautenticacao: tokenMock },
            }),
        };
      }
      assert.equal(headers.Authorization, `Bearer ${tokenMock}`);
      assert.equal(url.includes(tokenMock), false, 'token nunca pode ir em querystring');
      assert.equal(url.includes(senhaTeste), false, 'senha nunca pode ir em querystring');

      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get('Tipo Filtro Data'), 'DATA_LEITURA');
      assert.equal(parsed.searchParams.get('Data de Busca (yyyy-MM-dd)'), '2026-12-30');
      assert.equal(parsed.searchParams.get('Range Intervalo de busca'), 'DIAS_7');

      if (parsed.searchParams.get('Código da Estação') === '1046003') {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 'OK',
              code: 200,
              items: [
                {
                  codigoestacao: '1046003',
                  Data_Hora_Medicao: '2026-12-30 14:00:00.0', // 17:00 UTC (dentro 24h)
                  Chuva_Adotada: '12.40',
                  Chuva_Adotada_Status: '0',
                  Cota_Adotada: '145.50',
                  Cota_Adotada_Status: '0',
                  Vazao_Adotada: '42.10',
                  Vazao_Adotada_Status: '0',
                },
                {
                  codigoestacao: '1046003',
                  Data_Hora_Medicao: '2026-12-30 13:00:00.0', // QC=2 (ruim -> descartado)
                  Chuva_Adotada: '999.00',
                  Chuva_Adotada_Status: '2',
                  Cota_Adotada: '999.00',
                  Cota_Adotada_Status: '2',
                  Vazao_Adotada: '999.00',
                  Vazao_Adotada_Status: '2',
                },
                {
                  codigoestacao: '1046003',
                  Data_Hora_Medicao: '2026-12-28 16:00:00.0', // 19:00 UTC (dentro 72h, fora 24h)
                  Chuva_Adotada: '5.60',
                  Chuva_Adotada_Status: '0',
                  Cota_Adotada: '130.00',
                  Cota_Adotada_Status: '0',
                  Vazao_Adotada: '35.00',
                  Vazao_Adotada_Status: '0',
                },
              ],
            }),
        };
      }
      // Estacao 22670000 retorna lista vazia
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'OK', code: 200, items: [] }),
      };
    };

    const res = await mod.captarTelemetriaAna({
      inventario: { estacoes: estacoesMock },
      env: {
        ANA_HIDROWEB_IDENTIFICADOR: idTeste,
        ANA_HIDROWEB_SENHA: senhaTeste,
      },
      fetchFn: fetchMock,
      sleepFn: noSleep,
      referencia: ref,
    });

    assert.equal(res.disponivel, true);
    assert.ok(res.payload && res.texto && res.manifestTexto);

    // 1 chamada OAuth + 2 telemetricas operando (convencional 1046001 e inativa 22510099 ignoradas)
    assert.equal(chamadas.filter((c) => c.url === mod.URL_HIDROWEB_OAUTH).length, 1);
    assert.equal(chamadas.length, 3);
    assert.equal(chamadas.some((c) => c.url.includes('1046001')), false);
    assert.equal(chamadas.some((c) => c.url.includes('22510099')), false);

    assert.equal(res.payload.acesso, 'gestao_servidor');
    assert.equal(res.payload.ttlHoras, 48);
    assert.equal(res.payload.resumo.estacoesConsultadas, 2);
    assert.equal(res.payload.resumo.estacoesComDados, 1);
    assert.equal(res.payload.resumo.estacoesSemDados, 1);
    assert.equal(res.payload.resumo.estacoesComFalha, 0);
    assert.equal(res.payload.resumo.ignoradasConvencionais, 1);
    assert.equal(res.payload.resumo.ignoradasInativas, 1);

    const est1046003 = res.payload.estacoes.find((e) => e.codigo === '1046003');
    assert.equal(est1046003?.status, 'ok');
    assert.equal(est1046003?.chuva24hMm, 12.4);
    assert.equal(est1046003?.chuva72hMm, 18);
    assert.equal(est1046003?.ultimaCotaCm, 145.5);
    assert.equal(est1046003?.ultimaVazaoM3s, 42.1);

    const est22670000 = res.payload.estacoes.find((e) => e.codigo === '22670000');
    assert.equal(est22670000?.status, 'sem_dados');
    assert.equal(est22670000?.chuva24hMm, null);

    // Anti-vazamento em saida e manifesto
    for (const saida of [res.texto, res.manifestTexto]) {
      assert.equal(saida.includes(tokenMock), false);
      assert.equal(saida.includes(idTeste), false);
      assert.equal(saida.includes(senhaTeste), false);
      assert.equal(/Bearer\s+/i.test(saida), false);
      assert.equal(/\beyJ[A-Za-z0-9_-]{8,}\./.test(saida), false);
    }
  });

  it('distingue etapa=oauth vs etapa=serie nos erros sanitizados (401 OAuth, 401 serie, 400 serie) sem vazar credenciais, token ou corpo', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    const idTeste = '00000000000191-mock';
    const senhaTeste = 'segredo-401-nao-vazar';
    const corpoSensivel = `corpo-interno-nao-expor ${tokenMock} ${senhaTeste}`;

    // 1) Falha 401 na etapa OAuth
    await assert.rejects(
      () =>
        mod.captarTelemetriaAna({
          inventario: { estacoes: estacoesMock },
          env: {
            ANA_HIDROWEB_IDENTIFICADOR: idTeste,
            ANA_HIDROWEB_SENHA: senhaTeste,
          },
          fetchFn: async () => ({ ok: false, status: 401, text: async () => corpoSensivel }),
          sleepFn: noSleep,
        }),
      (err: Error) => {
        assert.match(err.message, /^\[etapa=oauth\]/);
        assert.match(err.message, /HTTP 401/);
        assert.equal(err.message.includes(idTeste), false);
        assert.equal(err.message.includes(senhaTeste), false);
        assert.equal(err.message.includes('corpo-interno-nao-expor'), false);
        return true;
      },
    );

    // 2) OAuth OK + falha 401 na etapa serie
    await assert.rejects(
      () =>
        mod.captarTelemetriaAna({
          inventario: { estacoes: estacoesMock },
          env: {
            ANA_HIDROWEB_IDENTIFICADOR: idTeste,
            ANA_HIDROWEB_SENHA: senhaTeste,
          },
          fetchFn: async (url: string) => {
            if (url === mod.URL_HIDROWEB_OAUTH) {
              return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ items: { tokenautenticacao: tokenMock } }),
              };
            }
            return { ok: false, status: 401, text: async () => corpoSensivel };
          },
          sleepFn: noSleep,
        }),
      (err: Error) => {
        assert.match(err.message, /^\[etapa=serie\]/);
        assert.match(err.message, /HTTP 401/);
        assert.equal(err.message.includes(tokenMock), false);
        assert.equal(err.message.includes(senhaTeste), false);
        assert.equal(err.message.includes('corpo-interno-nao-expor'), false);
        return true;
      },
    );

    // 3) OAuth OK + HTTP 400 em todas as estacoes na etapa serie
    await assert.rejects(
      () =>
        mod.captarTelemetriaAna({
          inventario: { estacoes: estacoesMock },
          env: {
            ANA_HIDROWEB_IDENTIFICADOR: idTeste,
            ANA_HIDROWEB_SENHA: senhaTeste,
          },
          fetchFn: async (url: string) => {
            if (url === mod.URL_HIDROWEB_OAUTH) {
              return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ items: { tokenautenticacao: tokenMock } }),
              };
            }
            return { ok: false, status: 400, text: async () => corpoSensivel };
          },
          sleepFn: noSleep,
        }),
      (err: Error) => {
        assert.match(err.message, /^\[etapa=serie\]/);
        assert.match(err.message, /OAuth OK/);
        assert.match(err.message, /HTTP 400/);
        assert.equal(err.message.includes(tokenMock), false);
        assert.equal(err.message.includes(idTeste), false);
        assert.equal(err.message.includes(senhaTeste), false);
        assert.equal(err.message.includes('corpo-interno-nao-expor'), false);
        return true;
      },
    );
  });

  it('trata HTTP 429 parcial (1 estacao rate-limited, outra 200) e falha estritamente se todas derem 429', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    const ref = new Date('2026-12-30T18:00:00.000Z');
    const envMock = {
      ANA_HIDROWEB_IDENTIFICADOR: 'id-429-mock',
      ANA_HIDROWEB_SENHA: 'senha-429-mock',
    };

    // Parcial: 1046003 retorna 429 sempre, 22670000 retorna 200 vazio
    const parcial = await mod.captarTelemetriaAna({
      inventario: { estacoes: estacoesMock },
      env: envMock,
      sleepFn: noSleep,
      referencia: ref,
      fetchFn: async (url: string) => {
        if (url === mod.URL_HIDROWEB_OAUTH) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ items: { tokenautenticacao: tokenMock } }),
          };
        }
        if (new URL(url).searchParams.get('Código da Estação') === '1046003') {
          return { ok: false, status: 429, text: async () => 'Too Many Requests' };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ items: [] }) };
      },
    });
    assert.equal(parcial.disponivel, true);
    assert.equal(parcial.payload?.resumo.estacoesComFalha, 1);
    assert.equal(
      parcial.payload?.estacoes.find((e) => e.codigo === '1046003')?.status,
      'rate_limited',
    );

    // Total: todas as estacoes retornam 429 -> falha estrita sem gravar parcial
    await assert.rejects(
      () =>
        mod.captarTelemetriaAna({
          inventario: { estacoes: estacoesMock },
          env: envMock,
          sleepFn: noSleep,
          referencia: ref,
          fetchFn: async (url: string) => {
            if (url === mod.URL_HIDROWEB_OAUTH) {
              return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ items: { tokenautenticacao: tokenMock } }),
              };
            }
            return { ok: false, status: 429, text: async () => 'Too Many Requests' };
          },
        }),
      /\[etapa=serie\] HidroWebService falhou em todas as 2 estacoes telemetricas \(OAuth OK\): rate_limited\(HTTP 429\)/,
    );
  });

  it('bloqueia CHAVES_PROIBIDAS e vazamento de JWT/Bearer na validacao e sanitizacao', async () => {
    const mod = await importAna(CAPTAR_ANA_URL);
    const limpo = mod.sanitizarTextoSeguro(
      `Erro Authorization: Bearer ${tokenMock} com segredo-abc`,
      ['segredo-abc'],
    );
    assert.equal(limpo.includes(tokenMock), false);
    assert.equal(limpo.includes('segredo-abc'), false);
    assert.match(limpo, /\[REDACTED\]/);

    assert.throws(
      () => mod.verificarSemVazamentoSegredo(`{"x":"${tokenMock}"}`),
      /padrao JWT/,
    );
    assert.throws(
      () => mod.verificarSemVazamentoSegredo('{"x":"Bearer abcdefgh123456"}'),
      /padrao Bearer/,
    );
    assert.throws(
      () => mod.validarTelemetriaAna({ fonte: 'ana-telemetria', tokenautenticacao: 'x' }),
      /campo proibido/,
    );
    assert.throws(
      () => mod.validarTelemetriaAna({ fonte: 'ana-telemetria', leituras: [] }),
      /campo proibido/,
    );
  });
});
