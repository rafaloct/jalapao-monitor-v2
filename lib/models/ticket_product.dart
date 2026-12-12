/// Produto de entrada cobravel de um atrativo (PAY-8) — espelho da
/// collection `ticket_products` do PocketBase. Nao vai para Hive: o
/// catalogo e pequeno, volatil e so interessa quando ha rede para cobrar
/// (a cobrança PIX/external exige pay-api; sem rede o fluxo de entrada
/// segue normal sem oferecer cobranca).
///
/// PAY-9: cada produto tem uma categoria de ingresso (inteira, meia,
/// isento, pacote). Valores, idades e motivos de isenção são definidos por
/// local no CATÁLOGO — nada fixo no código.
library;

/// Categorias de ingresso aceitas pelo PocketBase e pelo pay-api.
class TicketCategory {
  TicketCategory._();

  static const inteira = 'inteira';
  static const meia = 'meia';
  static const isento = 'isento';
  static const pacote = 'pacote';

  /// Ordem de exibição (seletor do CATÁLOGO e venda).
  static const values = [inteira, meia, isento, pacote];

  static const _labels = {
    inteira: 'Inteira',
    meia: 'Meia',
    isento: 'Isento',
    pacote: 'Pacote',
  };

  /// Valor desconhecido ou vazio (registro anterior à PAY-9) = `inteira`.
  static String normalize(String? raw) {
    final v = (raw ?? '').trim().toLowerCase();
    return values.contains(v) ? v : inteira;
  }

  static String label(String category) =>
      _labels[normalize(category)] ?? 'Inteira';
}

class TicketProduct {
  final String id;
  final String placeId;
  final String name;
  final int priceCents;
  final int? validHours;
  final bool active;
  final int sortOrder;

  /// Uma de [TicketCategory.values]; default `inteira`.
  final String category;

  /// Motivo curto da isenção ("criança até 6 anos", "morador"…). Vazio
  /// quando não se aplica.
  final String exemptionReason;

  const TicketProduct({
    required this.id,
    required this.placeId,
    required this.name,
    required this.priceCents,
    this.validHours,
    this.active = true,
    this.sortOrder = 0,
    this.category = TicketCategory.inteira,
    this.exemptionReason = '',
  });

  bool get isExempt => category == TicketCategory.isento;

  String get categoryLabel => TicketCategory.label(category);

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
      category: TicketCategory.normalize(json['category'] as String?),
      exemptionReason: (json['exemption_reason'] as String? ?? '').trim(),
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'place_id': placeId,
    'name': name,
    'price_cents': priceCents,
    if (validHours != null) 'valid_hours': validHours,
    'active': active,
    'sort_order': sortOrder,
    'category': category,
    'exemption_reason': exemptionReason,
  };
}
