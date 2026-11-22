import { normalizePlaceSlug } from './normative-capacity';
import type {
  CommunityApprovalDecision,
  CommunityApprovalRecord,
  CommunityApprovalStatus,
  CommunityAssociation,
  CommunityAssociationSlug,
  ManagingAuthority,
  Place,
  PublicLayerVisibility,
} from './types';

/**
 * Governanca CLPI (Consulta Livre, Previa e Informada — AUD-5).
 *
 * Fundamentacao normativa verificada (docs/research/NORMAS-VERIFICADAS-JALAPAO.md):
 * - Convencao n. 169 da OIT (Decreto Federal n. 10.088/2019).
 * - Lei Federal n. 15.180/2025, art. 2o, VIII e art. 3o, II.
 * - LGPD (Lei 13.709/2018), arts. 6o e 11 (dados sensiveis de comunidades tradicionais).
 * - IN SECTUR-TO n. 002/2022, art. 2o, paragrafo unico: isencao expressa de CADASTUR
 *   para associacoes quilombolas (Mumbuca, Rio Novo, Carrapato, Boa Esperanca, Prata)
 *   e condutores locais.
 */

export const COMMUNITY_ASSOCIATIONS: readonly CommunityAssociation[] = [
  {
    slug: 'ascofagaita',
    name: 'ASCOFAGAITA — Associacao Comunitaria dos Agricultores Familiares e Extrativistas da Regiao do Formiga',
    territory: 'Regiao do Rio Formiga / Prainhas Comunitarias',
    municipality: 'Mateiros',
    cadastur_exempt: true,
    legal_basis: 'IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT',
  },
  {
    slug: 'povoado_do_prata',
    name: 'Associacao Quilombola do Povoado do Prata',
    territory: 'Comunidade Quilombola Povoado do Prata',
    municipality: 'Sao Felix do Tocantins',
    cadastur_exempt: true,
    legal_basis: 'IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT',
  },
  {
    slug: 'quilombo_mumbuca',
    name: 'Associacao Comunitaria dos Artesaos e Pequenos Produtores de Mateiros (Povoado Mumbuca)',
    territory: 'Comunidade Quilombola Mumbuca',
    municipality: 'Mateiros',
    cadastur_exempt: true,
    legal_basis: 'IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT',
  },
  {
    slug: 'quilombo_rio_novo',
    name: 'Associacao Quilombola do Rio Novo',
    territory: 'Comunidade Quilombola Rio Novo',
    municipality: 'Mateiros',
    cadastur_exempt: true,
    legal_basis: 'IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT',
  },
  {
    slug: 'quilombo_carrapato',
    name: 'Associacao Quilombola do Carrapato',
    territory: 'Comunidade Quilombola Carrapato',
    municipality: 'Mateiros',
    cadastur_exempt: true,
    legal_basis: 'IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT',
  },
  {
    slug: 'quilombo_boa_esperanca',
    name: 'Associacao Quilombola de Boa Esperanca',
    territory: 'Comunidade Quilombola Boa Esperanca',
    municipality: 'Mateiros',
    cadastur_exempt: true,
    legal_basis: 'IN SECTUR-TO n. 002/2022, art. 2o, P.U. · Lei 15.180/2025 · Convencao 169 OIT',
  },
];

export const CADASTUR_EXEMPT_ASSOCIATIONS: readonly CommunityAssociationSlug[] =
  COMMUNITY_ASSOCIATIONS.filter((a) => a.cadastur_exempt).map((a) => a.slug);

export const COMMUNITY_TERRITORY_TOKENS: readonly string[] = [
  'ascofagaita',
  'mumbuca',
  'povoado-do-prata',
  'prata',
  'rio-novo',
  'carrapato',
  'boa-esperanca',
  'quilombo',
  'quilombola',
  'comunitario',
  'comunitaria',
];

export type ClpiTransitionBlockReason =
  | 'private_residence_blocked'
  | 'restricted_community_visibility'
  | 'community_veto_active'
  | 'missing_approval_record'
  | 'approval_not_granted'
  | 'place_id_mismatch'
  | 'unrecognized_association'
  | 'missing_minutes_ref'
  | 'missing_representative_role'
  | 'missing_decided_at'
  | 'public_projection_disallowed'
  | 'unauthorized_recorder_role';

export interface ClpiTransitionValidation {
  allowed: boolean;
  blockingReasons: ClpiTransitionBlockReason[];
  association: CommunityAssociation | null;
  cadasturExempt: boolean;
  auditSummary: string;
}

export interface ClpiTransitionOptions {
  /** Lista de associacoes reconhecidas (default: COMMUNITY_ASSOCIATIONS). */
  associations?: readonly CommunityAssociation[];
}

export function findCommunityAssociation(
  slug: string | null | undefined,
  associations: readonly CommunityAssociation[] = COMMUNITY_ASSOCIATIONS,
): CommunityAssociation | null {
  if (!slug || !slug.trim()) return null;
  const normalized = slug.trim().toLowerCase();
  return associations.find((a) => a.slug === normalized) ?? null;
}

export function isCadasturExemptAssociation(
  slug: string | null | undefined,
  associations: readonly CommunityAssociation[] = COMMUNITY_ASSOCIATIONS,
): boolean {
  const assoc = findCommunityAssociation(slug, associations);
  return assoc?.cadastur_exempt === true;
}

export function isCommunityTerritoryName(name: string): boolean {
  const slug = normalizePlaceSlug(name);
  return COMMUNITY_TERRITORY_TOKENS.some(
    (token) => slug === token || slug.includes(`-${token}`) || slug.includes(`${token}-`),
  );
}

export function requiresCommunityApproval(
  place: Pick<
    Place,
    | 'name'
    | 'type'
    | 'requires_community_approval'
    | 'community_association_id'
    | 'community_approval_status'
  >,
  managingAuthority?: ManagingAuthority | null,
): boolean {
  if (place.requires_community_approval === true) return true;
  if (place.community_association_id && place.community_association_id.trim() !== '') return true;
  if (
    place.community_approval_status === 'pending' ||
    place.community_approval_status === 'rejected'
  ) {
    return true;
  }
  if (managingAuthority === 'comunidade_ascofagaita') return true;
  if (place.type === 'praia_fluvial') return true;
  return isCommunityTerritoryName(place.name);
}

export function clpiBlockReasonLabel(reason: ClpiTransitionBlockReason): string {
  switch (reason) {
    case 'private_residence_blocked':
      return 'residência privada bloqueada para a camada pública';
    case 'restricted_community_visibility':
      return 'visibilidade restrita à comunidade';
    case 'community_veto_active':
      return 'veto ou revogação comunitária (CLPI) ativo';
    case 'missing_approval_record':
      return 'ausência de registro de aprovação da associação comunitária';
    case 'approval_not_granted':
      return 'deliberação comunitária sem decisão approved';
    case 'place_id_mismatch':
      return 'registro CLPI pertence a outro atrativo';
    case 'unrecognized_association':
      return 'associação comunitária não reconhecida no catálogo territorial';
    case 'missing_minutes_ref':
      return 'referência de ata/deliberação comunitária obrigatória';
    case 'missing_representative_role':
      return 'cargo/instância da representação comunitária obrigatório';
    case 'missing_decided_at':
      return 'timestamp UTC da decisão comunitária obrigatório';
    case 'public_projection_disallowed':
      return 'associação não autorizou projeção na camada pública';
    case 'unauthorized_recorder_role':
      return 'papel sem autorização para registrar deliberação CLPI';
  }
}

const VALID_CLPI_RECORDER_ROLES = new Set([
  'lideranca_comunitaria',
  'coordenador',
  'gestor',
  'admin',
]);

/**
 * Endurecimento do funil de consentimento CLPI: `pending -> active` EXIGE registro
 * formal de aprovacao de uma associacao comunitaria reconhecida (ASCOFAGAITA,
 * Povoado do Prata, Mumbuca, Rio Novo, Carrapato, Boa Esperanca), sem exigir CADASTUR
 * (isencao da IN SECTUR-TO n. 002/2022, art. 2o, paragrafo unico).
 */
export function validatePendingToActiveTransition(
  place: Pick<
    Place,
    | 'id'
    | 'name'
    | 'status'
    | 'community_approval_status'
    | 'public_layer_visibility'
  >,
  approvalRecord: CommunityApprovalRecord | null | undefined,
  options: ClpiTransitionOptions = {},
): ClpiTransitionValidation {
  const associations = options.associations ?? COMMUNITY_ASSOCIATIONS;
  const blockingReasons: ClpiTransitionBlockReason[] = [];

  if (place.public_layer_visibility === 'blocked_private_residence') {
    blockingReasons.push('private_residence_blocked');
  }
  if (place.public_layer_visibility === 'restricted_community') {
    blockingReasons.push('restricted_community_visibility');
  }
  if (place.community_approval_status === 'rejected') {
    blockingReasons.push('community_veto_active');
  }

  if (!approvalRecord) {
    blockingReasons.push('missing_approval_record');
    return {
      allowed: false,
      blockingReasons,
      association: null,
      cadasturExempt: false,
      auditSummary: `Bloqueado pending -> active para "${place.name}": ${blockingReasons
        .map(clpiBlockReasonLabel)
        .join('; ')}.`,
    };
  }

  const association = findCommunityAssociation(approvalRecord.association_id, associations);
  const cadasturExempt = association?.cadastur_exempt === true;

  if (approvalRecord.place_id !== place.id) {
    blockingReasons.push('place_id_mismatch');
  }
  if (!association) {
    blockingReasons.push('unrecognized_association');
  }
  if (approvalRecord.decision === 'rejected' || approvalRecord.decision === 'revoked') {
    if (!blockingReasons.includes('community_veto_active')) {
      blockingReasons.push('community_veto_active');
    }
  } else if (approvalRecord.decision !== 'approved') {
    blockingReasons.push('approval_not_granted');
  }

  if (!approvalRecord.minutes_ref || approvalRecord.minutes_ref.trim().length < 3) {
    blockingReasons.push('missing_minutes_ref');
  }
  if (
    !approvalRecord.representative_role ||
    approvalRecord.representative_role.trim().length < 3
  ) {
    blockingReasons.push('missing_representative_role');
  }
  if (
    !approvalRecord.decided_at ||
    Number.isNaN(new Date(approvalRecord.decided_at.replace(' ', 'T')).getTime())
  ) {
    blockingReasons.push('missing_decided_at');
  }
  if (approvalRecord.public_projection_allowed !== true) {
    blockingReasons.push('public_projection_disallowed');
  }
  if (!VALID_CLPI_RECORDER_ROLES.has(approvalRecord.recorded_by_role)) {
    blockingReasons.push('unauthorized_recorder_role');
  }

  const allowed = blockingReasons.length === 0;
  const auditSummary = allowed
    ? `CLPI aprovado por ${association!.slug} (${approvalRecord.minutes_ref}) para "${place.name}"` +
      (cadasturExempt ? ' · CADASTUR dispensado (IN SECTUR-TO 002/2022 art. 2o P.U.).' : '.')
    : `Bloqueado pending -> active para "${place.name}": ${blockingReasons
        .map(clpiBlockReasonLabel)
        .join('; ')}.`;

  return {
    allowed,
    blockingReasons,
    association,
    cadasturExempt,
    auditSummary,
  };
}

export interface CommunityApprovalInput {
  place: Pick<
    Place,
    | 'id'
    | 'name'
    | 'status'
    | 'community_approval_status'
    | 'public_layer_visibility'
  >;
  associationSlug: CommunityAssociationSlug;
  decision?: CommunityApprovalDecision;
  minutesRef: string;
  representativeRole: string;
  recordedByUserId: string;
  recordedByRole: CommunityApprovalRecord['recorded_by_role'];
  tcleVaultRef?: string | null;
  conditions?: string | null;
  publicProjectionAllowed?: boolean;
  decidedAtIso?: string;
  idempotencyKey?: string;
}

export interface CommunityApprovalBundle {
  approvalRecord: CommunityApprovalRecord;
  placePatch: {
    status: 'active' | 'rejected';
    approved_at?: string;
    requires_community_approval: boolean;
    community_approval_status: CommunityApprovalStatus;
    community_association_id: CommunityAssociationSlug;
    community_approval_record_id: string;
    community_approved_by: string;
    community_approved_at: string;
    public_layer_visibility: PublicLayerVisibility;
  };
}

/**
 * Monta o pacote consistente (registro imutavel em `community_approvals` +
 * patch de `places`) para efetivar aprovacao ou veto CLPI.
 * Rejeita explicitamente transicoes `pending -> active` que nao cumpram o CLPI.
 */
export function buildCommunityApprovalPayload(
  input: CommunityApprovalInput,
  approvalRecordId: string,
): CommunityApprovalBundle {
  const assoc = findCommunityAssociation(input.associationSlug);
  if (!assoc) {
    throw new Error(`Associacao comunitaria nao reconhecida: ${input.associationSlug}`);
  }
  const decidedAt = input.decidedAtIso ?? new Date().toISOString();
  const decision: CommunityApprovalDecision = input.decision ?? 'approved';
  const publicProjectionAllowed = input.publicProjectionAllowed ?? decision === 'approved';

  const approvalRecord: CommunityApprovalRecord = {
    id: approvalRecordId,
    idempotency_key:
      input.idempotencyKey ??
      `clpi_${input.place.id}_${assoc.slug}_${decision}_${decidedAt.slice(0, 19)}`,
    place_id: input.place.id,
    place_name: input.place.name,
    association_id: assoc.slug,
    association_name: assoc.name,
    decision,
    minutes_ref: input.minutesRef.trim(),
    tcle_vault_ref: input.tcleVaultRef?.trim() || null,
    representative_role: input.representativeRole.trim(),
    cadastur_exempt: assoc.cadastur_exempt,
    conditions: input.conditions?.trim() || null,
    public_projection_allowed: publicProjectionAllowed,
    decided_at: decidedAt,
    recorded_by_user_id: input.recordedByUserId.trim(),
    recorded_by_role: input.recordedByRole,
  };

  if (decision === 'approved') {
    const check = validatePendingToActiveTransition(input.place, approvalRecord);
    if (!check.allowed) {
      throw new Error(check.auditSummary);
    }

    return {
      approvalRecord,
      placePatch: {
        status: 'active',
        approved_at: decidedAt,
        requires_community_approval: true,
        community_approval_status: 'approved',
        community_association_id: assoc.slug,
        community_approval_record_id: approvalRecordId,
        community_approved_by: `${assoc.slug.toUpperCase()} (${approvalRecord.minutes_ref})`,
        community_approved_at: decidedAt,
        public_layer_visibility: 'public_approved',
      },
    };
  }

  return {
    approvalRecord,
    placePatch: {
      status: 'rejected',
      requires_community_approval: true,
      community_approval_status: 'rejected',
      community_association_id: assoc.slug,
      community_approval_record_id: approvalRecordId,
      community_approved_by: `${assoc.slug.toUpperCase()} (${approvalRecord.minutes_ref})`,
      community_approved_at: decidedAt,
      public_layer_visibility: 'restricted_community',
    },
  };
}

/**
 * Defesa em profundidade na camada publica do Hub (painel e exportacoes CSV):
 * remove qualquer registro que nao seja `active`, que represente residencia
 * privada bloqueada, ponto comunitario restrito ou atrativo sob veto CLPI.
 */
export function filterPublicSafePlaces<T extends Place>(places: readonly T[]): T[] {
  return places.filter((place) => {
    if (place.status !== 'active') return false;
    if (place.public_layer_visibility === 'blocked_private_residence') return false;
    if (place.public_layer_visibility === 'restricted_community') return false;
    if (place.community_approval_status === 'rejected') return false;
    if (
      place.requires_community_approval === true &&
      place.community_approval_status !== 'approved'
    ) {
      return false;
    }
    return true;
  });
}

export function communityAssociationShortLabel(
  slug: string | null | undefined,
): string | null {
  switch (slug) {
    case 'ascofagaita':
      return 'ASCOFAGAITA';
    case 'povoado_do_prata':
      return 'Povoado do Prata';
    case 'quilombo_mumbuca':
      return 'Mumbuca';
    case 'quilombo_rio_novo':
      return 'Rio Novo';
    case 'quilombo_carrapato':
      return 'Carrapato';
    case 'quilombo_boa_esperanca':
      return 'Boa Esperança';
    default:
      return null;
  }
}

export function communityApprovalBadgeLabel(
  status: CommunityApprovalStatus,
  associationId?: string | null,
): string | null {
  const shortAssoc = communityAssociationShortLabel(associationId);
  if (status === 'approved') {
    return shortAssoc ? `CLPI · ${shortAssoc}` : 'CLPI aprovado';
  }
  if (status === 'pending') {
    return 'CLPI pendente';
  }
  if (status === 'rejected') {
    return 'Veto CLPI';
  }
  return null;
}
