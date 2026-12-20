import 'dart:convert';

import 'package:hive/hive.dart';

import '../../db/outbox_store.dart';
import '../../models/enterprise_receipt.dart';
import '../../models/place.dart';
import '../../models/reservation.dart';
import '../../utils/brt.dart';
import '../../utils/secure_id.dart';
import '../../utils/tablet_slot.dart';
import '../folio/folio_statement.dart';
import '../printer/escpos_renderer.dart';
import '../printer/print_queue_service.dart';

/// `ReceiptIssuer` — emissão local do recibo operacional **não-fiscal**
/// do empreendimento (RES-01, contrato `docs/contracts/receipt.md` GH-85).
///
/// Enquanto a API v1 não existe (gap #116), o tablet faz o papel do
/// servidor para os campos `sim (servidor)`: `receipt_number` sai de uma
/// **série local** por `place_id`+`document_kind` (config Hive — nunca
/// reutilizada; o "buraco" de void é evidência), `verify_code` é opaco de
/// alta entropia e `issued_at` é o relógio de cliente (modo legado —
/// `daily-close.md` §11). O servidor reconcilia por `id`/`linked_ref`
/// quando a API assumir.
///
/// A emissão é independente da impressão física (spec §4.1): o documento
/// existe a partir do `issue` mesmo sem impressora pareada — o job físico
/// fica `pending` na `print_queue` e o operador reimprime depois.
class ReceiptIssuer {
  final Box<EnterpriseReceipt> _receiptsBox;
  final Box _configBox;
  final OutboxStore? _outbox;
  final PrintQueueService? _printQueue;

  ReceiptIssuer({
    required Box<EnterpriseReceipt> receiptsBox,
    required Box configBox,
    OutboxStore? outbox,
    PrintQueueService? printQueue,
  }) : _receiptsBox = receiptsBox,
       _configBox = configBox,
       _outbox = outbox,
       _printQueue = printQueue;

  /// Recibo **ativo** (`issued`) vinculado à transação — chave natural
  /// `linked_ref` do contrato (§4.1): no máximo um por transação de origem.
  ///
  /// [documentKind] restringe a busca a uma série: a idempotência do recibo
  /// não pode devolver uma senha de fila (e vice-versa) para o mesmo
  /// `linked_ref` — o pagamento do check-out se perderia.
  EnterpriseReceipt? receiptForLinkedRef(
    String linkedRef, {
    String? documentKind,
  }) {
    for (final r in _receiptsBox.values) {
      if (r.linkedRef == linkedRef &&
          r.state == 'issued' &&
          (documentKind == null || r.documentKind == documentKind)) {
        return r;
      }
    }
    return null;
  }

  /// Documentos emitidos no dia civil BRT [date] (data civil).
  List<EnterpriseReceipt> byPlaceAndDate(String placeId, DateTime date) {
    return _receiptsBox.values
        .where((r) => r.placeId == placeId && inBrtDay(r.issuedAt, date))
        .toList()
      ..sort((a, b) => a.issuedAt.compareTo(b.issuedAt));
  }

  EnterpriseReceipt? byId(String receiptId) => _receiptsBox.get(receiptId);

  /// Emite o `receipt` de uma transação confirmada (check-out da reserva).
  ///
  /// Idempotente por `linked_ref`: segunda emissão para a mesma transação
  /// devolve o documento vigente (equivalente local do
  /// `RECEIPT_ALREADY_ISSUED` — reconciliação pós-restart F4).
  ///
  /// [payment]: quando `methodRef`+`amountCents` presentes, grava o
  /// pagamento local `pay_*` já `settled` (cobrança registrada no balcão —
  /// sem gateway, `payment-print-events.md` D5). `courtesy` → sem payment.
  Future<EnterpriseReceipt> issue({
    required Place place,
    required Reservation reservation,
    String? paymentMethodRef,
    String? paymentMethodLabel,
    int? paymentAmountCents,
    String? sessionId,
    String? deviceId,
  }) async {
    final existing = receiptForLinkedRef(
      reservation.id,
      documentKind: 'receipt',
    );
    if (existing != null) {
      await _enqueuePrintIfMissing(
        existing,
        place.name,
        methodLabel: paymentMethodLabel,
      );
      return existing;
    }

    final now = DateTime.now();
    final courtesy = reservation.channel == 'courtesy';
    final hasPayment =
        !courtesy && paymentMethodRef != null && paymentAmountCents != null;
    final receipt = EnterpriseReceipt(
      id: SecureIds.short(),
      receiptRef: 'rcp_${SecureIds.short()}',
      placeId: place.id,
      linkedRef: reservation.id,
      documentKind: 'receipt',
      receiptNumber: _nextNumber(place),
      ticketLabel: reservation.tableLabel ?? _safeTicketLabel(reservation),
      tableLabel: reservation.tableLabel,
      paxQty: reservation.paxQty,
      channel: reservation.channel ?? 'walk_in',
      paymentRef: hasPayment ? 'pay_${SecureIds.short()}' : null,
      paymentMethodRef: paymentMethodRef,
      paymentAmountCents: paymentAmountCents,
      paymentState: hasPayment ? 'settled' : null,
      verifyCode: SecureIds.short(length: 16),
      issuedAt: now,
      issuedAtBrt: brtStamp(now),
      sessionId: sessionId,
      deviceId: deviceId,
    );
    await _receiptsBox.put(receipt.id, receipt);
    await _recordUpsert(receipt);
    await _enqueuePrint(receipt, place.name, methodLabel: paymentMethodLabel);
    return receipt;
  }

  /// Emite o `queue_ticket` da entrada de fila (QUEUE-01): documento
  /// operacional durável, sem pagamento, com `queueUrl` público no QR.
  ///
  /// Idempotente por `linked_ref` — retry/restart do check-in não emite
  /// segunda senha nem segunda via para o mesmo grupo.
  Future<EnterpriseReceipt> issueQueueTicket({
    required String placeId,
    required String placeName,
    required String linkedRef,
    required String ticketLabel,
    required int paxQty,
    String? queueUrl,
    String? sessionId,
    String? deviceId,
  }) async {
    final existing = receiptForLinkedRef(
      linkedRef,
      documentKind: 'queue_ticket',
    );
    if (existing != null) {
      await _enqueuePrintIfMissing(existing, placeName, queueUrl: queueUrl);
      return existing;
    }

    final now = DateTime.now();
    final receipt = EnterpriseReceipt(
      id: SecureIds.short(),
      receiptRef: 'rcp_${SecureIds.short()}',
      placeId: placeId,
      linkedRef: linkedRef,
      documentKind: 'queue_ticket',
      receiptNumber: _nextNumberFor(
        placeId: placeId,
        placeName: placeName,
        documentKind: 'queue_ticket',
        suffix: 'S',
      ),
      ticketLabel: ticketLabel,
      paxQty: paxQty,
      channel: 'walk_in',
      verifyCode: SecureIds.short(length: 16),
      issuedAt: now,
      issuedAtBrt: brtStamp(now),
      sessionId: sessionId,
      deviceId: deviceId,
    );
    await _receiptsBox.put(receipt.id, receipt);
    await _recordUpsert(receipt);
    await _enqueuePrint(receipt, placeName, queueUrl: queueUrl);
    return receipt;
  }

  /// Recibo de consumo de balcao/comanda (PAY-5 interoperabilidade):
  /// a venda registrada em `menu_orders` pela comanda emite documento
  /// `receipt` na mesma serie `R` do empreendimento — o fechamento diario,
  /// que deriva da caixa de recibos, reconcilia a venda automaticamente,
  /// sem consultar pay-api nem PocketBase (offline-first).
  ///
  /// Idempotente por `linkedRef` (orderRef da menu_order) — retry da
  /// cobranca ou restart do app nunca duplica documento nem numero.
  Future<EnterpriseReceipt> issueMenuOrder({
    required String placeId,
    required String placeName,
    required String linkedRef,
    required int totalCents,
    required String paymentMethodRef,
    String? paymentMethodLabel,
    required int itemQty,
    String? tableLabel,
    String? sessionId,
    String? deviceId,
  }) async {
    final existing = receiptForLinkedRef(linkedRef, documentKind: 'receipt');
    if (existing != null) {
      await _enqueuePrintIfMissing(
        existing,
        placeName,
        methodLabel: paymentMethodLabel,
      );
      return existing;
    }

    final now = DateTime.now();
    final receipt = EnterpriseReceipt(
      id: SecureIds.short(),
      receiptRef: 'rcp_${SecureIds.short()}',
      placeId: placeId,
      linkedRef: linkedRef,
      documentKind: 'receipt',
      receiptNumber: _nextNumberFor(
        placeId: placeId,
        placeName: placeName,
        documentKind: 'receipt',
        suffix: 'R',
      ),
      ticketLabel: tableLabel ?? 'COMANDA',
      tableLabel: tableLabel,
      paxQty: itemQty,
      channel: 'walk_in',
      paymentRef: 'pay_${SecureIds.short()}',
      paymentMethodRef: paymentMethodRef,
      paymentAmountCents: totalCents,
      paymentState: 'settled',
      verifyCode: SecureIds.short(length: 16),
      issuedAt: now,
      issuedAtBrt: brtStamp(now),
      sessionId: sessionId,
      deviceId: deviceId,
    );
    await _receiptsBox.put(receipt.id, receipt);
    await _recordUpsert(receipt);
    await _enqueuePrint(receipt, placeName, methodLabel: paymentMethodLabel);
    return receipt;
  }

  /// Emite o extrato da conta (`document_kind=folio_statement`,
  /// folio.md §10): série própria `F` por place, `linked_ref=fol_*`,
  /// snapshot do conteúdo persistido para a reimpressão reproduzir a
  /// evidência original mesmo se o folio mudar depois.
  ///
  /// Diferente do recibo, o extrato **não** é único por `linked_ref`:
  /// pré-fechamento na véspera e checkout emitem documentos distintos,
  /// cada um numerado. Retry da mesma emissão usa [idempotencyKey].
  /// Falha física não bloqueia: o job fica na fila e o documento existe.
  Future<EnterpriseReceipt> issueFolioStatement({
    required String placeId,
    required String placeName,
    required FolioStatement statement,
    String? idempotencyKey,
    String? sessionId,
    String? deviceId,
  }) async {
    if (idempotencyKey != null) {
      final existingId = _configBox.get('folio_statement_idem:$idempotencyKey');
      if (existingId is String) {
        final existing = _receiptsBox.get(existingId);
        if (existing != null) {
          await _enqueuePrintIfMissing(
            existing,
            placeName,
            statement: folioStatementSnapshot(existing.receiptRef) ?? statement,
          );
          return existing;
        }
      }
    }
    final now = DateTime.now();
    final receipt = EnterpriseReceipt(
      id: SecureIds.short(),
      receiptRef: 'rcp_${SecureIds.short()}',
      placeId: placeId,
      linkedRef: statement.folioRef,
      documentKind: FolioStatement.documentKind,
      receiptNumber: _nextNumberFor(
        placeId: placeId,
        placeName: placeName,
        documentKind: FolioStatement.documentKind,
        suffix: 'F',
      ),
      ticketLabel: statement.ticketLabel,
      tableLabel: statement.roomLabel,
      // pax_qty é a contagem do documento: itens do extrato (≥1).
      paxQty: statement.charges.isEmpty ? 1 : statement.charges.length,
      channel: statement.folioKind == 'agency' ? 'agency' : 'walk_in',
      verifyCode: SecureIds.short(length: 16),
      issuedAt: now,
      issuedAtBrt: brtStamp(now),
      sessionId: sessionId,
      deviceId: deviceId,
    );
    await _receiptsBox.put(receipt.id, receipt);
    await _configBox.put(
      'folio_statement:${receipt.receiptRef}',
      jsonEncode(statement.toJson()),
    );
    if (idempotencyKey != null) {
      await _configBox.put('folio_statement_idem:$idempotencyKey', receipt.id);
    }
    await _recordUpsert(receipt);
    await _enqueuePrint(receipt, placeName, statement: statement);
    return receipt;
  }

  /// Snapshot do extrato emitido (evidência de disputa, §10); `null`
  /// se o documento não é extrato ou o snapshot não está neste tablet.
  FolioStatement? folioStatementSnapshot(String receiptRef) {
    final raw = _configBox.get('folio_statement:$receiptRef');
    if (raw is! String || raw.isEmpty) return null;
    try {
      return FolioStatement.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  /// Reimpressão auditada do extrato: mesmo número, `reprint_count`
  /// incrementado e conteúdo do snapshot original.
  Future<EnterpriseReceipt> reprintFolioStatement(
    String receiptId, {
    required String placeName,
  }) async {
    final r = _receiptsBox.get(receiptId);
    if (r == null) throw StateError('RECEIPT_NOT_FOUND');
    if (r.documentKind != FolioStatement.documentKind) {
      throw StateError('RECEIPT_NOT_FOLIO_STATEMENT');
    }
    if (r.state != 'issued') throw StateError('RECEIPT_VOIDED');
    final updated = r.copyWith(reprintCount: r.reprintCount + 1);
    await _receiptsBox.put(updated.id, updated);
    await _recordUpsert(updated);
    await _enqueuePrint(
      updated,
      placeName,
      statement: folioStatementSnapshot(r.receiptRef),
    );
    return updated;
  }

  /// Reimpressão auditada (`receipt.reprint`, spec §4.2): mesmo
  /// `receipt_number`/`verify_code`, marca `REIMPRESSÃO #n` no papel e
  /// incremento de `reprint_count` no documento.
  Future<EnterpriseReceipt> reprint(
    String receiptId, {
    required Place place,
    String? paymentMethodLabel,
  }) async {
    final r = _receiptsBox.get(receiptId);
    if (r == null) {
      throw StateError('RECEIPT_NOT_FOUND');
    }
    if (r.state != 'issued') {
      throw StateError('RECEIPT_VOIDED');
    }
    final updated = r.copyWith(reprintCount: r.reprintCount + 1);
    await _receiptsBox.put(updated.id, updated);
    await _recordUpsert(updated);
    await _enqueuePrint(updated, place.name, methodLabel: paymentMethodLabel);
    return updated;
  }

  /// Reimpressão auditada de senha de fila — mesmo número/QR público,
  /// com incremento de `reprint_count` no documento e no job físico.
  Future<EnterpriseReceipt> reprintQueueTicket(
    String receiptId, {
    required String placeName,
    String? queueUrl,
  }) async {
    final r = _receiptsBox.get(receiptId);
    if (r == null) {
      throw StateError('RECEIPT_NOT_FOUND');
    }
    if (r.documentKind != 'queue_ticket') {
      throw StateError('RECEIPT_NOT_QUEUE_TICKET');
    }
    if (r.state != 'issued') {
      throw StateError('RECEIPT_VOIDED');
    }
    final updated = r.copyWith(reprintCount: r.reprintCount + 1);
    await _receiptsBox.put(updated.id, updated);
    await _recordUpsert(updated);
    await _enqueuePrint(updated, placeName, queueUrl: queueUrl);
    return updated;
  }

  /// Anulação compensatória (`receipt.void`, spec §4.3): `issued → voided`
  /// terminal, número preservado na série. Com pagamento `settled` exige
  /// [refund] — a ordem local dinheiro→papel evita recibo válido sem
  /// lastro (`PAYMENT_STILL_SETTLED`).
  Future<EnterpriseReceipt> voidReceipt(
    String receiptId, {
    required String reason,
    bool refund = false,
  }) async {
    final r = _receiptsBox.get(receiptId);
    if (r == null) {
      throw StateError('RECEIPT_NOT_FOUND');
    }
    if (r.state == 'voided') {
      throw StateError('RECEIPT_ALREADY_VOIDED');
    }
    if (r.paymentState == 'settled' && !refund) {
      throw StateError('PAYMENT_STILL_SETTLED');
    }
    final updated = r.copyWith(
      state: 'voided',
      paymentState: r.paymentState == 'settled' ? 'refunded' : r.paymentState,
      voidedAt: DateTime.now(),
      voidReason: reason.trim(),
    );
    await _receiptsBox.put(updated.id, updated);
    await _recordUpsert(updated);
    return updated;
  }

  /// `ticket_label` do papel — somente designação de grupo (`G-###`
  /// efêmero) ou mesa/comanda; **nunca** nome de turista (matriz §2 `pii`).
  static String _safeTicketLabel(Reservation r) {
    final name = r.guestName;
    if (RegExp(r'^[A-Za-z]-\d+$').hasMatch(name)) return name;
    return r.id;
  }

  /// Próximo `receipt_number` da série local `{label}-R-{seq:06d}` —
  /// contador por `place_id`+`receipt` na config box (monotônico no tablet,
  /// nunca reutilizado — spec §3).
  String _nextNumber(Place place) => _nextNumberFor(
    placeId: place.id,
    placeName: place.name,
    documentKind: 'receipt',
    suffix: 'R',
  );

  /// Série local independente por `document_kind`: `R` = recibo de consumo,
  /// `S` = senha de fila, `F` = extrato do folio. Buracos de void/restart
  /// permanecem evidência — nunca se reutiliza número.
  String _nextNumberFor({
    required String placeId,
    required String placeName,
    required String documentKind,
    required String suffix,
  }) {
    final labelKey = 'receipt_series_label_${placeId}_$documentKind';
    var label = _configBox.get(labelKey) as String?;
    if (label == null) {
      label = _seriesLabel(placeName);
      _configBox.put(labelKey, label);
    }
    final seqKey = 'receipt_series_seq_${placeId}_$documentKind';
    final seq = (_configBox.get(seqKey) as int? ?? 0) + 1;
    _configBox.put(seqKey, seq);
    // MULTI-01: tablet 2+ do mesmo local tem série própria (`ABV-R2-…`);
    // o fechamento procura buracos por série.
    final tag = receiptSeriesTag(_configBox.get('tabletId') as String?);
    return '$label-$suffix$tag-${seq.toString().padLeft(6, '0')}';
  }

  /// Rótulo da série a partir do nome público: iniciais de nome composto
  /// (`Fervedouro do Ceiça` → `FDC`) ou prefixo alfanumérico (`Fervedouro` →
  /// `FERV`). Os rótulos são configuração do atrativo — não contrato (§3).
  static String _seriesLabel(String placeName) {
    final words = placeName
        .toUpperCase()
        .replaceAll(RegExp('[^A-Z0-9 ]'), '')
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .toList();
    if (words.isEmpty) return 'ENT';
    if (words.length > 1) {
      return words.map((w) => w[0]).take(4).join();
    }
    return words.first.substring(
      0,
      words.first.length < 4 ? words.first.length : 4,
    );
  }

  /// Retry idempotente: documento já emitido mas sem job físico (render/
  /// enqueue falhou após persistir) enfileira agora; com job registrado
  /// (qualquer estado) não duplica via. Nunca lança.
  Future<void> _enqueuePrintIfMissing(
    EnterpriseReceipt r,
    String placeName, {
    String? methodLabel,
    String? queueUrl,
    FolioStatement? statement,
  }) async {
    final queue = _printQueue;
    if (queue == null) return;
    try {
      final exists = await queue.hasJobFor(
        linkedRef: r.receiptRef,
        reprintCount: r.reprintCount,
      );
      if (exists) return;
    } catch (_) {
      return; // sem prova de ausência, não arriscar via duplicada
    }
    await _enqueuePrint(
      r,
      placeName,
      methodLabel: methodLabel,
      queueUrl: queueUrl,
      statement: statement,
    );
  }

  /// Render + enqueue da via física — nunca bloqueia nem lança após a
  /// emissão do documento (PRN-01 §4): render e enqueue ficam dentro do
  /// mesmo try; falha deixa o documento reimprimível e o retry idempotente
  /// enfileira via [_enqueuePrintIfMissing].
  Future<void> _enqueuePrint(
    EnterpriseReceipt r,
    String placeName, {
    String? methodLabel,
    String? queueUrl,
    FolioStatement? statement,
  }) async {
    final queue = _printQueue;
    if (queue == null) return;
    try {
      final jobRef = 'prj_${SecureIds.short()}';
      final doc = EscPosRenderer.render(
        ReceiptPrintData(
          kind: switch (r.documentKind) {
            'queue_ticket' => PrintDocumentKind.queueTicket,
            FolioStatement.documentKind => PrintDocumentKind.folioStatement,
            _ => PrintDocumentKind.receipt,
          },
          placeName: placeName,
          receiptNumber: r.receiptNumber,
          ticketLabel: r.ticketLabel,
          tableLabel: r.tableLabel,
          paxQty: r.paxQty,
          channel: r.channel,
          verifyCode: r.verifyCode,
          queueUrl: queueUrl,
          issuedAtUtc: r.issuedAt.toUtc().toIso8601String().substring(0, 19),
          issuedAtBrt: r.issuedAtBrt,
          paymentMethodRef: r.paymentMethodRef,
          paymentMethodLabel: methodLabel,
          paymentAmountCents: r.paymentAmountCents,
          reprintCount: r.reprintCount,
          statementLines: statement?.printLines() ?? const [],
        ),
        jobRef: jobRef,
      );
      await queue.enqueue(
        EnqueuePrintRequest(
          documentKind: r.documentKind,
          linkedRef: r.receiptRef,
          payload: doc.payload,
          qrPayload: doc.qrPayload,
          cut: doc.cut,
          jobRef: jobRef,
          sessionId: r.sessionId,
          placeId: r.placeId,
          deviceId: r.deviceId,
          reprintCount: r.reprintCount,
        ),
      );
    } catch (_) {
      // Documento já emitido — fila física permanece reimprimível (§4.1).
    }
  }

  Future<void> _recordUpsert(EnterpriseReceipt r) async {
    try {
      await _outbox?.recordMutation(
        SyncMutation.upsert(OutboxStore.entityReceipt, r.id, r.toJson()),
      );
    } catch (_) {
      // A box Hive é a fonte local; a reconciliação registra na próxima
      // reconciliação — nunca bloqueia a emissão (SYNC-01 fallback).
    }
  }
}
