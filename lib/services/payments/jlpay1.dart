/// TLP1 — ticket comercial `JLPAY1:<place>:<tid>:<exp_epoch>:<prod>` (PAY-4).
///
/// Espelho byte-a-byte de `ops/pay-api/app/tickets.py` — o parser Dart e o
/// emissor Python devem produzir/consumir o mesmo formato. Anti-conflito
/// normativo (PAGAMENTOS-ARQ-001 §1.2/§7, curadoria CURADORIA-2026-12-08):
/// namespace proprio, nunca chamado de voucher/TTS, nunca bloqueia acesso —
/// a verificacao so registra.
library;

/// Selo obrigatorio em qualquer representacao visual do ticket (tela,
/// impressao ESC/POS, QR compartilhado).
const String kCommercialDisclaimer =
    'COMPROVANTE COMERCIAL — não é voucher oficial nem comprovante TTS';

/// Payload TLP1 decodificado.
class Jlpay1Payload {
  /// `place_id` emissor (dono da chave Ed25519).
  final String placeId;

  /// Identificador opaco do ticket (16 hex chars).
  final String ticketId;

  /// Expiracao UTC derivada do epoch do payload.
  final DateTime validUntil;

  /// Produto comercial (ex.: `entrada_adulto`, `diaria_pousada`, `cardapio`).
  final String product;

  const Jlpay1Payload({
    required this.placeId,
    required this.ticketId,
    required this.validUntil,
    required this.product,
  });

  /// Formato canonico `JLPAY1:<place>:<tid>:<exp_epoch>:<prod>`.
  String get canonical =>
      'JLPAY1:$placeId:$ticketId:${validUntil.millisecondsSinceEpoch ~/ 1000}:$product';
}

/// Conteudo de um QR de ticket: payload canonico + assinatura Ed25519
/// (base64url) separados por `|` — ultimo `|` e o delimitador (rsplit).
class Jlpay1Qr {
  final String payload;
  final String signature;

  const Jlpay1Qr(this.payload, this.signature);
}

/// Parseia o payload canonico. Retorna `null` quando nao e TLP1 —
/// namespaces estrangeiros (`VOUCHER:`, `TTS:`, qualquer outro formato)
/// sao rejeitados aqui, sem excecao.
Jlpay1Payload? parseJlpay1Payload(String payload) {
  final parts = payload.split(':');
  if (parts.length != 5 || parts[0] != 'JLPAY1') return null;
  final expTs = int.tryParse(parts[3]);
  if (expTs == null) return null;
  if (parts[1].isEmpty || parts[2].isEmpty || parts[4].isEmpty) return null;
  return Jlpay1Payload(
    placeId: parts[1],
    ticketId: parts[2],
    validUntil: DateTime.fromMillisecondsSinceEpoch(expTs * 1000, isUtc: true),
    product: parts[4],
  );
}

/// Parseia o conteudo integral do QR (`<payload>|<sig>`). `null` quando o
/// texto nao tem o formato TLP1.
Jlpay1Qr? parseJlpay1Qr(String qrText) {
  final idx = qrText.lastIndexOf('|');
  if (idx <= 0 || idx == qrText.length - 1) return null;
  final payload = qrText.substring(0, idx);
  final sig = qrText.substring(idx + 1);
  if (payload.isEmpty || sig.isEmpty) return null;
  return Jlpay1Qr(payload, sig);
}

/// Monta `<payload>|<sig>` — util ao reemitir/compartilhar um ticket.
String formatJlpay1Qr(String payload, String signature) =>
    '$payload|$signature';
