import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/catalog/catalog_admin_service.dart';

/// Gateway fake em memória — mesmo contrato do PbCatalogGateway.
class FakeCatalogGateway implements CatalogGateway {
  final Map<String, List<Map<String, dynamic>>> store = {
    'menu_items': [],
    'ticket_products': [],
    'places': [],
  };
  final List<String> calls = [];
  Object? nextError;
  int _seq = 0;

  void _maybeThrow() {
    final e = nextError;
    if (e != null) {
      nextError = null;
      throw e;
    }
  }

  @override
  Future<List<Map<String, dynamic>>> list(
    String collection,
    String placeId,
  ) async {
    _maybeThrow();
    calls.add('list:$collection');
    return store[collection]!
        .where((r) => r['place_id'] == placeId)
        .map((r) => Map<String, dynamic>.from(r))
        .toList();
  }

  @override
  Future<Map<String, dynamic>?> getOne(String collection, String pbId) async {
    _maybeThrow();
    calls.add('getOne:$collection');
    for (final row in store[collection] ?? const <Map<String, dynamic>>[]) {
      if (row['id'] == pbId) {
        return Map<String, dynamic>.from(row);
      }
    }
    return null;
  }

  @override
  Future<Map<String, dynamic>> create(
    String collection,
    Map<String, dynamic> body,
  ) async {
    _maybeThrow();
    calls.add('create:$collection');
    final pbId = 'pb${(++_seq).toString().padLeft(4, '0')}';
    final row = {'id': pbId, ...body};
    store[collection]!.add(row);
    return Map<String, dynamic>.from(row);
  }

  @override
  Future<void> update(
    String collection,
    String pbId,
    Map<String, dynamic> body,
  ) async {
    _maybeThrow();
    calls.add('update:$collection');
    final rows = store[collection]!;
    final idx = rows.indexWhere((r) => r['id'] == pbId);
    if (idx < 0) throw StateError('not found: $pbId');
    rows[idx] = {...rows[idx], ...body};
  }
}

void main() {
  late FakeCatalogGateway gw;
  late CatalogAdminService svc;

  setUp(() {
    gw = FakeCatalogGateway();
    svc = CatalogAdminService(gateway: gw);
  });

  group('parsePriceToCents', () {
    test('aceita vírgula e ponto decimal', () {
      expect(CatalogAdminService.parsePriceToCents('12,50'), 1250);
      expect(CatalogAdminService.parsePriceToCents('12.50'), 1250);
      expect(CatalogAdminService.parsePriceToCents('4'), 400);
      expect(CatalogAdminService.parsePriceToCents('0,90'), 90);
    });

    test('formato brasileiro com milhar', () {
      expect(CatalogAdminService.parsePriceToCents('1.234,56'), 123456);
    });

    test('rejeita vazio e não-numérico', () {
      expect(CatalogAdminService.parsePriceToCents(''), isNull);
      expect(CatalogAdminService.parsePriceToCents('abc'), isNull);
      expect(CatalogAdminService.parsePriceToCents('-5'), isNull);
    });
  });

  group('menu_items', () {
    test('cria item válido com item_id gerado e created_at', () async {
      final row = await svc.saveMenuItem(
        placeId: 'p1',
        category: 'Bebidas',
        name: 'Água mineral 500ml',
        priceCents: 400,
        sortOrder: 1,
      );
      expect(row['item_id'], startsWith('mi_'));
      expect((row['item_id'] as String).length, lessThanOrEqualTo(32));
      expect(row['place_id'], 'p1');
      expect(row['price_cents'], 400);
      expect(row['is_available'], isTrue);
      expect(row['created_at'], isNotNull);
      expect(row['updated_at'], isNotNull);
      expect(gw.calls, contains('create:menu_items'));
    });

    test(
      'atualiza item existente sem regerar item_id nem created_at',
      () async {
        gw.store['menu_items']!.add({
          'id': 'pb0001',
          'item_id': 'mi_orig',
          'place_id': 'p1',
          'category': 'Bebidas',
          'name': 'Água',
          'price_cents': 400,
          'is_available': true,
          'created_at': '2026-01-01 00:00:00.000Z',
        });
        await svc.saveMenuItem(
          pbId: 'pb0001',
          placeId: 'p1',
          category: 'Bebidas',
          name: 'Água com gás',
          priceCents: 500,
        );
        final row = gw.store['menu_items']!.single;
        expect(row['item_id'], 'mi_orig');
        expect(row['name'], 'Água com gás');
        expect(row['price_cents'], 500);
        expect(row['created_at'], '2026-01-01 00:00:00.000Z');
        expect(gw.calls, isNot(contains('create:menu_items')));
      },
    );

    test('desativar é update de is_available — nunca delete', () async {
      gw.store['menu_items']!.add({
        'id': 'pb0001',
        'item_id': 'mi_x',
        'place_id': 'p1',
        'name': 'Cerveja',
        'price_cents': 1000,
        'is_available': true,
      });
      await svc.setMenuItemAvailability('pb0001', false);
      expect(gw.store['menu_items']!.single['is_available'], isFalse);
      expect(gw.store['menu_items']!, hasLength(1));
      expect(gw.calls.where((c) => c.contains('delete')), isEmpty);
    });

    test('validação: nome vazio, preço < 1 e nome longo demais', () async {
      expect(
        () => svc.saveMenuItem(
          placeId: 'p1',
          category: 'Bebidas',
          name: '  ',
          priceCents: 100,
        ),
        throwsArgumentError,
      );
      expect(
        () => svc.saveMenuItem(
          placeId: 'p1',
          category: 'Bebidas',
          name: 'Água',
          priceCents: 0,
        ),
        throwsArgumentError,
      );
      expect(
        () => svc.saveMenuItem(
          placeId: 'p1',
          category: 'Bebidas',
          name: 'x' * 81,
          priceCents: 100,
        ),
        throwsArgumentError,
      );
      expect(
        () => svc.saveMenuItem(
          placeId: 'p1',
          category: '',
          name: 'Água',
          priceCents: 100,
        ),
        throwsArgumentError,
      );
    });
  });

  group('ticket_products', () {
    test('cria produto de entrada válido', () async {
      final row = await svc.saveTicketProduct(
        placeId: 'p1',
        name: 'Entrada adulto',
        priceCents: 2000,
        validHours: 24,
        sortOrder: 1,
      );
      expect(row['place_id'], 'p1');
      expect(row['active'], isTrue);
      expect(row['valid_hours'], 24);
      expect(gw.calls, contains('create:ticket_products'));
    });

    test(
      'preço zero permitido (entrada gratuita simbólica); negativo não',
      () async {
        await svc.saveTicketProduct(
          placeId: 'p1',
          name: 'Criança',
          priceCents: 0,
        );
        expect(
          () => svc.saveTicketProduct(placeId: 'p1', name: 'X', priceCents: -1),
          throwsArgumentError,
        );
      },
    );

    test('valid_hours fora de 1..720 rejeitado', () async {
      expect(
        () => svc.saveTicketProduct(
          placeId: 'p1',
          name: 'X',
          priceCents: 100,
          validHours: 0,
        ),
        throwsArgumentError,
      );
      expect(
        () => svc.saveTicketProduct(
          placeId: 'p1',
          name: 'X',
          priceCents: 100,
          validHours: 721,
        ),
        throwsArgumentError,
      );
    });

    test('categoria padrão inteira; motivo só vale para isento', () async {
      final row = await svc.saveTicketProduct(
        placeId: 'p1',
        name: 'Entrada',
        priceCents: 2000,
        exemptionReason: 'ignorado',
      );
      expect(row['category'], 'inteira');
      expect(row['exemption_reason'], '');
    });

    test('isento exige preço 0 e guarda o motivo do local', () async {
      final row = await svc.saveTicketProduct(
        placeId: 'p1',
        name: 'Condutor',
        priceCents: 0,
        category: 'isento',
        exemptionReason: '  condutor credenciado ',
      );
      expect(row['category'], 'isento');
      expect(row['exemption_reason'], 'condutor credenciado');
      expect(
        () => svc.saveTicketProduct(
          placeId: 'p1',
          name: 'Morador',
          priceCents: 500,
          category: 'isento',
        ),
        throwsArgumentError,
      );
    });

    test('categoria fora da lista é rejeitada', () async {
      expect(
        () => svc.saveTicketProduct(
          placeId: 'p1',
          name: 'VIP',
          priceCents: 100,
          category: 'vip',
        ),
        throwsArgumentError,
      );
      for (final c in ['meia', 'pacote']) {
        final row = await svc.saveTicketProduct(
          placeId: 'p1',
          name: c,
          priceCents: 100,
          category: c,
        );
        expect(row['category'], c);
      }
    });

    test('desativar produto é active=false, nunca delete', () async {
      gw.store['ticket_products']!.add({
        'id': 'pb0002',
        'place_id': 'p1',
        'name': 'Entrada',
        'price_cents': 2000,
        'active': true,
      });
      await svc.setTicketProductActive('pb0002', false);
      expect(gw.store['ticket_products']!.single['active'], isFalse);
      expect(gw.store['ticket_products']!, hasLength(1));
    });
  });

  group('loadCatalog', () {
    test('carrega ambos os catálogos do place e preserva pbId', () async {
      gw.store['menu_items']!.add({
        'id': 'pb0001',
        'item_id': 'mi_a',
        'place_id': 'p1',
        'category': 'Bebidas',
        'name': 'Água',
        'price_cents': 400,
        'is_available': true,
      });
      gw.store['menu_items']!.add({
        'id': 'pb_outro',
        'item_id': 'mi_z',
        'place_id': 'p2',
        'category': 'Bebidas',
        'name': 'Outro place',
        'price_cents': 1,
      });
      gw.store['ticket_products']!.add({
        'id': 'pb0002',
        'place_id': 'p1',
        'name': 'Entrada',
        'price_cents': 2000,
        'active': true,
      });
      final cat = await svc.loadCatalog('p1');
      expect(cat.menuItems, hasLength(1));
      expect(cat.menuItems.single.pbId, 'pb0001');
      expect(cat.menuItems.single.item.itemId, 'mi_a');
      expect(cat.ticketProducts, hasLength(1));
      expect(cat.ticketProducts.single.pbId, 'pb0002');
      expect(cat.ticketProducts.single.product.name, 'Entrada');
    });

    test('erro de rede propaga como falha de carga', () async {
      gw.nextError = StateError('offline');
      expect(() => svc.loadCatalog('p1'), throwsStateError);
    });

    test(
      'preenche dailyRateCents de places quando presente e null se ausente',
      () async {
        final emptyCat = await svc.loadCatalog('p1');
        expect(emptyCat.dailyRateCents, isNull);

        gw.store['places']!.add({
          'id': 'p1',
          'name': 'Pousada',
          'daily_rate_cents': 18500,
        });
        final withRate = await svc.loadCatalog('p1');
        expect(withRate.dailyRateCents, 18500);
      },
    );
  });

  group('saveDailyRate', () {
    test(
      'atualiza daily_rate_cents e daily_rate_updated_at UTC em places',
      () async {
        gw.store['places']!.add({'id': 'p1', 'name': 'Pousada'});
        await svc.saveDailyRate(placeId: 'p1', dailyRateCents: 22000);
        final row = gw.store['places']!.single;
        expect(row['daily_rate_cents'], 22000);
        expect(row['daily_rate_updated_at'], endsWith('Z'));
      },
    );

    test('rejeita valor negativo com ArgumentError', () async {
      expect(
        () => svc.saveDailyRate(placeId: 'p1', dailyRateCents: -100),
        throwsArgumentError,
      );
    });
  });
}
