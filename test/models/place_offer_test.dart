import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/place_offer.dart';

void main() {
  late Directory temp;
  late Box config;

  setUpAll(() async {
    temp = await Directory.systemTemp.createTemp('place_offer_test');
    Hive.init(temp.path);
  });

  setUp(() async {
    config = await Hive.openBox(
      'offer_config_${DateTime.now().microsecondsSinceEpoch}',
    );
  });

  tearDown(() async {
    await config.close();
  });

  tearDownAll(() async {
    await Hive.close();
    await temp.delete(recursive: true);
  });

  test('template estruturado nasce publicado e usa horário BRT em UTC', () {
    final offer = PlaceOffer.structured(
      placeId: 'placefervedor01',
      template: PlaceOfferTemplates.all.first,
      deviceId: 'TAB-01',
      validFrom: DateTime.utc(2026, 12, 13, 14),
      validTo: DateTime.utc(2026, 12, 13, 18),
      priceText: ' R\$ 40 por pessoa ',
    );

    expect(offer.state, 'published');
    expect(offer.origin, 'structured');
    expect(offer.priceText, 'R\$ 40 por pessoa');
    expect(offer.validTo, DateTime.utc(2026, 12, 13, 18));
    expect(offer.broadcastChannels, isNot(contains('whatsapp_optin')));
  });

  test('outbox mapeia a oferta para a collection correta', () {
    expect(
      OutboxStore.collectionFor(OutboxStore.entityPlaceOffer),
      'place_offers',
    );
  });

  test('vigência inválida é recusada', () {
    expect(
      () => PlaceOffer.structured(
        placeId: 'placefervedor01',
        template: PlaceOfferTemplates.all.first,
        deviceId: 'TAB-01',
        validFrom: DateTime.utc(2026, 12, 13, 18),
        validTo: DateTime.utc(2026, 12, 13, 17),
      ),
      throwsArgumentError,
    );
  });

  test('store local preserva pendência e confirmação da outbox', () async {
    final store = PlaceOfferStore(config);
    final offer = PlaceOffer.structured(
      placeId: 'placefervedor01',
      template: PlaceOfferTemplates.all.first,
      deviceId: 'TAB-01',
      validFrom: DateTime.now().toUtc(),
      validTo: DateTime.now().toUtc().add(const Duration(hours: 1)),
    );

    await store.put(offer);
    expect(store.pending(), hasLength(1));
    await store.markSynced(offer.id);
    expect(store.pending(), isEmpty);
  });

  test('revogação substitui estado sem apagar a oferta', () async {
    final store = PlaceOfferStore(config);
    final offer = PlaceOffer.structured(
      placeId: 'placefervedor01',
      template: PlaceOfferTemplates.all.first,
      deviceId: 'TAB-01',
      validFrom: DateTime.now().toUtc(),
      validTo: DateTime.now().toUtc().add(const Duration(hours: 1)),
    );
    await store.put(offer);
    await store.put(offer.copyWith(state: 'revoked', isSynced: false));

    expect(store.readAll(), hasLength(1));
    expect(store.readAll().single.state, 'revoked');
  });
}
