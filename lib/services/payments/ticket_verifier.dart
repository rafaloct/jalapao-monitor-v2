/// Verificador offline de tickets TLP1 (PAY-4, spec §5.1).
///
/// Verifica Ed25519 localmente contra a chave publica do place
/// (`places.ticket_pubkey`, cacheada no tablet) — nenhuma chamada de rede.
/// Tickets de outros namespaces (`VOUCHER:`, `TTS:`, etc.) sao rejeitados
/// silenciosamente como [TicketVerification.notJlpay1]: o scanner nunca
/// trata ingresso oficial como erro nem bloqueia acesso.
library;

import 'dart:convert';

import 'package:pinenacl/ed25519.dart';

import 'jlpay1.dart';

/// Resultado da verificacao de um ticket lido.
enum TicketVerification {
  /// Assinatura valida, dentro da validade, chave do place conhecida.
  valid,

  /// Assinatura valida mas o ticket ja foi usado neste dispositivo
  /// (consulta ao cache local de usos — reconcile posterior via outbox).
  alreadyUsed,

  /// `valid_until` no passado.
  expired,

  /// Formato TLP1 mas a assinatura nao confere com a chave do place.
  badSignature,

  /// Conteudo nao e TLP1 (outro namespace) — rejeicao silenciosa.
  notJlpay1,

  /// TLP1 de place sem chave publica cacheada no tablet.
  unknownPlace,
}

/// Desfecho completo de uma leitura.
class TicketScanResult {
  final TicketVerification verification;
  final Jlpay1Payload? payload;

  const TicketScanResult(this.verification, [this.payload]);

  bool get isValid => verification == TicketVerification.valid;
}

/// Busca a chave publica Ed25519 (base64 std, 44 chars) do place no cache
/// local — retorna `null` quando desconhecido.
typedef TicketPubkeyLookup = String? Function(String placeId);

/// Consulta se o ticket ja foi marcado como usado neste dispositivo.
typedef TicketUsedLookup = bool Function(String ticketId);

/// Verificador Ed25519 puro — injetavel para testes sem a box Hive.
class TicketVerifier {
  final TicketPubkeyLookup _pubkeyLookup;
  final TicketUsedLookup _usedLookup;
  final DateTime Function() _now;

  TicketVerifier({
    required this._pubkeyLookup,
    TicketUsedLookup? usedLookup,
    DateTime Function()? now,
  }) : _usedLookup = usedLookup ?? ((_) => false),
       _now = now ?? DateTime.now;

  /// Verifica o conteudo integral de um QR (`<payload>|<sig>`).
  TicketScanResult verifyQr(String qrText) {
    final qr = parseJlpay1Qr(qrText.trim());
    if (qr == null) {
      return const TicketScanResult(TicketVerification.notJlpay1);
    }
    return verify(qr.payload, qr.signature);
  }

  /// Verifica payload + assinatura separados.
  TicketScanResult verify(String payloadText, String signatureB64) {
    final payload = parseJlpay1Payload(payloadText);
    if (payload == null) {
      return const TicketScanResult(TicketVerification.notJlpay1);
    }
    if (payload.validUntil.isBefore(_now().toUtc())) {
      return TicketScanResult(TicketVerification.expired, payload);
    }
    final pubB64 = _pubkeyLookup(payload.placeId);
    if (pubB64 == null || pubB64.isEmpty) {
      return TicketScanResult(TicketVerification.unknownPlace, payload);
    }
    if (!_verifyEd25519(pubB64, payloadText, signatureB64)) {
      return TicketScanResult(TicketVerification.badSignature, payload);
    }
    if (_usedLookup(payload.ticketId)) {
      return TicketScanResult(TicketVerification.alreadyUsed, payload);
    }
    return TicketScanResult(TicketVerification.valid, payload);
  }

  /// Ed25519 byte-a-byte com o emissor Python (`ops/pay-api/app/crypto.py`):
  /// pubkey base64 std, assinatura base64url sobre `payload` UTF-8.
  static bool _verifyEd25519(
    String pubB64,
    String payloadText,
    String signatureB64,
  ) {
    try {
      final pubBytes = base64.decode(pubB64);
      // base64url do Python pode trazer ou nao padding; o decoder Dart exige
      // comprimento multiplo de 4 — normaliza.
      var sig = signatureB64;
      while (sig.length % 4 != 0) {
        sig += '=';
      }
      final sigBytes = base64Url.decode(sig);
      final verifyKey = VerifyKey(Uint8List.fromList(pubBytes));
      // pinenacl lanca em assinatura invalida/forjada (o catch vira false);
      // retorno true = verificada.
      return verifyKey.verify(
        signature: Signature(Uint8List.fromList(sigBytes)),
        message: Uint8List.fromList(utf8.encode(payloadText)),
      );
    } catch (_) {
      return false;
    }
  }
}
