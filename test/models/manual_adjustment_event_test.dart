import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';

void main() {
  group('ManualAdjustmentEvent & Store (AUD-3 · Dec. 099/2026 art. 4º)', () {
    late Directory tempDir;
    late Box configBox;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('jalapao_audit_');
      Hive.init(tempDir.path);
      configBox = await Hive.openBox('config_audit_test');
    });

    tearDown(() async {
      await configBox.close();
      await Hive.close();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test(
      'cria evento imutável com delta, timestamp UTC e payload completo',
      () {
        final localTime = DateTime(2026, 11, 22, 10, 15, 0);
        final event = ManualAdjustmentEvent.create(
          adjustmentType: ManualAdjustmentType.capacityOverride,
          placeId: 'place1234567890',
          placeName: 'Fervedouro da Ceiça',
          previousValue: 10,
          newValue: 8,
          reasonCategory: ManualAdjustmentReasonCategory.environmentalCondition,
          reason: 'Turbidez elevada após chuva forte no entorno',
          actorId: 'fiscal@mateiros.to.gov.br',
          actorRole: 'coordenador',
          deviceId: 'TAB-01',
          occurredAt: localTime,
        );

        expect(event.id.length, 15);
        expect(event.idempotencyKey, startsWith('adj_'));
        expect(event.delta, -2);
        expect(event.occurredAt.isUtc, isTrue);
        expect(event.isSynced, isFalse);

        final json = event.toJson();
        expect(json['adjustment_type'], 'capacity_override');
        expect(json['previous_value'], 10);
        expect(json['new_value'], 8);
        expect(json['delta'], -2);
        expect(json['reason_category'], 'condicao_ambiental');
        expect(json['reason'], 'Turbidez elevada após chuva forte no entorno');
        expect(json['actor_id'], 'fiscal@mateiros.to.gov.br');
        expect(json['device_id'], 'TAB-01');
        expect(json['occurred_at'], endsWith('Z'));
        expect(json.containsKey('is_synced'), isFalse);

        final roundtrip = ManualAdjustmentEvent.fromJson(event.toLocalJson());
        expect(roundtrip.id, event.id);
        expect(roundtrip.idempotencyKey, event.idempotencyKey);
        expect(roundtrip.delta, -2);
        expect(roundtrip.reason, event.reason);
        expect(roundtrip.actorId, event.actorId);
      },
    );

    test('rejeita ajuste sem motivo obrigatório ou sem alteração de valor', () {
      expect(
        () => ManualAdjustmentEvent.create(
          adjustmentType: ManualAdjustmentType.occupancyRecount,
          placeName: 'Cachoeira da Formiga',
          previousValue: 14,
          newValue: 12,
          reasonCategory: ManualAdjustmentReasonCategory.other,
          reason: 'abc',
          actorId: 'operador:TAB-01',
          actorRole: 'operador',
          deviceId: 'TAB-01',
        ),
        throwsArgumentError,
      );

      expect(
        () => ManualAdjustmentEvent.create(
          adjustmentType: ManualAdjustmentType.capacityOverride,
          placeName: 'Fervedouro Buritis',
          previousValue: 10,
          newValue: 10,
          reasonCategory: ManualAdjustmentReasonCategory.physicalRecount,
          reason: 'Motivo válido porém sem mudança de valor',
          actorId: 'operador:TAB-01',
          actorRole: 'operador',
          deviceId: 'TAB-01',
        ),
        throwsArgumentError,
      );

      expect(
        () => ManualAdjustmentEvent.create(
          adjustmentType: ManualAdjustmentType.occupancyRecount,
          placeName: 'Fervedouro Buritis',
          previousValue: 5,
          newValue: -1,
          reasonCategory: ManualAdjustmentReasonCategory.physicalRecount,
          reason: 'Valor negativo deve falhar',
          actorId: 'operador:TAB-01',
          actorRole: 'operador',
          deviceId: 'TAB-01',
        ),
        throwsArgumentError,
      );
    });

    test('ManualAdjustmentStore é append-only, idempotente e preserva auditoria ao marcar synced', () async {
      final event = ManualAdjustmentEvent.create(
        adjustmentType: ManualAdjustmentType.queueRemoval,
        placeId: 'p-ceica',
        placeName: 'Fervedouro da Ceiça',
        targetVisitId: 'v12345678901234',
        targetGroupCode: 'G-004',
        previousValue: 4,
        newValue: 0,
        reasonCategory: ManualAdjustmentReasonCategory.missedExit,
        reason: 'Grupo desistiu da espera na fila',
        actorId: 'operador:TAB-01',
        actorRole: 'operador',
        deviceId: 'TAB-01',
      );

      await ManualAdjustmentStore.append(configBox, event);
      // Append duplicado com mesmo id/idempotencyKey é ignorado (idempotência)
      await ManualAdjustmentStore.append(configBox, event);

      expect(ManualAdjustmentStore.readAll(configBox).length, 1);
      expect(ManualAdjustmentStore.readPending(configBox).length, 1);
      expect(ManualAdjustmentStore.readToday(configBox).length, 1);

      await ManualAdjustmentStore.markSynced(configBox, event.id);

      final all = ManualAdjustmentStore.readAll(configBox);
      expect(all.length, 1);
      expect(all.first.isSynced, isTrue);
      expect(all.first.reason, 'Grupo desistiu da espera na fila');
      expect(all.first.targetGroupCode, 'G-004');
      expect(ManualAdjustmentStore.readPending(configBox), isEmpty);
    });
  });
}
