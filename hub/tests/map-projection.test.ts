import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import type { PlaceWithStats } from '../src/lib/types';
import {
  projectMapMarkers,
  buildMapProjectionEnvelope,
  isMapMarkerEligible,
  projectHospitalityMarkers,
  hospitalityNeedingCoordinates,
} from '../src/lib/map-projection';
import { MAP_PUBLIC_PLACES } from '../src/lib/map-public-places';
import { getCapacityLevel } from '../src/lib/places-service';

/**
 * Aceite MAP-01 — critérios M1/M2 da spec `docs/contracts/park-map.md` §6.
 *
 * M1 — atrativo restrito/comunitário-pendente NUNCA aparece (regressão CLPI);
 *      ≥15 atrativos públicos elegíveis na curadoria v1.
 * M2 — payload da projeção contém somente id opaco/nome/tipo/slug/lat-lon/
 *      faixa/estado; geometrias estáticas são assets separados.
 */

function makePlace(overrides: Partial<PlaceWithStats> = {}): PlaceWithStats {
  const capacityTotal = overrides.capacity_total ?? 10;
  const currentOccupancy = overrides.currentOccupancy ?? 2;
  const occupancyRatio =
    overrides.occupancyRatio ?? (capacityTotal > 0 ? currentOccupancy / capacityTotal : 0);
  const capacityDaily = overrides.capacityDaily !== undefined ? overrides.capacityDaily : 100;
  const todayPax = overrides.todayPax ?? 30;
  const dailyQuotaRatio =
    overrides.dailyQuotaRatio !== undefined
      ? overrides.dailyQuotaRatio
      : capacityDaily && capacityDaily > 0
        ? todayPax / capacityDaily
        : null;

  return {
    id: overrides.id ?? 'plc_default',
    name: overrides.name ?? 'Fervedouro do Ceiça',
    type: overrides.type ?? 'fervedouro',
    latitude: overrides.latitude ?? -10.37213,
    longitude: overrides.longitude ?? -46.52358,
    capacity_total: capacityTotal,
    owner_name: 'Operador Local',
    contact_phone: '',
    status: overrides.status ?? 'active',
    description: '',
    operating_hours: overrides.operating_hours ?? '08:00-17:00',
    created_at_v2: '2026-01-01T12:00:00.000Z',
    approved_at: '2026-01-02T12:00:00.000Z',
    community_approval_status: overrides.community_approval_status,
    community_approved_by: overrides.community_approved_by,
    community_approved_at: overrides.community_approved_at,
    requires_community_approval: overrides.requires_community_approval,
    public_layer_visibility: overrides.public_layer_visibility,
    currentOccupancy,
    peopleOnSite: currentOccupancy,
    occupancyRatio,
    todayPax,
    todayVisitsCount: overrides.todayVisitsCount ?? 5,
    avgDurationMinutes: 20,
    avgDurationSamples: 0,
    dailyTurnover: capacityTotal > 0 ? todayPax / capacityTotal : 0,
    capacityLevel: overrides.capacityLevel ?? getCapacityLevel(occupancyRatio, dailyQuotaRatio),
    capacityDaily,
    dailyQuotaRatio,
    capacityShifts: overrides.capacityShifts ?? [],
    capacitySourceNorm: null,
    capacityStatus: 'estimativa_operacional',
    managingAuthority: overrides.managingAuthority ?? 'privado',
    communityApprovalStatus: overrides.communityApprovalStatus ?? 'not_required',
    capacityVersion: 1,
    maxPaxPerGuide: 10,
  };
}

describe('MAP-01 projeção de marcadores — elegibilidade', () => {
  it('atrativo curado tier-1 ativo aparece com coordenadas reais', () => {
    const markers = projectMapMarkers([makePlace({ id: 'x1' })]);
    assert.equal(markers.length, 1);
    assert.equal(markers[0].slug, 'fervedouro-da-ceica');
    assert.equal(markers[0].lat, -10.37213);
    assert.equal(markers[0].lon, -46.52358);
  });

  it('M1 regressão CLPI — pendente NUNCA aparece mesmo curado tier-1', () => {
    // Memorial Mumbuca é tier-1 curado, mas CLPI pendente → fora (caso real).
    const memorial = makePlace({
      id: 'memorial',
      name: 'Memorial Quilombo Mumbuca Capim Dourado',
      type: 'atrativo_cultural',
      requires_community_approval: true,
      communityApprovalStatus: 'pending',
    });
    assert.equal(isMapMarkerEligible(memorial), false);
    assert.equal(projectMapMarkers([memorial]).length, 0);
  });

  it('M1 regressão CLPI — rejeitado NUNCA aparece', () => {
    const p = makePlace({ communityApprovalStatus: 'rejected', requires_community_approval: true });
    assert.equal(projectMapMarkers([p]).length, 0);
  });

  it('M1 — visibilidade restricted_community NUNCA aparece', () => {
    const p = makePlace({ public_layer_visibility: 'restricted_community' });
    assert.equal(projectMapMarkers([p]).length, 0);
  });

  it('M1 — visibilidade blocked_private_residence NUNCA aparece', () => {
    const p = makePlace({ public_layer_visibility: 'blocked_private_residence' });
    assert.equal(projectMapMarkers([p]).length, 0);
  });

  it('M1 — barreira_controle NUNCA aparece mesmo curada', () => {
    // Recepção Naturatins está na lista tier-1 mas é barreira → fora sempre.
    const barreira = makePlace({
      id: 'b1',
      name: 'Recepção e Controle das Dunas Naturatins',
      type: 'barreira_controle',
    });
    assert.equal(projectMapMarkers([barreira]).length, 0);
  });

  it('M1 — place inativo nunca aparece', () => {
    const p = makePlace({ status: 'inactive' as PlaceWithStats['status'] });
    assert.equal(projectMapMarkers([p]).length, 0);
  });

  it('atrativo NÃO curado e sem aprovação de governança fica fora (dúvida → omissão)', () => {
    const p = makePlace({ id: 'z9', name: 'Bar do Zé Sem Coordenada Pública' });
    assert.equal(projectMapMarkers([p]).length, 0);
  });

  it('public_approved explícito entra mesmo fora da curadoria (forward-compatible)', () => {
    const p = makePlace({
      id: 'loja1',
      name: 'Lojinha Artesanato Aprovado Pela Governanca',
      public_layer_visibility: 'public_approved',
    });
    assert.equal(isMapMarkerEligible(p), true);
    assert.equal(projectMapMarkers([p]).length, 1);
  });

  it('coordenada inválida/ausente nunca vaza no mapa', () => {
    const p = makePlace({ latitude: NaN, longitude: undefined as unknown as number });
    assert.equal(projectMapMarkers([p]).length, 0);
  });
});

describe('MAP-01 projeção — shape do payload (M2)', () => {
  it('marcador expõe somente os campos permitidos', () => {
    const envelope = buildMapProjectionEnvelope([makePlace({ id: 'x1' })]);
    assert.equal(envelope.schema_version, 'geo.map_projection.v1');
    const keys = Object.keys(envelope.markers[0]).sort();
    assert.deepEqual(keys, [
      'clusterId',
      'flowBand',
      'lat',
      'lon',
      'name',
      'operatingState',
      'placeId',
      'situation',
      'slug',
      'type',
    ]);
    const serialized = JSON.stringify(envelope);
    assert.ok(!serialized.includes('tablet'));
    assert.ok(!serialized.includes('token'));
    assert.ok(!serialized.includes('owner_name'));
    assert.ok(!serialized.includes('contact_phone'));
  });

  it('M1 — curadoria v1 cobre ≥15 atrativos públicos (aceite de volume)', () => {
    assert.ok(
      MAP_PUBLIC_PLACES.length >= 15,
      `curadoria com ${MAP_PUBLIC_PLACES.length} < 15 — M1 falho`,
    );
  });

  it('faixa de fluxo reflete ocupação viva (coerência M5 com a lista)', () => {
    const lotado = makePlace({ id: 'l1', currentOccupancy: 10, occupancyRatio: 1 });
    const markers = projectMapMarkers([lotado]);
    assert.equal(markers[0].flowBand, 'at_limit');
    assert.equal(markers[0].operatingState, 'full');
  });
});

describe('MAP-01 geometrias estáticas — integridade dos assets', () => {
  const geoDir = path.join(process.cwd(), 'public', 'geo');

  it('divisa do PEJ é polígono fechado dentro da região do território', () => {
    const pej = JSON.parse(fs.readFileSync(path.join(geoDir, 'pej_boundary_v1.geojson'), 'utf-8'));
    assert.equal(pej.schema_version, 'geo.pej_boundary.v1');
    const ring = pej.features[0].geometry.coordinates[0];
    assert.deepEqual(ring[0], ring[ring.length - 1], 'anel deve fechar');
    const lats = ring.map((c: number[]) => c[1]);
    assert.ok(Math.min(...lats) < -10.3 && Math.max(...lats) > -10.3, 'centro do parque coberto');
  });

  it('estradas classificadas por superfície com refs TO presentes', () => {
    const roads = JSON.parse(fs.readFileSync(path.join(geoDir, 'jalapao_roads_v1.geojson'), 'utf-8'));
    assert.equal(roads.schema_version, 'geo.jalapao_roads.v1');
    const refs = new Set(roads.features.map((f: { properties: { ref?: string } }) => f.properties.ref).filter(Boolean));
    assert.ok(refs.has('TO-030') && refs.has('TO-110') && refs.has('TO-255'), 'refs principais presentes');
    const classes = new Set(roads.features.map((f: { properties: { surface_class: string } }) => f.properties.surface_class));
    assert.ok(classes.has('asfalto') && classes.has('terra'), 'classificação de superfície presente');
  });

  it('assets do hub são espelho exato de data/geo (fonte versionada)', () => {
    for (const name of ['pej_boundary_v1.geojson', 'jalapao_roads_v1.geojson']) {
      const hubCopy = fs.readFileSync(path.join(geoDir, name));
      const source = fs.readFileSync(path.join(process.cwd(), '..', 'data', 'geo', name));
      assert.ok(hubCopy.equals(source), `${name} divergente do artefato fonte`);
    }
  });
});


describe('Camada hospedagem e gastronomia (2026-12-14)', () => {
  const pousada = (id: string, lat: number, lon: number, extra: Partial<PlaceWithStats> = {}) =>
    makePlace({ id, name: `Pousada ${id}`, type: 'pousada', latitude: lat, longitude: lon, ...extra });
  const centro = { lat: -10.546, lon: -46.417 };

  it('pousada/restaurante ativo com coordenada própria aparece', () => {
    const out = projectHospitalityMarkers([
      pousada('a', -10.61, -46.3),
      makePlace({ id: 'r', name: 'Restaurante R', type: 'restaurante', latitude: -10.7, longitude: -46.2 }),
    ]);
    assert.deepEqual(out.map((m) => [m.placeId, m.type]), [['a', 'pousada'], ['r', 'restaurante']]);
  });

  it('coordenada repetida em 3+ cadastros (centro da cidade) fica fora e vai para correção', () => {
    const places = [
      pousada('c1', centro.lat, centro.lon),
      pousada('c2', centro.lat, centro.lon),
      pousada('c3', centro.lat + 0.0001, centro.lon),
      pousada('ok', -10.61, -46.3),
    ];
    assert.deepEqual(projectHospitalityMarkers(places).map((m) => m.placeId), ['ok']);
    assert.deepEqual(
      hospitalityNeedingCoordinates(places).map((p) => p.id).sort(),
      ['c1', 'c2', 'c3'],
    );
  });

  it('atrativo nunca entra na camada; residência privada e inativo ficam fora', () => {
    const out = projectHospitalityMarkers([
      makePlace({ id: 'f', type: 'fervedouro' }),
      pousada('priv', -10.6, -46.3, { public_layer_visibility: 'blocked_private_residence' }),
      pousada('arq', -10.62, -46.31, { status: 'archived' }),
    ]);
    assert.deepEqual(out, []);
  });

  it('atrativos continuam fora dos marcadores de hospedagem e vice-versa', () => {
    const markers = projectMapMarkers([pousada('a', -10.61, -46.3)]);
    assert.equal(markers.length, 0);
  });
});
