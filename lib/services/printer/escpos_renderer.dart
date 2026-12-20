/// `EscPosRenderer` — camada documental do PRN-01: compõe o `payload` do
/// `PrintDocument` no subconjunto ESC/POS genérico (sem comando de marca —
/// aceite "zero dependência de modelo/fabricante").
///
/// Layout do papel segue `docs/contracts/receipt.md`: legenda obrigatória
/// "DOCUMENTO OPERACIONAL — SEM VALOR FISCAL" (§1), `queue_ticket` sem bloco
/// de pagamento (§2), `verify_code` sempre impresso como texto (fallback do
/// QR, spec §2) e horário em UTC + BRT (§2, `issued_at`/`issued_at_brt`).
library;

import 'dart:convert';
import 'dart:typed_data';

import 'printer_adapter.dart';

/// Tipo de documento emitível — espelha `document_kind` do `print_job`
/// (`docs/contracts/payment-print-events.md` §3).
enum PrintDocumentKind {
  /// Senha/grupo de fila — sem venda, sem bloco de pagamento.
  queueTicket,

  /// Recibo de consumo com pagamento confirmado.
  receipt,

  /// Extrato/conferência da conta do folio (folio.md §10) — itens,
  /// subcontas, payments aplicados e saldo; não-fiscal.
  folioStatement,
}

/// Dados já resolvidos da transação para compor o papel — o renderer não
/// conhece entidades de domínio, recebe strings prontas.
class ReceiptPrintData {
  /// `receipt` | `queue_ticket`.
  final PrintDocumentKind kind;

  /// Nome público do atrativo emissor.
  final String placeName;

  /// Numeração humana do documento (`receipt.md` §3) — ex.: `FVD-S-000042`.
  final String? receiptNumber;

  /// Designação humana da senha/grupo (ex.: `F-042`, `G-003`) — obrigatória
  /// em `queue_ticket`; proibido nome de turista (matriz §2 `pii`).
  final String? ticketLabel;

  /// Mesa/comanda de restaurante (RES-01) — linha operacional do recibo.
  final String? tableLabel;

  /// Quantidade de pessoas do grupo.
  final int paxQty;

  /// Canal da transação (`walk_in`/`agency`/`online`/`courtesy`).
  final String? channel;

  /// `verify_code` opaco de conferência (`receipt.md` §5) — impresso como
  /// texto sempre (fallback offline) e como QR quando o adapter declara
  /// `supportsQr`.
  final String? verifyCode;

  /// URL pública `…/fila/<queue_token>` (QUEUE-01): quando presente, é o
  /// payload do QR do `queue_ticket` (precede o formato `JMV2-RCP1:`) e sai
  /// como linha de texto no papel — fallback para digitar o endereço.
  final String? queueUrl;

  /// `issued_at` UTC do servidor (RFC 3339 ou `YYYY-MM-DD HH:mm`).
  final String? issuedAtUtc;

  /// Mesmo instante em `America/Sao_Paulo` — o papel exibe as duas linhas.
  final String? issuedAtBrt;

  /// `method_ref` do catálogo do empreendimento — só `receipt` com
  /// pagamento confirmado.
  final String? paymentMethodRef;

  /// Rótulo humano do método (ex.: `PIX`) — preferido sobre o `pm_*` cru
  /// no papel quando presente; o ref opaco permanece no documento.
  final String? paymentMethodLabel;

  /// Valor em centavos — só `receipt` com pagamento confirmado.
  final int? paymentAmountCents;

  /// Índice de reimpressão (`receipt.reprint_count`) — >0 imprime a marca
  /// `REIMPRESSÃO #n` (`receipt.md` §4.2).
  final int reprintCount;

  /// Linhas itemizadas do extrato (`folio_statement`): lançamentos,
  /// subcontas, payments e saldo, já formatadas pelo domínio.
  final List<String> statementLines;

  /// Dados do documento a compor.
  const ReceiptPrintData({
    required this.kind,
    required this.placeName,
    required this.paxQty,
    this.receiptNumber,
    this.ticketLabel,
    this.tableLabel,
    this.channel,
    this.verifyCode,
    this.queueUrl,
    this.issuedAtUtc,
    this.issuedAtBrt,
    this.paymentMethodRef,
    this.paymentMethodLabel,
    this.paymentAmountCents,
    this.reprintCount = 0,
    this.statementLines = const [],
  });
}

/// Compositor ESC/POS genérico → `PrintDocument` (payload + `qrPayload`).
class EscPosRenderer {
  EscPosRenderer._();

  // ── Comandos ESC/POS do subconjunto genérico ──────────────────────────
  static const int _esc = 0x1B;
  static const int _gs = 0x1D;
  static const int _lf = 0x0A;

  static const List<int> _init = [_esc, 0x40]; // ESC @
  static const List<int> _alignLeft = [_esc, 0x61, 0x00]; // ESC a 0
  static const List<int> _alignCenter = [_esc, 0x61, 0x01]; // ESC a 1
  static const List<int> _boldOn = [_esc, 0x45, 0x01]; // ESC E 1
  static const List<int> _boldOff = [_esc, 0x45, 0x00]; // ESC E 0
  static const List<int> _sizeNormal = [_gs, 0x21, 0x00]; // GS ! 0
  static const List<int> _sizeDouble = [_gs, 0x21, 0x11]; // GS ! 0x11 (2×2)
  // Codepage WPC1252 — acentuação pt-BR sem depender de codepage de fábrica.
  static const List<int> _codepage1252 = [_esc, 0x74, 0x10]; // ESC t 16

  /// Caracteres por linha útil por largura de papel (colunas padrão do
  /// perfil ESC/POS: 58 mm ≈ 32, 80 mm ≈ 48).
  static int columnsFor(int paperWidthMm) => paperWidthMm <= 58 ? 32 : 48;

  /// Compõe o documento: `payload` são os bytes prontos para o adapter e
  /// `qrPayload` a string opaca `JMV2-RCP1:<verify_code>` (`receipt.md` §5),
  /// presente sempre que haja `verifyCode` — a decisão de emitir QR é do
  /// adapter (`supportsQr`), o texto do código sai sempre no papel.
  static PrintDocument render(
    ReceiptPrintData doc, {
    required String jobRef,
    int paperWidthMm = 80,
    bool cut = true,
  }) {
    final cols = columnsFor(paperWidthMm);
    final out = BytesBuilder(copy: false)
      ..add(_init)
      ..add(_codepage1252)
      ..add(_alignCenter);

    _line(out, doc.placeName.toUpperCase(), cols, bold: true, big: true);
    _line(out, '', cols);

    final number = doc.receiptNumber;
    if (number != null && number.isNotEmpty) {
      _line(out, number, cols);
    }

    switch (doc.kind) {
      case PrintDocumentKind.queueTicket:
        _line(out, 'SENHA DE FILA', cols, bold: true);
        _line(out, doc.ticketLabel ?? '-', cols, bold: true, big: true);
      case PrintDocumentKind.receipt:
        _line(out, 'RECIBO DE CONSUMO', cols, bold: true);
        if (doc.ticketLabel != null) {
          _line(out, doc.ticketLabel!, cols, bold: true, big: true);
        }
      case PrintDocumentKind.folioStatement:
        _line(out, 'EXTRATO DA CONTA', cols, bold: true);
        if (doc.ticketLabel != null) {
          _line(out, doc.ticketLabel!, cols, bold: true, big: true);
        }
    }

    if (doc.reprintCount > 0) {
      _line(out, 'REIMPRESSÃO #${doc.reprintCount}', cols, bold: true);
    }

    _rule(out, cols);
    if (doc.kind != PrintDocumentKind.folioStatement) {
      _line(out, 'Pessoas: ${doc.paxQty}', cols);
    }
    final channel = doc.channel;
    if (channel != null && channel.isNotEmpty) {
      _line(out, 'Canal: ${_channelLabel(channel)}', cols);
    }
    final table = doc.tableLabel;
    if (table != null && table.isNotEmpty) {
      _line(out, 'Mesa/Comanda: $table', cols);
    }

    final utc = doc.issuedAtUtc;
    if (utc != null && utc.isNotEmpty) _line(out, 'UTC: $utc', cols);
    final brt = doc.issuedAtBrt;
    if (brt != null && brt.isNotEmpty) _line(out, 'BRT: $brt', cols);

    if (doc.kind == PrintDocumentKind.folioStatement) {
      for (final line in doc.statementLines) {
        _lineLeft(out, line, cols, bold: line.startsWith('SALDO:'));
      }
    }

    final amount = doc.paymentAmountCents;
    if (doc.kind == PrintDocumentKind.receipt && amount != null) {
      _rule(out, cols);
      _line(
        out,
        'Pagamento: ${doc.paymentMethodLabel ?? doc.paymentMethodRef ?? '-'}',
        cols,
      );
      _line(out, 'Valor: R\$ ${_formatCents(amount)}', cols, bold: true);
    }

    _rule(out, cols);
    _line(out, 'DOCUMENTO OPERACIONAL', cols, bold: true);
    _line(out, 'SEM VALOR FISCAL', cols, bold: true);
    _line(out, '', cols);

    final verify = doc.verifyCode;
    if (verify != null && verify.isNotEmpty) {
      _line(out, 'Conferência:', cols);
      _line(out, verify, cols, bold: true);
      _line(out, '', cols);
    }

    final queueUrl = doc.queueUrl;
    if (queueUrl != null && queueUrl.isNotEmpty) {
      _line(out, 'Posicao da fila no celular:', cols);
      _line(out, queueUrl, cols);
      _line(out, '', cols);
    }

    out.add(_alignLeft);
    out.add(const [_lf, _lf]);

    return PrintDocument(
      jobRef: jobRef,
      payload: out.toBytes(),
      qrPayload: queueUrl != null && queueUrl.isNotEmpty
          ? queueUrl
          : verify != null && verify.isNotEmpty
          ? 'JMV2-RCP1:$verify'
          : null,
      cut: cut,
    );
  }

  /// Linha alinhada à esquerda (itens do extrato — leitura de tabela,
  /// não de senha). Quebra por palavras como [_line].
  static void _lineLeft(
    BytesBuilder out,
    String text,
    int cols, {
    bool bold = false,
  }) {
    out.add(_alignLeft);
    if (bold) out.add(_boldOn);
    for (final line in _wrap(_sanitize(text), cols)) {
      out.add(latin1.encode(line));
      out.add(const [_lf]);
    }
    if (bold) out.add(_boldOff);
  }

  static void _rule(BytesBuilder out, int cols) {
    _line(out, '-' * cols, cols);
  }

  static void _line(
    BytesBuilder out,
    String text,
    int cols, {
    bool bold = false,
    bool big = false,
  }) {
    out.add(_alignCenter);
    if (big) out.add(_sizeDouble);
    if (bold) out.add(_boldOn);
    for (final line in _wrap(_sanitize(text), big ? cols ~/ 2 : cols)) {
      out.add(latin1.encode(line));
      out.add(const [_lf]);
    }
    if (bold) out.add(_boldOff);
    if (big) out.add(_sizeNormal);
  }

  /// Saneia texto livre antes do `latin1.encode`: pontuação tipográfica
  /// comum vira equivalente imprimível, qualquer outro caractere fora do
  /// Latin-1 vira `?` e controles C0/C1/DEL (incl. ESC/GS) são removidos —
  /// texto de domínio nunca injeta comando ESC/POS nem quebra a emissão.
  static String _sanitize(String text) {
    const mapped = <int, String>{
      0x2014: '-', // —
      0x2013: '-', // –
      0x2212: '-', // −
      0x2018: "'",
      0x2019: "'",
      0x201C: '"',
      0x201D: '"',
      0x20AC: 'EUR', // €
      0x2026: '...', // …
      0x2022: '-', // •
      0x00A0: ' ', // NBSP
      0x2192: '->', // →
    };
    final out = StringBuffer();
    for (final rune in text.runes) {
      final replacement = mapped[rune];
      if (replacement != null) {
        out.write(replacement);
      } else if (rune == 0x09 || rune == 0x0A || rune == 0x0D) {
        out.write(' ');
      } else if (rune < 0x20 || (rune >= 0x7F && rune <= 0x9F)) {
        // Controle removido: ESC/GS/FS etc. não chegam ao papel.
      } else if (rune <= 0xFF) {
        out.writeCharCode(rune);
      } else {
        out.write('?');
      }
    }
    return out.toString();
  }

  /// Quebra simples por palavras na largura útil — sem cortar acento
  /// (latin1 é 1 byte/char útil para o texto operacional pt-BR).
  static List<String> _wrap(String text, int cols) {
    if (text.isEmpty) return const [''];
    final words = text.split(' ');
    final lines = <String>[];
    var current = '';
    for (final word in words) {
      final candidate = current.isEmpty ? word : '$current $word';
      if (candidate.length <= cols) {
        current = candidate;
      } else {
        if (current.isNotEmpty) lines.add(current);
        if (word.length > cols) {
          lines.addAll([
            for (var i = 0; i < word.length; i += cols)
              word.substring(
                i,
                i + cols > word.length ? word.length : i + cols,
              ),
          ]);
          current = '';
        } else {
          current = word;
        }
      }
    }
    if (current.isNotEmpty) lines.add(current);
    return lines;
  }

  static String _formatCents(int cents) {
    final reais = cents ~/ 100;
    final resto = (cents % 100).toString().padLeft(2, '0');
    final milhar = reais.toString().replaceAllMapped(
      RegExp(r'\B(?=(\d{3})+(?!\d))'),
      (_) => '.',
    );
    return '$milhar,$resto';
  }

  static String _channelLabel(String channel) {
    switch (channel) {
      case 'walk_in':
        return 'avulso';
      case 'agency':
        return 'agencia';
      case 'online':
        return 'online';
      case 'courtesy':
        return 'cortesia';
    }
    return channel;
  }
}
