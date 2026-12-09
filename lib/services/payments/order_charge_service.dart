/// Orquestracao de cobranca PAY-5/PAY-6 — tenta `mp_link` (PIX com split
/// 1%) e cai para `external` + confirmacao quando o place nao tem conta MP
/// conectada (409) ou o pay-api esta indisponivel.
///
/// `external` representa pagamento fora do MP (dinheiro, PIX manual do
/// lojista): o operador atesta o recebimento via confirm-external — a taxa
/// de gestao e zero e o ledger registra `external_gross`.
library;

import 'pay_api_client.dart';

/// Resultado de uma tentativa de cobranca.
class ChargeResult {
  final PayOrder order;
  final bool usedExternalFallback;

  const ChargeResult({required this.order, required this.usedExternalFallback});

  bool get needsPixDisplay =>
      order.method == 'mp_link' && order.isAwaiting && order.pixQrCode != null;
  bool get isSettled => order.isPaid;
}

class OrderChargeService {
  final PayApiClient api;

  const OrderChargeService({required this.api});

  /// Cobra [amountCents] no modulo informado. `preferExternal` forca o
  /// caminho externo (ex.: operador escolheu dinheiro/PIX manual).
  ///
  /// Lanca [PayApiUnavailable] quando nem mp_link nem external respondem
  /// (offline total) — o chamador deve orientar lancamento manual.
  Future<ChargeResult> charge({
    required String placeId,
    required String module,
    required int amountCents,
    required String product,
    String description = '',
    bool preferExternal = false,
    String confirmedBy = '',
  }) async {
    if (preferExternal) {
      return _external(
        placeId,
        module,
        amountCents,
        product,
        description,
        confirmedBy,
      );
    }
    try {
      final order = await api.createOrder(
        placeId: placeId,
        module: module,
        amountCents: amountCents,
        method: 'mp_link',
        product: product,
        description: description,
      );
      return ChargeResult(order: order, usedExternalFallback: false);
    } on PayApiException catch (e) {
      // 409 = place sem conta MP conectada — fallback externo e o caminho
      // documentado, nao uma falha.
      if (e.statusCode != 409) rethrow;
    }
    return _external(
      placeId,
      module,
      amountCents,
      product,
      description,
      confirmedBy,
    );
  }

  Future<ChargeResult> _external(
    String placeId,
    String module,
    int amountCents,
    String product,
    String description,
    String confirmedBy,
  ) async {
    var order = await api.createOrder(
      placeId: placeId,
      module: module,
      amountCents: amountCents,
      method: 'external',
      product: product,
      description: description,
    );
    if (order.isAwaiting) {
      order = await api.confirmExternalOrder(
        orderRef: order.orderRef,
        confirmedBy: confirmedBy,
      );
    }
    return ChargeResult(order: order, usedExternalFallback: true);
  }
}
