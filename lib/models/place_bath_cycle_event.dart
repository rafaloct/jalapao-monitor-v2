import '../utils/secure_id.dart';
import 'place.dart';

/// Evento append-only de auditoria da alteração do ciclo de banho
/// configurado (`place_bath_cycle_events`, ADR 0004 emenda 2 / #370).
///
/// Quem altera `places.bath_cycle_minutes` grava este evento na mesma
/// operação do cliente (PATCH parcial + create do evento, enfileirados
/// juntos na outbox). `previousValue`/`reason` ausentes são omitidos do
/// payload — number vazio no PocketBase volta como 0, que aqui significa
/// "não configurado", nunca um valor válido da faixa 10–120.
class PlaceBathCycleEvent {
  /// Origem da alteração feita pelo app do tablet.
  static const String sourceApp = 'app';

  final String id;
  final String placeId;

  /// Valor anterior configurado; `null` = não configurado (fallback 20).
  final int? previousValue;

  /// Novo valor configurado, sempre na faixa 10–120.
  final int newValue;

  /// E-mail do ator autenticado (gerente/gestor/coordenador/admin).
  final String actorId;
  final String actorRole;
  final String source;
  final String? reason;
  final DateTime occurredAt;

  PlaceBathCycleEvent({
    String? id,
    required this.placeId,
    required this.previousValue,
    required this.newValue,
    required this.actorId,
    required this.actorRole,
    this.source = sourceApp,
    this.reason,
    DateTime? occurredAt,
  }) : id = id ?? SecureIds.short(),
       occurredAt = (occurredAt ?? DateTime.now()).toUtc();

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'place_id': placeId,
      if (previousValue != null && previousValue! > 0)
        'previous_value': previousValue!.clamp(
          Place.bathCycleMinMinutes,
          Place.bathCycleMaxMinutes,
        ),
      'new_value': newValue.clamp(
        Place.bathCycleMinMinutes,
        Place.bathCycleMaxMinutes,
      ),
      'actor_id': actorId,
      'actor_role': actorRole,
      'source': source,
      if (reason != null && reason!.trim().isNotEmpty) 'reason': reason!.trim(),
      'occurred_at': occurredAt.toIso8601String(),
    };
  }
}
