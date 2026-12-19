import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:pocketbase/pocketbase.dart';

import '../db/outbox_store.dart';
import 'auth_service.dart';
import 'places/place_gallery.dart';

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

  /// Cliente da sessão do gestor (#323), quando logado. Cadastro de local
  /// e galeria só são escritos pelo gestor nas regras do PocketBase; a
  /// sessão do posto (operador) recebe 400/404 nessas ops. Sem gestor
  /// logado, cai na sessão do posto e a op falha visível/retenta — nunca
  /// some em silêncio.
  final PocketBase? Function() _gestorClient;

  // Nota: `pb.autoCancellation(false)` é regra do Hub (JS SDK) — não existe
  // no SDK Dart 0.23.x, que não suporta cancelamento automático de requests.
  PocketBaseSyncSink(this._pb, {PocketBase? Function()? gestorClient})
    : _gestorClient = gestorClient ?? (() => AuthService.activeGestorClient);

  PocketBase _clientFor(OutboxOp op) =>
      (op.entityType == OutboxStore.entityPlace ||
          op.entityType == OutboxStore.entityPlaceGallery)
      ? (_gestorClient() ?? _pb)
      : _pb;

  @override
  Future<DateTime?> apply(OutboxOp op) async {
    if (op.entityType == OutboxStore.entityPlaceGallery) {
      return _applyPlaceGallery(op, _clientFor(op));
    }
    try {
      final collection = _clientFor(op).collection(op.collection);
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
      } else if (op.operation == OutboxStore.opUpdate) {
        // PATCH parcial (#370): update puro. 404 aqui é falha da op
        // (place inexistente/sem permissão do gerente), nunca create —
        // criar registro só com o campo parcial seria fantasma.
        final rec = await collection.update(
          op.entityId,
          body: body,
          headers: headers,
        );
        return _serverReceivedAt(rec);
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

  /// GAL-1 (#323): upload multipart da galeria para `places.gallery`
  /// (append via campo `gallery+`). Idempotente em retry: foto cujo prefixo
  /// `gal_<hash16>` já está na galeria remota não sobe de novo. Arquivo
  /// local sumido é falha visível da op (markFailed + last_error), nunca
  /// sucesso silencioso. Place ainda não sincronizado (404) também falha
  /// e retenta no próximo ciclo, depois que a op P0 do cadastro drenar.
  Future<DateTime?> _applyPlaceGallery(OutboxOp op, PocketBase pb) async {
    try {
      final placeId = op.payload['place_id'] as String? ?? op.entityId;
      final queued = ((op.payload['files'] as List?) ?? const [])
          .whereType<Map>()
          .map(
            (e) => PlaceGalleryPhoto.fromJson(
              e.map((k, v) => MapEntry(k.toString(), v)),
            ),
          )
          .toList();
      if (queued.isEmpty) return null;

      final current = await pb
          .collection('places')
          .getOne(placeId, fields: 'id,gallery,updated');
      final remote = ((current.data['gallery'] as List?) ?? const [])
          .whereType<String>()
          .toList();
      final pending = PlaceGallery.pendingUploads(
        queued: queued,
        remoteGalleryFileNames: remote,
      );
      if (pending.isEmpty) return _serverReceivedAt(current);
      if (remote.length + pending.length > PlaceGallery.maxPhotos) {
        throw ClientException(
          statusCode: 400,
          response: {
            'message':
                'Galeria já tem ${remote.length} foto(s); '
                'máximo de ${PlaceGallery.maxPhotos} por local.',
          },
        );
      }

      final boundary = '----jalapao${op.opId.replaceAll('-', '')}';
      final body = <int>[];
      for (final photo in pending) {
        final file = File(photo.path);
        if (!await file.exists()) {
          throw ClientException(
            statusCode: 400,
            response: {
              'message':
                  'Foto da galeria não encontrada no tablet '
                  '(${photo.uploadName}). Reabra o cadastro e escolha de novo.',
            },
          );
        }
        body.addAll(
          utf8.encode(
            '--$boundary\r\n'
            'Content-Disposition: form-data; name="gallery+"; '
            'filename="${photo.uploadName}"\r\n'
            'Content-Type: ${photo.mimeType}\r\n\r\n',
          ),
        );
        body.addAll(await file.readAsBytes());
        body.addAll(utf8.encode('\r\n'));
      }
      body.addAll(utf8.encode('--$boundary--\r\n'));

      final uri = Uri.parse(
        '${pb.baseUrl}/api/collections/places/records/$placeId',
      );
      final client = HttpClient();
      try {
        final request = await client.patchUrl(uri);
        request.headers.set(
          HttpHeaders.contentTypeHeader,
          'multipart/form-data; boundary=$boundary',
        );
        if (pb.authStore.isValid) {
          request.headers.set(
            HttpHeaders.authorizationHeader,
            pb.authStore.token,
          );
        }
        _envelopeHeaders(op).forEach(request.headers.set);
        request.add(body);
        final response = await request.close();
        final text = await response.transform(utf8.decoder).join();
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw ClientException(
            url: uri,
            statusCode: response.statusCode,
            response: {'message': text},
          );
        }
        final decoded = jsonDecode(text);
        if (decoded is Map<String, dynamic>) {
          final updated = decoded['updated'];
          if (updated is String) return DateTime.tryParse(updated)?.toUtc();
        }
        return null;
      } finally {
        client.close(force: true);
      }
    } on ClientException catch (e) {
      if (e.statusCode == 0 || e.statusCode >= 500) {
        throw SyncUnavailableException(e);
      }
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
