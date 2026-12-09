import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/payments/jlpay1.dart';
import 'package:jalapao_monitor/services/payments/ticket_verifier.dart';

/// Vetores cross-language gerados pelo emissor real `ops/pay-api`
/// (PyNaCl Ed25519) — a verificacao Dart (pinenacl) DEVE aceitar a
/// assinatura produzida em Python, byte a byte.
const _pub = 'S8FSNFzY/D05Q8awe80F/wjucVcLa9fvIdmhw9Qi2kY=';
const _payload = 'JLPAY1:ferv_teste:a5a79d83c4e6bfdf:1796808803:entrada_adulto';
const _sig =
    'LigRcZER--zjeC83v_9Cea4p3MoykckH9I398O284Cy91j0nYxOxHnRUEElMLNuxZZxpcDr7Fee_KFdA4-7sCg==';
const _qr = '$_payload|$_sig';

void main() {
  group('parseJlpay1Payload', () {
    test('payload canonico decodifica os 5 campos', () {
      final p = parseJlpay1Payload(_payload)!;
      expect(p.placeId, 'ferv_teste');
      expect(p.ticketId, 'a5a79d83c4e6bfdf');
      expect(p.product, 'entrada_adulto');
      expect(p.validUntil.millisecondsSinceEpoch ~/ 1000, 1796808803);
      expect(p.validUntil.isUtc, isTrue);
    });

    test('roundtrip canonical reproduz o payload original', () {
      final p = parseJlpay1Payload(_payload)!;
      expect(p.canonical, _payload);
    });

    test('namespaces estrangeiros sao rejeitados silenciosamente', () {
      expect(parseJlpay1Payload('VOUCHER:mateiros:123'), isNull);
      expect(parseJlpay1Payload('TTS:oficial:456'), isNull);
      expect(parseJlpay1Payload('JLPAY1:apenas:dois'), isNull);
      expect(parseJlpay1Payload('JLPAY1:a:b:nao_int:prod'), isNull);
      expect(parseJlpay1Payload(''), isNull);
    });
  });

  group('parseJlpay1Qr', () {
    test('separa payload e assinatura no ultimo pipe', () {
      final qr = parseJlpay1Qr(_qr)!;
      expect(qr.payload, _payload);
      expect(qr.signature, _sig);
    });

    test('sem pipe ou vazio retorna null', () {
      expect(parseJlpay1Qr(_payload), isNull);
      expect(parseJlpay1Qr('|assinatura'), isNull);
      expect(parseJlpay1Qr('$_payload|'), isNull);
    });
  });

  group('TicketVerifier (paridade Python Ed25519)', () {
    TicketVerifier verifier({String? pub = _pub, bool used = false}) {
      return TicketVerifier(
        pubkeyLookup: (_) => pub,
        usedLookup: (_) => used,
        now: () => DateTime.utc(2026, 12, 8),
      );
    }

    test('assinatura valida emitida pelo pay-api Python verifica offline', () {
      final r = verifier().verifyQr(_qr);
      expect(r.verification, TicketVerification.valid);
      expect(r.isValid, isTrue);
      expect(r.payload!.placeId, 'ferv_teste');
    });

    test('assinatura adulterada (1 char) falha como bad_signature', () {
      final bad = '$_payload|A${_sig.substring(1)}';
      final r = verifier().verifyQr(bad);
      expect(r.verification, TicketVerification.badSignature);
    });

    test('payload adulterado com assinatura original falha', () {
      final adulterado =
          'JLPAY1:ferv_teste:a5a79d83c4e6bfdf:1796808803:entrada_gratis|$_sig';
      final r = verifier().verifyQr(adulterado);
      expect(r.verification, TicketVerification.badSignature);
    });

    test('expirado e detectado antes da assinatura', () {
      const expirado =
          'JLPAY1:ferv_teste:a5a79d83c4e6bfdf:1000000000:entrada_adulto';
      final r = verifier().verifyQr('$expirado|$_sig');
      expect(r.verification, TicketVerification.expired);
    });

    test('place sem chave cacheada e unknown_place', () {
      final r = verifier(pub: null).verifyQr(_qr);
      expect(r.verification, TicketVerification.unknownPlace);
    });

    test('uso local anterior retorna already_used', () {
      final r = verifier(used: true).verifyQr(_qr);
      expect(r.verification, TicketVerification.alreadyUsed);
    });

    test('namespaces oficiais (VOUCHER/TTS) sao not_jlpay1 sem erro', () {
      expect(
        verifier().verifyQr('VOUCHER:mateiros:123').verification,
        TicketVerification.notJlpay1,
      );
      expect(
        verifier().verifyQr('TTS:oficial:xyz|sig').verification,
        TicketVerification.notJlpay1,
      );
      // formato sem pipe nunca vaza para verificacao de assinatura
      expect(
        verifier().verifyQr('qualquer-texto').verification,
        TicketVerification.notJlpay1,
      );
    });
  });
}
