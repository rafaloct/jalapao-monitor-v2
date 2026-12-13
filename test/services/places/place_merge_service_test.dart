import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/places/place_merge_service.dart';

class FakePlaceMergeGateway implements PlaceMergeGateway {
  final Map<String, List<Map<String, dynamic>>> data;
  final List<Map<String, dynamic>> audit = [];
  final List<({String collection, String id, Map<String, dynamic> body})>
  updates = [];
  Object? failUpdate;
  Object? failAudit;

  FakePlaceMergeGateway(Map<String, List<Map<String, dynamic>>> initial)
    : data = {
        for (final entry in initial.entries)
          entry.key: [
            for (final row in entry.value) Map<String, dynamic>.from(row),
          ],
      };

  @override
  Future<void> createAudit(Map<String, dynamic> body) async {
    if (failAudit != null) throw failAudit!;
    audit.add(Map<String, dynamic>.from(body));
  }

  @override
  Future<Map<String, dynamic>> get(String collection, String id) async {
    final row = data[collection]!.firstWhere((record) => record['id'] == id);
    return Map<String, dynamic>.from(row);
  }

  @override
  Future<List<Map<String, dynamic>>> list(
    String collection,
    String field,
    String value,
  ) async {
    return [
      for (final row in data[collection] ?? const [])
        if (row[field] == value) Map<String, dynamic>.from(row),
    ];
  }

  @override
  Future<void> update(
    String collection,
    String id,
    Map<String, dynamic> body,
  ) async {
    if (failUpdate != null) throw failUpdate!;
    updates.add((collection: collection, id: id, body: body));
    final row = data[collection]!.firstWhere((record) => record['id'] == id);
    row.addAll(body);
  }
}

Map<String, dynamic> place({
  required String id,
  required String name,
  String status = 'active',
  String type = 'fervedouro',
}) {
  return {
    'id': id,
    'name': name,
    'status': status,
    'type': type,
    'latitude': -10.5,
    'longitude': -46.5,
    'capacity_total': 20,
    'owner_name': 'Teste',
    'contact_phone': '',
    'created_at_v2': '2026-12-01T12:00:00.000Z',
  };
}

void main() {
  group('PlaceMergeService', () {
    test('prévia separa place_visits de visitas legadas', () async {
      final gateway = FakePlaceMergeGateway({
        'places': [
          place(id: 'oldbeijaflor001', name: 'Fervedouro Beija-Flor'),
          place(id: 'newbeijaflor001', name: 'Beija-Flor'),
        ],
        'place_visits': [
          {'id': 'visit000000001', 'place_id': 'oldbeijaflor001'},
          {'id': 'visit000000002', 'place_id': 'newbeijaflor001'},
        ],
        'visits': [
          {'id': 'legacy00000001', 'atrativo': 'Fervedouro Beija-Flor'},
          {'id': 'legacy00000002', 'atrativo': 'Outro Fervedouro'},
        ],
      });
      final preview = await PlaceMergeService(gateway: gateway).preview(
        sourcePlaceId: 'oldbeijaflor001',
        targetPlaceId: 'newbeijaflor001',
      );

      expect(preview.placeVisitIds, ['visit000000001']);
      expect(preview.legacyVisitIds, ['legacy00000001']);
      expect(preview.totalRecords, 2);
    });

    test('recusa origem igual ao destino e tipos diferentes', () async {
      final gateway = FakePlaceMergeGateway({
        'places': [
          place(id: 'sameplace000001', name: 'A'),
          place(id: 'othertype000001', name: 'B', type: 'cachoeira'),
        ],
        'place_visits': <Map<String, dynamic>>[],
        'visits': <Map<String, dynamic>>[],
      });
      final service = PlaceMergeService(gateway: gateway);

      await expectLater(
        service.preview(
          sourcePlaceId: 'sameplace000001',
          targetPlaceId: 'sameplace000001',
        ),
        throwsA(isA<PlaceMergeException>()),
      );
      await expectLater(
        service.preview(
          sourcePlaceId: 'sameplace000001',
          targetPlaceId: 'othertype000001',
        ),
        throwsA(
          isA<PlaceMergeException>().having(
            (e) => e.message,
            'message',
            contains('mesmo tipo'),
          ),
        ),
      );
    });

    test('move os dois sistemas, arquiva origem e registra a trilha', () async {
      final gateway = FakePlaceMergeGateway({
        'places': [
          place(id: 'oldbeijaflor001', name: 'Fervedouro Beija-Flor antigo'),
          place(id: 'newbeijaflor001', name: 'Fervedouro Beija-Flor'),
        ],
        'place_visits': [
          {'id': 'visit000000001', 'place_id': 'oldbeijaflor001'},
        ],
        'visits': [
          {'id': 'legacy00000001', 'atrativo': 'Fervedouro Beija-Flor antigo'},
        ],
      });
      final service = PlaceMergeService(gateway: gateway);
      final preview = await service.preview(
        sourcePlaceId: 'oldbeijaflor001',
        targetPlaceId: 'newbeijaflor001',
      );

      await service.execute(
        preview: preview,
        reason: 'Cadastro duplicado confirmado pela coordenação',
        actorId: 'gestor@example.invalid',
        actorRole: 'gestor',
        deviceId: 'TAB-01',
      );

      expect(
        gateway.data['place_visits']!.single['place_id'],
        'newbeijaflor001',
      );
      expect(
        gateway.data['visits']!.single['atrativo'],
        'Fervedouro Beija-Flor',
      );
      expect(gateway.data['places']!.first['status'], 'archived');
      expect(gateway.audit.map((event) => event['stage']), [
        'started',
        'records_moved',
        'completed',
      ]);
      expect(gateway.audit.last['counts'], {'place_visits': 1, 'visits': 1});
    });

    test('falha parcial grava failed e não arquiva a origem', () async {
      final gateway = FakePlaceMergeGateway({
        'places': [
          place(id: 'oldbeijaflor001', name: 'Antigo'),
          place(id: 'newbeijaflor001', name: 'Novo'),
        ],
        'place_visits': [
          {'id': 'visit000000001', 'place_id': 'oldbeijaflor001'},
        ],
        'visits': <Map<String, dynamic>>[],
      });
      final service = PlaceMergeService(gateway: gateway);
      final preview = await service.preview(
        sourcePlaceId: 'oldbeijaflor001',
        targetPlaceId: 'newbeijaflor001',
      );
      gateway.failUpdate = StateError('rede interrompida');

      await expectLater(
        service.execute(
          preview: preview,
          reason: 'Correção aprovada pelo coordenador',
          actorId: 'gestor@example.invalid',
          actorRole: 'gestor',
          deviceId: 'TAB-01',
        ),
        throwsStateError,
      );

      expect(gateway.audit.map((event) => event['stage']), [
        'started',
        'failed',
      ]);
      expect(gateway.data['places']!.first['status'], 'active');
    });

    test('auditoria inicial falha antes de qualquer alteração', () async {
      final gateway = FakePlaceMergeGateway({
        'places': [
          place(id: 'oldbeijaflor001', name: 'Antigo'),
          place(id: 'newbeijaflor001', name: 'Novo'),
        ],
        'place_visits': [
          {'id': 'visit000000001', 'place_id': 'oldbeijaflor001'},
        ],
        'visits': <Map<String, dynamic>>[],
      });
      final service = PlaceMergeService(gateway: gateway);
      final preview = await service.preview(
        sourcePlaceId: 'oldbeijaflor001',
        targetPlaceId: 'newbeijaflor001',
      );
      gateway.failAudit = StateError('migration não aplicada');

      await expectLater(
        service.execute(
          preview: preview,
          reason: 'Cadastro duplicado validado pelo gestor',
          actorId: 'gestor@example.invalid',
          actorRole: 'gestor',
          deviceId: 'TAB-01',
        ),
        throwsStateError,
      );

      expect(gateway.updates, isEmpty);
      expect(gateway.data['places']!.first['status'], 'active');
    });
  });
}
