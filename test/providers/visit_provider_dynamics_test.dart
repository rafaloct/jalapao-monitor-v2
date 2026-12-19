import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/providers/visit_provider.dart';
import 'package:jalapao_monitor/services/sync_service.dart';

/// Probe offline — os testes de dinâmica rodam sem canal: toda mutação
/// permanece pendente na outbox transacional até o sync abrir.
class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

/// APP-DYN-01 — dinâmicas reais de campo de
/// `docs/research/RELATOS-DINAMICAS-JALAPAO.md` (síntese para produto):
/// comboio (#5), reentrada "sair e voltar ao fim da fila" (#2 + contrato
/// `queue-notification.md` §6), modo exclusivo de hóspedes (#11), ritmo
/// banho+fotos ajustável (#3, #4) e ETA por posição na fila (#12).
void main() {
  late Directory tempDir;
  late Box<Visit> visitsBox;
  late Box configBox;
  late OutboxStore outbox;
  late VisitProvider provider;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('dyn_test_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
    visitsBox = await Hive.openBox<Visit>('visits_test');
    configBox = await Hive.openBox('config_test');
    await configBox.putAll({
      'atrativo': 'Fervedouro Teste',
      'tabletId': 'TAB-DYN',
      'poolCapacity': 10,
      'bathTimeMinutes': 20,
      'isConfigured': true,
    });
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    provider = VisitProvider(
      visitsBox,
      configBox,
      outbox: outbox,
      connectivityProbe: _OfflineProbe(),
    );
  });

  tearDown(() async {
    provider.dispose();
    await outbox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  group('síntese #5 — comboio (agências chegam com 2–6 grupos juntos)', () {
    test(
      'N grupos enfileirados numa transação, G-### e tokens distintos',
      () async {
        final visits = await provider.addConvoyToQueue(
          groups: 3,
          paxPerGroup: 6,
          originCity: 'Palmas',
        );

        expect(visits, hasLength(3));
        final queue = provider.queueVisits;
        expect(queue, hasLength(3));

        // Códigos efêmeros sequenciais e group_ids distintos por grupo.
        expect(queue[0].groupName, 'G-001');
        expect(queue[1].groupName, 'G-002');
        expect(queue[2].groupName, 'G-003');
        expect(queue[0].groupId, isNot(queue[1].groupId));

        // arrival_time ordenado — o comboio inteiro vira posições consecutivas.
        expect(
          queue[0].arrivalTime.isBefore(queue[1].arrivalTime) ||
              queue[0].arrivalTime.isAtSameMomentAs(queue[1].arrivalTime),
          isTrue,
        );
        expect(
          queue[1].arrivalTime.isBefore(queue[2].arrivalTime) ||
              queue[1].arrivalTime.isAtSameMomentAs(queue[2].arrivalTime),
          isTrue,
        );

        // Uma única transação de outbox: 3 upserts pendentes com tokens opacos
        // distintos (contrato §6 — tokens/grupos sequenciais).
        final batch = await outbox.pendingBatch();
        expect(batch, hasLength(3));
        final tokens = batch.map((op) => op.payload['queue_token']).toSet();
        expect(tokens, hasLength(3));
        expect(tokens.every((t) => t is String && t.length >= 20), isTrue);
      },
    );

    test('comboio de 1 grupo equivale a addToQueue', () async {
      final visits = await provider.addConvoyToQueue(groups: 1, paxPerGroup: 4);
      expect(visits.single.status, 'fila');
      expect(provider.queueVisits, hasLength(1));
      expect(await outbox.pendingCount(), 1);
    });
  });

  group('síntese #2 + contrato §6 — reentrada "sair e voltar ao fim da fila"', () {
    test(
      'reentrada total preserva G-###, group_id, origem e queue_token',
      () async {
        final queued = await provider.addToQueue(5, originCity: 'Goiânia');
        final token = provider.queueTokenFor(queued.id);
        expect(token, isNotNull);

        await provider.moveToWater(queued, 5);
        final water = provider.waterVisits.single;

        final reentry = await provider.returnToQueue(water);

        // Visita original concluída; reentrada é registro novo no fim da fila.
        expect(water.status, 'concluido');
        expect(water.exitTime, isNotNull);
        expect(reentry.status, 'fila');
        expect(reentry.paxQty, 5);
        expect(reentry.id, isNot(water.id));

        // O grupo mantém identidade e o QR do ticket segue válido.
        expect(reentry.groupName, water.groupName);
        expect(reentry.groupId, water.groupId);
        expect(reentry.originCity, 'Goiânia');
        expect(provider.queueTokenFor(reentry.id), token);

        // Payload da reentrada na outbox carrega o mesmo queue_token.
        final batch = await outbox.pendingBatch();
        final reentryOp = batch.firstWhere((op) => op.entityId == reentry.id);
        expect(reentryOp.payload['queue_token'], token);
      },
    );

    test(
      'reentrada parcial: parte sai p/ o fim da fila, resto fica na água',
      () async {
        final queued = await provider.addToQueue(6, originCity: 'Palmas');
        await provider.moveToWater(queued, 6);
        final water = provider.waterVisits.single;

        final reentry = await provider.returnToQueue(water, paxCount: 2);

        expect(water.status, 'agua');
        expect(water.paxQty, 4);
        expect(reentry.paxQty, 2);
        expect(reentry.groupId, water.groupId);
        expect(
          provider.queueTokenFor(reentry.id),
          provider.queueTokenFor(water.id),
        );

        // A parte que saiu da água gera registro concluído do banho.
        final concluded = visitsBox.values.where(
          (v) => v.status == 'concluido',
        );
        expect(concluded.single.paxQty, 2);
      },
    );

    test(
      'reentrada vai para o FIM da fila (arrival_time mais recente)',
      () async {
        final first = await provider.addToQueue(3);
        await provider.moveToWater(first, 3);
        final water = provider.waterVisits.single;

        // Outro grupo entra na fila enquanto o primeiro estava na água.
        final other = await provider.addToQueue(2, originCity: 'Palmas');
        final reentry = await provider.returnToQueue(water);

        final queue = provider.queueVisits;
        expect(queue.first.id, other.id);
        expect(queue.last.id, reentry.id);
      },
    );

    test(
      'token propaga do registro de fila p/ água na entrada parcial',
      () async {
        final queued = await provider.addToQueue(8);
        final token = provider.queueTokenFor(queued.id);

        await provider.moveToWater(queued, 3);
        final water = provider.waterVisits.single;

        // A visita de água criada na entrada parcial herda o token do grupo
        // — sem isso `returnToQueue` perderia o vínculo com o QR do ticket.
        expect(provider.queueTokenFor(water.id), token);
      },
    );
  });

  group('síntese #11 — noite exclusiva de hóspedes', () {
    test('toggle persiste no configBox e é desligável', () async {
      expect(provider.isGuestExclusiveMode, isFalse);

      await provider.setGuestExclusiveMode(true);
      expect(provider.isGuestExclusiveMode, isTrue);
      expect(configBox.get('guestExclusiveMode'), true);

      await provider.setGuestExclusiveMode(false);
      expect(provider.isGuestExclusiveMode, isFalse);
    });
  });

  group('sínteses #3/#4 — ritmo banho + buffer de fotos ajustável', () {
    test('saveBathCycle persiste, clampa e compõe ciclo efetivo', () async {
      await provider.saveBathCycle(bathTimeMinutes: 10, photoBufferMinutes: 7);
      expect(provider.bathTimeMinutes, 10);
      expect(provider.photoBufferMinutes, 7);
      expect(provider.effectiveCycleMinutes, 17);

      // Limites operacionais: banho 1–120, fotos 0–30.
      await provider.saveBathCycle(bathTimeMinutes: 0, photoBufferMinutes: 99);
      expect(provider.bathTimeMinutes, 1);
      expect(provider.photoBufferMinutes, 30);
    });
  });

  group('síntese #12 + contrato §4 — ciclo local mediano e ETA da fila', () {
    test('sem histórico, ciclo local é o bathTimeMinutes configurado', () {
      expect(provider.localCycleMinutes, 20);
      expect(provider.waitEstimateMinutes(1), 0);
      expect(provider.waitEstimateMinutes(2), 20);
    });

    test(
      'mediana dos ciclos entry→exit recentes alimenta a estimativa',
      () async {
        // Âncora no meio-dia de hoje: seed relativo a DateTime.now()
        // cruzava a meia-noite e caía fora do histórico do dia (flake
        // 00:00–01:20, CI vermelho na main).
        final now = DateTime.now();
        final exit = DateTime(now.year, now.month, now.day, 12);
        Future<void> seedConcluded(String id, int minutes) => visitsBox.put(
          id,
          Visit(
            id: id,
            paxQty: 4,
            status: 'concluido',
            arrivalTime: exit.subtract(Duration(minutes: minutes + 20)),
            entryTime: exit.subtract(Duration(minutes: minutes)),
            exitTime: exit,
            atrativo: 'Fervedouro Teste',
            tabletId: 'TAB-DYN',
            groupId: id,
            isSynced: true,
          ),
        );

        await seedConcluded('h1', 30);
        await seedConcluded('h2', 40);

        // Mediana de [30, 40] = 35 — substitui o fallback de 20 min.
        expect(provider.localCycleMinutes, 35);
        expect(provider.waitEstimateMinutes(1), 0);
        expect(provider.waitEstimateMinutes(2), 35);
        expect(provider.waitEstimateMinutes(3), 70);
      },
    );
  });
}
