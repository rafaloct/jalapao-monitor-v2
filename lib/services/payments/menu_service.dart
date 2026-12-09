/// Cardapio do balcao (PAY-5) — le `menu_items` do PocketBase, monta a
/// comanda e cobra via pay-api (`module=cardapio`), persistindo o pedido em
/// `menu_orders` para conciliacao no daily_close.
///
/// Offline: sem rede nem PB nem pay-api respondem — a tela orienta o
/// lancamento manual (pix_externo/dinheiro) que o fechamento diario ja
/// preve via `payment_method`.
library;

import 'dart:convert';

import 'package:pocketbase/pocketbase.dart';

import '../../models/menu_item.dart';
import 'order_charge_service.dart';

class MenuService {
  final PocketBase pb;
  final OrderChargeService charge;

  MenuService({required this.pb, required this.charge});

  /// Itens disponiveis do place, ordenados por categoria/sort_order.
  Future<List<MenuItem>> loadItems(String placeId) async {
    final result = await pb
        .collection('menu_items')
        .getList(
          page: 1,
          perPage: 200,
          filter: 'place_id = "$placeId" && is_available = true',
          sort: 'category,sort_order,name',
        );
    return result.items.map((r) => MenuItem.fromJson(r.data)).toList();
  }

  /// Cria o pedido no PB, cobra e atualiza status/payment_ref.
  /// Retorna o [ChargeResult] do pay-api; o registro PB fica `paid`
  /// quando liquidado ou `open` aguardando (PIX mp_link pendente).
  Future<({String orderId, ChargeResult charge})> placeOrder({
    required String placeId,
    required List<ComandaLine> lines,
    String tableLabel = '',
    String confirmedBy = '',
    bool preferExternal = false,
  }) async {
    final total = lines.fold<int>(0, (s, l) => s + l.totalCents);
    if (lines.isEmpty || total <= 0) {
      throw ArgumentError('comanda vazia');
    }
    final orderId =
        'mo_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}';
    final itemsJson = jsonEncode(
      lines
          .map(
            (l) => {
              'item_id': l.item.itemId,
              'name': l.item.name,
              'qty': l.qty,
              'price_cents': l.item.priceCents,
            },
          )
          .toList(),
    );

    final created = await pb
        .collection('menu_orders')
        .create(
          body: {
            'order_id': orderId,
            'place_id': placeId,
            'table_label': tableLabel,
            'items_json': itemsJson,
            'total_cents': total,
            'status': 'open',
            'created_at': DateTime.now().toUtc().toIso8601String(),
          },
        );

    final descFull = lines.map((l) => '${l.qty}x ${l.item.name}').join(', ');
    final desc = descFull.length > 160 ? descFull.substring(0, 160) : descFull;

    final result = await charge.charge(
      placeId: placeId,
      module: 'cardapio',
      amountCents: total,
      product: 'comanda',
      description: desc,
      preferExternal: preferExternal,
      confirmedBy: confirmedBy,
    );

    final paid = result.isSettled;
    final method = result.order.method == 'mp_link' ? 'mp_link' : 'external';
    await pb
        .collection('menu_orders')
        .update(
          created.id,
          body: {
            'status': paid ? 'paid' : 'open',
            'payment_ref': result.order.orderRef,
            'payment_method': method,
            if (paid) 'paid_at': DateTime.now().toUtc().toIso8601String(),
          },
        );

    return (orderId: orderId, charge: result);
  }
}
