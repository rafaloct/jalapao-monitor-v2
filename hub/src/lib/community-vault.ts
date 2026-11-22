import {
  CADASTUR_EXEMPT_ASSOCIATIONS,
  COMMUNITY_ASSOCIATIONS,
  findCommunityAssociation,
} from './clpi-governance';
import type {
  CommunityAssociationSlug,
  CommunityVaultAsset,
  CommunityVaultAssetKind,
  WormRetentionMode,
} from './types';

/**
 * Segregacao de dados comunitarios e alinhamento ao cofre WORM da AWS-2 (AUD-5).
 *
 * Mantem paridade 1:1 com `data/community_vault/vault_policy_v1.json`:
 * - Isola `pontos_mapa_falado.geojson`, audios de entrevistas, TCLEs assinados,
 *   atas CLPI e limites fundiarios (FCP/INCRA) da camada publica.
 * - Gera chaves S3 deterministas para o bucket S3 Object Lock (COMPLIANCE + SSE-KMS)
 *   em `sa-east-1` que sera provisionado na AWS-2.
 * - Sanitiza GeoJSON comunitario antes de qualquer projecao na camada publica,
 *   bloqueando residencias privadas, areas sagradas, limites fundiarios e PII.
 */

export const COMMUNITY_VAULT_POLICY_VERSION = '2026-11-22-aud5-v1';

export const AWS_WORM_ALIGNMENT = {
  region: 'sa-east-1',
  bucket_prefix: 'jalapao-clpi-worm',
  object_lock_mode: 'COMPLIANCE' as WormRetentionMode,
  default_retention_days: 3650,
  encryption: 'aws:kms',
  kms_key_alias: 'alias/jalapao-clpi-community-vault',
  versioning: 'Enabled',
  block_public_access: true,
  key_prefixes: {
    pontos_mapa_falado_geojson: 'geojson',
    audio_entrevista: 'audios',
    tcle_assinado: 'tcles',
    ata_clpi: 'atas-clpi',
    marco_territorial_fundiario: 'fundiario',
  } as Record<CommunityVaultAssetKind, string>,
} as const;

export const PUBLIC_LAYER_FORBIDDEN_ASSET_KINDS: readonly CommunityVaultAssetKind[] = [
  'pontos_mapa_falado_geojson',
  'audio_entrevista',
  'tcle_assinado',
  'ata_clpi',
  'marco_territorial_fundiario',
];

export const BLOCKED_GEOJSON_FEATURE_CATEGORIES: readonly string[] = [
  'residencia_privada',
  'area_sagrada',
  'limite_fundiario_fcp',
  'limite_fundiario_incra',
  'coleta_restrita',
];

export const ALLOWED_PUBLIC_GEOJSON_CATEGORIES: readonly string[] = [
  'atrativo_turistico_autorizado',
  'ponto_apoio_comunitario',
  'prainha_autorizada',
  'trilha_autorizada',
];

export const STRIPPED_SENSITIVE_PROPERTIES: readonly string[] = [
  'audio_ref',
  'audio_url',
  'tcle_ref',
  'tcle_id',
  'interviewee_name',
  'informant_name',
  'cpf',
  'rg',
  'phone',
  'contact_phone',
  'residence_owner',
  'owner_personal_id',
  'incra_code',
  'fcp_process',
  'car_private_id',
  'private_notes',
];

export const COMMUNITY_VAULT_POLICY = {
  policy_version: COMMUNITY_VAULT_POLICY_VERSION,
  aws_worm_alignment: AWS_WORM_ALIGNMENT,
  segregation_rules: {
    public_layer_forbidden_kinds: PUBLIC_LAYER_FORBIDDEN_ASSET_KINDS,
    blocked_feature_categories: BLOCKED_GEOJSON_FEATURE_CATEGORIES,
    allowed_public_projection_categories: ALLOWED_PUBLIC_GEOJSON_CATEGORIES,
    stripped_sensitive_properties: STRIPPED_SENSITIVE_PROPERTIES,
    cadastur_exempt_associations: CADASTUR_EXEMPT_ASSOCIATIONS,
  },
  associations: COMMUNITY_ASSOCIATIONS,
} as const;

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;

export function isPublicLayerForbiddenAsset(assetKind: string): boolean {
  return (PUBLIC_LAYER_FORBIDDEN_ASSET_KINDS as readonly string[]).includes(assetKind);
}

export interface WormKeyInput {
  associationId: CommunityAssociationSlug;
  assetKind: CommunityVaultAssetKind;
  /** Versao (`v1`) para geojson ou ano (`2026`) para audios/TCLEs/atas/fundiario. */
  partition: string;
  fileName: string;
  bucketName?: string;
}

export interface WormObjectLocation {
  bucketName: string;
  region: string;
  objectKey: string;
  s3Uri: string;
  kmsKeyAlias: string;
  objectLockMode: WormRetentionMode;
}

/**
 * Constroi chave S3 determinista para o cofre comunitario WORM da AWS-2.
 * Rejeita path traversal (`..`, `/`, `\`) e associacoes nao reconhecidas.
 */
export function buildWormObjectKey(input: WormKeyInput): WormObjectLocation {
  const assoc = findCommunityAssociation(input.associationId);
  if (!assoc) {
    throw new Error(`Associacao comunitaria invalida para cofre WORM: ${input.associationId}`);
  }
  const prefix = AWS_WORM_ALIGNMENT.key_prefixes[input.assetKind];
  if (!prefix) {
    throw new Error(`Tipo de ativo invalido para cofre WORM: ${input.assetKind}`);
  }
  const partition = input.partition.trim();
  const fileName = input.fileName.trim();
  if (
    !partition ||
    partition.includes('..') ||
    !SAFE_SEGMENT_RE.test(partition)
  ) {
    throw new Error(`Particao S3 invalida: ${input.partition}`);
  }
  if (
    !fileName ||
    fileName.includes('..') ||
    !SAFE_SEGMENT_RE.test(fileName)
  ) {
    throw new Error(`Nome de arquivo invalido para cofre WORM: ${input.fileName}`);
  }

  const bucketName =
    input.bucketName ?? `${AWS_WORM_ALIGNMENT.bucket_prefix}-${AWS_WORM_ALIGNMENT.region}`;
  const objectKey = `${assoc.slug}/${prefix}/${partition}/${fileName}`;

  return {
    bucketName,
    region: AWS_WORM_ALIGNMENT.region,
    objectKey,
    s3Uri: `s3://${bucketName}/${objectKey}`,
    kmsKeyAlias: AWS_WORM_ALIGNMENT.kms_key_alias,
    objectLockMode: AWS_WORM_ALIGNMENT.object_lock_mode,
  };
}

export interface VaultAssetValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateVaultAssetManifestEntry(
  asset: Omit<Partial<CommunityVaultAsset>, 'public_export_allowed'> & {
    public_export_allowed?: boolean;
  },
): VaultAssetValidationResult {
  const errors: string[] = [];

  if (!asset.asset_id || !SAFE_SEGMENT_RE.test(asset.asset_id) || asset.asset_id.length < 6) {
    errors.push('asset_id invalido (min. 6 chars alfanumericos/._-)');
  }
  if (!findCommunityAssociation(asset.association_id)) {
    errors.push('association_id nao reconhecido no catalogo territorial');
  }
  if (!asset.asset_kind || !isPublicLayerForbiddenAsset(asset.asset_kind)) {
    errors.push('asset_kind nao reconhecido na politica de cofre comunitario');
  }
  if (asset.public_export_allowed !== false) {
    errors.push('public_export_allowed deve ser estritamente false para ativos do cofre comunitario');
  }
  if (!asset.sha256 || !SHA256_HEX_RE.test(asset.sha256)) {
    errors.push('sha256 obrigatorio com 64 caracteres hexadecimais minusculos');
  }
  if (!asset.storage_uri || asset.storage_uri.trim().length < 8) {
    errors.push('storage_uri obrigatorio');
  } else if (
    asset.storage_backend === 'aws_s3_object_lock_worm' &&
    !asset.storage_uri.startsWith(`s3://${AWS_WORM_ALIGNMENT.bucket_prefix}`)
  ) {
    errors.push(
      `storage_uri AWS WORM deve apontar para bucket com prefixo s3://${AWS_WORM_ALIGNMENT.bucket_prefix}`,
    );
  }
  if (
    asset.worm_retention_mode !== 'COMPLIANCE' &&
    asset.worm_retention_mode !== 'GOVERNANCE'
  ) {
    errors.push('worm_retention_mode deve ser COMPLIANCE ou GOVERNANCE');
  }
  if (!asset.worm_retain_until || Number.isNaN(new Date(asset.worm_retain_until).getTime())) {
    errors.push('worm_retain_until deve ser timestamp UTC valido');
  }
  if (!asset.recorded_at || Number.isNaN(new Date(asset.recorded_at).getTime())) {
    errors.push('recorded_at deve ser timestamp UTC valido');
  }
  if (
    asset.storage_backend === 'aws_s3_object_lock_worm' &&
    (!asset.kms_key_alias || !asset.kms_key_alias.startsWith('alias/'))
  ) {
    errors.push('kms_key_alias obrigatorio no formato alias/... para backend AWS WORM');
  }

  return { valid: errors.length === 0, errors };
}

export interface GeoJsonFeature {
  type: 'Feature';
  id?: string | number;
  geometry: {
    type: string;
    coordinates: unknown;
  } | null;
  properties: Record<string, unknown> | null;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export type GeoJsonSegregationReason =
  | 'private_residence_blocked'
  | 'sacred_or_restricted_area'
  | 'fundiario_fcp_incra_isolated'
  | 'category_not_publicly_allowed'
  | 'missing_clpi_approval'
  | 'public_projection_disallowed'
  | 'place_not_active_in_public_layer';

export interface SegregatedFeatureAudit {
  featureId: string;
  category: string;
  reasons: GeoJsonSegregationReason[];
}

export interface PublicGeoJsonProjectionResult {
  publicCollection: GeoJsonFeatureCollection;
  segregated: SegregatedFeatureAudit[];
  strippedPropertiesCount: number;
}

/**
 * Filtro de segregacao para `pontos_mapa_falado.geojson`:
 * - Bloqueia residencias privadas, areas sagradas, limites fundiarios (FCP/INCRA)
 *   e pontos sem aprovacao CLPI ou fora da lista de `approvedPlaceIds` ativos.
 * - Remove integralmente propriedades sensiveis (referencias a audios, TCLEs, CPF,
 *   nomes de informantes, processos FCP/INCRA, telefones e notas privadas) antes de
 *   qualquer exposicao na camada publica.
 */
export function sanitizeCommunityGeoJsonForPublicLayer(
  rawCollection: GeoJsonFeatureCollection,
  approvedActivePlaceIds: ReadonlySet<string> | readonly string[],
): PublicGeoJsonProjectionResult {
  const allowedIds =
    approvedActivePlaceIds instanceof Set
      ? approvedActivePlaceIds
      : new Set(approvedActivePlaceIds);
  const strippedSet = new Set<string>(STRIPPED_SENSITIVE_PROPERTIES);
  const publicFeatures: GeoJsonFeature[] = [];
  const segregated: SegregatedFeatureAudit[] = [];
  let strippedPropertiesCount = 0;

  for (let idx = 0; idx < rawCollection.features.length; idx++) {
    const feature = rawCollection.features[idx];
    const props = feature.properties ?? {};
    const featureId = String(feature.id ?? props.id ?? props.place_id ?? `feature_${idx}`);
    const category = String(props.category ?? props.categoria ?? 'desconhecida').trim().toLowerCase();
    const reasons: GeoJsonSegregationReason[] = [];

    if (
      category === 'residencia_privada' ||
      props.is_private_residence === true ||
      props.residencia_privada === true
    ) {
      reasons.push('private_residence_blocked');
    }
    if (category === 'area_sagrada' || category === 'coleta_restrita') {
      reasons.push('sacred_or_restricted_area');
    }
    if (
      category === 'limite_fundiario_fcp' ||
      category === 'limite_fundiario_incra' ||
      Boolean(props.fcp_process) ||
      Boolean(props.incra_code)
    ) {
      reasons.push('fundiario_fcp_incra_isolated');
    }
    if (!(ALLOWED_PUBLIC_GEOJSON_CATEGORIES as readonly string[]).includes(category)) {
      if (reasons.length === 0) {
        reasons.push('category_not_publicly_allowed');
      }
    }
    if (props.clpi_approved !== true && props.community_approval_status !== 'approved') {
      reasons.push('missing_clpi_approval');
    }
    if (props.public_projection_allowed !== true) {
      reasons.push('public_projection_disallowed');
    }
    const placeId = typeof props.place_id === 'string' ? props.place_id.trim() : '';
    if (!placeId || !allowedIds.has(placeId)) {
      reasons.push('place_not_active_in_public_layer');
    }

    if (reasons.length > 0) {
      segregated.push({ featureId, category, reasons });
      continue;
    }

    const sanitizedProps: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props)) {
      if (strippedSet.has(key.toLowerCase())) {
        strippedPropertiesCount += 1;
        continue;
      }
      sanitizedProps[key] = value;
    }

    publicFeatures.push({
      type: 'Feature',
      id: feature.id ?? placeId,
      geometry: feature.geometry,
      properties: sanitizedProps,
    });
  }

  return {
    publicCollection: {
      type: 'FeatureCollection',
      features: publicFeatures,
    },
    segregated,
    strippedPropertiesCount,
  };
}
