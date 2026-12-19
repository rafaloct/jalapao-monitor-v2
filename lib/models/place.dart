import 'package:hive/hive.dart';

part 'place.g.dart';

/// Fluxo operacional que atende um tipo de local — a matriz do HomeRouter.
/// Telas genéricas (seletores de local) só devem oferecer locais do próprio
/// fluxo: um fervedouro operado pela tela de reservas ou pelo rastreio
/// genérico perde fila → água → concluído e grava em `place_visits`/
/// `reservations` em vez de `visits` (incidente Soninho/Encanto, 2026-12-13).
enum PlaceFlow {
  /// DashboardScreen: fila → água → concluído (`visits`).
  fervedouro,

  /// PlaceReservationScreen: reservas + check-in/out.
  reservation,

  /// CounterScreen: contador de chegada/saída (`place_visits`).
  counter,
}

@HiveType(typeId: 1)
class Place extends HiveObject {
  /// Tipos canônicos de local reconhecidos pelo schema PocketBase, app e Hub.
  /// Espelha o select `places.type` da migration AUD-2; `camping` não está no
  /// select, então não deve ser adicionado sem migration.
  static const List<String> validTypes = [
    'fervedouro',
    'cachoeira',
    'praia_fluvial',
    'barreira_controle', // posto fiscal, não é atrativo: nunca público
    'restaurante',
    'pousada',
    'fazenda',
    'chacaras',
    'loja',
    'atrativo_cultural',
  ];

  /// Tipos atendidos pela tela de reservas (PlaceReservationScreen).
  static const Set<String> reservationTypes = {
    'restaurante',
    'pousada',
    'fazenda',
    'chacaras',
  };

  /// Fluxo do tipo; tipo ausente ou desconhecido cai no contador, como o
  /// default histórico do HomeRouter.
  static PlaceFlow flowOf(String? type) {
    if (type == 'fervedouro') return PlaceFlow.fervedouro;
    if (reservationTypes.contains(type)) return PlaceFlow.reservation;
    return PlaceFlow.counter;
  }

  PlaceFlow get flow => flowOf(type);

  /// Ciclo de banho configurado do fervedouro (ADR 0004, #372): faixa
  /// válida do valor persistido em `places.bath_cycle_minutes` e fallback
  /// quando o gestor ainda não configurou (`null`).
  static const int bathCycleMinMinutes = 10;
  static const int bathCycleMaxMinutes = 120;
  static const int bathCycleFallbackMinutes = 20;

  /// Resolve o ciclo configurado: `null`/`0` (number vazio do PocketBase
  /// volta como 0, #370) → fallback 20; fora da faixa 10–120 → clamp.
  /// Não substitui amostras reais observadas (#206).
  static int resolveBathCycleMinutes(int? configured) =>
      configured == null || configured <= 0
      ? bathCycleFallbackMinutes
      : configured.clamp(bathCycleMinMinutes, bathCycleMaxMinutes);

  /// Valor vindo do PocketBase: ausente/`null`/vazio/`0` (number não
  /// preenchido) é "não configurado" (`null`), nunca 10 via clamp; valor
  /// presente é validado na faixa 10–120.
  static int? parseBathCycleMinutes(Object? raw) {
    final value = raw is num
        ? raw.toInt()
        : raw is String
        ? int.tryParse(raw.trim())
        : null;
    if (value == null || value <= 0) return null;
    return value.clamp(bathCycleMinMinutes, bathCycleMaxMinutes);
  }

  @HiveField(0)
  String id; // 15 chars, gerado locally

  @HiveField(1)
  String name; // Ex: "Fervedouro Ceiça"

  @HiveField(2)
  String type; // fervedouro|cachoeira|praia_fluvial|barreira_controle|restaurante|pousada|fazenda|chacaras|loja|atrativo_cultural

  @HiveField(3)
  double latitude; // GPS automático

  @HiveField(4)
  double longitude; // GPS automático

  @HiveField(5)
  int capacityTotal; // Capacidade máxima

  @HiveField(6)
  String ownerName; // Nome do proprietário

  @HiveField(7)
  String contactPhone; // Telefone para contato

  @HiveField(8)
  String status; // pending|approved|rejected|active|archived

  @HiveField(9)
  List<String> photoIds; // IDs de fotos no PocketBase

  @HiveField(10)
  String description; // Observações gerais

  @HiveField(11)
  bool isSynced; // Flag de sincronização

  @HiveField(12)
  DateTime createdAt; // Timestamp de criação local

  @HiveField(13)
  DateTime? approvedAt; // Timestamp de aprovação (null até ser aprovado)

  @HiveField(14)
  String? approvedBy; // ID do gestor que aprovou

  @HiveField(15)
  String? operatingHours; // Ex: "08:00-18:00"

  @HiveField(16)
  String? paymentsMode; // off|external|mp_link — PAY-8. Nullable p/ evolucao Hive: dados antigos sem o campo leem null = off (cobranca inexistente)

  @HiveField(17)
  String? ticketPubkey; // chave publica Ed25519 do place p/ verificacao offline (PAY-4)

  @HiveField(18)
  int? bathCycleMinutes; // ciclo de banho configurado 10–120 (ADR 0004, #372). Nullable p/ evolucao Hive: registros antigos sem o campo leem null = fallback 20; buffer de fotos continua local no tablet, fora do Place

  Place({
    required this.id,
    required this.name,
    required this.type,
    required this.latitude,
    required this.longitude,
    required this.capacityTotal,
    required this.ownerName,
    required this.contactPhone,
    this.status = 'pending',
    this.photoIds = const [],
    this.description = '',
    this.isSynced = false,
    DateTime? createdAt,
    this.approvedAt,
    this.approvedBy,
    this.operatingHours,
    this.paymentsMode,
    this.ticketPubkey,
    this.bathCycleMinutes,
  }) : createdAt = createdAt ?? DateTime.now();

  /// Ciclo configurado resolvido (`bathCycleMinutes ?? 20`, clamp 10–120).
  int get resolvedBathCycleMinutes => resolveBathCycleMinutes(bathCycleMinutes);

  /// Converte para JSON para enviar ao PocketBase
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'type': type,
      'latitude': latitude,
      'longitude': longitude,
      'capacity_total': capacityTotal,
      'owner_name': ownerName,
      'contact_phone': contactPhone,
      'status': status,
      'photo_ids': photoIds,
      'description': description,
      'created_at_v2': createdAt.toUtc().toIso8601String(),
      'approved_at': approvedAt?.toUtc().toIso8601String(),
      'approved_by_user_id': approvedBy,
      'operating_hours': operatingHours,
      // Só envia o modo quando o tablet o conhece: mandar 'off' por padrão
      // desligava no servidor a cobrança ligada pelo gestor.
      if (paymentsMode != null) 'payments_mode': paymentsMode,
      // `bath_cycle_minutes` NUNCA viaja no payload completo (#370): o
      // gerente só pode PATCH parcial somente com esse campo no próprio
      // fervedouro — payload completo com o ciclo retorna 404. O ciclo
      // sobe isolado via [bathCyclePatchJson] + evento de auditoria, e
      // tablet sem o valor não apaga o configurado no servidor/Hub.
    };
  }

  /// PATCH parcial do ciclo configurado: somente `bath_cycle_minutes`,
  /// clampado em 10–120. Vazio quando não configurado (`null`/`0`) —
  /// 0 nunca é enviado como valor configurado (#370).
  Map<String, dynamic> bathCyclePatchJson() {
    final configured = bathCycleMinutes;
    if (configured == null || configured <= 0) return const {};
    return {
      'bath_cycle_minutes': configured.clamp(
        bathCycleMinMinutes,
        bathCycleMaxMinutes,
      ),
    };
  }

  /// Cria Place a partir de JSON do PocketBase
  static Place fromJson(Map<String, dynamic> json) {
    return Place(
      id: json['id'] ?? '',
      name: json['name'] ?? '',
      type: json['type'] ?? 'atrativo_cultural',
      latitude: (json['latitude'] is String)
          ? double.parse(json['latitude'])
          : (json['latitude'] as num).toDouble(),
      longitude: (json['longitude'] is String)
          ? double.parse(json['longitude'])
          : (json['longitude'] as num).toDouble(),
      capacityTotal: (json['capacity_total'] as num?)?.toInt() ?? 0,
      ownerName: json['owner_name'] ?? '',
      contactPhone: json['contact_phone'] ?? '',
      status: json['status'] ?? 'pending',
      photoIds: List<String>.from(json['photo_ids'] ?? []),
      description: json['description'] ?? '',
      isSynced: json['isSynced'] ?? false,
      createdAt:
          (json['created_at_v2'] ?? json['created']) != null &&
              ((json['created_at_v2'] ?? json['created']) as String).isNotEmpty
          ? DateTime.parse((json['created_at_v2'] ?? json['created']) as String)
          : DateTime.now(),
      approvedAt:
          json['approved_at'] != null &&
              (json['approved_at'] as String).isNotEmpty
          ? DateTime.parse(json['approved_at'] as String)
          : null,
      approvedBy: json['approved_by_user_id'],
      operatingHours: json['operating_hours'],
      paymentsMode: (json['payments_mode'] as String?)?.isNotEmpty == true
          ? json['payments_mode'] as String
          : null,
      ticketPubkey: json['ticket_pubkey'] as String?,
      bathCycleMinutes: parseBathCycleMinutes(json['bath_cycle_minutes']),
    );
  }

  /// Cria cópia com campos atualizados
  Place copyWith({
    String? id,
    String? name,
    String? type,
    double? latitude,
    double? longitude,
    int? capacityTotal,
    String? ownerName,
    String? contactPhone,
    String? status,
    List<String>? photoIds,
    String? description,
    bool? isSynced,
    DateTime? createdAt,
    DateTime? approvedAt,
    String? approvedBy,
    String? operatingHours,
    String? paymentsMode,
    String? ticketPubkey,
    int? bathCycleMinutes,
  }) {
    return Place(
      id: id ?? this.id,
      name: name ?? this.name,
      type: type ?? this.type,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      capacityTotal: capacityTotal ?? this.capacityTotal,
      ownerName: ownerName ?? this.ownerName,
      contactPhone: contactPhone ?? this.contactPhone,
      status: status ?? this.status,
      photoIds: photoIds ?? this.photoIds,
      description: description ?? this.description,
      isSynced: isSynced ?? this.isSynced,
      createdAt: createdAt ?? this.createdAt,
      approvedAt: approvedAt ?? this.approvedAt,
      approvedBy: approvedBy ?? this.approvedBy,
      operatingHours: operatingHours ?? this.operatingHours,
      paymentsMode: paymentsMode ?? this.paymentsMode,
      ticketPubkey: ticketPubkey ?? this.ticketPubkey,
      bathCycleMinutes: bathCycleMinutes ?? this.bathCycleMinutes,
    );
  }
}
