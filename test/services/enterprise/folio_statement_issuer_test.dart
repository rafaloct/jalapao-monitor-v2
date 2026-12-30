import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/enterprise_receipt.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/models/payment.dart';
import 'package:jalapao_monitor/services/enterprise/receipt_issuer.dart';
import 'package:jalapao_monitor/services/folio/folio_statement.dart';
import 'package:jalapao_monitor/services/printer/escpos_renderer.dart';

// Dados 100% sintéticos (spec folio.md §10, FOL-01 Incremento 4).
void main() {
  late Directory tempDir;
  late Box<EnterpriseReceipt> receipts;
  late Box config;
  late ReceiptIssuer issuer;

  FolioStatement statement() {
    final folio = GuestFolio(
      folioRef: 'fol_synth01',
      placeId: 'plc_synth_pou01',
      kind: FolioKind.stay,
      reservationRef: 'res_synth07',
      roomLabel: 'Q-03',
      accountTokenVerifier: 'verifier_synth_hash',
      sessionId: 'ses_synth02',
      state: FolioState.settled,
      openedAt: DateTime.utc(2026, 12, 7, 20),
      settledAt: DateTime.utc(2026, 12, 8, 23),
    );
    return buildFolioStatement(
      folio: folio,
      charges: [
        FolioCharge(
          chargeRef: 'chg_synth11',
          folioRef: 'fol_synth01',
          placeId: 'plc_synth_pou01',
          sessionId: 'ses_synth02',
          kind: ChargeKind.dinner,
          label: 'Jantar',
          qty: 2,
          unitAmountCents: 4500,
          serviceDate: '2026-12-08',
          source: ChargeSource.kitchen,
          postedAt: DateTime.utc(2026, 12, 8, 23),
        ),
      ],
      payments: [
        Payment(
          paymentRef: 'pay_synth01',
          placeId: 'plc_synth_pou01',
          sessionId: 'ses_synth02',
          linkedRef: 'fol_synth01',
          methodRef: 'pm_pix',
          amountCents: 9000,
          channel: PaymentChannel.walkIn,
          state: PaymentState.settled,
          authorizedAt: DateTime.utc(2026, 12, 8, 23),
          settledAt: DateTime.utc(2026, 12, 8, 23),
        ),
      ],
      issuedAt: DateTime.utc(2026, 12, 8, 23),
    );
  }

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('jalapao_stmt_');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(4)) {
      Hive.registerAdapter(EnterpriseReceiptAdapter());
    }
    receipts = await Hive.openBox<EnterpriseReceipt>('rcp_stmt');
    config = await Hive.openBox('cfg_stmt');
    issuer = ReceiptIssuer(receiptsBox: receipts, configBox: config);
  });

  tearDown(() async {
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test('emite folio_statement na série F com linked_ref fol_*', () async {
    final doc = await issuer.issueFolioStatement(
      placeId: 'plc_synth_pou01',
      placeName: 'Pousada Sintetica',
      statement: statement(),
      idempotencyKey: 'idem_stmt_1',
    );
    expect(doc.documentKind, 'folio_statement');
    expect(doc.linkedRef, 'fol_synth01');
    expect(doc.receiptNumber, contains('-F-000001'));
    expect(doc.ticketLabel, 'Q-03');
    expect(doc.hasPayment, isFalse);
    // Snapshot persistido = evidência do extrato.
    final snapshot = issuer.folioStatementSnapshot(doc.receiptRef);
    expect(snapshot?.balanceCents, 0);
    expect(snapshot?.charges.single.label, 'Jantar');

    // Retry da mesma emissão não consome número novo.
    final retry = await issuer.issueFolioStatement(
      placeId: 'plc_synth_pou01',
      placeName: 'Pousada Sintetica',
      statement: statement(),
      idempotencyKey: 'idem_stmt_1',
    );
    expect(retry.id, doc.id);
    expect(receipts.values, hasLength(1));

    // Pré-fechamento × checkout: documento novo, número seguinte.
    final second = await issuer.issueFolioStatement(
      placeId: 'plc_synth_pou01',
      placeName: 'Pousada Sintetica',
      statement: statement(),
    );
    expect(second.receiptNumber, contains('-F-000002'));
  });

  test('reimpressão auditada incrementa reprint_count', () async {
    final doc = await issuer.issueFolioStatement(
      placeId: 'plc_synth_pou01',
      placeName: 'Pousada Sintetica',
      statement: statement(),
    );
    final reprint = await issuer.reprintFolioStatement(
      doc.id,
      placeName: 'Pousada Sintetica',
    );
    expect(reprint.reprintCount, 1);
    expect(reprint.receiptNumber, doc.receiptNumber);
  });

  test('renderer imprime extrato itemizado com legenda não-fiscal', () {
    final doc = EscPosRenderer.render(
      ReceiptPrintData(
        kind: PrintDocumentKind.folioStatement,
        placeName: 'Pousada Sintetica',
        receiptNumber: 'PS-F-000001',
        ticketLabel: 'Q-03',
        paxQty: 1,
        verifyCode: 'synthverify01',
        statementLines: statement().printLines(),
      ),
      jobRef: 'prj_synth01',
    );
    final text = latin1.decode(doc.payload);
    expect(text, contains('EXTRATO DA CONTA'));
    expect(text, contains('Jantar'));
    expect(text, contains('SALDO:'));
    expect(text, contains('DOCUMENTO OPERACIONAL'));
    expect(text, contains('SEM VALOR FISCAL'));
  });
}
