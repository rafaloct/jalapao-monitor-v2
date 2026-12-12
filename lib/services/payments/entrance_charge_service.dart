/// Cobranca de entrada no controle de fluxo (PAY-8) — orquestracao pura
/// e testavel do fluxo: catalogo de produtos → ordem (PIX MP ou externo)
/// → liquidacao → ticket TLP1.
///
/// Principios normativos (PLANO-PAGAMENTOS-SPLIT §1, Dec. 099/2026 art. 11):
/// - OPT-IN por place: `payments_mode` off/vazio = cobranca inexistente,
///   zero mudanca de UX no controle de fluxo.
/// - NUNCA bloqueia acesso: o registro da entrada acontece antes e
///   independe da cobranca; o operador sempre pode pular.
/// - Offline: sem rede o catalogo nao carrega e a cobranca nem e
///   oferecida — o fluxo de contagem segue intacto.
/// - Checkout do app e um mecanismo A PARTE e opcional: a cobranca natural
///   do atrativo e a maquininha/PIX do proprio operador, fora do sistema.
///   Quem usa o checkout (mp_link) paga 1% de taxa da plataforma alem da
///   taxa do Mercado Pago (registrada pelo pay-api no pedido).
/// - Areas publicas sob gestao Naturatins (`pej_naturatins`: Dunas, Serra
///   do Espirito Santo…) nao tem bilheteria presumida: nunca oferecer.
/// - Venda por pessoa (PAY-9): ver [EntranceCart].
library;

import 'package:pocketbase/pocketbase.dart';

import '../../models/normative_capacity.dart';
import '../../models/place.dart';
import '../../models/ticket_product.dart';
import 'entrance_cart.dart';
import 'order_charge_service.dart';
import 'pay_api_client.dart';

/// Resultado completo de uma cobranca de entrada liquidada.
class EntranceChargeOutcome {
  final PayOrder order;
  final IssuedTicket? ticket;
  final bool usedExternalFallback;

  const EntranceChargeOutcome({
    required this.order,
    required this.ticket,
    required this.usedExternalFallback,
  });
}

class EntranceChargeService {
  final PayApiClient api;

  /// Nullable: somente [loadActiveProducts] usa o PocketBase — os demais
  /// metodos falam com o pay-api. Testes de orquestracao passam `null`.
  final PocketBase? pb;
  final OrderChargeService charge;

  EntranceChargeService({required this.api, this.pb})
    : charge = OrderChargeService(api: api);

  /// Orgao gestor que bloqueia a oferta de venda no app.
  static const String naturatinsAuthority = 'pej_naturatins';

  /// Local e area publica sob gestao Naturatins segundo a tabela normativa
  /// (remota quando sincronizada, embarcada como fallback).
  static bool isNaturatinsManaged(
    Place place, {
    Iterable<NormativeCapacity>? normativeEntries,
  }) {
    final cap = NormativeCapacityCatalog.resolveForPlace(
      place,
      remoteEntries: normativeEntries,
    );
    return cap.managingAuthority == naturatinsAuthority;
  }

  /// Cobranca de entrada so existe quando o place optou por um modo de
  /// pagamento. `off` (default) ou vazio = feature inexistente no fluxo.
  /// Areas de gestao `pej_naturatins` nunca recebem oferta, mesmo com
  /// `payments_mode` ligado.
  static bool shouldOffer(
    Place? place, {
    Iterable<NormativeCapacity>? normativeEntries,
  }) {
    if (place == null) return false;
    final enabled =
        place.paymentsMode == 'external' || place.paymentsMode == 'mp_link';
    if (!enabled) return false;
    return !isNaturatinsManaged(place, normativeEntries: normativeEntries);
  }

  /// Produtos ativos do place, ordenados pelo `sort_order` do catalogo.
  /// Falha de rede propaga — o chamador trata como "nao oferecer".
  Future<List<TicketProduct>> loadActiveProducts(String placeId) async {
    final client = pb;
    if (client == null) {
      throw StateError('loadActiveProducts exige PocketBase configurado');
    }
    final result = await client
        .collection('ticket_products')
        .getList(
          page: 1,
          perPage: 50,
          filter: 'place_id = "$placeId" && active = true',
          sort: 'sort_order,name',
        );
    return result.items.map((r) => TicketProduct.fromJson(r.toJson())).toList();
  }

  /// Cria a ordem de cobranca no modulo `ticket` com os itens por categoria
  /// do [cart]. O pay-api recalcula o total a partir dos itens.
  /// `preferExternal` forca o caminho dinheiro/PIX manual (fee zero); sem
  /// conta MP conectada o [OrderChargeService] cai para externo.
  ///
  /// Lanca [StateError] quando o carrinho nao tem valor (vazio ou so
  /// isentos): nesse caso NAO se cria pedido — o chamador encerra a venda.
  Future<ChargeResult> chargeCart({
    required String placeId,
    required EntranceCart cart,
    bool preferExternal = false,
    String confirmedBy = '',
  }) {
    if (!cart.needsOrder) {
      throw StateError('carrinho sem valor: nenhum pedido e criado');
    }
    final summary = cart.summary;
    return charge.charge(
      placeId: placeId,
      module: 'ticket',
      amountCents: cart.totalCents,
      product: summary.length > 80 ? summary.substring(0, 80) : summary,
      description: summary.length > 160 ? summary.substring(0, 160) : summary,
      preferExternal: preferExternal,
      confirmedBy: confirmedBy,
      items: cart.toOrderItems(),
    );
  }

  /// Poll `GET /orders/{ref}` ate liquidar (pago/confirmado) ou estourar
  /// [timeout]. Intervalo fixo de 3s — PIX em campo confirma em segundos.
  /// Retorna a ordem no estado em que parou (caller decide o que fazer
  /// quando expira ainda `awaiting`).
  Future<PayOrder> awaitSettlement(
    String orderRef, {
    Duration timeout = const Duration(minutes: 3),
    Duration interval = const Duration(seconds: 3),
  }) async {
    final deadline = DateTime.now().add(timeout);
    var order = await api.getOrder(orderRef);
    while (!order.isPaid && DateTime.now().isBefore(deadline)) {
      await Future<void>.delayed(interval);
      order = await api.getOrder(orderRef);
    }
    return order;
  }

  /// Ticket TLP1 da ordem liquidada. O endpoint e idempotente por order:
  /// quando o webhook MP ja auto-emitiu (module=ticket pago), devolve o
  /// mesmo ticket; no caminho externo emite agora. Lanca [PayApiException]
  /// 409 quando a ordem nao esta liquidada.
  Future<IssuedTicket> ticketForOrder({
    required String placeId,
    required String orderRef,
    required String product,
  }) {
    return api.issueTicket(
      placeId: placeId,
      product: product,
      orderRef: orderRef,
    );
  }
}
