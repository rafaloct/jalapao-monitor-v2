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
///
/// Retorna o `server_received_at` do ACK (timestamp `updated`/`created`
/// gerado pelo servidor no record devolvido) — usado pelo dreno para medir a
/// *sync freshness* `server_received_at - occurred_at` (SEC-01). `null` em
/// replay `duplicate` (nenhum record novo) ou quando a resposta não traz o
/// timestamp.
abstract class SyncSink {
  Future<DateTime?> apply(OutboxOp op);
}

/// PocketBase: `upsert` = `update` → `create` em 404 (mesma semântica do sync
/// legado); `create` = POST direto tolerante a duplicidade por
/// id/`idempotency_key` (replay seguro após crash entre envio e confirmação).
///
/// SEC-01 — envelope OTLP/HTTP enxuto: cada chamada propaga
/// - `traceparent` (W3C Trace Context): `00-<trace_id da op>-<span_id novo>-01`
///   — o trace atravessa app→servidor e o mesmo `trace_id` correlaciona todos
///   os retries da op, cliente e backend;
/// - `Idempotency-Key` = `op_id` UUID v4 — a mesma chave do envelope canônico
///   de `docs/contracts/` (POST /v1/commands), já deduplicável server-side.
///
/// É o substituto enxuto do pacote `opentelemetry` (depreciado no pub.dev em
/// out/2026) e do `dartastic_opentelemetry`: a stack atual (PocketBase, sem
/// collector OTLP) não tem endpoint de spans — propagar o contexto W3C na
/// própria requisição de negócio entrega a correlação e a medida de
/// freshness sem SDK novo nem transporte paralelo.
class PocketBaseSyncSink implements SyncSink {
  final PocketBase _pb;

  // Nota: `pb.autoCancellation(false)` é regra do Hub (JS SDK) — não existe
  // no SDK Dart 0.23.x, que não suporta cancelamento automático de requests.
  PocketBaseSyncSink(this._pb);

  @override
  Future<DateTime?> apply(OutboxOp op) async {
    try {
      final collection = _pb.collection(op.collection);
      final body = op.payload;
      final headers = _envelopeHeaders(op);
      if (op.operation == OutboxStore.opCreate) {
        try {
          final rec = await collection.create(body: body, headers: headers);
          return _serverReceivedAt(rec);
        } on ClientException catch (e) {
          if (_isDuplicate(e)) return null; // replay de op já confirmada
          rethrow;
        }
      } else {
        try {
          final rec = await collection.update(
            op.entityId,
            body: body,
            headers: headers,
          );
          return _serverReceivedAt(rec);
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            final rec = await collection.create(body: body, headers: headers);
            return _serverReceivedAt(rec);
          }
          rethrow;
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

  /// Headers do envelope OTLP/HTTP por tentativa (SEC-01): `Idempotency-Key`
  /// estável (`op_id`) + `traceparent` W3C com span novo por tentativa —
  /// ausente quando a linha é anterior à coluna `trace_id`.
  static Map<String, String> _envelopeHeaders(OutboxOp op) {
    final headers = <String, String>{'Idempotency-Key': op.opId};
    final traceparent = op.traceparentHeader;
    if (traceparent != null) headers['traceparent'] = traceparent;
    return headers;
  }

  /// `server_received_at`: o `updated`/`created` do record é gerado pelo
  /// servidor — comparado ao `created_at` da outbox mede a lag real do dado
  /// de campo (e expõe skew de relógio do tablet quando negativo).
  static DateTime? _serverReceivedAt(RecordModel rec) {
    for (final key in const ['updated', 'created']) {
      final raw = rec.data[key];
      if (raw is String) {
        final t = DateTime.tryParse(raw);
        if (t != null) return t.toUtc();
      }
    }
    return null;
  }

  static bool _isDuplicate(ClientException e) {
    if (e.statusCode != 400) return false;
    final s = e.response.toString().toLowerCase();
    return s.contains('unique') ||
        s.contains('idempotency_key') ||
        s.contains('already exists');
  }
}
