/// Extrato da conta — `document_kind=folio_statement` (FOL-01
/// Incremento 4, `docs/contracts/folio.md` §10).
///
/// Documento operacional **não-fiscal** de conferência/disputa: itens
/// (hora, origem, subconta), totais por subconta, payments aplicados e
/// saldo derivado. Numeração própria por `place_id` na série `F`
/// (`{label}-F-{seq:06d}`, mesma mecânica do recibo), `reprint_count`
/// auditado e `linked_ref=fol_*`. Emitido no checkout e no
/// pré-fechamento da véspera; falha física de impressão não bloqueia
/// folio nem checkout (invariante de `receipt.md` §6).
///
/// Este arquivo é o **conteúdo** derivado do extrato (puro, testável);
/// a emissão numerada/persistida/impressa é do `ReceiptIssuer`
/// (`issueFolioStatement`), dono das séries de documento do place.
library;

import '../../models/folio.dart';
import '../../models/payment.dart';
import '../../utils/brt.dart';

/// Linha de lançamento do extrato. Charge `voided` aparece marcado —
/// nada se apaga (§1.8); fora do somatório, dentro da evidência.
class FolioStatementChargeLine {
  const FolioStatementChargeLine({
    required this.chargeRef,
    required this.label,
    required this.kind,
    required this.qty,
    required this.unitAmountCents,
    required this.amountCents,
    required this.serviceDate,
    required this.source,
    required this.postedAtBrt,
    required this.voided,
    this.subfolioRef,
  });

  final String chargeRef;
  final String label;
  final String kind;
  final int qty;
  final int unitAmountCents;
  final int amountCents;
  final String serviceDate;

  /// `app_tablet` | `kitchen` — origem do lançamento (§3).
  final String source;

  /// `YYYY-MM-DD HH:mm` em America/Sao_Paulo (exibição; verdade é UTC).
  final String postedAtBrt;
  final bool voided;
  final String? subfolioRef;

  Map<String, dynamic> toJson() => {
    'charge_ref': chargeRef,
    'label': label,
    'kind': kind,
    'qty': qty,
    'unit_amount_cents': unitAmountCents,
    'amount_cents': amountCents,
    'service_date': serviceDate,
    'source': source,
    'posted_at_brt': postedAtBrt,
    'voided': voided,
    if (subfolioRef != null) 'subfolio_ref': subfolioRef,
  };

  static FolioStatementChargeLine fromJson(Map<String, dynamic> json) =>
      FolioStatementChargeLine(
        chargeRef: json['charge_ref'] as String,
        label: json['label'] as String,
        kind: json['kind'] as String,
        qty: (json['qty'] as num).toInt(),
        unitAmountCents: (json['unit_amount_cents'] as num).toInt(),
        amountCents: (json['amount_cents'] as num).toInt(),
        serviceDate: json['service_date'] as String,
        source: json['source'] as String,
        postedAtBrt: json['posted_at_brt'] as String,
        voided: json['voided'] == true,
        subfolioRef: json['subfolio_ref'] as String?,
      );
}

/// Parcela aplicada exibida no extrato: método (rótulo) + valor +
/// estado. `authorized` aparece como pendente — não abate o saldo.
class FolioStatementPaymentLine {
  const FolioStatementPaymentLine({
    required this.paymentRef,
    required this.methodRef,
    required this.methodLabel,
    required this.amountCents,
    required this.refundedAmountCents,
    required this.state,
    required this.channel,
  });

  final String paymentRef;
  final String methodRef;
  final String methodLabel;
  final int amountCents;
  final int refundedAmountCents;

  /// `authorized | settled | refunded | voided`.
  final String state;
  final String channel;

  int get appliedCents =>
      state == 'settled' ? amountCents - refundedAmountCents : 0;

  Map<String, dynamic> toJson() => {
    'payment_ref': paymentRef,
    'method_ref': methodRef,
    'method_label': methodLabel,
    'amount_cents': amountCents,
    'refunded_amount_cents': refundedAmountCents,
    'state': state,
    'channel': channel,
  };

  static FolioStatementPaymentLine fromJson(Map<String, dynamic> json) =>
      FolioStatementPaymentLine(
        paymentRef: json['payment_ref'] as String,
        methodRef: json['method_ref'] as String,
        methodLabel: json['method_label'] as String,
        amountCents: (json['amount_cents'] as num).toInt(),
        refundedAmountCents:
            (json['refunded_amount_cents'] as num?)?.toInt() ?? 0,
        state: json['state'] as String,
        channel: json['channel'] as String,
      );
}

/// Conteúdo completo do extrato no instante da emissão (snapshot: a
/// reimpressão reproduz este conteúdo, mesmo se o folio mudar depois).
class FolioStatement {
  const FolioStatement({
    required this.folioRef,
    required this.placeId,
    required this.folioKind,
    required this.folioState,
    required this.issuedAt,
    required this.charges,
    required this.payments,
    required this.subfolioTotalsCents,
    required this.postedCents,
    required this.paidCents,
    required this.balanceCents,
    this.roomLabel,
    this.agencyRef,
    this.period,
  });

  static const documentKind = 'folio_statement';
  static const legend = 'DOCUMENTO OPERACIONAL — SEM VALOR FISCAL';

  /// `linked_ref` do documento (§10).
  final String folioRef;
  final String placeId;

  /// `stay | agency`.
  final String folioKind;

  /// Estado do folio na emissão (`open` no pré-fechamento).
  final String folioState;
  final DateTime issuedAt;
  final List<FolioStatementChargeLine> charges;
  final List<FolioStatementPaymentLine> payments;

  /// Totais `posted` por subconta; chave `null` = conta principal.
  final Map<String?, int> subfolioTotalsCents;

  /// Σ charges `posted` atribuídos ao folio na emissão.
  final int postedCents;

  /// Σ payments settled líquidos de estorno.
  final int paidCents;

  /// Saldo derivado na emissão (`posted − paid`, §1.3).
  final int balanceCents;

  final String? roomLabel;
  final String? agencyRef;
  final String? period;

  /// Designação humana impressa — rótulo gerado, nunca nome de hóspede.
  String get ticketLabel =>
      roomLabel ?? (period != null ? 'AGENCIA $period' : 'CONTA');

  Map<String, dynamic> toJson() => {
    'document_kind': documentKind,
    'linked_ref': folioRef,
    'place_id': placeId,
    'folio_kind': folioKind,
    'folio_state': folioState,
    'issued_at': issuedAt.toUtc().toIso8601String(),
    if (roomLabel != null) 'room_label': roomLabel,
    if (agencyRef != null) 'agency_ref': agencyRef,
    if (period != null) 'period': period,
    'charges': [for (final c in charges) c.toJson()],
    'payments': [for (final p in payments) p.toJson()],
    'subfolio_totals_cents': {
      for (final e in subfolioTotalsCents.entries) e.key ?? '': e.value,
    },
    'posted_cents': postedCents,
    'paid_cents': paidCents,
    'balance_cents': balanceCents,
    'legend': legend,
  };

  static FolioStatement fromJson(Map<String, dynamic> json) {
    final totals = <String?, int>{};
    final rawTotals = json['subfolio_totals_cents'] as Map? ?? const {};
    rawTotals.forEach((key, value) {
      totals[key == '' ? null : key.toString()] = (value as num).toInt();
    });
    return FolioStatement(
      folioRef: json['linked_ref'] as String,
      placeId: json['place_id'] as String,
      folioKind: json['folio_kind'] as String,
      folioState: json['folio_state'] as String,
      issuedAt: DateTime.parse(json['issued_at'] as String),
      roomLabel: json['room_label'] as String?,
      agencyRef: json['agency_ref'] as String?,
      period: json['period'] as String?,
      charges: [
        for (final c in (json['charges'] as List? ?? const []))
          FolioStatementChargeLine.fromJson(
            Map<String, dynamic>.from(c as Map),
          ),
      ],
      payments: [
        for (final p in (json['payments'] as List? ?? const []))
          FolioStatementPaymentLine.fromJson(
            Map<String, dynamic>.from(p as Map),
          ),
      ],
      subfolioTotalsCents: totals,
      postedCents: (json['posted_cents'] as num).toInt(),
      paidCents: (json['paid_cents'] as num).toInt(),
      balanceCents: (json['balance_cents'] as num).toInt(),
    );
  }

  /// Linhas de texto do papel (o renderer ESC/POS compõe o documento).
  List<String> printLines() {
    final lines = <String>[];
    for (final charge in charges) {
      final sub = charge.subfolioRef != null ? ' [${charge.subfolioRef}]' : '';
      final voided = charge.voided ? ' (ESTORNADO)' : '';
      lines.add(
        '${charge.serviceDate} ${charge.label}$sub '
        '${charge.qty}x ${_brl(charge.unitAmountCents)} = '
        '${_brl(charge.amountCents)}$voided',
      );
    }
    if (subfolioTotalsCents.length > 1) {
      lines.add('--- Subcontas ---');
      final keys = subfolioTotalsCents.keys.toList()
        ..sort((a, b) => (a ?? '').compareTo(b ?? ''));
      for (final key in keys) {
        lines.add('${key ?? 'Principal'}: ${_brl(subfolioTotalsCents[key]!)}');
      }
    }
    lines.add('Total lancado: ${_brl(postedCents)}');
    for (final payment in payments) {
      final state = switch (payment.state) {
        'settled' => '',
        'authorized' => ' (pendente)',
        'refunded' => ' (estornado)',
        _ => ' (${payment.state})',
      };
      lines.add(
        'Pagamento ${payment.methodLabel}: '
        '${_brl(payment.amountCents)}$state',
      );
      if (payment.refundedAmountCents > 0 && payment.state == 'settled') {
        lines.add('  estorno parcial: -${_brl(payment.refundedAmountCents)}');
      }
    }
    lines.add('Total pago: ${_brl(paidCents)}');
    lines.add('SALDO: ${_brl(balanceCents)}');
    return lines;
  }

  static String _brl(int cents) {
    final sign = cents < 0 ? '-' : '';
    final abs = cents.abs();
    final reais = (abs ~/ 100).toString().replaceAllMapped(
      RegExp(r'\B(?=(\d{3})+(?!\d))'),
      (_) => '.',
    );
    return '${sign}R\$ $reais,${(abs % 100).toString().padLeft(2, '0')}';
  }
}

/// Deriva o extrato do estado corrente do folio — nenhum total é
/// digitado; charges de outro folio (transferidos) não entram, charges
/// `voided` entram marcados e fora do somatório (§1.3/§10).
FolioStatement buildFolioStatement({
  required GuestFolio folio,
  required Iterable<FolioCharge> charges,
  required Iterable<Payment> payments,
  Iterable<PaymentMethod> catalog = defaultPaymentMethods,
  DateTime? issuedAt,
}) {
  final labels = {for (final m in catalog) m.methodRef: m.label};
  final ownCharges = charges.where((c) => c.folioRef == folio.folioRef).toList()
    ..sort((a, b) => a.postedAt.compareTo(b.postedAt));
  final ownPayments =
      payments.where((p) => p.linkedRef == folio.folioRef).toList()
        ..sort((a, b) => a.authorizedAt.compareTo(b.authorizedAt));
  final postedCents = ownCharges
      .where((c) => c.isPosted)
      .fold<int>(0, (sum, c) => sum + c.amountCents);
  final paidCents = ownPayments.fold<int>(
    0,
    (sum, p) => sum + p.settledAmountCents,
  );
  return FolioStatement(
    folioRef: folio.folioRef,
    placeId: folio.placeId,
    folioKind: folio.kind.wire,
    folioState: folio.state.wire,
    issuedAt: issuedAt ?? DateTime.now().toUtc(),
    roomLabel: folio.roomLabel,
    agencyRef: folio.agencyRef,
    period: folio.period,
    charges: [
      for (final charge in ownCharges)
        FolioStatementChargeLine(
          chargeRef: charge.chargeRef,
          label: charge.label,
          kind: charge.kind.wire,
          qty: charge.qty,
          unitAmountCents: charge.unitAmountCents,
          amountCents: charge.amountCents,
          serviceDate: charge.serviceDate,
          source: charge.source.wire,
          postedAtBrt: brtStamp(charge.postedAt),
          voided: !charge.isPosted,
          subfolioRef: charge.subfolioRef,
        ),
    ],
    payments: [
      for (final payment in ownPayments)
        FolioStatementPaymentLine(
          paymentRef: payment.paymentRef,
          methodRef: payment.methodRef,
          methodLabel: labels[payment.methodRef] ?? payment.methodRef,
          amountCents: payment.amountCents,
          refundedAmountCents: payment.refundedAmountCents,
          state: payment.state.name,
          channel: payment.channel.wire,
        ),
    ],
    subfolioTotalsCents: folioSubfolioTotalsCents(
      folioRef: folio.folioRef,
      charges: ownCharges,
    ),
    postedCents: postedCents,
    paidCents: paidCents,
    balanceCents: postedCents - paidCents,
  );
}
