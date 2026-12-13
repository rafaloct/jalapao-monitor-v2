import 'package:hive/hive.dart';

part 'enterprise_receipt.g.dart';

/// Recibo operacional **não-fiscal** emitido no empreendimento (RES-01).
///
/// Espelho local offline-first da entidade `receipt` do contrato
/// `docs/contracts/receipt.md` (GH-85): o papel carrega "DOCUMENTO
/// OPERACIONAL — SEM VALOR FISCAL", `verify_code` opaco e a numeração por
/// série `place_id`+`document_kind`. Enquanto a API v1 não existe (gap #116),
/// a série é local por tablet — o servidor reconcilia por `id`/`linked_ref`.
@HiveType(typeId: 4)
class EnterpriseReceipt extends HiveObject {
  /// ID do registro (15 chars alfanuméricos — compatível com `record.id`
  /// do PocketBase, igual às demais entidades locais).
  @HiveField(0)
  String id;

  /// `rcp_*` — referência opaca canônica do documento (`receipt_id` do
  /// contrato) — trafega como campo, nunca como `record.id` do PB.
  @HiveField(23)
  String receiptRef;

  @HiveField(1)
  String placeId;

  /// Referência opaca à transação de origem — `res_*` da reserva/check-out
  /// que fundamentou a emissão (`receipt.md` §4.1, chave natural).
  @HiveField(2)
  String linkedRef;

  /// `receipt` | `queue_ticket` (`document_kind` do contrato).
  @HiveField(3)
  String documentKind;

  /// Numeração humana `{series_label}-{seq:06d}` — série local por
  /// `placeId`+`documentKind`, nunca reutilizada (buraco de void = evidência).
  @HiveField(4)
  String receiptNumber;

  /// Designação humana do grupo impressa (`G-###`) — proibido nome de
  /// turista (matriz §2 `pii`).
  @HiveField(5)
  String ticketLabel;

  /// Mesa/comanda de restaurante (opcional).
  @HiveField(6)
  String? tableLabel;

  @HiveField(7)
  int paxQty;

  /// `walk_in` | `agency` | `online` | `courtesy`.
  @HiveField(8)
  String channel;

  /// `issued` | `voided` (terminal).
  @HiveField(9)
  String state;

  /// `pay_*` local — referência opaca ao pagamento confirmado; `null` em
  /// `queue_ticket` e `courtesy` (`receipt.md` §2.1).
  @HiveField(10)
  String? paymentRef;

  /// `pm_*` do catálogo do empreendimento — nunca texto livre nem dado de
  /// cartão/conta.
  @HiveField(11)
  String? paymentMethodRef;

  @HiveField(12)
  int? paymentAmountCents;

  /// `settled` | `refunded` — estorno é pré-condição local para `void`
  /// (ordem dinheiro→papel, `receipt.md` §4.3).
  @HiveField(13)
  String? paymentState;

  /// Código opaco de conferência (`JMV2-RCP1:<verify_code>`) — alta entropia,
  /// sem PII nem sequencial (THREAT_MODEL §3.4-T).
  @HiveField(14)
  String verifyCode;

  /// Vias de reimpressão auditadas (`receipt.reprinted`).
  @HiveField(15)
  int reprintCount;

  @HiveField(16)
  DateTime issuedAt;

  /// Mesmo instante renderizado `America/Sao_Paulo` (`YYYY-MM-DD HH:mm`) —
  /// o papel exibe UTC + BRT (TIMEZONE_POLICY).
  @HiveField(17)
  String issuedAtBrt;

  @HiveField(18)
  DateTime? voidedAt;

  @HiveField(19)
  String? voidReason;

  /// Sessão de monitoramento/local ativo do tablet que emitiu.
  @HiveField(20)
  String? sessionId;

  @HiveField(21)
  String? deviceId;

  @HiveField(22)
  bool isSynced;

  EnterpriseReceipt({
    required this.id,
    required this.receiptRef,
    required this.placeId,
    required this.linkedRef,
    required this.documentKind,
    required this.receiptNumber,
    required this.ticketLabel,
    this.tableLabel,
    required this.paxQty,
    required this.channel,
    this.state = 'issued',
    this.paymentRef,
    this.paymentMethodRef,
    this.paymentAmountCents,
    this.paymentState,
    required this.verifyCode,
    this.reprintCount = 0,
    required this.issuedAt,
    required this.issuedAtBrt,
    this.voidedAt,
    this.voidReason,
    this.sessionId,
    this.deviceId,
    this.isSynced = false,
  });

  bool get isIssued => state == 'issued';
  bool get hasPayment => paymentRef != null && paymentAmountCents != null;

  /// Sequência numérica da série local (sufixo `-NNNNNN`); `null` se o
  /// número não segue o formato `{label}-{seq:06d}`.
  int? get seriesSeq {
    final i = receiptNumber.lastIndexOf('-');
    if (i < 0 || i == receiptNumber.length - 1) return null;
    return int.tryParse(receiptNumber.substring(i + 1));
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'receipt_id': receiptRef,
    'place_id': placeId,
    'linked_ref': linkedRef,
    'document_kind': documentKind,
    'receipt_number': receiptNumber,
    'ticket_label': ticketLabel,
    if (tableLabel != null) 'table_label': tableLabel,
    'pax_qty': paxQty,
    'channel': channel,
    'state': state,
    if (paymentRef != null) 'payment_ref': paymentRef,
    if (paymentMethodRef != null) 'method_ref': paymentMethodRef,
    if (paymentAmountCents != null) 'amount_cents': paymentAmountCents,
    if (paymentState != null) 'payment_state': paymentState,
    'verify_code': verifyCode,
    'reprint_count': reprintCount,
    'issued_at': issuedAt.toUtc().toIso8601String(),
    'issued_at_brt': issuedAtBrt,
    if (voidedAt != null) 'voided_at': voidedAt!.toUtc().toIso8601String(),
    if (voidReason != null) 'void_reason': voidReason,
    if (sessionId != null) 'session_id': sessionId,
    if (deviceId != null) 'device_id': deviceId,
  };

  EnterpriseReceipt copyWith({
    String? state,
    String? paymentState,
    int? reprintCount,
    DateTime? voidedAt,
    String? voidReason,
    bool? isSynced,
  }) {
    return EnterpriseReceipt(
      id: id,
      receiptRef: receiptRef,
      placeId: placeId,
      linkedRef: linkedRef,
      documentKind: documentKind,
      receiptNumber: receiptNumber,
      ticketLabel: ticketLabel,
      tableLabel: tableLabel,
      paxQty: paxQty,
      channel: channel,
      state: state ?? this.state,
      paymentRef: paymentRef,
      paymentMethodRef: paymentMethodRef,
      paymentAmountCents: paymentAmountCents,
      paymentState: paymentState ?? this.paymentState,
      verifyCode: verifyCode,
      reprintCount: reprintCount ?? this.reprintCount,
      issuedAt: issuedAt,
      issuedAtBrt: issuedAtBrt,
      voidedAt: voidedAt ?? this.voidedAt,
      voidReason: voidReason ?? this.voidReason,
      sessionId: sessionId,
      deviceId: deviceId,
      isSynced: isSynced ?? this.isSynced,
    );
  }
}
