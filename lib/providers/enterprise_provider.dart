import 'package:flutter/foundation.dart';
import 'package:hive/hive.dart';

import '../db/outbox_store.dart';
import '../db/print_job_store.dart';
import '../models/daily_close.dart';
import '../models/enterprise_receipt.dart';
import '../models/place.dart';
import '../models/reservation.dart';
import '../services/enterprise/daily_close_service.dart';
import '../services/enterprise/receipt_issuer.dart';
import '../services/folio/folio_commands.dart' show KeyValueFolioStore;
import '../services/folio/folio_statement.dart';
import '../services/printer/print_queue_service.dart';
import 'place_provider.dart';

/// `EnterpriseProvider` — loop operacional do empreendimento
/// pousada+restaurante (RES-01): `reserva → check-in/out → recibo
/// não-fiscal → fechamento diário com conciliação`.
///
/// Compõe o `PlaceProvider` (reservas/presença) com os serviços
/// [`ReceiptIssuer`] (recibo `receipt.md`/GH-85) e [`DailyCloseService`]
/// (fechamento `daily-close.md`/GH-88), todos offline-first: caem na
/// outbox transacional e sincronizam quando o canal abrir.
class EnterpriseProvider extends ChangeNotifier {
  final Box<Reservation> _reservationsBox;
  final OutboxStore? _outbox;
  final ReceiptIssuer _issuer;
  final DailyCloseService _closeService;

  /// Catálogo local de métodos de cobrança — refs opacas `pm_*`
  /// (`payment-methods-config.md`): nunca dados de cartão/conta.
  /// `pm_cortesia` não cobra — documento `channel=courtesy` sem `payment`.
  static const paymentMethods = <String, String>{
    'pm_dinheiro': 'Dinheiro',
    'pm_pix': 'PIX',
    'pm_cartao_debito': 'Cartão débito',
    'pm_cartao_credito': 'Cartão crédito',
    'pm_conta_agencia': 'Conta agência',
  };

  EnterpriseProvider({
    required Box<Reservation> reservationsBox,
    required Box<EnterpriseReceipt> receiptsBox,
    required Box<DailyClose> closesBox,
    required Box configBox,
    OutboxStore? outbox,
    PrintQueueService? printQueue,
    PrintJobStore? printJobs,
    ReceiptIssuer? issuer,
    DailyCloseService? closeService,
  }) : _reservationsBox = reservationsBox,
       _outbox = outbox,
       _issuer =
           issuer ??
           ReceiptIssuer(
             receiptsBox: receiptsBox,
             configBox: configBox,
             outbox: outbox,
             printQueue: printQueue,
           ),
       _closeService =
           closeService ??
           DailyCloseService(
             reservationsBox: reservationsBox,
             receiptsBox: receiptsBox,
             closesBox: closesBox,
             outbox: outbox,
             printJobs: printJobs,
             // Mesma projeção local do folio (chaves `folio:*` da
             // config box) que o PlaceProvider escreve — o fechamento
             // deriva totals.folios/findings sem rede (inc. 4, §11).
             folioStore: KeyValueFolioStore(
               read: (key) => configBox.get(key),
               write: (key, value) => configBox.put(key, value),
               keys: () => configBox.keys.map((k) => k.toString()),
             ),
           );

  // ── Recibos ──────────────────────────────────────────

  List<EnterpriseReceipt> receiptsOfDay(String placeId, DateTime date) =>
      _issuer.byPlaceAndDate(placeId, date);

  /// Recibo ativo da transação (chave natural `linked_ref`, §4.1).
  EnterpriseReceipt? receiptForReservation(String reservationId) =>
      _issuer.receiptForLinkedRef(reservationId, documentKind: 'receipt');

  /// Senha de fila ativa por referência de origem (`linked_ref = visit.id`)
  /// — idempotência e reimpressão da senha.
  EnterpriseReceipt? receiptForLinkedRef(String linkedRef) =>
      _issuer.receiptForLinkedRef(linkedRef, documentKind: 'queue_ticket');

  /// Emissão durável da senha de fila (`document_kind=queue_ticket`).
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
    final receipt = await _issuer.issueQueueTicket(
      placeId: placeId,
      placeName: placeName,
      linkedRef: linkedRef,
      ticketLabel: ticketLabel,
      paxQty: paxQty,
      queueUrl: queueUrl,
      sessionId: sessionId,
      deviceId: deviceId,
    );
    notifyListeners();
    return receipt;
  }

  /// Extrato da conta do folio (`document_kind=folio_statement`,
  /// folio.md §10) — checkout e pré-fechamento; série `F` própria.
  Future<EnterpriseReceipt> issueFolioStatement({
    required String placeId,
    required String placeName,
    required FolioStatement statement,
    String? idempotencyKey,
    String? sessionId,
    String? deviceId,
  }) async {
    final receipt = await _issuer.issueFolioStatement(
      placeId: placeId,
      placeName: placeName,
      statement: statement,
      idempotencyKey: idempotencyKey,
      sessionId: sessionId,
      deviceId: deviceId,
    );
    notifyListeners();
    return receipt;
  }

  /// Reimpressão auditada do extrato (snapshot original, §10).
  Future<EnterpriseReceipt> reprintFolioStatement(
    String receiptId, {
    required String placeName,
  }) async {
    final updated = await _issuer.reprintFolioStatement(
      receiptId,
      placeName: placeName,
    );
    notifyListeners();
    return updated;
  }

  /// Recibo de consumo da comanda (PAY-5): vendas de balcao do
  /// restaurante/pousada/loja reconciliam no fechamento diario porque o
  /// close deriva da caixa de recibos — nenhuma consulta extra a rede.
  Future<EnterpriseReceipt> issueMenuOrderReceipt({
    required String placeId,
    required String placeName,
    required String linkedRef,
    required int totalCents,
    required String paymentMethodRef,
    required int itemQty,
    String? tableLabel,
    String? sessionId,
    String? deviceId,
  }) async {
    final receipt = await _issuer.issueMenuOrder(
      placeId: placeId,
      placeName: placeName,
      linkedRef: linkedRef,
      totalCents: totalCents,
      paymentMethodRef: paymentMethodRef,
      paymentMethodLabel: paymentMethods[paymentMethodRef],
      itemQty: itemQty,
      tableLabel: tableLabel,
      sessionId: sessionId,
      deviceId: deviceId,
    );
    notifyListeners();
    return receipt;
  }

  /// Via adicional auditada da senha de fila — mesmo número/QR público.
  Future<EnterpriseReceipt> reprintQueueTicket(
    String receiptId, {
    required String placeName,
    String? queueUrl,
  }) async {
    final updated = await _issuer.reprintQueueTicket(
      receiptId,
      placeName: placeName,
      queueUrl: queueUrl,
    );
    notifyListeners();
    return updated;
  }

  /// Check-out com cobrança + emissão do recibo não-fiscal — a composição
  /// canônica do fluxo: `no_local → concluida` + `receipt.issued` +
  /// primeira via física na `print_queue`.
  ///
  /// [methodRef]/[amountCents] registram o pagamento local `settled`;
  /// [courtesy] marca a transação `channel=courtesy` — documento sem
  /// cobrança (receipt.md §2).
  Future<EnterpriseReceipt> checkOutAndIssueReceipt({
    required PlaceProvider places,
    required Reservation reservation,
    required Place place,
    String? methodRef,
    int? amountCents,
    bool courtesy = false,
    String? sessionId,
    String? deviceId,
  }) async {
    await places.checkOut(reservation.id);
    var fresh = places.reservationById(reservation.id) ?? reservation;
    if (courtesy && fresh.channel != 'courtesy') {
      fresh = fresh.copyWith(channel: 'courtesy', isSynced: false);
      await _reservationsBox.put(fresh.id, fresh);
      try {
        await _outbox?.recordMutation(
          SyncMutation.upsert(
            OutboxStore.entityReservation,
            fresh.id,
            fresh.toJson(),
          ),
        );
      } catch (_) {}
    }
    final receipt = await _issuer.issue(
      place: place,
      reservation: fresh,
      paymentMethodRef: courtesy ? null : methodRef,
      paymentMethodLabel: paymentMethods[methodRef],
      paymentAmountCents: courtesy ? null : amountCents,
      sessionId: sessionId,
      deviceId: deviceId,
    );
    notifyListeners();
    return receipt;
  }

  /// Via adicional auditada (`receipt.reprint`) — mesmo número/QR.
  Future<EnterpriseReceipt> reprintReceipt(
    String receiptId, {
    required Place place,
  }) async {
    final updated = await _issuer.reprint(receiptId, place: place);
    notifyListeners();
    return updated;
  }

  /// Anulação compensatória (`receipt.void`) — [refund] obrigatório
  /// quando há pagamento `settled` vinculado (ordem dinheiro→papel).
  Future<EnterpriseReceipt> voidReceipt(
    String receiptId, {
    required String reason,
    bool refund = false,
  }) async {
    final updated = await _issuer.voidReceipt(
      receiptId,
      reason: reason,
      refund: refund,
    );
    notifyListeners();
    return updated;
  }

  // ── Fechamento diário ────────────────────────────────

  DailyClose? currentClose(String placeId, DateTime date) =>
      _closeService.currentFor(placeId, DailyCloseService.closeDateOf(date));

  List<DailyClose> closeHistory(String placeId) =>
      _closeService.historyFor(placeId);

  List<DailyClose> closeChain(String placeId, DateTime date) =>
      _closeService.chainFor(placeId, DailyCloseService.closeDateOf(date));

  /// `close.compute` — computa/recomputa o recorte derivado do dia.
  Future<DailyClose> computeClose(String placeId, DateTime date) async {
    final close = await _closeService.compute(
      placeId: placeId,
      closeDate: DailyCloseService.closeDateOf(date),
    );
    notifyListeners();
    return close;
  }

  /// `close.diverge` — declaração de divergência de conciliação.
  Future<DailyClose> declareDivergence({
    required String closeRef,
    required String kind,
    int? observedQty,
    int? observedCents,
    String? linkedRef,
    required String note,
    String? recordedBy,
    String? actorRole,
  }) async {
    final close = await _closeService.diverge(
      closeRef: closeRef,
      kind: kind,
      observedQty: observedQty,
      observedCents: observedCents,
      linkedRef: linkedRef,
      note: note,
      recordedBy: recordedBy,
      actorRole: actorRole,
    );
    notifyListeners();
    return close;
  }

  /// `close.attest` — ato do gerente/coordenador (spec §10, D3).
  Future<DailyClose> attestClose({
    required String closeRef,
    required String actorId,
  }) async {
    final close = await _closeService.attest(
      closeRef: closeRef,
      actorId: actorId,
    );
    notifyListeners();
    return close;
  }

  /// `close.reopen` — `attested → superseded` com trilha auditada.
  Future<DailyClose> reopenClose({
    required String closeRef,
    required String trigger,
    required String reason,
    required String actorId,
  }) async {
    final close = await _closeService.reopen(
      closeRef: closeRef,
      trigger: trigger,
      reason: reason,
      actorId: actorId,
    );
    notifyListeners();
    return close;
  }
}
