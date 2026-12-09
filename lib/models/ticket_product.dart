/// Produto de entrada cobravel de um atrativo (PAY-8) — espelho da
/// collection `ticket_products` do PocketBase. Nao vai para Hive: o
/// catalogo e pequeno, volatil e so interessa quando ha rede para cobrar
/// (a cobrança PIX/external exige pay-api; sem rede o fluxo de entrada
/// segue normal sem oferecer cobranca).
library;

class TicketProduct {
  final String id;
  final String placeId;
  final String name;
  final int priceCents;
  final int? validHours;
  final bool active;
  final int sortOrder;

  const TicketProduct({
    required this.id,
    required this.placeId,
    required this.name,
    required this.priceCents,
    this.validHours,
    this.active = true,
    this.sortOrder = 0,
  });

  String get priceLabel =>
      'R\$ ${(priceCents / 100).toStringAsFixed(2).replaceAll('.', ',')}';

  static TicketProduct fromJson(Map<String, dynamic> json) {
    return TicketProduct(
      id: json['id'] as String? ?? '',
      placeId: json['place_id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      priceCents: (json['price_cents'] as num?)?.toInt() ?? 0,
      validHours: (json['valid_hours'] as num?)?.toInt(),
      active: json['active'] as bool? ?? true,
      sortOrder: (json['sort_order'] as num?)?.toInt() ?? 0,
    );
  }
}
