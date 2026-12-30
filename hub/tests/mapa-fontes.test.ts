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

const quadradoJalapao = [
  [-46.8, -10.6],
  [-46.4, -10.6],
  [-46.4, -10.2],
  [-46.8, -10.2],
  [-46.8, -10.6],
];

describe('registro de fontes do mapa (T13/T15)', () => {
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
