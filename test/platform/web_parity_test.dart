import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jalapao_monitor/platform/platform_capabilities.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';
import 'package:jalapao_monitor/services/places/place_gallery_common.dart';

void main() {
  group('PlatformCapabilities', () {
    test('fallbacks web são explícitos e coerentes', () {
      // Em teste (VM) é nativo; as constantes derivam de kIsWeb.
      expect(PlatformCapabilities.isWeb, isFalse);
      expect(PlatformCapabilities.directThermalPrinter, isTrue);
      expect(PlatformCapabilities.checkoutViaHubProxy, isFalse);
      expect(PlatformCapabilities.persistPostoPassword, isTrue);
      expect(PlatformCapabilities.cameraGalleryGpsScanner, isTrue);
    });
  });

  group('PlaceGalleryCore (compartilhado nativo/web)', () {
    final jpeg = <int>[0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3];

    test('valida assinatura, tamanho e nome determinístico', () {
      final info = PlaceGalleryCore.inspectBytes(jpeg);
      expect(info.mimeType, 'image/jpeg');
      expect(
        PlaceGalleryCore.uploadNameFor(info.sha256Hex, info.mimeType),
        startsWith('gal_'),
      );
      expect(
        () => PlaceGalleryCore.inspectBytes(const [1, 2, 3]),
        throwsA(isA<PlaceGalleryException>()),
      );
      expect(
        () => PlaceGalleryCore.inspectBytes(const []),
        throwsA(isA<PlaceGalleryException>()),
      );
    });

    test('pendingUploads reconhece retry pelo prefixo do hash', () {
      final info = PlaceGalleryCore.inspectBytes(jpeg);
      final photo = PlaceGalleryPhoto(
        path: 'web-gallery/x.jpg',
        uploadName: PlaceGalleryCore.uploadNameFor(
          info.sha256Hex,
          info.mimeType,
        ),
        sha256Hex: info.sha256Hex,
        mimeType: info.mimeType,
        sizeBytes: info.sizeBytes,
      );
      expect(
        PlaceGalleryCore.pendingUploads(
          queued: [photo],
          remoteGalleryFileNames: [
            '${photo.uploadName.split('.').first}_abc.jpg',
          ],
        ),
        isEmpty,
      );
      expect(
        PlaceGalleryCore.pendingUploads(
          queued: [photo],
          remoteGalleryFileNames: const [],
        ),
        hasLength(1),
      );
    });
  });

  group('PayApiClient via proxy do Hub (web)', () {
    test('não manda X-Device-Key e envia payout_term_days', () async {
      late http.Request captured;
      final client = PayApiClient(
        baseUrl: 'https://hub.example/api/payments/operator',
        deviceKey: 'segredo-que-nao-pode-vazar',
        viaHubProxy: true,
        clientFactory: () => MockClient((req) async {
          captured = req;
          return http.Response(
            jsonEncode({
              'order_ref': 'ord_1',
              'place_id': 'place_x',
              'module': 'ticket',
              'method': 'triovia_checkout',
              'product': 'entrada',
              'description': '',
              'amount_cents': 5000,
              'fee_cents': 0,
              'status': 'awaiting',
              'payout_term_days': 30,
            }),
            201,
          );
        }),
      );
      final order = await client.createOrder(
        placeId: 'place_x',
        module: 'ticket',
        amountCents: 5000,
        method: 'triovia_checkout',
        payoutTermDays: 30,
      );
      expect(order.orderRef, 'ord_1');
      expect(captured.headers.containsKey('X-Device-Key'), isFalse);
      final body = jsonDecode(captured.body) as Map<String, dynamic>;
      expect(body['method'], 'triovia_checkout');
      expect(body['payout_term_days'], 30);
    });

    test('nativo manda X-Device-Key', () async {
      late http.Request captured;
      final client = PayApiClient(
        baseUrl: 'https://pay.example',
        deviceKey: 'chave-do-tablet',
        viaHubProxy: false,
        clientFactory: () => MockClient((req) async {
          captured = req;
          return http.Response(
            jsonEncode({
              'order_ref': 'ord_2',
              'place_id': 'place_x',
              'module': 'ticket',
              'method': 'mp_link',
              'product': 'entrada',
              'description': '',
              'amount_cents': 5000,
              'fee_cents': 0,
              'status': 'awaiting',
            }),
            201,
          );
        }),
      );
      await client.createOrder(
        placeId: 'place_x',
        module: 'ticket',
        amountCents: 5000,
      );
      expect(captured.headers['X-Device-Key'], 'chave-do-tablet');
    });
  });
}
