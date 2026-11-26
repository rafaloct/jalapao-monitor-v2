import 'dart:async';
import 'dart:io';

import 'package:pocketbase/pocketbase.dart';

import '../db/outbox_store.dart';

/// Transporte indisponível (rede caiu, DNS, timeout, 5xx). O dreno da outbox
/// aborta o lote inteiro — continuar só queimaria tentativas em cada op.
class SyncUnavailableException implements Exception {
  final Object cause;

  const SyncUnavailableException(this.cause);

  @override
  String toString() => 'SyncUnavailableException: $cause';
}

/// Destino das operações pendentes da outbox (SYNC-01).
abstract class SyncSink {
  Future<void> apply(OutboxOp op);
}

/// PocketBase: `upsert` = `update` → `create` em 404 (mesma semântica do sync
/// legado); `create` = POST direto tolerante a duplicidade por
/// id/`idempotency_key` (replay seguro após crash entre envio e confirmação).
class PocketBaseSyncSink implements SyncSink {
  final PocketBase _pb;

  // Nota: `pb.autoCancellation(false)` é regra do Hub (JS SDK) — não existe
  // no SDK Dart 0.23.x, que não suporta cancelamento automático de requests.
  PocketBaseSyncSink(this._pb);

  @override
  Future<void> apply(OutboxOp op) async {
    try {
      final collection = _pb.collection(op.collection);
      final body = op.payload;
      if (op.operation == OutboxStore.opCreate) {
        try {
          await collection.create(body: body);
        } on ClientException catch (e) {
          if (_isDuplicate(e)) return; // replay de op já confirmada
          rethrow;
        }
      } else {
        try {
          await collection.update(op.entityId, body: body);
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            await collection.create(body: body);
          } else {
            rethrow;
          }
        }
      }
    } on ClientException catch (e) {
      if (e.statusCode == 0 || e.statusCode >= 500) {
        throw SyncUnavailableException(e);
      }
      // 4xx (inclui 404 de collection inexistente): falha da operação,
      // não do transporte — markFailed e segue o lote.
      rethrow;
    } on TimeoutException catch (e) {
      throw SyncUnavailableException(e);
    } on SocketException catch (e) {
      throw SyncUnavailableException(e);
    }
  }

  static bool _isDuplicate(ClientException e) {
    if (e.statusCode != 400) return false;
    final s = e.response.toString().toLowerCase();
    return s.contains('unique') ||
        s.contains('idempotency_key') ||
        s.contains('already exists');
  }
}
