/// Entidade `payment` existente (contrato `payment-print-events.md` §2,
/// GH-86) e catálogo de métodos (`payment-methods-config.md`, GH-89).
///
/// O settlement do folio (FOL-01 Incremento 4, `folio.md` §5) **não cria
/// comando nem entidade de pagamento novos**: cada parcela do acerto é um
/// `payment` deste contrato com `linked_ref=fol_*`. Até este incremento o
/// pagamento vivia apenas embutido no recibo (`EnterpriseReceipt.
/// paymentRef/paymentState`, um por documento, sem estado `authorized`) —
/// insuficiente para pagamento misto (N payments por folio) e para o
/// ciclo `authorize → settle` dos métodos `deferred` (`agency_invoice`).
/// Esta é a materialização local da entidade já contratada; o recibo
/// continua existindo como documento, sem ser o registro do dinheiro.
library;

/// Conflito nomeado dos contratos de pagamento (código + HTTP).
class PaymentConflict implements Exception {
  PaymentConflict(this.code, this.httpStatus, {this.entityId, this.message});

  final String code;
  final int httpStatus;
  final String? entityId;
  final String? message;

  @override
  String toString() =>
      'PaymentConflict($code, $httpStatus'
      '${entityId != null ? ', entityId: $entityId' : ''})';
}

enum PaymentState { authorized, settled, refunded, voided }

enum PaymentChannel { walkIn, agency, online }

extension PaymentChannelWire on PaymentChannel {
  String get wire => switch (this) {
    PaymentChannel.walkIn => 'walk_in',
    PaymentChannel.agency => 'agency',
    PaymentChannel.online => 'online',
  };

  static PaymentChannel fromWire(String wire) => switch (wire) {
    'agency' => PaymentChannel.agency,
    'online' => PaymentChannel.online,
    _ => PaymentChannel.walkIn,
  };
}

/// Parcela de acerto (`payment`, `payment-print-events.md` §2).
///
/// `amount_cents ≥ 1` (cortesia não gera payment); estorno parcial mantém
/// `settled` com `refundedAmountCents > 0`, estorno total vira `refunded`
/// terminal (§4.1). Nada se apaga: void/refund são transições da série.
class Payment {
  Payment({
    required this.paymentRef,
    required this.placeId,
    required this.sessionId,
    required this.linkedRef,
    required this.methodRef,
    required this.amountCents,
    this.currency = 'BRL',
    required this.channel,
    this.state = PaymentState.authorized,
    this.refundedAmountCents = 0,
    required this.authorizedAt,
    this.settledAt,
    this.refundedAt,
    this.voidedAt,
  }) {
    if (amountCents < 1) {
      throw PaymentConflict(
        'PAYMENT_AMOUNT_INVALID',
        422,
        message: 'amount_cents deve ser >= 1',
      );
    }
    if (refundedAmountCents < 0 || refundedAmountCents > amountCents) {
      throw PaymentConflict('REFUND_EXCEEDS_AMOUNT', 409);
    }
    if (currency != 'BRL') {
      throw PaymentConflict(
        'PAYMENT_AMOUNT_INVALID',
        422,
        message: 'currency fixa BRL neste contrato',
      );
    }
  }

  /// `pay_*` proposto pelo cliente — chave natural (reconciliação F4).
  final String paymentRef;
  final String placeId;
  final String sessionId;

  /// Transação de origem; no settlement do folio é `fol_*` (§5 da spec).
  final String linkedRef;

  /// `pm_*` do catálogo do empreendimento — nunca texto livre/dado de conta.
  final String methodRef;
  final int amountCents;
  final String currency;
  final PaymentChannel channel;
  final PaymentState state;

  /// Soma dos `payment.refunded` aplicados; `= amountCents` ⇒ `refunded`.
  final int refundedAmountCents;
  final DateTime authorizedAt;
  final DateTime? settledAt;
  final DateTime? refundedAt;
  final DateTime? voidedAt;

  bool get isSettled => state == PaymentState.settled;
  bool get isAuthorized => state == PaymentState.authorized;

  /// Valor que abate o saldo derivado do folio (§1.3 da spec do folio):
  /// só `settled`, líquido de estornos. `authorized` pendente não abate
  /// nem bloqueia o checkout — vira finding no fechamento (§5/§11).
  int get settledAmountCents =>
      isSettled ? amountCents - refundedAmountCents : 0;

  /// `authorized → settled` (`payment.settle` perfil a, §5.2).
  Payment settled({required DateTime at}) {
    if (!isAuthorized) {
      throw PaymentConflict('PAYMENT_INVALID_STATE', 409, entityId: paymentRef);
    }
    return _copy(state: PaymentState.settled, settledAt: at);
  }

  /// `authorized → voided` (`payment.void`, §5.4). Settled não voida:
  /// o caminho é `payment.refund`.
  Payment voided({required DateTime at}) {
    if (!isAuthorized) {
      throw PaymentConflict('PAYMENT_INVALID_STATE', 409, entityId: paymentRef);
    }
    return _copy(state: PaymentState.voided, voidedAt: at);
  }

  /// Estorno total ou parcial (`payment.refund`, §5.3). [amountCents]
  /// omitido = saldo restante. Parcial mantém `settled`; total vira
  /// `refunded` terminal com `refundedAt`.
  Payment refunded({required DateTime at, int? amountCents}) {
    if (!isSettled) {
      throw PaymentConflict('PAYMENT_NOT_SETTLED', 409, entityId: paymentRef);
    }
    final remaining = this.amountCents - refundedAmountCents;
    final amount = amountCents ?? remaining;
    if (amount < 1 || amount > remaining) {
      throw PaymentConflict('REFUND_EXCEEDS_AMOUNT', 409, entityId: paymentRef);
    }
    final total = refundedAmountCents + amount;
    final fullyRefunded = total == this.amountCents;
    return _copy(
      state: fullyRefunded ? PaymentState.refunded : PaymentState.settled,
      refundedAmountCents: total,
      refundedAt: fullyRefunded ? at : refundedAt,
    );
  }

  /// Reatribui a parcela ao folio vigente na convergência de folio
  /// duplicado offline (#320): o folio perdedor nunca foi entidade
  /// válida (o servidor aceitou outro pela mesma chave natural), então
  /// a parcela acompanha os charges migrados em vez de ficar órfã num
  /// folio `transferred`. Fora dessa convergência, `linked_ref` é
  /// imutável (`payment-print-events.md` §5.6).
  Payment relinkedTo(String folioRef) => Payment(
    paymentRef: paymentRef,
    placeId: placeId,
    sessionId: sessionId,
    linkedRef: folioRef,
    methodRef: methodRef,
    amountCents: amountCents,
    currency: currency,
    channel: channel,
    state: state,
    refundedAmountCents: refundedAmountCents,
    authorizedAt: authorizedAt,
    settledAt: settledAt,
    refundedAt: refundedAt,
    voidedAt: voidedAt,
  );

  Payment _copy({
    PaymentState? state,
    int? refundedAmountCents,
    DateTime? settledAt,
    DateTime? refundedAt,
    DateTime? voidedAt,
  }) {
    return Payment(
      paymentRef: paymentRef,
      placeId: placeId,
      sessionId: sessionId,
      linkedRef: linkedRef,
      methodRef: methodRef,
      amountCents: amountCents,
      currency: currency,
      channel: channel,
      state: state ?? this.state,
      refundedAmountCents: refundedAmountCents ?? this.refundedAmountCents,
      authorizedAt: authorizedAt,
      settledAt: settledAt ?? this.settledAt,
      refundedAt: refundedAt ?? this.refundedAt,
      voidedAt: voidedAt ?? this.voidedAt,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': paymentRef,
    'payment_ref': paymentRef,
    'place_id': placeId,
    'session_id': sessionId,
    'linked_ref': linkedRef,
    'method_ref': methodRef,
    'amount_cents': amountCents,
    'currency': currency,
    'channel': channel.wire,
    'state': state.name,
    'refunded_amount_cents': refundedAmountCents,
    'authorized_at': authorizedAt.toUtc().toIso8601String(),
    if (settledAt != null) 'settled_at': settledAt!.toUtc().toIso8601String(),
    if (refundedAt != null)
      'refunded_at': refundedAt!.toUtc().toIso8601String(),
    if (voidedAt != null) 'voided_at': voidedAt!.toUtc().toIso8601String(),
  };

  static Payment fromJson(Map<String, dynamic> json) {
    DateTime? parseDate(String key) {
      final raw = json[key];
      return raw is String && raw.isNotEmpty ? DateTime.parse(raw) : null;
    }

    return Payment(
      paymentRef: json['payment_ref'] as String,
      placeId: json['place_id'] as String,
      sessionId: json['session_id'] as String,
      linkedRef: json['linked_ref'] as String,
      methodRef: json['method_ref'] as String,
      amountCents: (json['amount_cents'] as num).toInt(),
      currency: (json['currency'] as String?) ?? 'BRL',
      channel: PaymentChannelWire.fromWire(json['channel'] as String),
      state: PaymentState.values.byName(json['state'] as String),
      refundedAmountCents:
          (json['refunded_amount_cents'] as num?)?.toInt() ?? 0,
      authorizedAt: parseDate('authorized_at') ?? DateTime.utc(1970),
      settledAt: parseDate('settled_at'),
      refundedAt: parseDate('refunded_at'),
      voidedAt: parseDate('voided_at'),
    );
  }
}

/// Método do catálogo do empreendimento (`payment_method`,
/// `payment-methods-config.md` §2). [placeId] nulo = catálogo local
/// padrão do tablet (vale para o place ativo); método configurado para
/// outro empreendimento rejeita `METHOD_SCOPE_MISMATCH`.
class PaymentMethod {
  const PaymentMethod({
    required this.methodRef,
    required this.key,
    required this.label,
    required this.kind,
    required this.settlement,
    this.acceptsChannel,
    this.placeId,
    this.state = 'active',
  });

  final String methodRef;
  final String key;
  final String label;

  /// `cash | pix | card_debit | card_credit | bank_transfer |
  /// agency_invoice | other` (§3).
  final String kind;

  /// `immediate | deferred` (§4): deferred só aceita
  /// `authorize → settle`, nunca settle direto.
  final String settlement;

  /// Canais aceitos; `null` = todos.
  final Set<PaymentChannel>? acceptsChannel;
  final String? placeId;

  /// `active | disabled | retired`.
  final String state;

  bool get isDeferred => settlement == 'deferred';
  bool get isAgencyInvoice => kind == 'agency_invoice';
}

/// Catálogo local padrão — os mesmos `pm_*` já usados pelo recibo/comanda
/// (`EnterpriseProvider.paymentMethods`), agora com `kind`/`settlement`/
/// canal do contrato de métodos. `pm_conta_agencia` é o
/// `agency_invoice` deferred de canal `agency` que liquida o lote (§5).
const defaultPaymentMethods = <PaymentMethod>[
  PaymentMethod(
    methodRef: 'pm_dinheiro',
    key: 'dinheiro',
    label: 'Dinheiro',
    kind: 'cash',
    settlement: 'immediate',
  ),
  PaymentMethod(
    methodRef: 'pm_pix',
    key: 'pix',
    label: 'PIX',
    kind: 'pix',
    settlement: 'immediate',
  ),
  PaymentMethod(
    methodRef: 'pm_cartao_debito',
    key: 'cartao_debito',
    label: 'Cartão débito',
    kind: 'card_debit',
    settlement: 'immediate',
  ),
  PaymentMethod(
    methodRef: 'pm_cartao_credito',
    key: 'cartao_credito',
    label: 'Cartão crédito',
    kind: 'card_credit',
    settlement: 'immediate',
  ),
  PaymentMethod(
    methodRef: 'pm_conta_agencia',
    key: 'conta_agencia',
    label: 'Conta agência',
    kind: 'agency_invoice',
    settlement: 'deferred',
    acceptsChannel: {PaymentChannel.agency},
  ),
];

/// Validações do catálogo sobre uma cobrança nova
/// (`payment-methods-config.md` §4). O ciclo do dinheiro já existente
/// (settle de autorizado/refund/void) **não** revalida o catálogo.
PaymentMethod resolvePaymentMethod(
  Iterable<PaymentMethod> catalog, {
  required String methodRef,
  required String placeId,
  required PaymentChannel channel,
  required bool directSettle,
}) {
  PaymentMethod? method;
  for (final candidate in catalog) {
    if (candidate.methodRef == methodRef) method = candidate;
  }
  if (method == null) {
    throw PaymentConflict('METHOD_NOT_FOUND', 404, entityId: methodRef);
  }
  if (method.state != 'active') {
    throw PaymentConflict('METHOD_INACTIVE', 409, entityId: methodRef);
  }
  if (method.placeId != null && method.placeId != placeId) {
    throw PaymentConflict('METHOD_SCOPE_MISMATCH', 409, entityId: methodRef);
  }
  final accepts = method.acceptsChannel;
  if (accepts != null && !accepts.contains(channel)) {
    throw PaymentConflict('METHOD_CHANNEL_MISMATCH', 409, entityId: methodRef);
  }
  if (directSettle && method.isDeferred) {
    throw PaymentConflict(
      'METHOD_REQUIRES_AUTHORIZE',
      409,
      entityId: methodRef,
    );
  }
  return method;
}
