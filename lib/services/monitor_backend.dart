import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:pocketbase/pocketbase.dart';

/// Destino de escrita do sync: PocketBase (modelo atual) ou a API TREK
/// (`PUT /api/monitor/<collection>/<id>`, upsert idempotente).
///
/// A camada existe para o SyncService depender de um verbo — `upsert` — e
/// não do protocolo do backend. O caminho PocketBase preserva exatamente o
/// comportamento atual (update → create no 404). O caminho TREK usa um PUT
/// único: o servidor decide insert-vs-update pelo id que o tablet envia,
/// então a repetição de um PUT já enviado é inofensiva — a mesma garantia
/// que o par update/create dava localmente.
///
/// Ver docs/proposals/trek-backend-adapter.md para a análise completa.
abstract class MonitorBackend {
  /// Envia `body` como o estado atual da linha `id` em `collection`.
  ///
  /// Lança quando o servidor rejeita (4xx/5xx) ou a rede falha — o chamador
  /// mantém a linha como não-sincronizada e tenta de novo no próximo ciclo.
  Future<void> upsert(String collection, String id, Map<String, dynamic> body);

  /// Lista places, opcionalmente filtrados por [status] (ex.: `active`).
  /// Retorna mapas `{'id': ..., ...campos}` — o mesmo formato que
  /// `record.data` + id do PocketBase entrega hoje.
  ///
  /// Cobre o sync-down do catálogo (tablets veem places aprovados pelo
  /// gestor). Consultas mais ricas ficam para quando o caminho TREK virar
  /// padrão — por ora o verbo é só o que o app usa.
  Future<List<Map<String, dynamic>>> listPlaces({String? status});
}

/// Backend atual: PocketBase via SDK, com o update-then-create de sempre.
class PocketBaseMonitorBackend implements MonitorBackend {
  final PocketBase _pb;

  PocketBaseMonitorBackend(this._pb);

  @override
  Future<void> upsert(
    String collection,
    String id,
    Map<String, dynamic> body,
  ) async {
    try {
      await _pb.collection(collection).update(id, body: body);
    } on ClientException catch (e) {
      if (e.statusCode == 404) {
        await _pb.collection(collection).create(body: body);
      } else {
        rethrow;
      }
    }
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaces({String? status}) async {
    final records = await _pb
        .collection('places')
        .getFullList(
          filter: status == null ? null : 'status = "$status"',
          sort: 'name',
        );
    return records
        .map((r) => <String, dynamic>{'id': r.id, ...r.data})
        .toList();
  }
}

/// Backend TREK: `PUT /api/monitor/<collection>/<id>` com Bearer JWT.
///
/// A API é upsert idempotente por id — um PUT repetido é um retry seguro,
/// sem duplicata. Autenticação: JWT emitido por `POST /api/auth/login`
/// (ver [TrekAuthSession]); o tablet também pode usar uma api-token
/// permanente provisionada pelo coordenador (`POST /api/auth/api-tokens`).
class TrekMonitorBackend implements MonitorBackend {
  final Uri baseUri;
  final Future<String?> Function() tokenProvider;
  final Duration timeout;
  final HttpClient Function()? _clientFactory;

  /// Nome de coleção do PocketBase → segmento de rota do TREK.
  static const Map<String, String> _routes = {
    'places': 'places',
    'visits': 'visits',
    'place_visits': 'place-visits',
    'reservations': 'reservations',
  };

  TrekMonitorBackend(
    this.baseUri, {
    required this.tokenProvider,
    this.timeout = const Duration(seconds: 15),
    HttpClient Function()? clientFactory,
  }) : _clientFactory = clientFactory;

  @override
  Future<void> upsert(
    String collection,
    String id,
    Map<String, dynamic> body,
  ) async {
    final segment = _routes[collection];
    if (segment == null) {
      throw ArgumentError(
        'Coleção desconhecida para o backend TREK: $collection',
      );
    }
    final token = await tokenProvider();
    if (token == null || token.isEmpty) {
      throw StateError(
        'Sem sessão TREK — login do gestor é pré-requisito do sync',
      );
    }

    final client = (_clientFactory ?? HttpClient.new)();
    try {
      final req = await client
          .putUrl(
            baseUri.resolve('/api/monitor/$segment/${Uri.encodeComponent(id)}'),
          )
          .timeout(timeout);
      req.headers
        ..contentType = ContentType.json
        ..set(HttpHeaders.authorizationHeader, 'Bearer $token');
      req.write(jsonEncode(body));

      final res = await req.close().timeout(timeout);
      await res.drain<void>();
      if (res.statusCode == 401 || res.statusCode == 403) {
        // Token revogado ou expirado: o próximo login do gestor renova.
        throw StateError(
          'Sessão TREK recusada (${res.statusCode}) — refaça o login',
        );
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw HttpException(
          'TREK rejeitou o upsert de $collection/$id (${res.statusCode})',
          uri: req.uri,
        );
      }
    } finally {
      client.close();
    }
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaces({String? status}) async {
    final token = await tokenProvider();
    if (token == null || token.isEmpty) {
      throw StateError('Sem sessão TREK — login do gestor é pré-requisito');
    }

    final client = (_clientFactory ?? HttpClient.new)();
    try {
      final uri = baseUri
          .resolve('/api/monitor/places')
          .replace(
            queryParameters: status == null
                ? null
                : <String, String>{'status': status},
          );
      final req = await client.getUrl(uri).timeout(timeout);
      req.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');

      final res = await req.close().timeout(timeout);
      final text = await utf8.decoder.bind(res).join();
      if (res.statusCode != 200) {
        throw HttpException(
          'TREK recusou a listagem de places (${res.statusCode})',
          uri: uri,
        );
      }
      final body =
          (text.isEmpty ? const <String, dynamic>{} : jsonDecode(text))
              as Map<String, dynamic>;
      final places = body['places'];
      if (places is! List) {
        throw const HttpException('Resposta de places sem lista');
      }
      return places.whereType<Map<String, dynamic>>().toList();
    } finally {
      client.close();
    }
  }
}

/// Sessão JWT do TREK para o tablet: `POST /api/auth/login` guarda o token e
/// o devolve ao backend via [tokenProvider]. O storage seguro (SecureStorage)
/// fica com o chamador — aqui só o protocolo.
class TrekAuthSession {
  final Uri baseUri;
  final Duration timeout;
  String? _token;

  TrekAuthSession(this.baseUri, {this.timeout = const Duration(seconds: 15)});

  Future<String?> tokenProvider() async => _token;

  bool get hasToken => _token != null && _token!.isNotEmpty;

  void clear() => _token = null;

  /// Login com conta do TREK (username + password). Retorna o token JWT ou
  /// lança [HttpException] com a mensagem do servidor em caso de recusa.
  Future<String> login(String username, String password) async {
    final client = HttpClient();
    try {
      final req = await client
          .postUrl(baseUri.resolve('/api/auth/login'))
          .timeout(timeout);
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode({'username': username, 'password': password}));

      final res = await req.close().timeout(timeout);
      final text = await utf8.decoder.bind(res).join();
      final body = text.isEmpty
          ? const <String, dynamic>{}
          : jsonDecode(text) as Map<String, dynamic>;

      if (res.statusCode != 200) {
        final error = body['error'];
        throw HttpException(
          error is String ? error : 'Login recusado (${res.statusCode})',
        );
      }
      final token = body['token'];
      if (token is! String || token.isEmpty) {
        throw const HttpException('Resposta de login sem token');
      }
      _token = token;
      return token;
    } finally {
      client.close();
    }
  }
}
