import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';

OutboxStore memoryStore() => OutboxStore.onExecutor(
  NativeDatabase.memory(setup: AppDatabase.applyPragmas),
);

void main() {
  group('OutboxStore — atomicidade transacional (crash simulado)', () {
    test('falha no meio do lote não deixa estado parcial', () async {
      final store = memoryStore();
      addTearDown(store.close);

      // 2ª mutação tem payload não serializável → jsonEncode lança DENTRO da
      // transação. Um crash real no mesmo ponto produziria o mesmo rollback.
      await expectLater(
        store.recordMutations([
          SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'id': 'v1'}),
          SyncMutation.upsert(OutboxStore.entityVisit, 'v2', {'bad': Object()}),
        ]),
        throwsA(isA<Object>()),
      );

      expect(await store.domainMutationCount(), 0);
      expect(await store.outboxRowCount(), 0);
      expect(await store.pendingCount(), 0);
    });

    test('domínio e outbox gravam juntos na mesma transação', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutations([
        SyncMutation.upsert(OutboxStore.entityPlace, 'p1', {'id': 'p1'}),
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'id': 'v1'}),
      ]);

      expect(await store.domainMutationCount(), 2);
      expect(await store.outboxRowCount(), 2);
    });
  });

  group('OutboxStore — ordenação causal e prioridades', () {
    test('pendingBatch devolve ops em ordem de seq', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutations([
        SyncMutation.upsert(OutboxStore.entityVisit, 'a', {'id': 'a'}),
        SyncMutation.upsert(OutboxStore.entityVisit, 'b', {'id': 'b'}),
        SyncMutation.upsert(OutboxStore.entityVisit, 'c', {'id': 'c'}),
      ]);

      final batch = await store.pendingBatch();
      expect(batch.map((o) => o.entityId), ['a', 'b', 'c']);
      expect(batch[0].seq < batch[1].seq, isTrue);
      expect(batch[1].seq < batch[2].seq, isTrue);
    });

    test(
      'P0 (metadados) drena antes de P1 (mídia) mesmo gravado depois',
      () async {
        final store = memoryStore();
        addTearDown(store.close);

        await store.recordMutations([
          SyncMutation.upsert(OutboxStore.entityVisit, 'media-first', {
            'id': 'm',
          }, priority: OutboxStore.priorityMedia),
          SyncMutation.upsert(OutboxStore.entityVisit, 'meta-later', {
            'id': 'p',
          }, priority: OutboxStore.priorityMetadata),
        ]);

        final batch = await store.pendingBatch();
        expect(batch.first.entityId, 'meta-later');
        expect(batch.last.entityId, 'media-first');
      },
    );

    test('lote respeita o limite de 50 ops', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutations([
        for (var i = 0; i < 120; i++)
          SyncMutation.upsert(OutboxStore.entityVisit, 'v$i', {'id': 'v$i'}),
      ]);

      final batch = await store.pendingBatch();
      expect(batch.length, OutboxStore.defaultBatchSize);
      expect(await store.pendingCount(), 120);
    });

    test('upsert-latest-wins: nova mutação atualiza a op pendente em vez de empilhar', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'status': 'fila'}),
      );
      await store.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'status': 'agua'}),
      );

      expect(await store.pendingCount(), 1);
      expect(await store.domainMutationCount(), 1);
      final op = (await store.pendingBatch()).single;
      expect(op.payload['status'], 'agua');
    });
  });

  group('OutboxStore — ciclo de vida das ops', () {
    test(
      'markSynced remove do pendente e markFailed conta tentativa',
      () async {
        final store = memoryStore();
        addTearDown(store.close);

        await store.recordMutations([
          SyncMutation.upsert(OutboxStore.entityVisit, 'ok', {'id': 'ok'}),
          SyncMutation.upsert(OutboxStore.entityVisit, 'fail', {'id': 'fail'}),
        ]);

        final batch = await store.pendingBatch();
        await store.markSynced(batch.first.seq);
        await store.markFailed(batch.last.seq, 'boom');

        final remaining = await store.pendingBatch();
        expect(remaining.single.entityId, 'fail');
        expect(remaining.single.attempts, 1);
        expect(remaining.single.lastError, 'boom');
      },
    );

    test(
      'discardPending remove op pendente e projeção de entidade apagada',
      () async {
        final store = memoryStore();
        addTearDown(store.close);

        await store.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'gone', {'id': 'gone'}),
        );
        await store.discardPending(OutboxStore.entityVisit, 'gone');

        expect(await store.pendingCount(), 0);
        expect(await store.domainMutationCount(), 0);
      },
    );

    test('op_id é UUID v4 único por op', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutations([
        for (var i = 0; i < 5; i++)
          SyncMutation.upsert(OutboxStore.entityVisit, 'v$i', {'id': 'v$i'}),
      ]);

      final ids = (await store.pendingBatch()).map((o) => o.opId).toSet();
      expect(ids.length, 5);
      final uuidV4 = RegExp(
        r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
      );
      expect(ids.every(uuidV4.hasMatch), isTrue);
    });
  });

  group('OutboxStore — durabilidade em arquivo', () {
    test('ops pendentes sobrevivem a fechar e reabrir o banco', () async {
      final dir = await Directory.systemTemp.createTemp('outbox_test');
      addTearDown(() => dir.delete(recursive: true));
      final file = File('${dir.path}/outbox.db');

      Future<OutboxStore> open() => Future.value(
        OutboxStore.onExecutor(
          NativeDatabase(file, setup: AppDatabase.applyPragmas),
        ),
      );

      var store = await open();
      await store.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'id': 'v1'}),
      );
      await store.close();

      store = await open();
      addTearDown(store.close);
      expect(await store.pendingCount(), 1);
      final op = (await store.pendingBatch()).single;
      expect(op.entityId, 'v1');
      // WAL está ativo conforme pragmas do SYNC-01.
      final journal = await store.database
          .customSelect('PRAGMA journal_mode')
          .getSingle();
      expect(journal.read<String>('journal_mode'), 'wal');
    });
  });
}
