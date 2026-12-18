/// Integração do folio com o fechamento diário (FOL-01 Incremento 4,
/// `docs/contracts/folio.md` §11 sobre `daily-close.md` GH-88).
///
/// Derivação pura e determinística sobre a projeção local do tablet:
/// - bloco `totals.folios` `{open_count, settled_count,
///   closed_unpaid_count, transferred_count, posted_cents,
///   voided_cents, unpaid_cents}`;
/// - settlements do folio entram em `totals.payments` por `method_ref`
///   quando o `payment.settle` ocorre na janela (sem mudança de forma);
/// - findings `open_folio` e `folio_unpaid_exit` (`severity=warn`).
///
/// Definições do recorte (janela = dia civil BRT do fechamento):
/// `open_count`/`unpaid_cents` são fotografia no cursor (folios ainda
/// abertos / saldo positivo de abertos + `closed_unpaid`); contagens
/// terminais e `posted_cents`/`voided_cents` são da janela. Estorno de
/// payment entra líquido: settle na janela conta o valor líquido de
/// estornos; refund total em janela posterior subtrai na janela dele.
library;

import '../../models/folio.dart';
import '../../models/payment.dart';

/// Fotografia mínima da estadia para o finding de saída sem acerto —
/// sem PII (o folio nunca lê nome/telefone da reserva, §1.1).
class FolioCloseStay {
  const FolioCloseStay({
    required this.reservationRef,
    required this.status,
    this.exitTime,
  });

  final String reservationRef;

  /// `reserva | no_local | concluida | cancelada`.
  final String status;
  final DateTime? exitTime;
}

class FolioDailyCloseSection {
  const FolioDailyCloseSection({
    required this.foliosTotals,
    required this.findings,
    required this.settledByMethod,
    required this.settledCents,
    required this.settledCount,
  });

  /// Bloco `totals.folios` (§11).
  final Map<String, dynamic> foliosTotals;

  /// Findings no formato do `daily_close` (`kind/severity/message/
  /// entity_refs`).
  final List<Map<String, dynamic>> findings;

  /// Contribuição dos settlements do folio a `totals.payments.by_method`
  /// (`method_ref → {count, cents}`; estorno posterior entra negativo).
  final Map<String, Map<String, int>> settledByMethod;
  final int settledCents;
  final int settledCount;
}

FolioDailyCloseSection computeFolioDailyClose({
  required String placeId,
  required DateTime windowStart,
  required DateTime windowEnd,
  required Iterable<GuestFolio> folios,
  required Iterable<FolioCharge> charges,
  required Iterable<Payment> payments,
  Iterable<FolioCloseStay> stays = const [],
}) {
  bool inWindow(DateTime? instant) =>
      instant != null &&
      !instant.isBefore(windowStart) &&
      instant.isBefore(windowEnd);

  final placeFolios = folios.where((f) => f.placeId == placeId).toList();
  final folioByRef = {for (final f in placeFolios) f.folioRef: f};
  final placeCharges = charges.where((c) => c.placeId == placeId).toList();
  final placePayments = payments
      .where((p) => p.placeId == placeId && folioByRef.containsKey(p.linkedRef))
      .toList();

  int balanceOf(GuestFolio folio) => folioBalanceCents(
    folioRef: folio.folioRef,
    charges: placeCharges,
    settlements: [
      for (final payment in placePayments)
        if (payment.linkedRef == folio.folioRef)
          FolioSettlement(
            folioRef: folio.folioRef,
            amountCents: payment.settledAmountCents,
            settled: payment.isSettled,
          ),
    ],
  );

  // ── totals.folios ───────────────────────────────────────────────────
  final openFolios = placeFolios.where((f) => f.isOpen).toList();
  final postedInWindow = placeCharges.where(
    (c) => c.isPosted && inWindow(c.postedAt),
  );
  final voidedInWindow = placeCharges.where((c) => inWindow(c.voidedAt));
  final unpaidCents = placeFolios
      .where(
        (f) => f.state == FolioState.open || f.state == FolioState.closedUnpaid,
      )
      .fold<int>(0, (sum, folio) {
        final balance = balanceOf(folio);
        return sum + (balance > 0 ? balance : 0);
      });

  final foliosTotals = <String, dynamic>{
    'open_count': openFolios.length,
    'settled_count': placeFolios
        .where((f) => f.state == FolioState.settled && inWindow(f.settledAt))
        .length,
    'closed_unpaid_count': placeFolios
        .where(
          (f) => f.state == FolioState.closedUnpaid && inWindow(f.closedAt),
        )
        .length,
    'transferred_count': placeFolios
        .where((f) => f.state == FolioState.transferred && inWindow(f.closedAt))
        .length,
    'posted_cents': postedInWindow.fold<int>(0, (s, c) => s + c.amountCents),
    'voided_cents': voidedInWindow.fold<int>(0, (s, c) => s + c.amountCents),
    'unpaid_cents': unpaidCents,
  };

  // ── totals.payments: settlements do folio na janela ─────────────────
  final settledByMethod = <String, Map<String, int>>{};
  var settledCents = 0;
  var settledCount = 0;
  void addContribution(String methodRef, int count, int cents) {
    final bucket = settledByMethod.putIfAbsent(
      methodRef,
      () => {'count': 0, 'cents': 0},
    );
    bucket['count'] = bucket['count']! + count;
    bucket['cents'] = bucket['cents']! + cents;
    settledCents += cents;
    settledCount += count;
  }

  for (final payment in placePayments) {
    if (inWindow(payment.settledAt) &&
        (payment.isSettled || payment.state == PaymentState.refunded)) {
      // Líquido de estornos já aplicados (parcial ou total no dia).
      addContribution(
        payment.methodRef,
        1,
        payment.amountCents - payment.refundedAmountCents,
      );
    } else if (payment.state == PaymentState.refunded &&
        inWindow(payment.refundedAt)) {
      // Settle foi em janela anterior; o estorno total subtrai aqui.
      addContribution(payment.methodRef, 0, -payment.refundedAmountCents);
    }
  }

  // ── findings (§11) ──────────────────────────────────────────────────
  final findings = <Map<String, dynamic>>[];

  // open_folio: charge lançado na janela cujo folio não alcançou
  // desfecho até o cursor (conta viva pendente, análogo a open_payment).
  // Payment authorized pendente mantém o folio open e cai aqui também.
  final openFolioRefs = <String>{
    for (final charge in postedInWindow)
      if (folioByRef[charge.folioRef]?.isOpen ?? false) charge.folioRef,
  }.toList()..sort();
  if (openFolioRefs.isNotEmpty) {
    findings.add({
      'kind': 'open_folio',
      'severity': 'warn',
      'message':
          '${openFolioRefs.length} conta(s) com lançamento no dia ainda '
          'aberta(s) no fechamento.',
      'entity_refs': openFolioRefs,
    });
  }

  // folio_unpaid_exit: estadia concluída na janela com folio aberto
  // devendo, ou folio fechado closed_unpaid na janela ainda devendo
  // (checkout de madrugada). Conta de agência não é saída de hóspede.
  final stayByRef = {for (final stay in stays) stay.reservationRef: stay};
  final unpaidExitRefs = <String>{};
  for (final folio in placeFolios) {
    if (folio.kind != FolioKind.stay) continue;
    if (balanceOf(folio) <= 0) continue;
    final stay = stayByRef[folio.reservationRef];
    final exitedInWindow =
        stay != null &&
        stay.status == 'concluida' &&
        inWindow(stay.exitTime) &&
        folio.isOpen;
    final closedUnpaidInWindow =
        folio.state == FolioState.closedUnpaid && inWindow(folio.closedAt);
    if (exitedInWindow || closedUnpaidInWindow) {
      unpaidExitRefs.add(folio.folioRef);
    }
  }
  if (unpaidExitRefs.isNotEmpty) {
    final refs = unpaidExitRefs.toList()..sort();
    findings.add({
      'kind': 'folio_unpaid_exit',
      'severity': 'warn',
      'message':
          '${refs.length} estadia(s) encerrada(s) com saldo de conta '
          'em aberto.',
      'entity_refs': refs,
    });
  }

  return FolioDailyCloseSection(
    foliosTotals: foliosTotals,
    findings: findings,
    settledByMethod: settledByMethod,
    settledCents: settledCents,
    settledCount: settledCount,
  );
}
