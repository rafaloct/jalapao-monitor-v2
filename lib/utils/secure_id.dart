import 'dart:math';

/// Identificadores gerados com `Random.secure()` (SYNC-01).
///
/// Elimina o `Random()` não criptográfico do caminho de geração de IDs:
/// IDs PocketBase de 15 chars e o `op_id` UUID v4 das entradas de outbox.
class SecureIds {
  SecureIds._();

  static final Random _rng = Random.secure();

  /// ID curto alfanumérico compatível com o limite de 15 chars do PocketBase.
  static String short({int length = 15}) {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return List.generate(
      length,
      (_) => chars[_rng.nextInt(chars.length)],
    ).join();
  }

  /// UUID v4 (RFC 4122) a partir de `Random.secure()` — usado como `op_id`
  /// das operações da outbox transacional.
  static String uuidV4() {
    final bytes = List<int>.generate(16, (_) => _rng.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-${hex.substring(16, 20)}-'
        '${hex.substring(20)}';
  }
}
