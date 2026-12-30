// T14: captacao real da malha municipal IBGE (TO, qualidade minima).
// Uso: node scripts/captar-ibge.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const URL_IBGE =
  'https://servicodados.ibge.gov.br/api/v3/malhas/estados/17?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio';
const res = await fetch(URL_IBGE);
if (!res.ok) throw new Error('IBGE HTTP ' + res.status);
const geo = await res.json();
if (geo.type !== 'FeatureCollection') throw new Error('nao e FeatureCollection');
const codigos = new Set(geo.features.map((f) => f.properties?.codarea));
for (const esperado of ['1712702', '1720259', '1717909']) {
  if (!codigos.has(esperado)) throw new Error('codarea ausente: ' + esperado);
}
if (geo.features.length !== 139) {
  throw new Error('features=' + geo.features.length + ' esperado 139');
}
const texto = JSON.stringify(geo);
if (texto.length > 250000) throw new Error('arquivo acima de 250KB: ' + texto.length);
mkdirSync('hub/public/geo', { recursive: true });
writeFileSync('hub/public/geo/ibge-municipios-to.geojson', texto);
const manifest = {
  fonte: 'ibge-malha-municipal',
  url: URL_IBGE,
  capturado_em: new Date().toISOString(),
  features: geo.features.length,
  bytes: texto.length,
  sha256: createHash('sha256').update(texto).digest('hex'),
  atribuicao: 'IBGE - Malha Municipal',
};
writeFileSync('hub/public/geo/manifest-ibge.json', JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest));
