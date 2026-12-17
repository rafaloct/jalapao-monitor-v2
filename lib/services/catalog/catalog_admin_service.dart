/// Gestão de catálogo do gestor — `menu_items` (cardápio PAY-5) e
/// `ticket_products` (produtos de entrada PAY-8) por place.
///
/// Até aqui o cadastro só existia pelo console admin do PocketBase — inviável
/// em campo. Este serviço é a camada de domínio da tela do gestor: valida
/// contra o schema das migrations (1795900000/1796300000), gera `item_id`
/// opaco, nunca deleta (deleteRule=null nas collections — desativação é
/// `active=false`/`is_available=false`, preservando a trilha de pedidos e
/// cobranças já conciliadas).
///
/// Online por construção: catálogo só interessa quando há rede para cobrar
/// (ticket_product.dart), então escreve direto no PB sem Hive/outbox — falha
/// de rede propaga e a tela orienta tentar de novo.
library;

import 'package:pocketbase/pocketbase.dart';

import '../../models/menu_item.dart';
import '../../models/ticket_product.dart';
import '../../utils/secure_id.dart';

/// Costura de persistência — produção usa PocketBase; testes usam fake
/// em memória. Os maps carregam sempre o `id` do registro PB (necessário
/// para update; os modelos de domínio não carregam o pbId).
abstract class CatalogGateway {
  Future<List<Map<String, dynamic>>> list(String collection, String placeId);
  Future<Map<String, dynamic>?> getOne(String collection, String pbId);
  Future<Map<String, dynamic>> create(
    String collection,
    Map<String, dynamic> body,
  );
  Future<void> update(
    String collection,
    String pbId,
    Map<String, dynamic> body,
  );
}

/// Gateway de produção sobre o PocketBase — regras abertas do baseline
/// operacional, mesma linha dos readers existentes (MenuService).
class PbCatalogGateway implements CatalogGateway {
  final PocketBase pb;

  PbCatalogGateway(this.pb);

  static const _sort = {
    'menu_items': 'category,sort_order,name',
    'ticket_products': 'sort_order,name',
  };

  @override
  Future<List<Map<String, dynamic>>> list(
    String collection,
    String placeId,
  ) async {
    final result = await pb
        .collection(collection)
        .getList(
          page: 1,
          perPage: 200,
          filter: 'place_id = "$placeId"',
          sort: _sort[collection] ?? 'name',
        );
    return result.items
        .map((r) => <String, dynamic>{'id': r.id, ...r.data})
        .toList();
  }

  @override
  Future<Map<String, dynamic>?> getOne(String collection, String pbId) async {
    final record = await pb.collection(collection).getOne(pbId);
    return <String, dynamic>{'id': record.id, ...record.data};
  }

  @override
  Future<Map<String, dynamic>> create(
    String collection,
    Map<String, dynamic> body,
  ) async {
    final record = await pb.collection(collection).create(body: body);
    return <String, dynamic>{'id': record.id, ...record.data};
  }

  @override
  Future<void> update(
    String collection,
    String pbId,
    Map<String, dynamic> body,
  ) {
    return pb.collection(collection).update(pbId, body: body);
  }
}

/// Item de menu com o pbId do registro — par (identidade PB, domínio).
class ManagedMenuItem {
  final String pbId;
  final MenuItem item;

  const ManagedMenuItem({required this.pbId, required this.item});
}

/// Produto de entrada com o pbId do registro.
class ManagedTicketProduct {
  final String pbId;
  final TicketProduct product;

  const ManagedTicketProduct({required this.pbId, required this.product});
}

/// Catálogo completo de um place — cardápio + produtos de entrada + diária.
class PlaceCatalog {
  final List<ManagedMenuItem> menuItems;
  final List<ManagedTicketProduct> ticketProducts;
  final int? dailyRateCents;

  const PlaceCatalog({
    required this.menuItems,
    required this.ticketProducts,
    this.dailyRateCents,
  });
}

/// Serviço de gestão — validações do schema + identidade opaca.
class CatalogAdminService {
  final CatalogGateway gateway;

  CatalogAdminService({required this.gateway});

  /// Preço digitado no formato de campo brasileiro → centavos.
  /// Aceita `12,50`, `12.50`, `1.234,56` e inteiros (`4` = R$4,00).
  /// Devolve `null` para entrada inválida/negativa — a tela mostra erro.
  static int? parsePriceToCents(String raw) {
    var text = raw.trim().replaceAll('R\$', '').trim();
    if (text.isEmpty) return null;
    if (text.contains(',') && text.contains('.')) {
      // pt-BR: ponto = milhar, vírgula = decimal.
      text = text.replaceAll('.', '').replaceAll(',', '.');
    } else {
      text = text.replaceAll(',', '.');
    }
    final value = double.tryParse(text);
    if (value == null || value < 0) return null;
    return (value * 100).round();
  }

  /// Catálogo completo do place — falha de rede propaga (tela orienta retry).
  Future<PlaceCatalog> loadCatalog(String placeId) async {
    final items = await gateway.list('menu_items', placeId);
    final products = await gateway.list('ticket_products', placeId);
    int? dailyRateCents;
    try {
      final place = await gateway.getOne('places', placeId);
      dailyRateCents = (place?['daily_rate_cents'] as num?)?.toInt();
    } catch (_) {
      // Compatibilidade quando o registro do place não existe ou leitura auxiliar falha.
    }
    return PlaceCatalog(
      menuItems: items
          .map(
            (r) => ManagedMenuItem(
              pbId: r['id'] as String? ?? '',
              item: MenuItem.fromJson(r),
            ),
          )
          .toList(),
      ticketProducts: products
          .map(
            (r) => ManagedTicketProduct(
              pbId: r['id'] as String? ?? '',
              product: TicketProduct.fromJson(r),
            ),
          )
          .toList(),
      dailyRateCents: dailyRateCents,
    );
  }

  /// Atualiza o valor padrão da diária do place (`places.daily_rate_cents`).
  Future<void> saveDailyRate({
    required String placeId,
    required int? dailyRateCents,
  }) async {
    if (dailyRateCents != null && dailyRateCents < 0) {
      throw ArgumentError.value(
        dailyRateCents,
        'dailyRateCents',
        'diária não pode ser negativa',
      );
    }
    await gateway.update('places', placeId, {
      'daily_rate_cents': dailyRateCents ?? 0,
      'daily_rate_updated_at': DateTime.now().toUtc().toIso8601String(),
    });
  }

  /// Cria (sem [pbId]) ou atualiza item do cardápio. No update o `item_id`
  /// e o `created_at` originais são preservados — identidade estável para
  /// pedidos já lançados (`items_json` da comanda guarda snapshot).
  Future<Map<String, dynamic>> saveMenuItem({
    String? pbId,
    required String placeId,
    required String category,
    required String name,
    String description = '',
    required int priceCents,
    bool isAvailable = true,
    int sortOrder = 0,
  }) async {
    final trimmedName = name.trim();
    final trimmedCategory = category.trim();
    if (trimmedName.isEmpty || trimmedName.length > 80) {
      throw ArgumentError.value(
        trimmedName.length,
        'name',
        'nome obrigatório, máx 80 chars',
      );
    }
    if (trimmedCategory.isEmpty || trimmedCategory.length > 40) {
      throw ArgumentError.value(
        trimmedCategory.length,
        'category',
        'categoria obrigatória, máx 40 chars',
      );
    }
    if (priceCents < 1) {
      throw ArgumentError.value(
        priceCents,
        'priceCents',
        'schema exige min 1 centavo',
      );
    }
    if (description.length > 300) {
      throw ArgumentError.value(
        description.length,
        'description',
        'máx 300 chars',
      );
    }
    final now = DateTime.now().toUtc().toIso8601String();
    final body = <String, dynamic>{
      'place_id': placeId,
      'category': trimmedCategory,
      'name': trimmedName,
      'description': description.trim(),
      'price_cents': priceCents,
      'is_available': isAvailable,
      'sort_order': sortOrder,
      'updated_at': now,
    };
    if (pbId != null) {
      await gateway.update('menu_items', pbId, body);
      return {'id': pbId, ...body};
    }
    return gateway.create('menu_items', {
      ...body,
      'item_id': 'mi_${SecureIds.short(length: 12)}',
      'created_at': now,
    });
  }

  /// Disponibilidade da comanda — nunca delete (deleteRule=null): pedidos
  /// passados referenciam o item por snapshot e o histórico se preserva.
  Future<void> setMenuItemAvailability(String pbId, bool available) {
    return gateway.update('menu_items', pbId, {
      'is_available': available,
      'updated_at': DateTime.now().toUtc().toIso8601String(),
    });
  }

  /// Cria (sem [pbId]) ou atualiza produto de entrada cobrável.
  /// `priceCents=0` é válido aqui (schema min 0 — cortesia simbólica);
  /// `validHours` nulo = sem expiração explícita.
  ///
  /// PAY-9: [category] é uma de [TicketCategory.values]; `isento` exige
  /// `priceCents = 0` e aceita um [exemptionReason] curto opcional (definido
  /// pelo local — idades e critérios não são fixos no código).
  Future<Map<String, dynamic>> saveTicketProduct({
    String? pbId,
    required String placeId,
    required String name,
    required int priceCents,
    int? validHours,
    bool active = true,
    int sortOrder = 0,
    String category = TicketCategory.inteira,
    String exemptionReason = '',
  }) async {
    if (!TicketCategory.values.contains(category)) {
      throw ArgumentError.value(
        category,
        'category',
        'use ${TicketCategory.values.join('|')}',
      );
    }
    final isExempt = category == TicketCategory.isento;
    if (isExempt && priceCents != 0) {
      throw ArgumentError.value(
        priceCents,
        'priceCents',
        'categoria isento exige preço 0',
      );
    }
    final reason = isExempt ? exemptionReason.trim() : '';
    if (reason.length > 120) {
      throw ArgumentError.value(
        reason.length,
        'exemptionReason',
        'máx 120 chars',
      );
    }
    final trimmedName = name.trim();
    if (trimmedName.isEmpty || trimmedName.length > 120) {
      throw ArgumentError.value(
        trimmedName.length,
        'name',
        'nome obrigatório, máx 120 chars',
      );
    }
    if (priceCents < 0) {
      throw ArgumentError.value(priceCents, 'priceCents', 'schema exige min 0');
    }
    if (validHours != null && (validHours < 1 || validHours > 720)) {
      throw ArgumentError.value(
        validHours,
        'validHours',
        'schema exige 1..720h',
      );
    }
    final body = <String, dynamic>{
      'place_id': placeId,
      'name': trimmedName,
      'price_cents': priceCents,
      'active': active,
      'sort_order': sortOrder,
      if (validHours != null) 'valid_hours': validHours,
      'category': category,
      'exemption_reason': reason,
    };
    if (pbId != null) {
      await gateway.update('ticket_products', pbId, body);
      return {'id': pbId, ...body};
    }
    return gateway.create('ticket_products', body);
  }

  /// Desativação de produto — nunca delete: tickets TLP1 já emitidos
  /// referenciam o nome/preço do produto no payload assinado.
  Future<void> setTicketProductActive(String pbId, bool active) {
    return gateway.update('ticket_products', pbId, {'active': active});
  }
}
