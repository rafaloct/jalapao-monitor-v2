// ── Places v2.1 ──────────────────────────────────────────────────────────────

export type PlaceType =
  | "fervedouro" | "cachoeira" | "praia_fluvial" | "barreira_controle"
  | "restaurante" | "pousada" | "fazenda" | "chacaras" | "loja" | "atrativo_cultural";

export type CapacityLevel = "ok" | "warn" | "critical";

export type CommunityApprovalStatus =
  | "approved"
  | "pending"
  | "rejected"
  | "not_required";

export type RoadSurface = "areia_4x4" | "terra_batida" | "asfalto_misto";

export type RedirectBlockReason =
  | "same_place"
  | "inactive_status"
  | "incompatible_type"
  | "control_barrier_excluded"
  | "instantaneous_occupancy_high"
  | "daily_quota_exceeded"
  | "community_approval_pending"
  | "community_approval_rejected"
  | "travel_data_unavailable"
  | "distance_exceeded"
  | "travel_time_exceeded";

export type CapacityStatus =
  | "normativa_vigente"
  | "licenca_ambiental"
  | "estimativa_operacional"
  | "revogada";

export type ManagingAuthority =
  | "pej_naturatins"
  | "apa_jalapao"
  | "municipio_mateiros"
  | "municipio_sao_felix"
  | "comunidade_ascofagaita"
  | "privado";

export interface CapacityShift {
  shift: string;
  quota: number | null;
  entry_window: string;
  max_exit: string | null;
}

export interface NormativeCapacity {
  id?: string;
  place_id?: string | null;
  place_slug: string;
  aliases?: string[];
  place_name: string;
  place_type: PlaceType;
  capacity_instantaneous: number | null;
  capacity_daily: number | null;
  capacity_shifts: CapacityShift[] | null;
  max_pax_per_guide: number | null;
  source_norm: string;
  capacity_status: CapacityStatus;
  managing_authority?: ManagingAuthority | null;
  version: number;
  effective_from: string;
  effective_until: string | null;
  is_active: boolean;
  notes?: string;
}

export interface EffectiveCapacity {
  instantaneousLimit: number;
  dailyQuota: number | null;
  shifts: CapacityShift[];
  maxPaxPerGuide: number | null;
  sourceNorm: string | null;
  capacityStatus: CapacityStatus | "cadastro_local";
  managingAuthority: ManagingAuthority | null;
  version: number | null;
  effectiveFrom: string | null;
  isFromNormativeTable: boolean;
}

export interface Place {
  id: string;
  name: string;
  type: PlaceType;
  latitude: number;
  longitude: number;
  capacity_total: number;
  owner_name: string;
  contact_phone: string;
  status: "pending" | "approved" | "active" | "rejected" | "archived";
  description: string;
  operating_hours: string;
  created_at_v2: string;
  approved_at: string;
  /** Metadados opcionais de governança comunitária (CLPI — compatível com AUD-5 sem alterar schema PB atual). */
  community_approval_status?: CommunityApprovalStatus | null;
  community_approved_by?: string | null;
  community_approved_at?: string | null;
  requires_community_approval?: boolean | null;
}

export interface PlaceVisit {
  id: string;
  place_id: string;
  pax_qty: number;
  arrival_time: string;
  exit_time: string | null;
  status: "visiting" | "exited" | "queued";
  tablet_id: string;
  notes: string | null;
  group_name?: string | null;
  origin_city?: string | null;
}

export interface Reservation {
  id: string;
  place_id: string;
  pax_qty: number;
  guest_name: string;
  contact_phone: string | null;
  scheduled_time: string;
  arrival_time: string | null;   // momento real do check-in
  exit_time: string | null;      // momento real do check-out
  status: 'reserva' | 'no_local' | 'concluida' | 'cancelada';
  notes: string | null;
  tablet_id: string | null;
  is_estimated: boolean;
  origin_city?: string | null;
}

export interface PlaceWithStats extends Place {
  currentOccupancy: number;
  occupancyRatio: number;
  todayPax: number;
  todayVisitsCount: number;
  avgDurationMinutes: number | null;
  /** Razão de pressão ambiental diária: visitantes acumulados hoje / capacidade física (Sarigiannidis 2024/2025). */
  dailyTurnover: number;
  /** Estado semáforo de capacidade dinâmica (Putjorn 2025 SAFER). */
  capacityLevel: CapacityLevel;
  /** Cota diária normativa vigente (quando definida por norma/licença). */
  capacityDaily: number | null;
  /** Fração consumida da cota diária hoje (todayPax / capacityDaily). */
  dailyQuotaRatio: number | null;
  capacityShifts: CapacityShift[];
  capacitySourceNorm: string | null;
  capacityStatus: CapacityStatus | "cadastro_local";
  managingAuthority: ManagingAuthority | null;
  communityApprovalStatus: CommunityApprovalStatus;
  capacityVersion: number | null;
  maxPaxPerGuide: number | null;
}

export interface PlaceTypeMeta {
  label: string;
  singular: string;
  unit: string;
  flowRule: string;
  cycleMinutes?: number;
}

export const PLACE_TYPE_CONFIG: Record<PlaceType, PlaceTypeMeta> = {
  fervedouro: {
    label: "Fervedouros",
    singular: "Fervedouro",
    unit: "banhistas",
    flowRule: "Fila -> Agua (20 min) -> Concluido",
    cycleMinutes: 20,
  },
  cachoeira: {
    label: "Cachoeiras",
    singular: "Cachoeira",
    unit: "banhistas",
    flowRule: "Chegada -> No local -> Saida",
  },
  praia_fluvial: {
    label: "Praias Fluviais",
    singular: "Praia Fluvial",
    unit: "banhistas",
    flowRule: "Chegada -> Praia -> Saida",
  },
  barreira_controle: {
    label: "Barreiras de Controle",
    singular: "Barreira de Controle",
    unit: "passagens",
    flowRule: "Posto TTS -> Validacao -> Passagem",
  },
  restaurante: {
    label: "Restaurantes",
    singular: "Restaurante",
    unit: "lugares",
    flowRule: "Reserva -> No local -> Saida",
  },
  pousada: {
    label: "Pousadas",
    singular: "Pousada",
    unit: "leitos",
    flowRule: "Reserva -> Hospedado -> Check-out",
  },
  fazenda: {
    label: "Fazendas",
    singular: "Fazenda",
    unit: "grupos",
    flowRule: "Chegada -> Visita -> Saida",
  },
  chacaras: {
    label: "Chácaras",
    singular: "Chácara",
    unit: "grupos",
    flowRule: "Chegada -> Visita -> Saida",
  },
  loja: {
    label: "Lojas",
    singular: "Loja",
    unit: "pessoas",
    flowRule: "Entrada -> Atendimento -> Saida",
  },
  atrativo_cultural: {
    label: "Atrativos Culturais",
    singular: "Atrativo Cultural",
    unit: "pessoas",
    flowRule: "Entrada -> Visita -> Saida",
  },
};

// ── Fervedouros (existing) ────────────────────────────────────────────────────

export interface RecordVisit {
  id: string;
  collectionId: string;
  collectionName: string;
  created: string;
  updated: string;
  pax_qty: number;
  status: 'fila' | 'agua' | 'concluido';
  arrival_time: string;
  entry_time: string | null;
  exit_time: string | null;
  atrativo: string;
  tablet_id: string;
  group_id: string;
  capacity_limit: number;
}

export interface VisitorGroup {
  groupId: string;
  atrativo: string;
  tabletId: string;
  originalArrivalTime: Date;
  totalPax: number;
  capacityLimit: number;
  status: 'fila' | 'agua' | 'concluido' | 'misto';
  fragments: RecordVisit[];
  averageWaitTimeMin?: number;
  totalStayDurationMin?: number;
}

export interface DashboardMetrics {
  totalVisitors: number;
  averageStayMin: number;
  activeInWater: number;
  avgGroupSize: number;
}

// ── Trilha de auditoria de ajustes manuais (AUD-3 · Dec. 099/2026 art. 4º) ───

export type ManualAdjustmentType =
  | "capacity_override"
  | "occupancy_recount"
  | "queue_removal";

export type ManualAdjustmentReasonCategory =
  | "recontagem_fisica"
  | "saida_nao_registrada"
  | "entrada_duplicada"
  | "condicao_ambiental"
  | "determinacao_fiscal"
  | "outro";

export interface ManualAdjustmentEvent {
  id: string;
  idempotency_key: string;
  adjustment_type: ManualAdjustmentType;
  place_id?: string | null;
  place_name: string;
  target_visit_id?: string | null;
  target_group_code?: string | null;
  previous_value: number;
  new_value: number;
  delta: number;
  reason_category: ManualAdjustmentReasonCategory;
  reason: string;
  actor_id: string;
  actor_role: "operador" | "gestor" | "coordenador" | "admin" | "fiscal";
  device_id: string;
  source: "app_tablet" | "hub" | "api";
  occurred_at: string;
}

export const MANUAL_ADJUSTMENT_TYPE_LABELS: Record<ManualAdjustmentType, string> = {
  capacity_override: "Ajuste de capacidade",
  occupancy_recount: "Recontagem manual",
  queue_removal: "Remoção da fila",
};

export const MANUAL_ADJUSTMENT_REASON_LABELS: Record<ManualAdjustmentReasonCategory, string> = {
  recontagem_fisica: "Recontagem física",
  saida_nao_registrada: "Saída sem registro",
  entrada_duplicada: "Registro duplicado",
  condicao_ambiental: "Condição ambiental",
  determinacao_fiscal: "Determinação fiscal",
  outro: "Outro motivo",
};
