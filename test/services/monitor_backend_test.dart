import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/monitor_backend.dart';

/// Testes do adapter TREK (`monitor_backend.dart`).
///
/// Fixture sintética: servidor HTTP falso em localhost via HttpServer — o
/// mesmo padrão de auth_service_test.dart. Nenhuma credencial aqui é real.

class RecordedRequest {
  final String method;
  final Uri uri;
  final String? authorization;
  final String body;

  RecordedRequest({
    required this.method,
    required this.uri,
    required this.authorization,
    required this.body,
  });
}

/// Servidor TREK falso: registra cada requisição e responde conforme o
/// handler configurado por teste.
class FakeTrekServer {
  late HttpServer _server;
  final List<RecordedRequest> requests = [];

  /// Responde qualquer requisição com [status] e [body] JSON.
  int Function(String method, String path)? statusFor;
  Object Function(String method, String path)? bodyFor;

  Uri get baseUri => Uri.parse('http://localhost:${_server.port}');

  Future<void> start() async {
    _server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _server.forEach((req) async {
      final text = await utf8.decoder.bind(req).join();
      requests.add(
        RecordedRequest(
          method: req.method,
          uri: req.uri,
          authorization: req.headers.value(HttpHeaders.authorizationHeader),
          body: text,
        ),
      );
      final status =
          statusFor?.call(req.method, req.uri.path) ??
          (req.method == 'GET' ? 200 : 200);
      final body =
          bodyFor?.call(req.method, req.uri.path) ?? <String, dynamic>{};
      req.response
        ..statusCode = status
        ..headers.contentType = ContentType.json
        ..write(jsonEncode(body));
      await req.response.close();
    });
  }

  Future<void> stop() => _server.close(force: true);
}

void main() {
  late FakeTrekServer server;

  setUp(() async {
    server = FakeTrekServer();
    await server.start();
  });

  tearDown(() => server.stop());

  TrekMonitorBackend backend({String? token = 'tok-abc'}) =>
      TrekMonitorBackend(server.baseUri, tokenProvider: () async => token);

  group('TrekMonitorBackend.upsert', () {
    test('PUT /api/monitor/places/:id com Bearer e JSON', () async {
      await backend().upsert('places', 'abc123', {'name': 'Fervedouro'});

      expect(server.requests, hasLength(1));
      final req = server.requests.single;
      expect(req.method, 'PUT');
      expect(req.uri.path, '/api/monitor/places/abc123');
      expect(req.authorization, 'Bearer tok-abc');
      expect(jsonDecode(req.body), {'name': 'Fervedouro'});
    });

    test('mapeia place_visits para a rota place-visits', () async {
      await backend().upsert('place_visits', 'v1', {'pax_qty': 4});
      expect(server.requests.single.uri.path, '/api/monitor/place-visits/v1');
    });

    test('codifica ids com caracteres especiais', () async {
      await backend().upsert('visits', 'a/b c', {});
      expect(server.requests.single.uri.path, '/api/monitor/visits/a%2Fb%20c');
    });

    test(
      'um PUT repetido é o retry inteiro (idempotência no servidor)',
      () async {
        await backend().upsert('visits', 'v1', {'pax_qty': 2});
        await backend().upsert('visits', 'v1', {'pax_qty': 2});
        expect(server.requests, hasLength(2));
      },
    );

    test('lança em resposta 5xx — linha permanece não-sincronizada', () async {
      server.statusFor = (_, __) => 500;
      expect(
        () => backend().upsert('visits', 'v1', {}),
        throwsA(isA<HttpException>()),
      );
    });

    test('401/403 → StateError pedindo novo login', () async {
      server.statusFor = (_, __) => 401;
      expect(
        () => backend().upsert('visits', 'v1', {}),
        throwsA(isA<StateError>()),
      );
    });

    test('sem token → StateError antes de qualquer request', () async {
      expect(
        () => backend(token: null).upsert('visits', 'v1', {}),
        throwsA(isA<StateError>()),
      );
      await Future<void>.delayed(Duration.zero);
      expect(server.requests, isEmpty);
    });

    test('coleção desconhecida → ArgumentError', () {
      expect(
        () => backend().upsert('desconhecida', 'x', {}),
        throwsA(isA<ArgumentError>()),
      );
    });
  });

  group('TrekMonitorBackend.listPlaces', () {
    test('GET /api/monitor/places?status=active e devolve a lista', () async {
      server.bodyFor = (method, path) => {
        'places': [
          {'id': 'p1', 'name': 'Ceiça', 'status': 'active'},
          {'id': 'p2', 'name': 'Buriti', 'status': 'active'},
        ],
      };

      final places = await backend().listPlaces(status: 'active');

      expect(places, hasLength(2));
      expect(places.first['name'], 'Ceiça');
      final req = server.requests.single;
      expect(req.method, 'GET');
      expect(req.uri.path, '/api/monitor/places');
      expect(req.uri.queryParameters['status'], 'active');
      expect(req.authorization, 'Bearer tok-abc');
    });

    test('sem status, não envia filtro', () async {
      server.bodyFor = (_, __) => {'places': <dynamic>[]};
      await backend().listPlaces();
      expect(server.requests.single.uri.query, isEmpty);
    });

    test('resposta não-200 → HttpException', () {
      server.statusFor = (_, __) => 502;
      expect(() => backend().listPlaces(), throwsA(isA<HttpException>()));
    });
  });

  group('TrekAuthSession', () {
    test(
      'login posta credenciais e o token fica disponível ao backend',
      () async {
        server.bodyFor = (method, path) =>
            path == '/api/auth/login' ? {'token': 'jwt-123'} : {};

        final session = TrekAuthSession(server.baseUri);
        final token = await session.login('gestor', 'senha-fake');

        expect(token, 'jwt-123');
        expect(session.hasToken, isTrue);
        final req = server.requests.single;
        expect(req.method, 'POST');
        expect(req.uri.path, '/api/auth/login');
        expect(jsonDecode(req.body), {
          'username': 'gestor',
          'password': 'senha-fake',
        });

        // O token da sessão alimenta o backend sem cópia de credencial.
        final b = TrekMonitorBackend(
          server.baseUri,
          tokenProvider: session.tokenProvider,
        );
        await b.upsert('reservations', 'r1', {});
        expect(server.requests.last.authorization, 'Bearer jwt-123');
      },
    );

    test('login recusado propaga o erro do servidor', () {
      server.statusFor = (_, __) => 401;
      server.bodyFor = (_, __) => {'error': 'credenciais inválidas'};

      final session = TrekAuthSession(server.baseUri);
      expect(
        () => session.login('gestor', 'errada'),
        throwsA(
          isA<HttpException>().having(
            (e) => e.message,
            'message',
            contains('credenciais inválidas'),
          ),
        ),
      );
    });
  });
}
