/// Venda de ingressos por pessoa (PAY-9) — estado puro e testável do
/// diálogo de cobrança.
///
/// Regras:
/// - Um contador por produto do catálogo (cada produto tem sua categoria).
/// - A soma das quantidades nunca passa do pax do grupo, mas pode ser
///   menor: quem paga na maquininha/PIX do próprio operador, ou não compra,
///   simplesmente fica fora da venda. O pax registrado não muda.
/// - Total = Σ preço × quantidade; isentos (e produtos R$ 0) não geram valor.
/// - Total zero = nenhum pedido no pay-api.
library;

import '../../models/ticket_product.dart';

/// Item de venda enviado ao pay-api (`items` do `POST /orders`).
class CartLine {
  final TicketProduct product;
  final int qty;

  const CartLine({required this.product, required this.qty});

  int get subtotalCents => product.isExempt ? 0 : product.priceCents * qty;

  Map<String, dynamic> toOrderItem() => {
    'product': product.name.length > 80
        ? product.name.substring(0, 80)
        : product.name,
    'category': product.category,
    'unit_cents': product.isExempt ? 0 : product.priceCents,
    'qty': qty,
  };
}

class EntranceCart {
  final List<TicketProduct> products;

  /// Pessoas do grupo registrado — teto da soma das quantidades.
  final int paxLimit;

  final Map<String, int> _qty = {};

  EntranceCart({required this.products, required int paxLimit})
    : paxLimit = paxLimit < 0 ? 0 : paxLimit;

  /// Chave estável do produto (id do PB; nome quando o id vem vazio).
  static String keyOf(TicketProduct p) => p.id.isNotEmpty ? p.id : p.name;

  int qtyOf(TicketProduct p) => _qty[keyOf(p)] ?? 0;

  int get totalQty => _qty.values.fold(0, (s, q) => s + q);

  int get remaining => paxLimit - totalQty;

  bool canIncrement(TicketProduct p) => totalQty < paxLimit;

  bool canDecrement(TicketProduct p) => qtyOf(p) > 0;

  /// Soma 1 ao produto; ignorado quando o teto de pax foi atingido.
  bool increment(TicketProduct p) {
    if (!canIncrement(p)) return false;
    _qty[keyOf(p)] = qtyOf(p) + 1;
    return true;
  }

  bool decrement(TicketProduct p) {
    if (!canDecrement(p)) return false;
    final next = qtyOf(p) - 1;
    if (next == 0) {
      _qty.remove(keyOf(p));
    } else {
      _qty[keyOf(p)] = next;
    }
    return true;
  }

  /// Linhas com quantidade > 0, na ordem do catálogo.
  List<CartLine> get lines => [
    for (final p in products)
      if (qtyOf(p) > 0) CartLine(product: p, qty: qtyOf(p)),
  ];

  int get totalCents => lines.fold(0, (s, l) => s + l.subtotalCents);

  bool get isEmpty => totalQty == 0;

  /// Há algo selecionado, mas nada a cobrar (só isentos/gratuitos):
  /// a venda termina sem pedido no pay-api.
  bool get isZeroTotal => !isEmpty && totalCents == 0;

  /// Pode criar pedido: há itens e valor positivo.
  bool get needsOrder => totalCents > 0;

  List<Map<String, dynamic>> toOrderItems() =>
      lines.map((l) => l.toOrderItem()).toList();

  /// Resumo curto: `2x Inteira adulto + 1x Meia`.
  String get summary =>
      lines.map((l) => '${l.qty}x ${l.product.name}').join(' + ');

  /// Quantidade por categoria (para resumo e testes).
  Map<String, int> get qtyByCategory {
    final out = <String, int>{};
    for (final l in lines) {
      out[l.product.category] = (out[l.product.category] ?? 0) + l.qty;
    }
    return out;
  }
}
