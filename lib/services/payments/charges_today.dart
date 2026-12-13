/// Cobranças do dia de um atrativo (F3) — leitura pura, sem efeito colateral.
///
/// Dia civil é America/Sao_Paulo (UTC-3, sem horário de verão desde 2019),
/// como em TIMEZONE_POLICY. Reexibir ticket é só leitura: a emissão no
/// pay-api é idempotente por ordem e não cria nem altera cobrança.
library;

import '../../models/ticket_product.dart';
import '../../utils/brt.dart';
import 'pay_api_client.dart';

/// Dia civil BRT (`YYYY-MM-DD`) de um instante.
String brtDayKeyOf(DateTime instant) => brtDayKey(instant);

/// Cobranças cujo instante cai no dia civil BRT [dayKey], mais recentes
/// primeiro. Ordens sem `createdAt` ficam de fora.
List<PayOrder> chargesOfBrtDay(List<PayOrder> orders, String dayKey) {
  final day = orders
      .where((o) => o.createdAt != null && brtDayKeyOf(o.createdAt!) == dayKey)
      .toList();
  day.sort((a, b) => b.createdAt!.compareTo(a.createdAt!));
  return day;
}

/// Rótulo do status exibido ao operador. Status desconhecido aparece cru.
String chargeStatusLabel(String status) => switch (status) {
  'paid' => 'Pago',
  'external_confirmed' => 'Confirmado (externo)',
  'awaiting' => 'Aguardando PIX',
  'refunded' => 'Estornado',
  _ => status,
};

/// Só ingresso pago oferece reexibir o ticket. Comanda e ordens não pagas
/// não têm ticket para mostrar.
bool canShowTicket(PayOrder order) => order.module == 'ticket' && order.isPaid;

/// Detalhamento por categoria de ingresso (PAY-9), na ordem
/// inteira → meia → isento → pacote → outras. Vazio para pedidos antigos
/// (sem itens) — a tela mostra só o resumo do produto.
///
/// Ex.: `['Inteira 2× R$ 100,00', 'Meia 1× R$ 25,00', 'Isento 2×']`.
List<String> chargeCategoryBreakdown(PayOrder order) {
  if (order.items.isEmpty) return const [];
  final qty = <String, int>{};
  final cents = <String, int>{};
  for (final it in order.items) {
    qty[it.category] = (qty[it.category] ?? 0) + it.qty;
    cents[it.category] = (cents[it.category] ?? 0) + it.subtotalCents;
  }
  final order0 = [...TicketCategory.values];
  final keys = qty.keys.toList()
    ..sort((a, b) {
      final ia = order0.indexOf(a), ib = order0.indexOf(b);
      return (ia < 0 ? 99 : ia).compareTo(ib < 0 ? 99 : ib);
    });
  return [
    for (final k in keys)
      cents[k] == 0
          ? '${TicketCategory.label(k)} ${qty[k]}×'
          : '${TicketCategory.label(k)} ${qty[k]}× ${_brlCents(cents[k]!)}',
  ];
}

String _brlCents(int cents) =>
    'R\$ ${(cents / 100).toStringAsFixed(2).replaceAll('.', ',')}';
