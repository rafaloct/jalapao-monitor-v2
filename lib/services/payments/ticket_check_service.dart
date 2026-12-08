/// Servico de verificacao de tickets TLP1 no tablet (PAY-4, spec §5).
///
/// Offline-first: a verificacao canonica e local (Ed25519 + pubkey cacheada)
/// e funciona sem nenhuma rede — requisito de campo do Jalapao. Quando ha
/// rede, a verificacao server-side (`mark_used` atomico) e preferida para
/// coerencia cross-device; a local e o fallback.
///
/// Todo desfecho (valido ou nao) vira evento `ticket_uses` na outbox
/// SYNC-01 — append-only, reconciliacao posterior; uso nunca bloqueia
/// acesso, so registra (curadoria D4/CURADORIA-2026-12-08).
library;

import 'package:uuid/uuid.dart';

import '../../db/outbox_store.dart';
import 'jlpay1.dart';
import 'pay_api_client.dart';
import 'ticket_local_store.dart';
import 'ticket_verifier.dart';

/// Resultado de alto nivel apresentado na UI.
class TicketCheckResult {
  final TicketVerification verification;
  final Jlpay1Payload? payload;

  /// `true` quando o desfecho veio do servidor (online); `false` = verificado
  /// offline no tablet.
  final bool serverSide;

  const TicketCheckResult({
    required this.verification,
    this.payload,
    required this.serverSide,
  });

  bool get isValid => verification == TicketVerification.valid;
}

class TicketCheckService {
  final TicketLocalStore _store;
  final OutboxStore? _outbox;
  final PayApiClient? _api;
  final String deviceId;
  final DateTime Function() _now;

  late final TicketVerifier _verifier = TicketVerifier(
    pubkeyLookup: _store.pubkeyFor,
    usedLookup: _store.wasUsedLocally,
    now: _now,
  );

  TicketCheckService({
    required this._store,
    this._outbox,
    this._api,
    this.deviceId = 'tablet',
    DateTime Function()? now,
  }) : _now = now ?? DateTime.now;

  /// Verifica o conteudo de um QR lido. `consume=true` marca o uso (local
  /// sempre; server-side quando online) — padrao do fluxo de entrada.
  Future<TicketCheckResult> check(String qrText, {bool consume = true}) async {
    // 1) Rejeicao de namespace estrangeiro acontece no parser — silenciosa.
    final local = _verifier.verifyQr(qrText);
    if (local.verification == TicketVerification.notJlpay1) {
      await _recordUse(qrText, local);
      return TicketCheckResult(
        verification: local.verification,
        serverSide: false,
      );
    }

    // 2) Online: verificacao autoritativa do servidor (cross-device).
    final api = _api;
    if (api != null && local.payload != null) {
      try {
        final qr = parseJlpay1Qr(qrText.trim())!;
        final server = await api.verifyTicket(
          payload: qr.payload,
          signature: qr.signature,
          markUsed: consume,
          deviceId: deviceId,
        );
        final verification = _mapServerStatus(server.reason);
        if (server.valid && consume) {
          await _store.markUsed(local.payload!.ticketId, _now().toUtc());
        }
        final result = TicketCheckResult(
          verification: verification,
          payload: local.payload,
          serverSide: true,
        );
        await _recordUse(qrText, local, override: result);
        return result;
      } on PayApiUnavailable {
        // segue offline — e o caminho normal em campo
      }
    }

    // 3) Offline: desfecho local.
    if (local.isValid && consume) {
      await _store.markUsed(local.payload!.ticketId, _now().toUtc());
    }
    await _recordUse(qrText, local);
    return TicketCheckResult(
      verification: local.verification,
      payload: local.payload,
      serverSide: false,
    );
  }

  /// Sincroniza a chave publica do place do pay-api para o cache offline —
  /// chamar ao abrir a sessao do place com rede.
  Future<void> refreshPubkey(String placeId) async {
    final api = _api;
    if (api == null) return;
    try {
      final pub = await api.fetchPlacePubkey(placeId);
      if (pub != null && pub.isNotEmpty) {
        await _store.savePubkey(placeId, pub);
      }
    } on PayApiUnavailable {
      // offline — chave cacheada anteriormente continua valendo
    }
  }

  /// Importa a chave publica vinda do sync de `places` (`ticket_pubkey`).
  Future<void> importPubkeyFromPlace(String placeId, String? pubkey) async {
    if (pubkey == null || pubkey.isEmpty) return;
    if (_store.pubkeyFor(placeId) != pubkey) {
      await _store.savePubkey(placeId, pubkey);
    }
  }

  /// Registra o evento de verificacao na outbox (append-only). Falha de
  /// outbox nunca impede o fluxo de verificacao — o registro e auditoria.
  Future<void> _recordUse(
    String qrText,
    TicketScanResult local, {
    TicketCheckResult? override,
  }) async {
    final outbox = _outbox;
    if (outbox == null) return;
    final payload = local.payload;
    final TicketVerification outcomeVerification =
        override?.verification ?? local.verification;
    final bool outcomeOffline =
        override != null ? !override.serverSide : true;
    final verificationName = _verificationNames[outcomeVerification]!;
    final useRef = const Uuid().v4();
    try {
      await outbox.recordMutation(
        SyncMutation.create(OutboxStore.entityTicketUse, useRef, {
          'use_ref': useRef,
          'ticket_id': payload?.ticketId ?? '',
          'place_id': payload?.placeId ?? '',
          'payload': payload?.canonical ?? qrText,
          'verification': verificationName,
          'verified_at': _now().toUtc().toIso8601String(),
          'device_id': deviceId,
          'verified_offline': outcomeOffline,
        }),
      );
    } catch (_) {
      // auditoria best-effort — nunca bloqueia a entrada do turista
    }
  }

  static const Map<TicketVerification, String> _verificationNames = {
    TicketVerification.valid: 'valid',
    TicketVerification.alreadyUsed: 'already_used',
    TicketVerification.expired: 'expired',
    TicketVerification.badSignature: 'bad_signature',
    TicketVerification.notJlpay1: 'not_jlpay1',
    TicketVerification.unknownPlace: 'unknown_place',
  };

  TicketVerification _mapServerStatus(String reason) {
    switch (reason) {
      case 'valid':
        return TicketVerification.valid;
      case 'already_used':
        return TicketVerification.alreadyUsed;
      case 'expired':
        return TicketVerification.expired;
      case 'unknown_place':
        return TicketVerification.unknownPlace;
      case 'bad_signature':
      case 'order_refunded':
      default:
        return TicketVerification.badSignature;
    }
  }
}
