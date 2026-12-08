/// Cache local de tickets TLP1 no tablet (PAY-4).
///
/// Duas boxes Hive simples (sem adapter gerado — chave/valor primitivo,
/// zero regeneracao de `*.g.dart`):
///
/// - `ticket_pubkeys` (`place_id` → pubkey base64 std): alimentada pelo sync
///   de `places` (campo `ticket_pubkey`) ou pelo fetch direto do pay-api.
///   E a unica dependencia da verificacao offline.
/// - `ticket_uses_local` (`ticket_id` → epoch ms do uso local): marca
///   `used_at` offline na hora da verificacao — o scanner recusa re-uso no
///   mesmo tablet imediatamente e a outbox reconcilia no servidor depois
///   (spec §5.2; uso nunca bloqueia acesso, so registra).
library;

import 'package:hive/hive.dart';

class TicketLocalStore {
  static const String pubkeysBox = 'ticket_pubkeys';
  static const String usesBox = 'ticket_uses_local';

  final Box<String> _pubkeys;
  final Box<int> _uses;

  TicketLocalStore(this._pubkeys, this._uses);

  /// Abre as boxes em producao.
  static Future<TicketLocalStore> open() async {
    final pubkeys = await Hive.openBox<String>(pubkeysBox);
    final uses = await Hive.openBox<int>(usesBox);
    return TicketLocalStore(pubkeys, uses);
  }

  String? pubkeyFor(String placeId) => _pubkeys.get(placeId);

  Future<void> savePubkey(String placeId, String pubkeyB64) =>
      _pubkeys.put(placeId, pubkeyB64);

  bool wasUsedLocally(String ticketId) => _uses.containsKey(ticketId);

  DateTime? usedAt(String ticketId) {
    final ms = _uses.get(ticketId);
    return ms == null
        ? null
        : DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true);
  }

  /// Marca o uso local — idempotente (primeiro uso vence).
  Future<void> markUsed(String ticketId, DateTime at) async {
    if (_uses.containsKey(ticketId)) return;
    await _uses.put(ticketId, at.toUtc().millisecondsSinceEpoch);
  }

  Future<void> close() async {
    await _pubkeys.close();
    await _uses.close();
  }
}
