/// Cliente HTTP do pay-api (PAY-3/PAY-4) — emissao de tickets TLP1, ordens
/// e verificacao server-side quando ha rede.
///
/// Transporte `dart:io` puro (sem dependencia nova): o app ja sincroniza com
/// HTTPS valido; TLS ruim falha como indisponivel, nunca degrada para texto
/// claro. Base URL via `--dart-define=PAY_API_URL` (default producao).
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// Base do pay-api — dart-define `PAY_API_URL`, default producao Dokploy.
const String kPayApiUrl = String.fromEnvironment(
  'PAY_API_URL',
  defaultValue: 'https://jalapao-pay.ipexdesenvolvimento.cloud',
);

/// Erro de transporte/indisponibilidade do pay-api — o chamador degrada
/// para o fluxo offline (verificacao local por chave publica).
class PayApiUnavailable implements Exception {
  final Object cause;

  const PayApiUnavailable(this.cause);

  @override
  String toString() => 'PayApiUnavailable: $cause';
}

/// Resposta de emissao de ticket (`POST /tickets/issue`).
class IssuedTicket {
  final String ticketId;
  final String payload;
  final String signature;
  final String qrText;
  final DateTime validUntil;
  final String disclaimer;

  const IssuedTicket({
    required this.ticketId,
    required this.payload,
    required this.signature,
    required this.qrText,
    required this.validUntil,
    required this.disclaimer,
  });

  factory IssuedTicket.fromJson(Map<String, dynamic> json) => IssuedTicket(
    ticketId: json['ticket_id'] as String,
    payload: json['payload'] as String,
    signature: json['signature'] as String,
    qrText: json['qr_text'] as String,
    validUntil: DateTime.parse(json['valid_until'] as String),
    disclaimer: json['disclaimer'] as String? ?? '',
  );
}

/// Verificacao server-side (`POST /tickets/verify`) — autoritativa para
/// `already_used` cross-device quando ha rede. Contrato real do pay-api:
/// `valid` bool + `reason` (`already_used`/`expired`/`bad_signature`/
/// `not_jlpay1`/`unknown_place`/`order_refunded`) presente nas falhas.
class ServerVerification {
  final bool valid;
  final String reason;
  final String? ticketId;

  const ServerVerification({
    required this.valid,
    required this.reason,
    this.ticketId,
  });

  factory ServerVerification.fromJson(Map<String, dynamic> json) =>
      ServerVerification(
        valid: json['valid'] as bool? ?? false,
        reason: json['reason'] as String? ?? (json['valid'] == true ? 'valid' : 'unknown'),
        ticketId: json['ticket_id'] as String?,
      );
}

class PayApiClient {
  final String baseUrl;
  final HttpClient Function() _clientFactory;
  final Duration timeout;

  PayApiClient({
    String? baseUrl,
    HttpClient Function()? clientFactory,
    this.timeout = const Duration(seconds: 10),
  }) : baseUrl = baseUrl ?? kPayApiUrl,
       _clientFactory = clientFactory ?? HttpClient.new;

  /// Emite ticket TLP1 para o place (auto-provisiona chave Ed25519 quando
  /// necessario — nao-exclusivo, nao exige OAuth MP).
  Future<IssuedTicket> issueTicket({
    required String placeId,
    required String product,
    String? orderRef,
  }) async {
    final json = await _post('/tickets/issue', {
      'place_id': placeId,
      'product': product,
      if (orderRef != null) 'order_ref': orderRef,
    });
    return IssuedTicket.fromJson(json);
  }

  /// Verificacao server-side — `markUsed` registra o consumo atomico no
  /// servidor (cross-device). Offline, o tablet usa o verificador local.
  Future<ServerVerification> verifyTicket({
    required String payload,
    required String signature,
    bool markUsed = false,
    String? deviceId,
  }) async {
    final json = await _post('/tickets/verify', {
      'payload': payload,
      'signature': signature,
      'mark_used': markUsed,
      if (deviceId != null) 'device_id': deviceId,
    });
    return ServerVerification.fromJson(json);
  }

  /// Chave publica Ed25519 do place — cachear no [TicketLocalStore].
  Future<String?> fetchPlacePubkey(String placeId) async {
    try {
      final json = await _get('/tickets/places/$placeId/pubkey');
      return json['ticket_pub'] as String?;
    } on PayApiException catch (e) {
      if (e.statusCode == 404) return null;
      rethrow;
    }
  }

  // --- transporte -------------------------------------------------------

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, dynamic> body,
  ) async {
    final client = _clientFactory();
    try {
      final req = await client
          .postUrl(Uri.parse('$baseUrl$path'))
          .timeout(timeout);
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode(body));
      return await _read(req);
    } on TimeoutException catch (e) {
      throw PayApiUnavailable(e);
    } on SocketException catch (e) {
      throw PayApiUnavailable(e);
    } on HttpException catch (e) {
      throw PayApiUnavailable(e);
    } finally {
      client.close();
    }
  }

  Future<Map<String, dynamic>> _get(String path) async {
    final client = _clientFactory();
    try {
      final req = await client
          .getUrl(Uri.parse('$baseUrl$path'))
          .timeout(timeout);
      return await _read(req);
    } on TimeoutException catch (e) {
      throw PayApiUnavailable(e);
    } on SocketException catch (e) {
      throw PayApiUnavailable(e);
    } on HttpException catch (e) {
      throw PayApiUnavailable(e);
    } finally {
      client.close();
    }
  }

  Future<Map<String, dynamic>> _read(HttpClientRequest req) async {
    final res = await req.close().timeout(timeout);
    final body = await utf8.decoder.bind(res).join();
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw PayApiException(res.statusCode, body);
    }
    return jsonDecode(body) as Map<String, dynamic>;
  }
}

/// Erro HTTP do pay-api (4xx/5xx com corpo) — falha de negocio, nao de
/// transporte.
class PayApiException implements Exception {
  final int statusCode;
  final String body;

  const PayApiException(this.statusCode, this.body);

  @override
  String toString() => 'PayApiException($statusCode): $body';
}
