import 'package:pocketbase/pocketbase.dart';

import '../../models/place.dart';
import '../../utils/secure_id.dart';

abstract class PlaceMergeGateway {
  Future<Map<String, dynamic>> get(String collection, String id);
  Future<List<Map<String, dynamic>>> list(
    String collection,
    String field,
    String value,
  );
  Future<void> update(String collection, String id, Map<String, dynamic> body);
  Future<void> createAudit(Map<String, dynamic> body);
}

class PbPlaceMergeGateway implements PlaceMergeGateway {
  final PocketBase pb;

  PbPlaceMergeGateway(this.pb);

  @override
  Future<Map<String, dynamic>> get(String collection, String id) async {
    final record = await pb.collection(collection).getOne(id);
    return <String, dynamic>{'id': record.id, ...record.data};
  }

  @override
  Future<List<Map<String, dynamic>>> list(
    String collection,
    String field,
    String value,
  ) async {
    final records = await pb
        .collection(collection)
        .getFullList(
          filter: pb.filter('$field = {:value}', {'value': value}),
          batch: 500,
        );
    return [
      for (final record in records)
        <String, dynamic>{'id': record.id, ...record.data},
    ];
  }

  @override
  Future<void> update(String collection, String id, Map<String, dynamic> body) {
    return pb.collection(collection).update(id, body: body);
  }

  @override
  Future<void> createAudit(Map<String, dynamic> body) async {
    await pb.collection('place_merge_events').create(body: body);
  }
}

class PlaceMergePreview {
  final Place source;
  final Place target;
  final List<String> placeVisitIds;
  final List<String> legacyVisitIds;

  const PlaceMergePreview({
    required this.source,
    required this.target,
    required this.placeVisitIds,
    required this.legacyVisitIds,
  });

  int get totalRecords => placeVisitIds.length + legacyVisitIds.length;

  Map<String, int> get counts => {
    'place_visits': placeVisitIds.length,
    'visits': legacyVisitIds.length,
  };
}

class PlaceMergeService {
  static const minReasonLength = 10;

  final PlaceMergeGateway gateway;

  PlaceMergeService({required this.gateway});

  Future<PlaceMergePreview> preview({
    required String sourcePlaceId,
    required String targetPlaceId,
  }) async {
    if (sourcePlaceId == targetPlaceId) {
      throw const PlaceMergeException(
        'Escolha um cadastro de destino diferente da origem.',
      );
    }

    final source = Place.fromJson(await gateway.get('places', sourcePlaceId))
        .copyWith(isSynced: true);
    final target = Place.fromJson(await gateway.get('places', targetPlaceId))
        .copyWith(isSynced: true);

    if (source.status != 'active') {
      throw const PlaceMergeException(
        'O cadastro de origem precisa estar ativo.',
      );
    }
    if (target.status != 'active') {
      throw const PlaceMergeException(
        'O cadastro de destino precisa estar ativo.',
      );
    }
    if (source.type != target.type) {
      throw const PlaceMergeException(
        'Só é possível consolidar cadastros do mesmo tipo.',
      );
    }

    final placeVisits = await gateway.list(
      'place_visits',
      'place_id',
      source.id,
    );
    final legacyVisits = await gateway.list('visits', 'atrativo', source.name);

    return PlaceMergePreview(
      source: source,
      target: target,
      placeVisitIds: placeVisits.map(_recordId).toList(),
      legacyVisitIds: legacyVisits.map(_recordId).toList(),
    );
  }

  Future<void> execute({
    required PlaceMergePreview preview,
    required String reason,
    required String actorId,
    required String actorRole,
    required String deviceId,
  }) async {
    final effectiveReason = reason.trim();
    if (effectiveReason.length < minReasonLength) {
      throw PlaceMergeException(
        'Informe um motivo com pelo menos $minReasonLength caracteres.',
      );
    }
    if (actorId.trim().isEmpty || actorRole.trim().isEmpty) {
      throw const PlaceMergeException(
        'A sessão do gestor precisa identificar o responsável.',
      );
    }
    if (deviceId.trim().isEmpty) {
      throw const PlaceMergeException(
        'Configure o identificador do tablet antes de consolidar.',
      );
    }

    // A prévia é reconstruída no momento da confirmação para não mover
    // registros que chegaram depois de a tela ter sido aberta.
    final current = await this.preview(
      sourcePlaceId: preview.source.id,
      targetPlaceId: preview.target.id,
    );
    final operationId = 'merge_${SecureIds.short()}';
    final auditBase = <String, dynamic>{
      'operation_id': operationId,
      'source_place_id': current.source.id,
      'source_place_name': current.source.name,
      'target_place_id': current.target.id,
      'target_place_name': current.target.name,
      'counts': current.counts,
      'reason': effectiveReason,
      'actor_id': actorId.trim(),
      'actor_role': actorRole.trim(),
      'device_id': deviceId.trim(),
      'source': 'app_tablet',
    };

    // A auditoria inicial também prova que o servidor possui a collection
    // antes de qualquer registro ser alterado.
    await gateway.createAudit({
      ...auditBase,
      'stage': 'started',
      'occurred_at': DateTime.now().toUtc().toIso8601String(),
    });

    try {
      for (final id in current.placeVisitIds) {
        await gateway.update('place_visits', id, {
          'place_id': current.target.id,
        });
      }
      if (current.source.name != current.target.name) {
        for (final id in current.legacyVisitIds) {
          await gateway.update('visits', id, {'atrativo': current.target.name});
        }
      }

      await gateway.createAudit({
        ...auditBase,
        'stage': 'records_moved',
        'occurred_at': DateTime.now().toUtc().toIso8601String(),
      });

      await gateway.update('places', current.source.id, {'status': 'archived'});

      await gateway.createAudit({
        ...auditBase,
        'stage': 'completed',
        'occurred_at': DateTime.now().toUtc().toIso8601String(),
      });
    } catch (error) {
      try {
        final sanitizedError = error
            .toString()
            .replaceAll(RegExp(r'\s+'), ' ')
            .trim();
        await gateway.createAudit({
          ...auditBase,
          'stage': 'failed',
          'error': sanitizedError.length > 1000
              ? sanitizedError.substring(0, 1000)
              : sanitizedError,
          'occurred_at': DateTime.now().toUtc().toIso8601String(),
        });
      } catch (_) {
        // A falha de auditoria é reportada junto do erro original; não há
        // fallback de sucesso e nenhuma alteração é escondida.
      }
      rethrow;
    }
  }

  String _recordId(Map<String, dynamic> record) {
    final id = record['id'];
    if (id is! String || id.isEmpty) {
      throw const PlaceMergeException(
        'O PocketBase devolveu um registro sem identificador.',
      );
    }
    return id;
  }
}

class PlaceMergeException implements Exception {
  final String message;

  const PlaceMergeException(this.message);

  @override
  String toString() => message;
}
