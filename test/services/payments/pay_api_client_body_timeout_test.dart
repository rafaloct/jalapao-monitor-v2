import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';

/// Regressão: o corpo da resposta não tinha timeout. Um servidor que envia o
/// status e depois trava deixava a chamada pendurada para sempre.
void main() {
  test('resposta com corpo travado falha por timeout (não pendura)', () async {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    addTearDown(() => server.close(force: true));

    server.listen((HttpRequest req) async {
      req.response.statusCode = 200;
      req.response.headers.contentType = ContentType.json;
      // Envia cabeçalhos e um pedaço do corpo, e nunca fecha a resposta.
      req.response.write('{"status":');
      await req.response.flush();
    });

    final api = PayApiClient(
      baseUrl: 'http://127.0.0.1:${server.port}',
      timeout: const Duration(milliseconds: 300),
    );

    final sw = Stopwatch()..start();
    await expectLater(
      api.listOrders(placeId: 'x'),
      throwsA(isA<PayApiUnavailable>()),
    );
    expect(sw.elapsed, lessThan(const Duration(seconds: 5)));
  });
}
