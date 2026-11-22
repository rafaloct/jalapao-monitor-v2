import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import type {
  CommunityApprovalRecord,
  CommunityVaultAsset,
  Place,
} from '../src/lib/types';
import {
  CADASTUR_EXEMPT_ASSOCIATIONS,
  COMMUNITY_ASSOCIATIONS,
  buildCommunityApprovalPayload,
  communityApprovalBadgeLabel,
  filterPublicSafePlaces,
  isCadasturExemptAssociation,
  requiresCommunityApproval,
  validatePendingToActiveTransition,
} from '../src/lib/clpi-governance';
import {
  AWS_WORM_ALIGNMENT,
  COMMUNITY_VAULT_POLICY,
  COMMUNITY_VAULT_POLICY_VERSION,
  buildWormObjectKey,
  isPublicLayerForbiddenAsset,
  sanitizeCommunityGeoJsonForPublicLayer,
  validateVaultAssetManifestEntry,
  type GeoJsonFeatureCollection,
} from '../src/lib/community-vault';
import { resolveCommunityApprovalStatus } from '../src/lib/ecological-redirect';

function makePlace(overrides: Partial<Place> = {}): Place {
  return {
    id: overrides.id ?? 'plc_prainha_01',
    name: overrides.name ?? 'Prainha Comunitaria ASCOFAGAITA',
    type: overrides.type ?? 'praia_fluvial',
    latitude: overrides.latitude ?? -10.37,
    longitude: overrides.longitude ?? -46.84,
    capacity_total: overrides.capacity_total ?? 25,
    owner_name: overrides.owner_name ?? 'ASCOFAGAITA',
    contact_phone: overrides.contact_phone ?? '',
    status: overrides.status ?? 'pending',
    description: overrides.description ?? '',
    operating_hours: overrides.operating_hours ?? '08:00-17:00',
    created_at_v2: overrides.created_at_v2 ?? '2026-11-20T12:00:00.000Z',
    approved_at: overrides.approved_at ?? '',
    requires_community_approval: overrides.requires_community_approval ?? true,
    community_approval_status: overrides.community_approval_status ?? 'pending',
    community_association_id: overrides.community_association_id ?? 'ascofagaita',
    community_approval_record_id: overrides.community_approval_record_id ?? null,
    community_approved_by: overrides.community_approved_by ?? null,
    community_approved_at: overrides.community_approved_at ?? null,
    public_layer_visibility: overrides.public_layer_visibility ?? null,
  };
}

function makeApproval(
  overrides: Partial<CommunityApprovalRecord> = {},
): CommunityApprovalRecord {
  return {
    id: overrides.id ?? 'clpi_rec_00001',
    idempotency_key: overrides.idempotency_key ?? 'clpi_plc_prainha_01_ascofagaita_2026',
    place_id: overrides.place_id ?? 'plc_prainha_01',
    place_name: overrides.place_name ?? 'Prainha Comunitaria ASCOFAGAITA',
    association_id: overrides.association_id ?? 'ascofagaita',
    association_name:
      overrides.association_name ??
      'ASCOFAGAITA — Associacao Comunitaria dos Agricultores Familiares e Extrativistas da Regiao do Formiga',
    decision: overrides.decision ?? 'approved',
    minutes_ref: overrides.minutes_ref ?? 'ATA-ASCOFAGAITA-2026-04',
    tcle_vault_ref:
      overrides.tcle_vault_ref ??
      's3://jalapao-clpi-worm-sa-east-1/ascofagaita/tcles/2026/tcle_0001.pdf',
    representative_role: overrides.representative_role ?? 'presidente_associacao',
    cadastur_exempt: overrides.cadastur_exempt ?? true,
    conditions: overrides.conditions ?? 'Limite maximo de 25 banhistas simultaneos.',
    public_projection_allowed: overrides.public_projection_allowed ?? true,
    decided_at: overrides.decided_at ?? '2026-11-22T12:00:00.000Z',
    recorded_by_user_id: overrides.recorded_by_user_id ?? 'usr_lideranca_01',
    recorded_by_role: overrides.recorded_by_role ?? 'lideranca_comunitaria',
  };
}

describe('AUD-5 · CLPI: aprovacao comunitaria obrigatoria no pending -> active', () => {
  it('BLOQUEIA pending -> active quando nao ha registro de aprovacao da associacao comunitaria', () => {
    const place = makePlace({ status: 'pending' });
    const res = validatePendingToActiveTransition(place, null);
    assert.equal(res.allowed, false);
    assert.ok(res.blockingReasons.includes('missing_approval_record'));
    assert.match(res.auditSummary, /Bloqueado pending -> active/i);
  });

  it('LIBERA pending -> active com registro formal da ASCOFAGAITA ou Povoado do Prata sem exigir CADASTUR', () => {
    const placeAscofagaita = makePlace({ id: 'plc_formiga_prainha', status: 'pending' });
    const approvalAsco = makeApproval({
      place_id: 'plc_formiga_prainha',
      association_id: 'ascofagaita',
      minutes_ref: 'ATA-ASCOFAGAITA-2026-05',
    });
    const resAsco = validatePendingToActiveTransition(placeAscofagaita, approvalAsco);
    assert.equal(resAsco.allowed, true);
    assert.equal(resAsco.blockingReasons.length, 0);
    assert.equal(resAsco.cadasturExempt, true);
    assert.equal(resAsco.association?.slug, 'ascofagaita');
    assert.match(resAsco.auditSummary, /CADASTUR dispensado/i);

    const placePrata = makePlace({
      id: 'plc_prata_01',
      name: 'Trilha Comunitaria Povoado do Prata',
      type: 'atrativo_cultural',
      community_association_id: 'povoado_do_prata',
    });
    const approvalPrata = makeApproval({
      place_id: 'plc_prata_01',
      place_name: 'Trilha Comunitaria Povoado do Prata',
      association_id: 'povoado_do_prata',
      minutes_ref: 'ATA-PRATA-2026-02',
    });
    const resPrata = validatePendingToActiveTransition(placePrata, approvalPrata);
    assert.equal(resPrata.allowed, true);
    assert.equal(resPrata.cadasturExempt, true);
    assert.equal(resPrata.association?.municipality, 'Sao Felix do Tocantins');

    // IN SECTUR-TO n. 002/2022, art. 2o, paragrafo unico: todas as 6 associacoes isentas de CADASTUR
    for (const slug of [
      'ascofagaita',
      'povoado_do_prata',
      'quilombo_mumbuca',
      'quilombo_rio_novo',
      'quilombo_carrapato',
      'quilombo_boa_esperanca',
    ] as const) {
      assert.equal(isCadasturExemptAssociation(slug), true, `${slug} deve ser isenta de CADASTUR`);
    }
  });

  it('BLOQUEIA pending -> active diante de veto comunitario, residencia privada, visibilidade restrita ou metadados incompletos', () => {
    const place = makePlace();

    // 1. Veto comunitario explicito (rejected / revoked)
    const vetoRes = validatePendingToActiveTransition(
      place,
      makeApproval({ decision: 'rejected' }),
    );
    assert.equal(vetoRes.allowed, false);
    assert.ok(vetoRes.blockingReasons.includes('community_veto_active'));

    const revokedRes = validatePendingToActiveTransition(
      place,
      makeApproval({ decision: 'revoked' }),
    );
    assert.equal(revokedRes.allowed, false);
    assert.ok(revokedRes.blockingReasons.includes('community_veto_active'));

    // 2. Residencia privada nunca pode virar active na camada publica
    const residencePlace = makePlace({ public_layer_visibility: 'blocked_private_residence' });
    const resPrivate = validatePendingToActiveTransition(residencePlace, makeApproval());
    assert.equal(resPrivate.allowed, false);
    assert.ok(resPrivate.blockingReasons.includes('private_residence_blocked'));

    // 3. Visibilidade restrita a comunidade
    const restrictedPlace = makePlace({ public_layer_visibility: 'restricted_community' });
    const resRestricted = validatePendingToActiveTransition(restrictedPlace, makeApproval());
    assert.equal(resRestricted.allowed, false);
    assert.ok(resRestricted.blockingReasons.includes('restricted_community_visibility'));

    // 4. Associacao nao autorizou projecao publica
    const noPublicProj = validatePendingToActiveTransition(
      place,
      makeApproval({ public_projection_allowed: false }),
    );
    assert.equal(noPublicProj.allowed, false);
    assert.ok(noPublicProj.blockingReasons.includes('public_projection_disallowed'));

    // 5. Ata ausente, place_id divergente ou associacao desconhecida
    const badMeta = validatePendingToActiveTransition(
      place,
      makeApproval({
        place_id: 'outro_place',
        association_id: 'associacao_ficticia',
        minutes_ref: ' ',
      }),
    );
    assert.equal(badMeta.allowed, false);
    assert.ok(badMeta.blockingReasons.includes('place_id_mismatch'));
    assert.ok(badMeta.blockingReasons.includes('unrecognized_association'));
    assert.ok(badMeta.blockingReasons.includes('missing_minutes_ref'));
  });

  it('buildCommunityApprovalPayload gera pacote consistente de aprovacao e rejeita payload invalido', () => {
    const place = makePlace({ id: 'plc_prata_banho', name: 'Banho do Prata' });
    const bundle = buildCommunityApprovalPayload(
      {
        place,
        associationSlug: 'povoado_do_prata',
        minutesRef: 'ATA-PRATA-2026-07',
        representativeRole: 'conselho_comunitario',
        recordedByUserId: 'usr_prata_01',
        recordedByRole: 'lideranca_comunitaria',
        decidedAtIso: '2026-11-22T15:00:00.000Z',
      },
      'clpi_rec_prata_01',
    );

    assert.equal(bundle.approvalRecord.association_id, 'povoado_do_prata');
    assert.equal(bundle.approvalRecord.cadastur_exempt, true);
    assert.equal(bundle.placePatch.status, 'active');
    assert.equal(bundle.placePatch.community_approval_status, 'approved');
    assert.equal(bundle.placePatch.community_approval_record_id, 'clpi_rec_prata_01');
    assert.equal(bundle.placePatch.public_layer_visibility, 'public_approved');
    assert.match(bundle.placePatch.community_approved_by, /POVOADO_DO_PRATA/);

    // Residencia privada deve lancar erro no builder
    assert.throws(() => {
      buildCommunityApprovalPayload(
        {
          place: makePlace({ public_layer_visibility: 'blocked_private_residence' }),
          associationSlug: 'ascofagaita',
          minutesRef: 'ATA-2026-99',
          representativeRole: 'presidente_associacao',
          recordedByUserId: 'usr_1',
          recordedByRole: 'lideranca_comunitaria',
        },
        'clpi_rec_bad',
      );
    }, /residência privada/i);
  });

  it('filterPublicSafePlaces e ecological-redirect bloqueiam residencias privadas, restritos e vetos CLPI', () => {
    const places: Place[] = [
      makePlace({
        id: 'ok_privado',
        name: 'Fervedouro da Ceica',
        type: 'fervedouro',
        status: 'active',
        requires_community_approval: false,
        community_approval_status: 'not_required',
        public_layer_visibility: 'public_approved',
      }),
      makePlace({
        id: 'ok_clpi',
        name: 'Prainha ASCOFAGAITA 01',
        type: 'praia_fluvial',
        status: 'active',
        requires_community_approval: true,
        community_approval_status: 'approved',
        community_association_id: 'ascofagaita',
        community_approval_record_id: 'rec_01',
        public_layer_visibility: 'public_approved',
      }),
      makePlace({
        id: 'blocked_res',
        name: 'Casa Dona Maria',
        status: 'active',
        public_layer_visibility: 'blocked_private_residence',
      }),
      makePlace({
        id: 'restricted_sacred',
        name: 'Area Sagrada Quilombola',
        status: 'active',
        public_layer_visibility: 'restricted_community',
      }),
      makePlace({
        id: 'pending_clpi',
        name: 'Prainha Pendente',
        status: 'active',
        requires_community_approval: true,
        community_approval_status: 'pending',
      }),
      makePlace({
        id: 'vetoed',
        name: 'Ponto Vetado',
        status: 'active',
        community_approval_status: 'rejected',
      }),
    ];

    const publicSafe = filterPublicSafePlaces(places);
    assert.deepEqual(
      publicSafe.map((p) => p.id),
      ['ok_privado', 'ok_clpi'],
    );

    assert.equal(
      resolveCommunityApprovalStatus(places[2]),
      'rejected',
      'blocked_private_residence deve resolver para rejected no redirecionamento',
    );
    assert.equal(
      resolveCommunityApprovalStatus(places[3]),
      'rejected',
      'restricted_community deve resolver para rejected no redirecionamento',
    );
    assert.equal(requiresCommunityApproval(places[1]), true);
    assert.equal(communityApprovalBadgeLabel('approved', 'ascofagaita'), 'CLPI · ASCOFAGAITA');
    assert.equal(
      communityApprovalBadgeLabel('approved', 'povoado_do_prata'),
      'CLPI · Povoado do Prata',
    );
  });
});

describe('AUD-5 · Segregacao de dados comunitarios e alinhamento ao cofre WORM da AWS-2', () => {
  it('gera chaves S3 Object Lock deterministas (sa-east-1) e bloqueia path traversal', () => {
    const geo = buildWormObjectKey({
      associationId: 'ascofagaita',
      assetKind: 'pontos_mapa_falado_geojson',
      partition: 'v1',
      fileName: 'pontos_mapa_falado.geojson',
    });
    assert.equal(geo.region, 'sa-east-1');
    assert.equal(geo.objectLockMode, 'COMPLIANCE');
    assert.equal(geo.kmsKeyAlias, 'alias/jalapao-clpi-community-vault');
    assert.equal(geo.objectKey, 'ascofagaita/geojson/v1/pontos_mapa_falado.geojson');
    assert.equal(
      geo.s3Uri,
      's3://jalapao-clpi-worm-sa-east-1/ascofagaita/geojson/v1/pontos_mapa_falado.geojson',
    );

    const audio = buildWormObjectKey({
      associationId: 'povoado_do_prata',
      assetKind: 'audio_entrevista',
      partition: '2026',
      fileName: 'entrevista_drp_001.m4a',
    });
    assert.equal(audio.objectKey, 'povoado_do_prata/audios/2026/entrevista_drp_001.m4a');

    const tcle = buildWormObjectKey({
      associationId: 'ascofagaita',
      assetKind: 'tcle_assinado',
      partition: '2026',
      fileName: 'tcle_marco_04.pdf',
    });
    assert.equal(tcle.objectKey, 'ascofagaita/tcles/2026/tcle_marco_04.pdf');

    // Path traversal bloqueado
    assert.throws(() =>
      buildWormObjectKey({
        associationId: 'ascofagaita',
        assetKind: 'tcle_assinado',
        partition: '../public',
        fileName: 'tcle.pdf',
      }),
    );
    assert.throws(() =>
      buildWormObjectKey({
        associationId: 'ascofagaita',
        assetKind: 'tcle_assinado',
        partition: '2026',
        fileName: '../../secret.pdf',
      }),
    );
  });

  it('valida manifesto de ativos do cofre comunitario exigindo public_export_allowed=false, SHA-256 e KMS', () => {
    const validAsset: CommunityVaultAsset = {
      asset_id: 'ascofagaita_geojson_v1',
      association_id: 'ascofagaita',
      asset_kind: 'pontos_mapa_falado_geojson',
      classification: 'private_worm',
      public_export_allowed: false,
      contains_private_residence: true,
      contains_pii_or_voice: false,
      file_name: 'pontos_mapa_falado.geojson',
      mime_type: 'application/geo+json',
      sha256: 'a'.repeat(64),
      storage_backend: 'aws_s3_object_lock_worm',
      storage_uri: 's3://jalapao-clpi-worm-sa-east-1/ascofagaita/geojson/v1/pontos_mapa_falado.geojson',
      worm_retention_mode: 'COMPLIANCE',
      worm_retain_until: '2036-11-22T00:00:00.000Z',
      kms_key_alias: 'alias/jalapao-clpi-community-vault',
      approval_record_id: 'clpi_rec_00001',
      recorded_at: '2026-11-22T12:00:00.000Z',
    };

    const ok = validateVaultAssetManifestEntry(validAsset);
    assert.equal(ok.valid, true, ok.errors.join('; '));

    // Tentativa de marcar ativo do cofre como exportavel publicamente -> BLOQUEADA
    const leakAttempt = validateVaultAssetManifestEntry({
      ...validAsset,
      public_export_allowed: true,
      sha256: 'invalido',
      kms_key_alias: '',
    });
    assert.equal(leakAttempt.valid, false);
    assert.ok(leakAttempt.errors.some((e) => /public_export_allowed/i.test(e)));
    assert.ok(leakAttempt.errors.some((e) => /sha256/i.test(e)));
    assert.ok(leakAttempt.errors.some((e) => /kms_key_alias/i.test(e)));

    assert.equal(isPublicLayerForbiddenAsset('pontos_mapa_falado_geojson'), true);
    assert.equal(isPublicLayerForbiddenAsset('audio_entrevista'), true);
    assert.equal(isPublicLayerForbiddenAsset('tcle_assinado'), true);
  });

  it('sanitiza pontos_mapa_falado.geojson isolando residencias privadas, FCP/INCRA, areas sagradas, audios e TCLEs', () => {
    const rawGeoJson: GeoJsonFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'marco_01_prainha',
          geometry: { type: 'Point', coordinates: [-46.84, -10.37] },
          properties: {
            place_id: 'plc_prainha_01',
            name: 'Prainha Comunitaria 01',
            category: 'prainha_autorizada',
            clpi_approved: true,
            public_projection_allowed: true,
            association_id: 'ascofagaita',
            // Campos sensiveis que DEVEM ser removidos da projecao publica:
            audio_ref: 's3://jalapao-clpi-worm-sa-east-1/ascofagaita/audios/2026/a1.m4a',
            tcle_ref: 's3://jalapao-clpi-worm-sa-east-1/ascofagaita/tcles/2026/t1.pdf',
            interviewee_name: 'Morador Sintetico',
            cpf: '000.000.000-00',
            private_notes: 'Acesso restrito apos 17h',
          },
        },
        {
          type: 'Feature',
          id: 'marco_02_casa',
          geometry: { type: 'Point', coordinates: [-46.841, -10.371] },
          properties: {
            place_id: 'plc_prainha_01',
            name: 'Residencia Familiar 02',
            category: 'residencia_privada',
            clpi_approved: true,
            public_projection_allowed: true,
            residence_owner: 'Familia Sintetica',
          },
        },
        {
          type: 'Feature',
          id: 'marco_03_fcp',
          geometry: { type: 'Polygon', coordinates: [] },
          properties: {
            name: 'Poligono Certificacao FCP/INCRA',
            category: 'limite_fundiario_fcp',
            fcp_process: '01420.000000/2026-00',
            clpi_approved: true,
            public_projection_allowed: true,
          },
        },
        {
          type: 'Feature',
          id: 'marco_04_sagrado',
          geometry: { type: 'Point', coordinates: [-46.842, -10.372] },
          properties: {
            name: 'Local Sagrado',
            category: 'area_sagrada',
            clpi_approved: false,
            public_projection_allowed: false,
          },
        },
        {
          type: 'Feature',
          id: 'marco_05_pendente',
          geometry: { type: 'Point', coordinates: [-46.843, -10.373] },
          properties: {
            place_id: 'plc_prainha_02_pending',
            name: 'Prainha Ainda Pendente',
            category: 'prainha_autorizada',
            clpi_approved: false,
            public_projection_allowed: true,
          },
        },
      ],
    };

    const result = sanitizeCommunityGeoJsonForPublicLayer(rawGeoJson, ['plc_prainha_01']);

    assert.equal(result.publicCollection.features.length, 1);
    const pub = result.publicCollection.features[0];
    assert.equal(pub.id, 'marco_01_prainha');
    assert.equal(pub.properties?.name, 'Prainha Comunitaria 01');
    assert.equal(pub.properties?.audio_ref, undefined);
    assert.equal(pub.properties?.tcle_ref, undefined);
    assert.equal(pub.properties?.interviewee_name, undefined);
    assert.equal(pub.properties?.cpf, undefined);
    assert.equal(pub.properties?.private_notes, undefined);
    assert.equal(result.strippedPropertiesCount, 5);

    assert.equal(result.segregated.length, 4);
    assert.ok(
      result.segregated
        .find((s) => s.featureId === 'marco_02_casa')
        ?.reasons.includes('private_residence_blocked'),
    );
    assert.ok(
      result.segregated
        .find((s) => s.featureId === 'marco_03_fcp')
        ?.reasons.includes('fundiario_fcp_incra_isolated'),
    );
    assert.ok(
      result.segregated
        .find((s) => s.featureId === 'marco_04_sagrado')
        ?.reasons.includes('sacred_or_restricted_area'),
    );
    assert.ok(
      result.segregated
        .find((s) => s.featureId === 'marco_05_pendente')
        ?.reasons.includes('missing_clpi_approval'),
    );
  });

  it('mantem paridade 1:1 entre data/community_vault/vault_policy_v1.json e modulos TypeScript', () => {
    const policyPath = path.resolve(
      __dirname,
      '../../../../data/community_vault/vault_policy_v1.json',
    );
    const schemaPath = path.resolve(
      __dirname,
      '../../../../data/community_vault/manifest.schema.json',
    );

    const policyJson = JSON.parse(fs.readFileSync(policyPath, 'utf-8')) as {
      policy_version: string;
      aws_worm_alignment: typeof AWS_WORM_ALIGNMENT;
      segregation_rules: typeof COMMUNITY_VAULT_POLICY.segregation_rules;
      associations: typeof COMMUNITY_ASSOCIATIONS;
    };
    const schemaJson = JSON.parse(fs.readFileSync(schemaPath, 'utf-8')) as {
      $schema: string;
      required: string[];
      $defs: { vaultAsset: { properties: { public_export_allowed: { const: boolean } } } };
    };

    assert.equal(policyJson.policy_version, COMMUNITY_VAULT_POLICY_VERSION);
    assert.deepEqual(policyJson.aws_worm_alignment, AWS_WORM_ALIGNMENT);
    assert.deepEqual(policyJson.segregation_rules, COMMUNITY_VAULT_POLICY.segregation_rules);
    assert.deepEqual(policyJson.associations, COMMUNITY_ASSOCIATIONS);
    assert.deepEqual(
      policyJson.segregation_rules.cadastur_exempt_associations,
      CADASTUR_EXEMPT_ASSOCIATIONS,
    );

    assert.match(schemaJson.$schema, /2020-12/);
    assert.equal(schemaJson.$defs.vaultAsset.properties.public_export_allowed.const, false);
  });
});
