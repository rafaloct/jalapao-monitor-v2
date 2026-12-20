import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/printer/escpos_renderer.dart';

void main() {
  String payloadText(Iterable<int> bytes) => latin1.decode(bytes.toList());

  group('EscPosRenderer — layout do papel (receipt.md)', () {
    test('queue_ticket: senha grande + legenda fiscal + código texto', () {
      final doc = EscPosRenderer.render(
        const ReceiptPrintData(
          kind: PrintDocumentKind.queueTicket,
          placeName: 'Fervedouro da Ceiça',
          ticketLabel: 'F-042',
          paxQty: 4,
          channel: 'walk_in',
          verifyCode: 'ABC123XYZ',
          issuedAtUtc: '2026-11-18 15:00',
          issuedAtBrt: '2026-11-18 12:00',
        ),
        jobRef: 'prj_t1',
      );

      final text = payloadText(doc.payload);
      expect(text, contains('FERVEDOURO DA CEIÇA'.substring(0, 10)));
      expect(text, contains('SENHA DE FILA'));
      expect(text, contains('F-042'));
      expect(text, contains('Pessoas: 4'));
      expect(text, contains('UTC: 2026-11-18 15:00'));
      expect(text, contains('BRT: 2026-11-18 12:00'));
      // Legenda obrigatória — §1 do contrato.
      expect(text, contains('DOCUMENTO OPERACIONAL'));
      expect(text, contains('SEM VALOR FISCAL'));
      // verify_code sai como texto (fallback offline do QR).
      expect(text, contains('ABC123XYZ'));
      // queue_ticket nunca carrega bloco de pagamento (§2).
      expect(text, isNot(contains('Pagamento')));
      expect(text, isNot(contains('R\$')));
      // qrPayload opaco para o adapter decidir emitir QR (spec §2/§5).
      expect(doc.qrPayload, 'JMV2-RCP1:ABC123XYZ');
      expect(doc.cut, isTrue);
    });

    test('receipt: inclui pagamento e REIMPRESSÃO quando reprintCount>0', () {
      final doc = EscPosRenderer.render(
        const ReceiptPrintData(
          kind: PrintDocumentKind.receipt,
          placeName: 'Cachoeira da Formiga',
          receiptNumber: 'FVD-S-000042',
          paxQty: 2,
          paymentMethodRef: 'pix',
          paymentAmountCents: 15050,
          reprintCount: 2,
          verifyCode: 'ZXC987',
        ),
        jobRef: 'prj_t2',
      );

      final text = payloadText(doc.payload);
      expect(text, contains('RECIBO DE CONSUMO'));
      expect(text, contains('FVD-S-000042'));
      expect(text, contains('REIMPRESSÃO #2'.substring(0, 10)));
      expect(text, contains('Pagamento: pix'));
      expect(text, contains('R\$ 150,50'));
      expect(doc.qrPayload, 'JMV2-RCP1:ZXC987');
    });

    test('sem verifyCode: qrPayload nulo e sem linha de conferência', () {
      final doc = EscPosRenderer.render(
        const ReceiptPrintData(
          kind: PrintDocumentKind.queueTicket,
          placeName: 'Loja',
          ticketLabel: 'G-001',
          paxQty: 1,
        ),
        jobRef: 'prj_t3',
      );
      expect(doc.qrPayload, isNull);
      expect(payloadText(doc.payload), isNot(contains('Conferência')));
    });

    test('largura 58mm quebra linha em ~32 colunas', () {
      final doc = EscPosRenderer.render(
        const ReceiptPrintData(
          kind: PrintDocumentKind.queueTicket,
          placeName:
              'Nome muito longo de atrativo que precisa quebrar em duas linhas',
          ticketLabel: 'F-001',
          paxQty: 1,
        ),
        jobRef: 'prj_t4',
        paperWidthMm: 58,
      );
      expect(EscPosRenderer.columnsFor(58), 32);
      expect(EscPosRenderer.columnsFor(80), 48);
      // Confirma que o papel estreito produziu mais linhas (mais LFs).
      final lf58 = doc.payload.where((b) => b == 0x0A).length;
      final doc80 = EscPosRenderer.render(
        const ReceiptPrintData(
          kind: PrintDocumentKind.queueTicket,
          placeName:
              'Nome muito longo de atrativo que precisa quebrar em duas linhas',
          ticketLabel: 'F-001',
          paxQty: 1,
        ),
        jobRef: 'prj_t4',
      );
      final lf80 = doc80.payload.where((b) => b == 0x0A).length;
      expect(lf58, greaterThanOrEqualTo(lf80));
    });
  });

  test('saneia pontuação tipográfica, € e controles ESC/GS injetados', () {
    final doc = EscPosRenderer.render(
      const ReceiptPrintData(
        kind: PrintDocumentKind.receipt,
        placeName: 'Café — “Formiga” – 5€',
        ticketLabel: 'F-1\u001B@\u001DV\u0000X',
        paxQty: 1,
        paymentMethodLabel: 'Pix… \u4E2D',
        paymentAmountCents: 100,
        statementLines: [],
      ),
      jobRef: 'prj_sanitize',
    );
    final text = payloadText(doc.payload);
    expect(text, contains('-'));
    expect(text, contains('"FORMIGA"'));
    expect(text, contains('5EUR'));
    expect(text, contains('Pix... ?'));
    // Controles injetados removidos: sem ESC @ além do init nem GS V.
    expect(text, contains('F-1@VX')); // ESC/GS/NUL removidos do rótulo
    final gsV = [
      for (var i = 0; i + 1 < doc.payload.length; i++)
        if (doc.payload[i] == 0x1D && doc.payload[i + 1] == 0x56) i,
    ];
    expect(gsV, isEmpty, reason: 'GS V injetado não pode virar corte');
  });
}
