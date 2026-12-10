/// Item do cardapio (PAY-5) — espelho da collection PB `menu_items`.
/// Dados operacionais (preco, disponibilidade) vivem no PocketBase; o
/// operador le direto na comanda e o gestor cadastra/edita pela tela de
/// catalogo (CatalogManageScreen) — regras abertas do baseline.
library;

class MenuItem {
  final String itemId;
  final String placeId;
  final String category;
  final String name;
  final String description;
  final int priceCents;
  final List<String> photoIds;
  final bool isAvailable;
  final int sortOrder;

  const MenuItem({
    required this.itemId,
    required this.placeId,
    required this.category,
    required this.name,
    required this.description,
    required this.priceCents,
    required this.photoIds,
    required this.isAvailable,
    required this.sortOrder,
  });

  factory MenuItem.fromJson(Map<String, dynamic> json) => MenuItem(
    itemId: json['item_id'] as String? ?? '',
    placeId: json['place_id'] as String? ?? '',
    category: json['category'] as String? ?? '',
    name: json['name'] as String? ?? '',
    description: json['description'] as String? ?? '',
    priceCents: (json['price_cents'] as num?)?.toInt() ?? 0,
    photoIds: (json['photo_ids'] as List?)?.cast<String>() ?? const [],
    isAvailable: json['is_available'] as bool? ?? true,
    sortOrder: (json['sort_order'] as num?)?.toInt() ?? 0,
  );

  Map<String, dynamic> toJson() => {
    'item_id': itemId,
    'place_id': placeId,
    'category': category,
    'name': name,
    'description': description,
    'price_cents': priceCents,
    'photo_ids': photoIds,
    'is_available': isAvailable,
    'sort_order': sortOrder,
  };

  String get priceLabel {
    final v = priceCents / 100;
    return 'R\$ ${v.toStringAsFixed(2).replaceAll('.', ',')}';
  }
}

/// Linha do pedido de comanda — item + quantidade.
class ComandaLine {
  final MenuItem item;
  int qty;

  ComandaLine({required this.item, this.qty = 1});

  int get totalCents => item.priceCents * qty;
}
