/// Cobranças do dia de um atrativo (F3) — leitura pura, sem efeito colateral.
///
/// Dia civil é America/Sao_Paulo (UTC-3, sem horário de verão desde 2019),
/// como em TIMEZONE_POLICY. Reexibir ticket é só leitura: a emissão no
/// pay-api é idempotente por ordem e não cria nem altera cobrança.
library;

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
bool canShowTicket(PayOrder order) =>
    order.module == 'ticket' && order.isPaid;
