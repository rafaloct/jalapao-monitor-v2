// T15: captacao real dos limites publicos de UCs federais (ICMBio/INDE)
// relevantes ao Jalapao (Mateiros, Sao Felix do Tocantins, Ponte Alta do
// Tocantins e entorno imediato do Mosaico Jalapao).
// Uso: node scripts/captar-icmbio.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const CAMADA_ICMBIO = 'ICMBio:limiteucsfederais_a';
export const BBOX_JALAPAO = '-48.6,-12.9,-45.5,-9.5,CRS:84';
export const URL_ICMBIO =
  'https://geoservicos.inde.gov.br/geoserver/ICMBio/ows' +
  '?service=WFS&version=2.0.0&request=GetFeature' +
  `&typeNames=${encodeURIComponent(CAMADA_ICMBIO)}` +
  '&outputFormat=application/json' +
  '&srsName=EPSG:4326' +
  `&bbox=${BBOX_JALAPAO}`;

export const MAX_BYTES = 200_000;
export const TOLERANCIA_GRAUS = 0.0005; // ~55 m no equador; preserva contorno regional
export const CASAS_DECIMAIS = 5; // ~1.1 m

// Limites plausiveis para Jalapao e entorno imediato (TO/BA/MA/PI).
const LIMITE_COORD = {
  minLon: -52,
  maxLon: -42,
  minLat: -16,
  maxLat: -6,
};

const MUNICIPIOS_ALVO = [
  'MATEIROS',
  'SAO FELIX DO TOCANTINS',
  'PONTE ALTA DO TOCANTINS',
];

const CAMPOS_PUBLICOS = [
  'cd_cnuc',
  'nome_uc',
  'categoria',
  'grupo',
  'esfera',
  'uf',
  'municipio',
  'ha_total',
  'cria_ano',
  'cria_ato',
  'ppgr',
  'org_gestor',
];

function normalizarTexto(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function ehUcJalapao(properties) {
  const mun = normalizarTexto(properties?.municipio);
  const ppgr = normalizarTexto(properties?.ppgr);
  if (ppgr.includes('MOSAICO JALAPAO')) return true;
  return MUNICIPIOS_ALVO.some((alvo) => mun.includes(alvo));
}

function arredondar(n) {
  const fator = 10 ** CASAS_DECIMAIS;
  return Math.round(n * fator) / fator;
}

function distanciaPontoSegmento(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) {
    return Math.hypot(p[0] - a[0], p[1] - a[1]);
  }
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)),
  );
  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  return Math.hypot(p[0] - projX, p[1] - projY);
}

function douglasPeucker(pontos, tolerancia) {
  if (pontos.length <= 2) return pontos;
  const manter = new Uint8Array(pontos.length);
  manter[0] = 1;
  manter[pontos.length - 1] = 1;

  const pilha = [[0, pontos.length - 1]];
  while (pilha.length > 0) {
    const [inicio, fim] = pilha.pop();
    let maxDist = -1;
    let idxMax = -1;
    for (let i = inicio + 1; i < fim; i++) {
      const dist = distanciaPontoSegmento(pontos[i], pontos[inicio], pontos[fim]);
      if (dist > maxDist) {
        maxDist = dist;
        idxMax = i;
      }
    }
    if (maxDist > tolerancia && idxMax !== -1) {
      manter[idxMax] = 1;
      pilha.push([inicio, idxMax], [idxMax, fim]);
    }
  }

  const out = [];
  for (let i = 0; i < pontos.length; i++) {
    if (manter[i]) out.push(pontos[i]);
  }
  return out;
}

function validarPonto(ponto, contexto) {
  if (!Array.isArray(ponto) || ponto.length < 2) {
    throw new Error(`coordenada invalida em ${contexto}`);
  }
  const [lon, lat] = ponto;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new Error(`coordenada nao finita em ${contexto}`);
  }
  if (
    lon < LIMITE_COORD.minLon ||
    lon > LIMITE_COORD.maxLon ||
    lat < LIMITE_COORD.minLat ||
    lat > LIMITE_COORD.maxLat
  ) {
    throw new Error(`coordenada fora do recorte plausivel em ${contexto}: [${lon}, ${lat}]`);
  }
  return [arredondar(lon), arredondar(lat)];
}

export function simplificarAnel(anel, tolerancia = TOLERANCIA_GRAUS, contexto = 'anel') {
  if (!Array.isArray(anel) || anel.length < 4) {
    throw new Error(`anel degenerado em ${contexto}: ${anel?.length ?? 0} pontos`);
  }
  const limpo = anel.map((pt) => validarPonto(pt, contexto));

  // Garante fechamento do anel antes da simplificacao.
  const primeiro = limpo[0];
  const ultimo = limpo[limpo.length - 1];
  if (primeiro[0] !== ultimo[0] || primeiro[1] !== ultimo[1]) {
    limpo.push([primeiro[0], primeiro[1]]);
  }

  if (tolerancia <= 0 || limpo.length <= 5) {
    return limpo;
  }

  // Divide o anel fechado no vertice mais distante do inicio para aplicar
  // Douglas-Peucker sem colapsar o fechamento (inicio === fim).
  const abertos = limpo.slice(0, -1);
  let idxDistante = 1;
  let maxDist = -1;
  for (let i = 1; i < abertos.length; i++) {
    const d = Math.hypot(abertos[i][0] - abertos[0][0], abertos[i][1] - abertos[0][1]);
    if (d > maxDist) {
      maxDist = d;
      idxDistante = i;
    }
  }

  const metade1 = douglasPeucker(abertos.slice(0, idxDistante + 1), tolerancia);
  const metade2 = douglasPeucker([...abertos.slice(idxDistante), abertos[0]], tolerancia);
  const combinado = [...metade1.slice(0, -1), ...metade2];

  // Nunca degenera um poligono valido em menos de 4 pontos (3 vertices + fechamento).
  if (combinado.length < 4) {
    return limpo;
  }
  return combinado;
}

function processarGeometria(geometry, contexto, tolerancia) {
  if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) {
    throw new Error(`geometria nao suportada em ${contexto}: ${geometry?.type ?? 'ausente'}`);
  }
  if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) {
    throw new Error(`coordenadas vazias em ${contexto}`);
  }

  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: geometry.coordinates.map((anel, idx) =>
        simplificarAnel(anel, tolerancia, `${contexto}[anel ${idx}]`),
      ),
    };
  }

  return {
    type: 'MultiPolygon',
    coordinates: geometry.coordinates.map((poly, pIdx) => {
      if (!Array.isArray(poly) || poly.length === 0) {
        throw new Error(`poligono vazio em ${contexto}[${pIdx}]`);
      }
      return poly.map((anel, aIdx) =>
        simplificarAnel(anel, tolerancia, `${contexto}[poly ${pIdx}, anel ${aIdx}]`),
      );
    }),
  };
}

function sanitizarPropriedades(props) {
  const nome = String(props?.nome_uc ?? '').trim();
  const categoria = String(props?.categoria ?? '').trim();
  if (!nome) throw new Error('feature sem nome_uc');
  if (!categoria) throw new Error(`feature "${nome}" sem categoria`);

  const esfera = normalizarTexto(props?.esfera);
  if (esfera && esfera !== 'FEDERAL') {
    throw new Error(`feature "${nome}" fora da esfera federal: ${props.esfera}`);
  }

  const limpas = {};
  for (const campo of CAMPOS_PUBLICOS) {
    if (props && props[campo] !== undefined && props[campo] !== null && props[campo] !== '') {
      limpas[campo] = props[campo];
    }
  }
  return limpas;
}

export function processarGeoJsonIcmbio(
  geo,
  { tolerancia = TOLERANCIA_GRAUS, maxBytes = MAX_BYTES } = {},
) {
  if (!geo || geo.type !== 'FeatureCollection' || !Array.isArray(geo.features)) {
    throw new Error('nao e FeatureCollection');
  }

  const relevantes = geo.features.filter((f) => ehUcJalapao(f?.properties));
  if (relevantes.length === 0) {
    throw new Error('nenhuma UC federal relevante ao Jalapao encontrada');
  }

  const features = relevantes
    .map((f, idx) => {
      const properties = sanitizarPropriedades(f.properties);
      const geometry = processarGeometria(
        f.geometry,
        properties.nome_uc || `feature_${idx}`,
        tolerancia,
      );
      return {
        type: 'Feature',
        properties,
        geometry,
      };
    })
    .sort((a, b) =>
      String(a.properties.cd_cnuc || a.properties.nome_uc).localeCompare(
        String(b.properties.cd_cnuc || b.properties.nome_uc),
      ),
    );

  const saida = {
    type: 'FeatureCollection',
    features,
  };

  const texto = JSON.stringify(saida);
  if (texto.length > maxBytes) {
    throw new Error(`arquivo acima de ${maxBytes} bytes: ${texto.length}`);
  }

  return { geojson: saida, texto };
}

async function main() {
  const res = await fetch(URL_ICMBIO, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error('ICMBio/INDE HTTP ' + res.status);

  const bruto = await res.text();
  let geo;
  try {
    geo = JSON.parse(bruto);
  } catch {
    throw new Error('resposta ICMBio/INDE nao e JSON valido: ' + bruto.slice(0, 200));
  }

  const { geojson, texto } = processarGeoJsonIcmbio(geo);

  mkdirSync('hub/public/geo', { recursive: true });
  writeFileSync('hub/public/geo/icmbio-uc-jalapao.geojson', texto);

  const manifest = {
    fonte: 'icmbio-uc',
    camada: CAMADA_ICMBIO,
    url: URL_ICMBIO,
    capturado_em: new Date().toISOString(),
    features: geojson.features.length,
    ucs: geojson.features.map((f) => f.properties.nome_uc),
    bytes_brutos: bruto.length,
    bytes: texto.length,
    tolerancia_graus: TOLERANCIA_GRAUS,
    sha256: createHash('sha256').update(texto).digest('hex'),
    atribuicao: 'ICMBio - Limites das UCs Federais',
  };
  writeFileSync('hub/public/geo/manifest-icmbio.json', JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
