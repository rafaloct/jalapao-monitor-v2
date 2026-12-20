/// Cliente HTTP do pay-api (PAY-3/PAY-4) — emissao de tickets TLP1, ordens
/// e verificacao server-side quando ha rede. `method=triovia_checkout`
/// (atrativo sem conta MP) exige `payoutTermDays` 7, 15 ou 30.
///
/// Transporte `package:http` (nativo e navegador; `dart:io` não existe na
/// web). TLS ruim falha como indisponivel, nunca degrada para texto claro.
///
/// - Nativo: direto no pay-api (`--dart-define=PAY_API_URL`), autenticado
///   pela `X-Device-Key` do build.
/// - Web: proxy autenticado do Hub (`/api/payments/operator/...`) com o
///   Bearer da conta do posto — o pay-api não tem CORS e a device key não
///   pode ir no bundle público. O Hub injeta a chave server-side.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../config/app_config.dart';
import '../device_session.dart';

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
        reason:
            json['reason'] as String? ??
            (json['valid'] == true ? 'valid' : 'unknown'),
        ticketId: json['ticket_id'] as String?,
      );
}

/// Chave de dispositivo exigida pelo pay-api nas rotas operacionais
/// (header `X-Device-Key`). Vem do build: `--dart-define=PAY_DEVICE_KEY=...`
/// (em `env/*.local.json`, fora do git). Vazia = não envia.
const String kPayDeviceKey = String.fromEnvironment('PAY_DEVICE_KEY');

class PayApiClient {
  final String baseUrl;
  final String deviceKey;
  final http.Client Function() _clientFactory;
  final Duration timeout;

  /// `true` quando as chamadas vão pelo proxy do Hub (web). Explícito nos
  /// testes; por padrão segue a plataforma.
  final bool viaHubProxy;

  PayApiClient({
    String? baseUrl,
    String? deviceKey,
    http.Client Function()? clientFactory,
    this.timeout = const Duration(seconds: 10),
    bool? viaHubProxy,
  }) : viaHubProxy = viaHubProxy ?? kIsWeb,
       baseUrl =
           baseUrl ??
           ((viaHubProxy ?? kIsWeb)
               ? '${AppConfig.hubPublicUrl}/api/payments/operator'
               : kPayApiUrl),
       deviceKey = deviceKey ?? kPayDeviceKey,
       _clientFactory = clientFactory ?? http.Client.new;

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

  /// Cria ordem de cobranca (`POST /orders`) — PAY-5 cardapio / PAY-6
  /// diaria. `method=mp_link` gera PIX com split; `external` fica
  /// `awaiting` ate [confirmExternalOrder].
  ///
  /// [items] (PAY-9): itens por categoria `{product, category, unit_cents,
  /// qty}` — o servidor recalcula o total a partir deles; [amountCents]
  /// segue no corpo so como conferencia.
  Future<PayOrder> createOrder({
    required String placeId,
    required String module,
    required int amountCents,
    String method = 'mp_link',
    String product = 'entrada',
    String description = '',
    List<Map<String, dynamic>>? items,
    int? payoutTermDays,
  }) async {
    final json = await _post('/orders', {
      'place_id': placeId,
      'module': module,
      'method': method,
      'amount_cents': amountCents,
      'product': product,
      'description': description,
      if (items != null && items.isNotEmpty) 'items': items,
      if (payoutTermDays != null) 'payout_term_days': payoutTermDays,
    });
    return PayOrder.fromJson(json);
  }

  /// Confirma ordem external (`POST /orders/{ref}/confirm-external`) —
  /// o operador atesta que o pagamento fora do MP foi recebido.
  Future<PayOrder> confirmExternalOrder({
    required String orderRef,
    String confirmedBy = '',
  }) async {
    final json = await _post('/orders/$orderRef/confirm-external', {
      'confirmed_by': confirmedBy,
    });
    return PayOrder.fromJson(json);
  }

  /// Consulta uma ordem pelo ref (`GET /orders/{order_ref}`) — usado no
  /// polling de liquidacao PIX do fluxo de entrada (PAY-8).
  Future<PayOrder> getOrder(String orderRef) async {
    final json = await _get('/orders/$orderRef');
    return PayOrder.fromJson(json);
  }

  /// Consulta status da ordem (`GET /orders/{place_id}` lista; o webhook
  /// MP promove `awaiting`→`paid`/`refunded` de forma assincrona).
  Future<List<PayOrder>> listOrders({
    required String placeId,
    String? module,
    int limit = 50,
  }) async {
    final q = module == null ? '' : '&module=$module';
    final json = await _get('/orders?place_id=$placeId$q&limit=$limit');
    final items = json['items'] as List? ?? const [];
    return items
        .map((e) => PayOrder.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  // --- transporte -------------------------------------------------------

  Map<String, String> _headers({bool json = false}) {
    final headers = <String, String>{};
    if (json) headers['Content-Type'] = 'application/json';
    if (viaHubProxy) {
      final token = DeviceSession.instance.authToken;
      if (token.isNotEmpty) headers['Authorization'] = 'Bearer $token';
    } else if (deviceKey.isNotEmpty) {
      headers['X-Device-Key'] = deviceKey;
    }
    return headers;
  }

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, dynamic> body,
  ) async {
    final client = _clientFactory();
    try {
      final req = http.Request('POST', Uri.parse('$baseUrl$path'))
        ..headers.addAll(_headers(json: true))
        ..body = jsonEncode(body);
      return await _send(client, req);
    } on TimeoutException catch (e) {
      throw PayApiUnavailable(e);
    } on http.ClientException catch (e) {
      throw PayApiUnavailable(e);
    } finally {
      client.close();
    }
  }

  Future<Map<String, dynamic>> _get(String path) async {
    final client = _clientFactory();
    try {
      final req = http.Request('GET', Uri.parse('$baseUrl$path'))
        ..headers.addAll(_headers());
      return await _send(client, req);
    } on TimeoutException catch (e) {
      throw PayApiUnavailable(e);
    } on http.ClientException catch (e) {
      throw PayApiUnavailable(e);
    } finally {
      client.close();
    }
  }

  Future<Map<String, dynamic>> _send(
    http.Client client,
    http.Request req,
  ) async {
    final res = await client.send(req).timeout(timeout);
    // Timeout também no corpo: sem ele, uma resposta que trava após o status
    // deixa a cobrança pendurada indefinidamente no tablet/navegador.
    final body = await res.stream.bytesToString().timeout(timeout);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw PayApiException(res.statusCode, body);
    }
    return jsonDecode(body) as Map<String, dynamic>;
  }
}

/// Item de pedido por categoria de ingresso (PAY-9). Preco congelado no
/// pedido pelo pay-api. Pedidos antigos nao tem itens.
class PayOrderItem {
  final String product;
  final String category;
  final int unitCents;
  final int qty;
  final int subtotalCents;

  const PayOrderItem({
    required this.product,
    required this.category,
    required this.unitCents,
    required this.qty,
    required this.subtotalCents,
  });

  factory PayOrderItem.fromJson(Map<String, dynamic> json) {
    final unit = (json['unit_cents'] as num?)?.toInt() ?? 0;
    final qty = (json['qty'] as num?)?.toInt() ?? 0;
    return PayOrderItem(
      product: json['product'] as String? ?? '',
      category: json['category'] as String? ?? 'inteira',
      unitCents: unit,
      qty: qty,
      subtotalCents: (json['subtotal_cents'] as num?)?.toInt() ?? unit * qty,
    );
  }

  Map<String, dynamic> toJson() => {
    'product': product,
    'category': category,
    'unit_cents': unitCents,
    'qty': qty,
    'subtotal_cents': subtotalCents,
  };
}

/// Ordem de cobranca (`POST /orders`) — cardapio, diaria, ticket, generico.
/// `pixQrCode` e o copia-e-cola EMV; `pixQrBase64` a imagem PNG do QR.
class PayOrder {
  final String orderRef;
  final String placeId;
  final String module;
  final String method;
  final String product;
  final String description;
  final int amountCents;
  final int feeCents;

  /// Taxa da plataforma devida pelo uso do checkout (mp_link), alem da taxa
  /// do Mercado Pago. Zero no caminho externo e em pedidos antigos.
  final int platformFeeCents;

  /// Itens por categoria (PAY-9); vazio em pedidos no formato antigo.
  final List<PayOrderItem> items;
  final String status;
  final String? mpPaymentId;
  final String? pixQrCode;
  final String? pixQrBase64;
  final String? externalReference;

  /// Instante de criação em UTC (`created_at` do pay-api). Nulo quando o
  /// servidor não informa — tais ordens ficam fora de "cobranças do dia".
  final DateTime? createdAt;

  const PayOrder({
    required this.orderRef,
    required this.placeId,
    required this.module,
    required this.method,
    required this.product,
    required this.description,
    required this.amountCents,
    required this.feeCents,
    this.platformFeeCents = 0,
    this.items = const [],
    required this.status,
    this.mpPaymentId,
    this.pixQrCode,
    this.pixQrBase64,
    this.externalReference,
    this.createdAt,
  });

  bool get isPaid => status == 'paid' || status == 'external_confirmed';
  bool get isAwaiting => status == 'awaiting';

  factory PayOrder.fromJson(Map<String, dynamic> json) => PayOrder(
    orderRef: json['order_ref'] as String? ?? '',
    placeId: json['place_id'] as String? ?? '',
    module: json['module'] as String? ?? '',
    method: json['method'] as String? ?? '',
    product: json['product'] as String? ?? '',
    description: json['description'] as String? ?? '',
    amountCents: (json['amount_cents'] as num?)?.toInt() ?? 0,
    feeCents: (json['fee_cents'] as num?)?.toInt() ?? 0,
    platformFeeCents: (json['platform_fee_cents'] as num?)?.toInt() ?? 0,
    items: (json['items'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => PayOrderItem.fromJson(Map<String, dynamic>.from(e)))
        .toList(),
    status: json['status'] as String? ?? '',
    mpPaymentId: json['mp_payment_id'] as String?,
    pixQrCode: json['pix_qr_code'] as String?,
    pixQrBase64: json['pix_qr_base64'] as String?,
    externalReference: json['external_reference'] as String?,
    createdAt: parseOrderCreatedAt(json['created_at'] as String?),
  );
}

/// `created_at` do pay-api é ISO-8601 em UTC (TIMEZONE_POLICY). Sem offset,
/// trata como UTC — nunca como horário local do tablet.
DateTime? parseOrderCreatedAt(String? raw) {
  if (raw == null || raw.isEmpty) return null;
  final hasOffset = RegExp(r'(Z|[+-]\d{2}:?\d{2})$').hasMatch(raw);
  return DateTime.tryParse(hasOffset ? raw : '${raw}Z')?.toUtc();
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
