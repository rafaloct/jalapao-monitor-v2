import 'dart:convert';
import 'dart:math';

import 'package:hive/hive.dart';

/// Tipos canônicos de ajuste manual auditável (AUD-3).
class ManualAdjustmentType {
  static const String capacityOverride = 'capacity_override';
  static const String occupancyRecount = 'occupancy_recount';
  static const String queueRemoval = 'queue_removal';

  static const Set<String> all = {
    capacityOverride,
    occupancyRecount,
    queueRemoval,
  };

  static String label(String type) {
    switch (type) {
      case capacityOverride:
        return 'Ajuste de capacidade';
      case occupancyRecount:
        return 'Recontagem manual';
      case queueRemoval:
        return 'Remoção da fila';
      default:
        return type;
    }
  }
}

/// Categorias estruturadas de motivo para ajustes manuais.
///
/// Facilita operação em campo (1 toque com luva) e gera atributo categórico
/// limpo para filtragem no baseline de modelos preditivos futuros (Random Forest
/// / XGBoost) e prova administrativa de poder de polícia (Dec. 099/2026 art. 4º).
class ManualAdjustmentReasonCategory {
  static const String physicalRecount = 'recontagem_fisica';
  static const String missedExit = 'saida_nao_registrada';
  static const String duplicateEntry = 'entrada_duplicada';
  static const String environmentalCondition = 'condicao_ambiental';
  static const String enforcementOrder = 'determinacao_fiscal';
  static const String other = 'outro';

  static const List<({String code, String label, String defaultReason})>
  options = [
    (
      code: physicalRecount,
      label: 'Recontagem física',
      defaultReason: 'Recontagem física presencial confirmada no atrativo',
    ),
    (
      code: missedExit,
      label: 'Saída sem registro',
      defaultReason: 'Grupo saiu sem registro prévio no tablet',
    ),
    (
      code: duplicateEntry,
      label: 'Registro duplicado',
      defaultReason: 'Correção de lançamento duplicado no tablet',
    ),
    (
      code: environmentalCondition,
      label: 'Condição ambiental',
      defaultReason:
          'Restrição operacional por condição ambiental ou segurança',
    ),
    (
      code: enforcementOrder,
      label: 'Determinação fiscal',
      defaultReason: 'Ajuste por determinação de fiscalização (Dec. 099/2026)',
    ),
    (code: other, label: 'Outro motivo', defaultReason: ''),
  ];

  static const Set<String> all = {
    physicalRecount,
    missedExit,
    duplicateEntry,
    environmentalCondition,
    enforcementOrder,
    other,
  };

  static String label(String code) {
    for (final opt in options) {
      if (opt.code == code) return opt.label;
    }
    return code;
  }

  static String defaultReasonFor(String code) {
    for (final opt in options) {
      if (opt.code == code) return opt.defaultReason;
    }
    return '';
  }
}

/// Evento imutável de ajuste manual de contagem ou limite operacional (AUD-3).
///
/// Fundamentação normativa:
/// - **Decreto Municipal de Mateiros nº 099/2026, art. 4º, parágrafo único:**
///   rastreabilidade do exercício do poder de polícia administrativo (`actor_id`,
///   `device_id`, `reason`, `occurred_at` UTC).
/// - **Baseline limpo para IA (AUD-3 / Edital FAPT/SEPLAN 02/2024):** separa
///   intervenções manuais de contagens orgânicas para evitar contaminação de
///   séries temporais de treinamento.
///
/// Invariante: uma vez instanciado e gravado no outbox append-only, nenhum campo
/// de domínio pode ser alterado ou excluído; apenas o estado local de transporte
/// (`isSynced`) transita de `false` → `true` após confirmação do servidor.
class ManualAdjustmentEvent {
  static const int minReasonLength = 5;

  final String id;
  final String idempotencyKey;
  final String adjustmentType;
  final String? placeId;
  final String placeName;
  final String? targetVisitId;
  final String? targetGroupCode;
  final int previousValue;
  final int newValue;
  final int delta;
  final String reasonCategory;
  final String reason;
  final String actorId;
  final String actorRole;
  final String deviceId;
  final String source;
  final DateTime occurredAt;
  final bool isSynced;

  ManualAdjustmentEvent({
    required this.id,
    required this.idempotencyKey,
    required this.adjustmentType,
    this.placeId,
    required this.placeName,
    this.targetVisitId,
    this.targetGroupCode,
    required this.previousValue,
    required this.newValue,
    required this.reasonCategory,
    required this.reason,
    required this.actorId,
    required this.actorRole,
    required this.deviceId,
    this.source = 'app_tablet',
    required DateTime occurredAt,
    this.isSynced = false,
  }) : delta = newValue - previousValue,
       occurredAt = occurredAt.toUtc() {
    validate(
      adjustmentType: adjustmentType,
      placeName: placeName,
      previousValue: previousValue,
      newValue: newValue,
      reasonCategory: reasonCategory,
      reason: reason,
      actorId: actorId,
      deviceId: deviceId,
    );
  }

  /// Valida invariantes obrigatórias antes da criação do evento imutável.
  static void validate({
    required String adjustmentType,
    required String placeName,
    required int previousValue,
    required int newValue,
    required String reasonCategory,
    required String reason,
    required String actorId,
    required String deviceId,
  }) {
    if (!ManualAdjustmentType.all.contains(adjustmentType)) {
      throw ArgumentError.value(
        adjustmentType,
        'adjustmentType',
        'Tipo de ajuste inválido',
      );
    }
    if (placeName.trim().isEmpty) {
      throw ArgumentError.value(
        placeName,
        'placeName',
        'Atrativo obrigatório para auditoria',
      );
    }
    if (previousValue < 0 || newValue < 0) {
      throw ArgumentError(
        'Valores de contagem/capacidade não podem ser negativos',
      );
    }
    if (previousValue == newValue) {
      throw ArgumentError('Ajuste manual exige mudança efetiva de valor');
    }
    if (!ManualAdjustmentReasonCategory.all.contains(reasonCategory)) {
      throw ArgumentError.value(
        reasonCategory,
        'reasonCategory',
        'Categoria de motivo inválida',
      );
    }
    if (reason.trim().length < minReasonLength) {
      throw ArgumentError.value(
        reason,
        'reason',
        'Motivo obrigatório com pelo menos $minReasonLength caracteres',
      );
    }
    if (actorId.trim().isEmpty) {
      throw ArgumentError.value(
        actorId,
        'actorId',
        'Identificador do ator obrigatório',
      );
    }
    if (deviceId.trim().isEmpty) {
      throw ArgumentError.value(
        deviceId,
        'deviceId',
        'Identificador do dispositivo obrigatório',
      );
    }
  }

  /// Cria um novo evento imutável com ID PocketBase (15 chars) e chave de idempotência.
  factory ManualAdjustmentEvent.create({
    required String adjustmentType,
    String? placeId,
    required String placeName,
    String? targetVisitId,
    String? targetGroupCode,
    required int previousValue,
    required int newValue,
    required String reasonCategory,
    required String reason,
    required String actorId,
    required String actorRole,
    required String deviceId,
    String source = 'app_tablet',
    DateTime? occurredAt,
  }) {
    final ts = (occurredAt ?? DateTime.now()).toUtc();
    final id = _generatePbId();
    final idempotencyKey = 'adj_${ts.millisecondsSinceEpoch}_$id';
    return ManualAdjustmentEvent(
      id: id,
      idempotencyKey: idempotencyKey,
      adjustmentType: adjustmentType,
      placeId: placeId?.trim().isEmpty ?? true ? null : placeId!.trim(),
      placeName: placeName.trim(),
      targetVisitId: targetVisitId?.trim().isEmpty ?? true
          ? null
          : targetVisitId!.trim(),
      targetGroupCode: targetGroupCode?.trim().isEmpty ?? true
          ? null
          : targetGroupCode!.trim().toUpperCase(),
      previousValue: previousValue,
      newValue: newValue,
      reasonCategory: reasonCategory,
      reason: reason.trim(),
      actorId: actorId.trim(),
      actorRole: actorRole.trim().isEmpty ? 'operador' : actorRole.trim(),
      deviceId: deviceId.trim(),
      source: source,
      occurredAt: ts,
      isSynced: false,
    );
  }

  /// Retorna uma cópia marcando exclusivamente o status local de sincronização.
  /// Todos os atributos de auditoria permanecem imutáveis.
  ManualAdjustmentEvent markSynced() {
    return ManualAdjustmentEvent(
      id: id,
      idempotencyKey: idempotencyKey,
      adjustmentType: adjustmentType,
      placeId: placeId,
      placeName: placeName,
      targetVisitId: targetVisitId,
      targetGroupCode: targetGroupCode,
      previousValue: previousValue,
      newValue: newValue,
      reasonCategory: reasonCategory,
      reason: reason,
      actorId: actorId,
      actorRole: actorRole,
      deviceId: deviceId,
      source: source,
      occurredAt: occurredAt,
      isSynced: true,
    );
  }

  /// Payload enviado ao PocketBase (`manual_adjustment_events`).
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'idempotency_key': idempotencyKey,
      'adjustment_type': adjustmentType,
      'place_id': placeId ?? '',
      'place_name': placeName,
      'target_visit_id': targetVisitId ?? '',
      'target_group_code': targetGroupCode ?? '',
      'previous_value': previousValue,
      'new_value': newValue,
      'delta': delta,
      'reason_category': reasonCategory,
      'reason': reason,
      'actor_id': actorId,
      'actor_role': actorRole,
      'device_id': deviceId,
      'source': source,
      'occurred_at': occurredAt.toUtc().toIso8601String(),
    };
  }

  /// Serialização local (inclui `is_synced` apenas no armazenamento do tablet).
  Map<String, dynamic> toLocalJson() {
    return {...toJson(), 'is_synced': isSynced};
  }

  factory ManualAdjustmentEvent.fromJson(Map<String, dynamic> json) {
    final rawOccurred = (json['occurred_at'] as String? ?? '').trim();
    final parsedOccurred = rawOccurred.isNotEmpty
        ? DateTime.parse(rawOccurred.replaceFirst(' ', 'T')).toUtc()
        : DateTime.now().toUtc();
    return ManualAdjustmentEvent(
      id: (json['id'] as String? ?? _generatePbId()).trim(),
      idempotencyKey: (json['idempotency_key'] as String? ?? '').trim().isEmpty
          ? 'adj_${parsedOccurred.millisecondsSinceEpoch}_${json['id'] ?? _generatePbId()}'
          : (json['idempotency_key'] as String).trim(),
      adjustmentType:
          json['adjustment_type'] as String? ??
          ManualAdjustmentType.occupancyRecount,
      placeId: (json['place_id'] as String?)?.trim().isEmpty ?? true
          ? null
          : (json['place_id'] as String).trim(),
      placeName: json['place_name'] as String? ?? 'Atrativo',
      targetVisitId:
          (json['target_visit_id'] as String?)?.trim().isEmpty ?? true
          ? null
          : (json['target_visit_id'] as String).trim(),
      targetGroupCode:
          (json['target_group_code'] as String?)?.trim().isEmpty ?? true
          ? null
          : (json['target_group_code'] as String).trim().toUpperCase(),
      previousValue: (json['previous_value'] as num).toInt(),
      newValue: (json['new_value'] as num).toInt(),
      reasonCategory:
          json['reason_category'] as String? ??
          ManualAdjustmentReasonCategory.other,
      reason: json['reason'] as String? ?? 'Ajuste manual registrado',
      actorId: json['actor_id'] as String? ?? 'operador:desconhecido',
      actorRole: json['actor_role'] as String? ?? 'operador',
      deviceId: json['device_id'] as String? ?? 'tablet-sem-id',
      source: json['source'] as String? ?? 'app_tablet',
      occurredAt: parsedOccurred,
      isSynced: json['is_synced'] as bool? ?? false,
    );
  }

  static String _generatePbId() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    final rand = Random();
    return List.generate(15, (_) => chars[rand.nextInt(chars.length)]).join();
  }
}

/// Armazenamento local append-only no Hive (`config` box) para eventos imutáveis
/// de ajuste manual.
///
/// Não altera adapters Hive gerados (`*.g.dart`) e garante operação 100% offline.
class ManualAdjustmentStore {
  static const String _boxKey = 'manual_adjustment_events_outbox';

  /// Lê todos os eventos imutáveis registrados no tablet (mais recentes primeiro).
  static List<ManualAdjustmentEvent> readAll(Box configBox) {
    final raw = configBox.get(_boxKey);
    if (raw is! String || raw.isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      final events = <ManualAdjustmentEvent>[];
      for (final item in decoded) {
        if (item is Map) {
          try {
            events.add(
              ManualAdjustmentEvent.fromJson(Map<String, dynamic>.from(item)),
            );
          } catch (_) {
            // Ignora entrada corrompida isolada sem perder a trilha válida.
          }
        }
      }
      events.sort((a, b) => b.occurredAt.compareTo(a.occurredAt));
      return List.unmodifiable(events);
    } catch (_) {
      return const [];
    }
  }

  /// Eventos ainda não confirmados no PocketBase.
  static List<ManualAdjustmentEvent> readPending(Box configBox) {
    return readAll(configBox).where((e) => !e.isSynced).toList();
  }

  /// Eventos registrados hoje (horário local do tablet).
  static List<ManualAdjustmentEvent> readToday(Box configBox, {DateTime? now}) {
    final ref = now ?? DateTime.now();
    final dayStart = DateTime(ref.year, ref.month, ref.day);
    return readAll(configBox)
        .where((e) => !e.occurredAt.toLocal().isBefore(dayStart))
        .toList();
  }

  /// Anexa um novo evento imutável ao outbox local (idempotente por `id` / `idempotencyKey`).
  static Future<void> append(Box configBox, ManualAdjustmentEvent event) async {
    final current = List<ManualAdjustmentEvent>.from(readAll(configBox));
    final alreadyExists = current.any(
      (e) => e.id == event.id || e.idempotencyKey == event.idempotencyKey,
    );
    if (alreadyExists) return;
    current.add(event);
    await _persist(configBox, current);
  }

  /// Marca exclusivamente o flag de sincronização de um evento após confirmação
  /// remota. Nunca altera nem apaga dados de auditoria.
  static Future<void> markSynced(Box configBox, String eventId) async {
    final current = List<ManualAdjustmentEvent>.from(readAll(configBox));
    bool changed = false;
    for (int i = 0; i < current.length; i++) {
      if (current[i].id == eventId && !current[i].isSynced) {
        current[i] = current[i].markSynced();
        changed = true;
        break;
      }
    }
    if (changed) {
      await _persist(configBox, current);
    }
  }

  static Future<void> _persist(
    Box configBox,
    List<ManualAdjustmentEvent> events,
  ) async {
    await configBox.put(
      _boxKey,
      jsonEncode(events.map((e) => e.toLocalJson()).toList()),
    );
  }
}
