import 'dart:io';

import 'package:drift/drift.dart' show Variable;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:sqlite3/sqlite3.dart' as sqlite3;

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

    test('ops nunca tentadas passam à frente de op já falha', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutations([
        for (var i = 0; i < 55; i++)
          SyncMutation.upsert(OutboxStore.entityVisit, 'v$i', {'id': 'v$i'}),
      ]);
      final first = (await store.pendingBatch()).first;
      await store.markFailed(first.seq, '400 persistente');

      final batch = await store.pendingBatch();
      expect(batch, hasLength(50));
      expect(batch.map((o) => o.entityId), isNot(contains(first.entityId)));
      expect(batch.every((o) => o.attempts == 0), isTrue);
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

  group('OutboxStore — envelope W3C + freshness (SEC-01)', () {
    test(
      'op nasce com trace_id (32 hex) e traceparent W3C por tentativa',
      () async {
        final store = memoryStore();
        addTearDown(store.close);

        await store.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'id': 'v1'}),
        );

        final op = (await store.pendingBatch()).single;
        expect(op.traceId, matches(RegExp(r'^[0-9a-f]{32}$')));

        // `00-<trace_id>-<span_id>-01`: trace_id estável, span novo por chamada
        // (cada tentativa de envio é um span distinto no mesmo trace).
        final tp = op.traceparentHeader!;
        expect(tp, matches(RegExp(r'^00-[0-9a-f]{32}-[0-9a-f]{16}-01$')));
        expect(tp.substring(3, 35), op.traceId);
        expect(op.traceparentHeader, isNot(tp));
      },
    );

    test('upsert-latest-wins preserva o trace_id da op pendente', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'s': 'a'}),
      );
      final first = (await store.pendingBatch()).single;
      await store.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'s': 'b'}),
      );

      final second = (await store.pendingBatch()).single;
      expect(second.traceId, first.traceId);
    });

    test('markSynced persiste freshness_ms do ACK', () async {
      final store = memoryStore();
      addTearDown(store.close);

      await store.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {'id': 'v1'}),
      );
      final op = (await store.pendingBatch()).single;
      await store.markSynced(op.seq, freshnessMs: 4200);

      // pendingBatch não devolve ops confirmadas — lê a linha direto.
      final row = await store.database
          .customSelect(
            'SELECT freshness_ms FROM outbox WHERE seq = ?',
            variables: [Variable(op.seq)],
          )
          .getSingle();
      expect(row.read<int>('freshness_ms'), 4200);
    });

    test(
      'migração v1→v2: ALTER idempotente cobre banco sem as colunas novas',
      () async {
        final dir = await Directory.systemTemp.createTemp('outbox_mig');
        addTearDown(() => dir.delete(recursive: true));
        final file = File('${dir.path}/outbox.db');

        // Fixture do schema ORIGINAL (v1 — sem trace_id/freshness_ms) criado
        // por SQLite cru, fora do _ensureSchema do AppDatabase.
        final raw = sqlite3.sqlite3.open(file.path);
        raw.execute('''
          CREATE TABLE outbox (
            seq         INTEGER PRIMARY KEY AUTOINCREMENT,
            op_id       TEXT NOT NULL UNIQUE,
            entity_type TEXT NOT NULL,
            entity_id   TEXT NOT NULL,
            operation   TEXT NOT NULL,
            payload     TEXT NOT NULL,
            priority    INTEGER NOT NULL DEFAULT 0,
            attempts    INTEGER NOT NULL DEFAULT 0,
            last_error  TEXT,
            created_at  INTEGER NOT NULL,
            synced_at   INTEGER
          )
        ''');
        raw.execute(
          "INSERT INTO outbox (op_id, entity_type, entity_id, operation, "
          "payload, priority, created_at) VALUES ('op-legado', 'visit', "
          "'v-legacy', 'upsert', '{}', 0, 1700000000000)",
        );
        raw.close();

        // Abertura pela store roda _ensureSchema → ALTER TABLE das colunas.
        final store = OutboxStore.onExecutor(
          NativeDatabase(file, setup: AppDatabase.applyPragmas),
        );
        addTearDown(store.close);

        // Linha pré-migração: trace_id null → header omitido (nunca inválido).
        final legacy = (await store.pendingBatch()).single;
        expect(legacy.opId, 'op-legado');
        expect(legacy.traceId, isNull);
        expect(legacy.traceparentHeader, isNull);

        // Escrita pós-migração recebe trace_id normalmente.
        await store.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'v-new', {'id': 'x'}),
        );
        final ops = await store.pendingBatch();
        expect(ops.last.traceId, matches(RegExp(r'^[0-9a-f]{32}$')));

        // Reabrir o mesmo arquivo é idempotente (segunda execução do ALTER
        // não pode lançar "duplicate column").
        await store.close();
        final reopened = OutboxStore.onExecutor(
          NativeDatabase(file, setup: AppDatabase.applyPragmas),
        );
        addTearDown(reopened.close);
        expect(await reopened.pendingCount(), 2); // legado + novo
      },
    );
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
