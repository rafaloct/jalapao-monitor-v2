import 'dart:io';

import 'package:drift/drift.dart' show QueryExecutor;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/services/payments/ticket_check_service.dart';
import 'package:jalapao_monitor/services/payments/ticket_local_store.dart';
import 'package:jalapao_monitor/services/payments/ticket_verifier.dart';

/// Vetores reais do pay-api (mesmos do ticket_verifier_test).
const _pub = 'S8FSNFzY/D05Q8awe80F/wjucVcLa9fvIdmhw9Qi2kY=';
const _payload = 'JLPAY1:ferv_teste:a5a79d83c4e6bfdf:1796808803:entrada_adulto';
const _sig =
    'LigRcZER--zjeC83v_9Cea4p3MoykckH9I398O284Cy91j0nYxOxHnRUEElMLNuxZZxpcDr7Fee_KFdA4-7sCg==';
const _qr = '$_payload|$_sig';

QueryExecutor _mem() => NativeDatabase.memory();

Future<TicketLocalStore> _store(String dir) async {
  Hive.init(dir);
  final pubkeys = await Hive.openBox<String>('ticket_pubkeys_test');
  final uses = await Hive.openBox<int>('ticket_uses_test');
  return TicketLocalStore(pubkeys, uses);
}

void main() {
  group('TicketCheckService (offline-first)', () {
    test(
      'fluxo valido offline: verifica, consome e registra na outbox',
      () async {
        final store = await _store(Directory.systemTemp.createTempSync().path);
        await store.savePubkey('ferv_teste', _pub);
        final outbox = OutboxStore.onExecutor(_mem());
        final service = TicketCheckService(
          store: store,
          outbox: outbox,
          api: null, // sem rede — caminho de campo
          deviceId: 'tab-test',
          now: () => DateTime.utc(2026, 12, 8),
        );

        final r1 = await service.check(_qr);
        expect(r1.isValid, isTrue);
        expect(r1.serverSide, isFalse);

        // uso local marcado: segunda leitura ja retorna already_used offline
        final r2 = await service.check(_qr);
        expect(r2.verification, TicketVerification.alreadyUsed);

        // dois eventos append-only na outbox (valido + already_used)
        final ops = await outbox.pendingBatch();
        expect(ops.length, 2);
        expect(ops.first.collection, 'ticket_uses');
        final first = ops.first.payload;
        expect(first['verification'], 'valid');
        expect(first['verified_offline'], isTrue);
        expect(first['device_id'], 'tab-test');
        expect(first['ticket_id'], 'a5a79d83c4e6bfdf');
        final second = ops[1].payload;
        expect(second['verification'], 'already_used');

        await outbox.close();
        await store.close();
      },
    );

    test('namespace estrangeiro registra not_jlpay1 sem bloquear', () async {
      final store = await _store(Directory.systemTemp.createTempSync().path);
      final outbox = OutboxStore.onExecutor(_mem());
      final service = TicketCheckService(
        store: store,
        outbox: outbox,
        now: () => DateTime.utc(2026, 12, 8),
      );

      final r = await service.check('VOUCHER:mateiros:123');
      expect(r.verification, TicketVerification.notJlpay1);

      final ops = await outbox.pendingBatch();
      expect(ops.length, 1);
      expect(ops.first.payload['verification'], 'not_jlpay1');
      expect(ops.first.payload['payload'], 'VOUCHER:mateiros:123');

      await outbox.close();
      await store.close();
    });

    test('importPubkeyFromPlace alimenta o cache offline', () async {
      final store = await _store(Directory.systemTemp.createTempSync().path);
      final service = TicketCheckService(store: store);
      expect(store.pubkeyFor('ferv_teste'), isNull);
      await service.importPubkeyFromPlace('ferv_teste', _pub);
      expect(store.pubkeyFor('ferv_teste'), _pub);
      // vazio nunca sobrescreve chave existente
      await service.importPubkeyFromPlace('ferv_teste', '');
      expect(store.pubkeyFor('ferv_teste'), _pub);
      await store.close();
    });
  });

  group('OutboxStore ticket_uses', () {
    test('entityTicketUse mapeia para collection ticket_uses', () {
      expect(
        OutboxStore.collectionFor(OutboxStore.entityTicketUse),
        'ticket_uses',
      );
    });
  });
}
