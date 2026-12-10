/// Cardapio do balcao (PAY-5) — le `menu_items` do PocketBase, monta a
/// comanda e cobra via pay-api (`module=cardapio`), persistindo o pedido em
/// `menu_orders` para conciliacao no daily_close.
///
/// Offline-first: o cardapio cai no cache Hive da ultima sincronia e a
/// venda externa (dinheiro/PIX manual recebido na hora) e registrada na
/// outbox SYNC-01 como `menu_order` — drena para o PB quando a rede volta.
/// PIX Mercado Pago exige rede por natureza e fica indisponivel offline;
/// o recibo do empreendimento (serie R) e local e sai em qualquer cenario.
library;

import 'dart:convert';

import 'package:pocketbase/pocketbase.dart';

import '../../db/outbox_store.dart';
import '../../models/menu_item.dart';
import 'menu_cache_store.dart';
import 'order_charge_service.dart';

/// Resultado da carga do cardapio — `offline=true` quando veio do cache
/// local porque o PocketBase nao respondeu.
class MenuLoadResult {
  final List<MenuItem> items;
  final bool offline;

  const MenuLoadResult({required this.items, required this.offline});
}

class MenuService {
  final PocketBase pb;
  final OrderChargeService charge;
  final MenuCacheStore? cache;
  final OutboxStore? outbox;

  MenuService({
    required this.pb,
    required this.charge,
    this.cache,
    this.outbox,
  });

  /// Itens disponiveis do place, ordenados por categoria/sort_order.
  /// Online: le do PB e renova o cache. Offline: cai no cache local —
  /// lanca quando nunca houve sync (sem cardapio nao ha venda honesta).
  Future<MenuLoadResult> loadItems(String placeId) async {
    try {
      final result = await pb
          .collection('menu_items')
          .getList(
            page: 1,
            perPage: 200,
            filter: 'place_id = "$placeId" && is_available = true',
            sort: 'category,sort_order,name',
          );
      final items = result.items.map((r) => MenuItem.fromJson(r.data)).toList();
      await cache?.saveItems(placeId, items);
      return MenuLoadResult(items: items, offline: false);
    } catch (e) {
      final cached = cache?.itemsFor(placeId) ?? const <MenuItem>[];
      if (cached.isNotEmpty) {
        return MenuLoadResult(items: cached, offline: true);
      }
      throw StateError('sem rede e sem cache do cardapio: $e');
    }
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
    final orderId = newOrderId();
    final itemsJson = encodeItems(lines);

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

  /// Venda externa OFFLINE (dinheiro/PIX manual recebido na hora): o
  /// pedido entra direto na outbox SYNC-01 como `menu_order` ja `paid` —
  /// sem PB, sem pay-api. Drena para `menu_orders` quando a rede volta,
  /// com `payment_method: external_offline` distinguindo a origem na
  /// conciliacao. O recibo serie R e emitido localmente pela tela como
  /// em qualquer venda — a reconciliacao do fechamento nao depende de rede.
  ///
  /// Idempotente por `order_id`: retry de tela nao duplica porque a outbox
  /// deduplica pendente por (entity_type, entity_id).
  Future<String> placeOrderOffline({
    required String placeId,
    required List<ComandaLine> lines,
    required String paymentMethodRef,
    String tableLabel = '',
  }) async {
    final total = lines.fold<int>(0, (s, l) => s + l.totalCents);
    if (lines.isEmpty || total <= 0) {
      throw ArgumentError('comanda vazia');
    }
    final store = outbox;
    if (store == null) {
      throw StateError('outbox indisponivel — impossivel registrar offline');
    }
    final orderId = newOrderId();
    final now = DateTime.now().toUtc().toIso8601String();
    await store.recordMutations([
      SyncMutation.create(OutboxStore.entityMenuOrder, orderId, {
        'order_id': orderId,
        'place_id': placeId,
        'table_label': tableLabel,
        'items_json': encodeItems(lines),
        'total_cents': total,
        'status': 'paid',
        'payment_method': 'external_offline',
        'payment_ref': paymentMethodRef,
        'created_at': now,
        'paid_at': now,
      }),
    ]);
    return orderId;
  }

  /// PIX Mercado Pago liquidado apos o display (webhook promoveu a ordem):
  /// marca o pedido `paid` no PB. Best-effort — o fechamento reconcilia
  /// pela caixa de recibos local mesmo se esta escrita falhar.
  Future<void> markPixPaid({
    required String placeId,
    required String orderId,
    required String paymentRef,
  }) async {
    try {
      final result = await pb
          .collection('menu_orders')
          .getList(page: 1, perPage: 1, filter: 'order_id = "$orderId"');
      if (result.items.isEmpty) return;
      await pb
          .collection('menu_orders')
          .update(
            result.items.first.id,
            body: {
              'status': 'paid',
              'payment_ref': paymentRef,
              'paid_at': DateTime.now().toUtc().toIso8601String(),
            },
          );
    } catch (_) {
      // best-effort — o webhook do pay-api e a autoridade; o PB converge
    }
  }

  static String newOrderId() =>
      'mo_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}';

  static String encodeItems(List<ComandaLine> lines) => jsonEncode(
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
}
