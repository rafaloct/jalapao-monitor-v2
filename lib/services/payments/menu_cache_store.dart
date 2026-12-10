/// Cache local do cardapio (PAY-5 offline) — espelha o padrao do
/// [TicketLocalStore]: box Hive simples, chave/valor primitivo, zero
/// regeneracao de adapter.
///
/// `menu_items_cache` (`place_id` → JSON da lista de itens): alimentado a
/// cada carga online bem-sucedida; lido quando o PocketBase nao responde —
/// em campo sem sinal o operador vende com o cardapio da ultima sincronia.
library;

import 'dart:convert';

import 'package:hive/hive.dart';

import '../../models/menu_item.dart';

class MenuCacheStore {
  static const String itemsBox = 'menu_items_cache';

  final Box<String> _items;

  MenuCacheStore(this._items);

  static Future<MenuCacheStore> open() async {
    final items = await Hive.openBox<String>(itemsBox);
    return MenuCacheStore(items);
  }

  /// Persiste a lista mais recente — substituicao total por place (o
  /// cardapio e pequeno e a ultima verdade do servidor sempre vence).
  Future<void> saveItems(String placeId, List<MenuItem> items) {
    final json = jsonEncode(items.map((i) => i.toJson()).toList());
    return _items.put(placeId, json);
  }

  /// Itens cacheados do place — lista vazia quando nunca houve sync.
  List<MenuItem> itemsFor(String placeId) {
    final raw = _items.get(placeId);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final list = jsonDecode(raw) as List;
      return list
          .map((e) => MenuItem.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  bool hasCache(String placeId) => _items.containsKey(placeId);

  Future<void> close() => _items.close();
}
