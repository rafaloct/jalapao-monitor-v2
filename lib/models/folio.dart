/// Domínio do folio — conta unificada de estadia (FOL-01, Incremento 1).
///
/// Fundação de dados e domínio conforme `docs/contracts/folio.md`
/// (§1–§4, §6–§7), sem UI e sem os comandos completos dos incrementos
/// seguintes. O folio é da estadia, não do turista: nenhum campo carrega
/// nome, telefone ou documento de hóspede (§1.1).
///
/// Saldo é sempre derivado (§1.3), nunca persistido:
/// `saldo = Σ charge.posted atualmente atribuídos ao folio
///        − Σ payment.settled`.
library;

/// Conflito nomeado da spec (código + status HTTP do contrato).
class FolioConflict implements Exception {
  FolioConflict(this.code, this.httpStatus, {this.entityId, this.message});

  final String code;
  final int httpStatus;

  /// `entity_id` vigente na colisão de chave natural, quando aplicável.
  final String? entityId;
  final String? message;

  @override
  String toString() =>
      'FolioConflict($code, $httpStatus'
      '${entityId != null ? ', entityId: $entityId' : ''})';
}

enum FolioKind { stay, agency }

enum FolioState { open, settled, closedUnpaid, transferred }

enum ChargeKind { dinner, lunch, breakfast, lodging, service, product, fee }

enum ChargeSource { appTablet, kitchen }

enum ChargeState { posted, voided }

enum MealService { dinner, lunch, breakfast }

enum MealOrderSource { appTablet, touristQr }

enum MealOrderState { placed, confirmed, cancelled, fulfilled }

extension FolioKindWire on FolioKind {
  String get wire => name;
}

extension FolioStateWire on FolioState {
  String get wire => switch (this) {
    FolioState.open => 'open',
    FolioState.settled => 'settled',
    FolioState.closedUnpaid => 'closed_unpaid',
    FolioState.transferred => 'transferred',
  };
}

extension ChargeKindWire on ChargeKind {
  String get wire => name;

  /// Mapeamento da cascata `order.fulfill` (§6.8): kind vem do service.
  static ChargeKind fromMealService(MealService service) => switch (service) {
    MealService.dinner => ChargeKind.dinner,
    MealService.lunch => ChargeKind.lunch,
    MealService.breakfast => ChargeKind.breakfast,
  };
}

extension ChargeSourceWire on ChargeSource {
  String get wire => switch (this) {
    ChargeSource.appTablet => 'app_tablet',
    ChargeSource.kitchen => 'kitchen',
  };
}

extension MealServiceWire on MealService {
  String get wire => name;
}

extension MealOrderSourceWire on MealOrderSource {
  String get wire => switch (this) {
    MealOrderSource.appTablet => 'app_tablet',
    MealOrderSource.touristQr => 'tourist_qr',
  };
}

/// Conta de estadia (`guest_folio`, spec §2).
class GuestFolio {
  GuestFolio({
    required this.folioRef,
    required this.placeId,
    required this.kind,
    this.reservationRef,
    this.agencyRef,
    this.period,
    this.roomLabel,
    this.subfolios = const [],
    this.creditLimitCents,
    this.accountTokenVerifier,
    this.accountTokenIssuedAt,
    this.accountTokenExpiresAt,
    required this.sessionId,
    this.state = FolioState.open,
    required this.openedAt,
    this.settledAt,
    this.closedAt,
  }) {
    validate();
  }

  final String folioRef;
  final String placeId;
  final FolioKind kind;
  final String? reservationRef;
  final String? agencyRef;

  /// Competência `YYYY-MM` da conta de agência.
  final String? period;

  /// Rótulo gerado pelo sistema (ex.: `Q-03`) — nunca nome de hóspede.
  final String? roomLabel;

  /// Rótulos de subconta gerados (`H-1…H-n`, §2.1).
  final List<String> subfolios;

  /// Teto de lançamentos; `null` = sem teto (§2/D8).
  final int? creditLimitCents;

  /// Verificador (hash) do `account_token` — o token em claro nunca é
  /// persistido (§2/§9). Obrigatório em `stay`, nulo em `agency`.
  final String? accountTokenVerifier;

  /// Emissão do token vigente (`account_token_issued_at`) — âncora do
  /// TTL de 24h (§9). `null` só em folio legado (pré-reemissão), cujo
  /// teto o Hub ancora em `opened_at`; abertura e reemissão sempre
  /// gravam. Agência nunca tem token, logo nunca tem emissão.
  final DateTime? accountTokenIssuedAt;
  final DateTime? accountTokenExpiresAt;

  final String sessionId;
  final FolioState state;
  final DateTime openedAt;
  final DateTime? settledAt;
  final DateTime? closedAt;

  bool get isOpen => state == FolioState.open;

  /// Validações estruturais da §2/§6.1 que cabem na fundação.
  void validate() {
    if (creditLimitCents != null && creditLimitCents! < 0) {
      throw FolioConflict(
        'FOLIO_KIND_INVALID',
        422,
        message: 'credit_limit_cents negativo',
      );
    }
    switch (kind) {
      case FolioKind.stay:
        if (reservationRef == null || reservationRef!.isEmpty) {
          throw FolioConflict(
            'FOLIO_KIND_INVALID',
            422,
            message: 'stay exige reservation_ref',
          );
        }
        if (roomLabel == null || roomLabel!.isEmpty) {
          throw FolioConflict('ROOM_LABEL_REQUIRED', 422);
        }
        if (accountTokenVerifier == null || accountTokenVerifier!.isEmpty) {
          throw FolioConflict(
            'FOLIO_KIND_INVALID',
            422,
            message: 'stay exige account_token (verificador)',
          );
        }
      case FolioKind.agency:
        if (agencyRef == null ||
            agencyRef!.isEmpty ||
            period == null ||
            !RegExp(r'^\d{4}-\d{2}$').hasMatch(period!)) {
          throw FolioConflict(
            'FOLIO_KIND_INVALID',
            422,
            message: 'agency exige agency_ref e period YYYY-MM',
          );
        }
        if (accountTokenVerifier != null || accountTokenIssuedAt != null) {
          throw FolioConflict(
            'FOLIO_KIND_INVALID',
            422,
            message: 'agency não tem account_token (§2/§9)',
          );
        }
    }
  }

  GuestFolio copyWith({
    FolioState? state,
    DateTime? settledAt,
    DateTime? closedAt,
    List<String>? subfolios,
    int? creditLimitCents,
    bool clearCreditLimit = false,
    String? roomLabel,
    String? period,
    String? accountTokenVerifier,
    DateTime? accountTokenIssuedAt,
    DateTime? accountTokenExpiresAt,
  }) {
    return GuestFolio(
      folioRef: folioRef,
      placeId: placeId,
      kind: kind,
      reservationRef: reservationRef,
      agencyRef: agencyRef,
      period: period ?? this.period,
      roomLabel: roomLabel ?? this.roomLabel,
      subfolios: subfolios ?? this.subfolios,
      creditLimitCents: clearCreditLimit
          ? null
          : (creditLimitCents ?? this.creditLimitCents),
      accountTokenVerifier: accountTokenVerifier ?? this.accountTokenVerifier,
      accountTokenIssuedAt: accountTokenIssuedAt ?? this.accountTokenIssuedAt,
      accountTokenExpiresAt:
          accountTokenExpiresAt ?? this.accountTokenExpiresAt,
      sessionId: sessionId,
      state: state ?? this.state,
      openedAt: openedAt,
      settledAt: settledAt ?? this.settledAt,
      closedAt: closedAt ?? this.closedAt,
    );
  }
}

/// Lançamento de consumo (`folio_charge`, spec §3).
class FolioCharge {
  FolioCharge({
    required this.chargeRef,
    required this.folioRef,
    required this.placeId,
    required this.sessionId,
    required this.kind,
    required this.label,
    required this.qty,
    required this.unitAmountCents,
    int? amountCents,
    this.subfolioRef,
    required this.serviceDate,
    required this.source,
    this.orderRef,
    this.state = ChargeState.posted,
    this.voidedAt,
    this.voidReason,
    this.voidedBy,
    required this.postedAt,
  }) : amountCents = amountCents ?? qty * unitAmountCents {
    if (qty < 1 || unitAmountCents < 0) {
      throw FolioConflict(
        'CHARGE_AMOUNT_MISMATCH',
        422,
        message: 'qty/unit_amount_cents fora do domínio',
      );
    }
    // amount_cents é derivado pelo servidor (§3/D5): divergência rejeita.
    if (this.amountCents != qty * unitAmountCents) {
      throw FolioConflict('CHARGE_AMOUNT_MISMATCH', 422);
    }
    if (label.length > 80) {
      throw FolioConflict(
        'CHARGE_AMOUNT_MISMATCH',
        422,
        message: 'label acima de 80 caracteres',
      );
    }
  }

  final String chargeRef;

  /// Folio atualmente atribuído — muda só via `charge.transferred` (§6.3).
  final String folioRef;
  final String placeId;
  final String sessionId;
  final ChargeKind kind;
  final String label;
  final int qty;
  final int unitAmountCents;

  /// Derivado: `qty × unitAmountCents`. Nunca digitado.
  final int amountCents;
  final String? subfolioRef;

  /// Dia civil BRT do consumo (`YYYY-MM-DD`).
  final String serviceDate;
  final ChargeSource source;
  final String? orderRef;
  final ChargeState state;
  final DateTime? voidedAt;
  final String? voidReason;
  final String? voidedBy;
  final DateTime postedAt;

  bool get isPosted => state == ChargeState.posted;

  /// Evento compensatório de transferência (§6.3): mesmo charge, novo folio.
  FolioCharge transferredTo(String agencyFolioRef) =>
      _copy(folioRef: agencyFolioRef);

  /// Evento compensatório de estorno (§6.5): sai do somatório do saldo.
  FolioCharge voided({
    required DateTime at,
    required String reason,
    required String by,
  }) {
    if (!isPosted) {
      throw FolioConflict('CHARGE_NOT_POSTED', 409, entityId: chargeRef);
    }
    return _copy(
      state: ChargeState.voided,
      voidedAt: at,
      voidReason: reason,
      voidedBy: by,
    );
  }

  /// Correção auditável (§6.6): permanece `posted`, recomputa o derivado.
  FolioCharge corrected({
    String? label,
    int? qty,
    int? unitAmountCents,
    String? subfolioRef,
    bool clearSubfolio = false,
    ChargeKind? kind,
    String? serviceDate,
  }) {
    if (!isPosted) {
      throw FolioConflict('CHARGE_NOT_POSTED', 409, entityId: chargeRef);
    }
    return FolioCharge(
      chargeRef: chargeRef,
      folioRef: folioRef,
      placeId: placeId,
      sessionId: sessionId,
      kind: kind ?? this.kind,
      label: label ?? this.label,
      qty: qty ?? this.qty,
      unitAmountCents: unitAmountCents ?? this.unitAmountCents,
      subfolioRef: clearSubfolio ? null : (subfolioRef ?? this.subfolioRef),
      serviceDate: serviceDate ?? this.serviceDate,
      source: source,
      orderRef: orderRef,
      state: state,
      postedAt: postedAt,
    );
  }

  FolioCharge _copy({
    String? folioRef,
    ChargeState? state,
    DateTime? voidedAt,
    String? voidReason,
    String? voidedBy,
  }) {
    return FolioCharge(
      chargeRef: chargeRef,
      folioRef: folioRef ?? this.folioRef,
      placeId: placeId,
      sessionId: sessionId,
      kind: kind,
      label: label,
      qty: qty,
      unitAmountCents: unitAmountCents,
      subfolioRef: subfolioRef,
      serviceDate: serviceDate,
      source: source,
      orderRef: orderRef,
      state: state ?? this.state,
      voidedAt: voidedAt ?? this.voidedAt,
      voidReason: voidReason ?? this.voidReason,
      voidedBy: voidedBy ?? this.voidedBy,
      postedAt: postedAt,
    );
  }
}

/// Encomenda de refeição (`meal_order`, spec §4).
class MealOrder {
  MealOrder({
    required this.orderRef,
    required this.folioRef,
    required this.placeId,
    this.sessionId,
    required this.service,
    required this.serviceDate,
    required this.covers,
    this.itemLabel,
    this.unitAmountCents,
    required this.cutoffAt,
    this.notes,
    required this.source,
    this.state = MealOrderState.placed,
    required this.placedAt,
    this.confirmedAt,
    this.cancelledAt,
    this.fulfilledAt,
  }) {
    if (covers < 1) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'covers deve ser >= 1',
      );
    }
    // D4: canal público não abre sessão de monitoramento.
    if (source == MealOrderSource.touristQr && sessionId != null) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'tourist_qr não carrega session_id (D4)',
      );
    }
    if (source == MealOrderSource.appTablet &&
        (sessionId == null || sessionId!.isEmpty)) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'app_tablet exige session_id',
      );
    }
    if (unitAmountCents != null && unitAmountCents! < 0) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'unit_amount_cents negativo',
      );
    }
    if (itemLabel != null && itemLabel!.length > 80) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'item_label acima de 80 caracteres',
      );
    }
    if (notes != null && notes!.length > 200) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'notes acima de 200 caracteres',
      );
    }
  }

  final String orderRef;
  final String folioRef;
  final String placeId;
  final String? sessionId;
  final MealService service;

  /// Dia civil BRT do serviço (`YYYY-MM-DD`).
  final String serviceDate;

  /// Quantos pratos preparar — o dado da cozinha (§4).
  final int covers;
  final String? itemLabel;
  final int? unitAmountCents;

  /// Derivado no `order.placed` a partir do cutoff do place (§6.8).
  final DateTime cutoffAt;
  final String? notes;
  final MealOrderSource source;
  final MealOrderState state;
  final DateTime placedAt;
  final DateTime? confirmedAt;
  final DateTime? cancelledAt;
  final DateTime? fulfilledAt;

  bool get isOpen =>
      state == MealOrderState.placed || state == MealOrderState.confirmed;

  /// Valor projetado do pedido (`covers × unit_amount_cents`); refeição
  /// inclusa no pacote (`null`/`0`) projeta zero (§4).
  int get projectedAmountCents => covers * (unitAmountCents ?? 0);

  /// `placed → confirmed` (§6.8): a cozinha garante os covers. Repetir a
  /// confirmação é replay seguro (devolve o mesmo estado); confirmar
  /// pedido terminal rejeita `ORDER_NOT_PLACED`.
  MealOrder confirmed({required DateTime at}) {
    if (state == MealOrderState.confirmed) return this;
    if (state != MealOrderState.placed) {
      throw FolioConflict('ORDER_NOT_PLACED', 409, entityId: orderRef);
    }
    return _copy(state: MealOrderState.confirmed, confirmedAt: at);
  }

  /// `placed|confirmed → cancelled` (§6.8). Cancelar de novo é replay
  /// seguro; `fulfilled` não cancela — o caminho é `charge.void`.
  MealOrder cancelled({required DateTime at}) {
    if (state == MealOrderState.cancelled) return this;
    if (state == MealOrderState.fulfilled) {
      throw FolioConflict('ORDER_ALREADY_FULFILLED', 409, entityId: orderRef);
    }
    return _copy(state: MealOrderState.cancelled, cancelledAt: at);
  }

  /// `confirmed → fulfilled` (§6.8). A cascata para `folio_charge` é do
  /// comando; aqui só a transição da máquina §7.3.
  MealOrder fulfilled({required DateTime at}) {
    if (state == MealOrderState.fulfilled) return this;
    if (state != MealOrderState.confirmed) {
      throw FolioConflict('ORDER_NOT_CONFIRMED', 409, entityId: orderRef);
    }
    return _copy(state: MealOrderState.fulfilled, fulfilledAt: at);
  }

  MealOrder _copy({
    MealOrderState? state,
    DateTime? confirmedAt,
    DateTime? cancelledAt,
    DateTime? fulfilledAt,
  }) {
    return MealOrder(
      orderRef: orderRef,
      folioRef: folioRef,
      placeId: placeId,
      sessionId: sessionId,
      service: service,
      serviceDate: serviceDate,
      covers: covers,
      itemLabel: itemLabel,
      unitAmountCents: unitAmountCents,
      cutoffAt: cutoffAt,
      notes: notes,
      source: source,
      state: state ?? this.state,
      placedAt: placedAt,
      confirmedAt: confirmedAt ?? this.confirmedAt,
      cancelledAt: cancelledAt ?? this.cancelledAt,
      fulfilledAt: fulfilledAt ?? this.fulfilledAt,
    );
  }
}

/// Parcela de acerto já existente (`payment` com `linked_ref=fol_*`, §5).
/// Só o necessário para derivar o saldo; nenhum comando novo de pagamento.
class FolioSettlement {
  const FolioSettlement({
    required this.folioRef,
    required this.amountCents,
    required this.settled,
  });

  final String folioRef;
  final int amountCents;

  /// `payment.authorized` pendente não abate o saldo (§5).
  final bool settled;
}

/// Saldo derivado do folio (§1.3).
///
/// Considera apenas charges `posted` **atualmente atribuídos** ao
/// [folioRef] — após `charge.transferred`/`corrected`/`voided`, o valor
/// sai do somatório do folio de origem — menos payments settled.
int folioBalanceCents({
  required String folioRef,
  required Iterable<FolioCharge> charges,
  Iterable<FolioSettlement> settlements = const [],
}) {
  var balance = 0;
  for (final charge in charges) {
    if (charge.folioRef == folioRef && charge.isPosted) {
      balance += charge.amountCents;
    }
  }
  for (final settlement in settlements) {
    if (settlement.folioRef == folioRef && settlement.settled) {
      balance -= settlement.amountCents;
    }
  }
  return balance;
}

/// Totais por subconta para o extrato (§2.1); saldo é do folio inteiro.
/// Chave `null` = conta principal da estadia.
Map<String?, int> folioSubfolioTotalsCents({
  required String folioRef,
  required Iterable<FolioCharge> charges,
}) {
  final totals = <String?, int>{};
  for (final charge in charges) {
    if (charge.folioRef != folioRef || !charge.isPosted) continue;
    totals.update(
      charge.subfolioRef,
      (value) => value + charge.amountCents,
      ifAbsent: () => charge.amountCents,
    );
  }
  return totals;
}

/// Serialização para PocketBase/outbox e persistência local (Incremento 2).
///
/// O `id` do record é o próprio ref do cliente (`fol_*`/`chg_*`/`ord_*`,
/// ≤15 chars): o upsert da outbox endereça o record por `entity_id`, e a
/// chave natural da spec é o ref — um só identificador, sem mapa paralelo.
/// Campos nulos são omitidos (PocketBase trata ausência como vazio).
extension GuestFolioJson on GuestFolio {
  Map<String, dynamic> toJson() => {
    'id': folioRef,
    'folio_ref': folioRef,
    'place_id': placeId,
    'kind': kind.wire,
    if (reservationRef != null) 'reservation_ref': reservationRef,
    if (agencyRef != null) 'agency_ref': agencyRef,
    if (period != null) 'period': period,
    if (roomLabel != null) 'room_label': roomLabel,
    'subfolios': subfolios,
    if (creditLimitCents != null) 'credit_limit_cents': creditLimitCents,
    if (accountTokenVerifier != null)
      'account_token_verifier': accountTokenVerifier,
    if (accountTokenIssuedAt != null)
      'account_token_issued_at': accountTokenIssuedAt!
          .toUtc()
          .toIso8601String(),
    if (accountTokenExpiresAt != null)
      'account_token_expires_at': accountTokenExpiresAt!
          .toUtc()
          .toIso8601String(),
    'session_id': sessionId,
    'state': state.wire,
    'opened_at': openedAt.toUtc().toIso8601String(),
    if (settledAt != null) 'settled_at': settledAt!.toUtc().toIso8601String(),
    if (closedAt != null) 'closed_at': closedAt!.toUtc().toIso8601String(),
  };

  static GuestFolio fromJson(Map<String, dynamic> json) {
    DateTime? parseDate(String key) {
      final raw = json[key];
      // tryParse: data malformada (ex.: issued_at corrompido) vira null
      // e o Hub decide fail-closed — não derruba a projeção local.
      return raw is String && raw.isNotEmpty
          ? DateTime.tryParse(raw)?.toUtc()
          : null;
    }

    return GuestFolio(
      folioRef: json['folio_ref'] as String,
      placeId: json['place_id'] as String,
      kind: FolioKind.values.byName(json['kind'] as String),
      reservationRef: json['reservation_ref'] as String?,
      agencyRef: json['agency_ref'] as String?,
      period: json['period'] as String?,
      roomLabel: json['room_label'] as String?,
      subfolios: ((json['subfolios'] as List?) ?? const [])
          .map((e) => e.toString())
          .toList(),
      creditLimitCents: (json['credit_limit_cents'] as num?)?.toInt(),
      accountTokenVerifier: json['account_token_verifier'] as String?,
      accountTokenIssuedAt: parseDate('account_token_issued_at'),
      accountTokenExpiresAt: parseDate('account_token_expires_at'),
      sessionId: json['session_id'] as String,
      state: switch (json['state'] as String) {
        'settled' => FolioState.settled,
        'closed_unpaid' => FolioState.closedUnpaid,
        'transferred' => FolioState.transferred,
        _ => FolioState.open,
      },
      openedAt: parseDate('opened_at') ?? DateTime.utc(1970),
      settledAt: parseDate('settled_at'),
      closedAt: parseDate('closed_at'),
    );
  }
}

extension FolioChargeJson on FolioCharge {
  Map<String, dynamic> toJson() => {
    'id': chargeRef,
    'charge_ref': chargeRef,
    'folio_ref': folioRef,
    'place_id': placeId,
    'session_id': sessionId,
    'kind': kind.wire,
    'label': label,
    'qty': qty,
    'unit_amount_cents': unitAmountCents,
    'amount_cents': amountCents,
    if (subfolioRef != null) 'subfolio_ref': subfolioRef,
    'service_date': serviceDate,
    'source': source.wire,
    if (orderRef != null) 'order_ref': orderRef,
    'state': state.name,
    if (voidedAt != null) 'voided_at': voidedAt!.toUtc().toIso8601String(),
    if (voidReason != null) 'void_reason': voidReason,
    if (voidedBy != null) 'voided_by': voidedBy,
    'posted_at': postedAt.toUtc().toIso8601String(),
  };

  static FolioCharge fromJson(Map<String, dynamic> json) {
    DateTime? parseDate(String key) {
      final raw = json[key];
      return raw is String && raw.isNotEmpty ? DateTime.parse(raw) : null;
    }

    return FolioCharge(
      chargeRef: json['charge_ref'] as String,
      folioRef: json['folio_ref'] as String,
      placeId: json['place_id'] as String,
      sessionId: json['session_id'] as String,
      kind: ChargeKind.values.byName(json['kind'] as String),
      label: json['label'] as String,
      qty: (json['qty'] as num).toInt(),
      unitAmountCents: (json['unit_amount_cents'] as num).toInt(),
      amountCents: (json['amount_cents'] as num?)?.toInt(),
      subfolioRef: json['subfolio_ref'] as String?,
      serviceDate: json['service_date'] as String,
      source: json['source'] == 'kitchen'
          ? ChargeSource.kitchen
          : ChargeSource.appTablet,
      orderRef: json['order_ref'] as String?,
      state: json['state'] == 'voided'
          ? ChargeState.voided
          : ChargeState.posted,
      voidedAt: parseDate('voided_at'),
      voidReason: json['void_reason'] as String?,
      voidedBy: json['voided_by'] as String?,
      postedAt: parseDate('posted_at') ?? DateTime.utc(1970),
    );
  }
}

extension MealOrderJson on MealOrder {
  Map<String, dynamic> toJson() => {
    'id': orderRef,
    'order_ref': orderRef,
    'folio_ref': folioRef,
    'place_id': placeId,
    if (sessionId != null) 'session_id': sessionId,
    'service': service.wire,
    'service_date': serviceDate,
    'covers': covers,
    if (itemLabel != null) 'item_label': itemLabel,
    if (unitAmountCents != null) 'unit_amount_cents': unitAmountCents,
    'cutoff_at': cutoffAt.toUtc().toIso8601String(),
    if (notes != null) 'notes': notes,
    'source': source.wire,
    'state': state.name,
    'placed_at': placedAt.toUtc().toIso8601String(),
    if (confirmedAt != null)
      'confirmed_at': confirmedAt!.toUtc().toIso8601String(),
    if (cancelledAt != null)
      'cancelled_at': cancelledAt!.toUtc().toIso8601String(),
    if (fulfilledAt != null)
      'fulfilled_at': fulfilledAt!.toUtc().toIso8601String(),
  };

  static MealOrder fromJson(Map<String, dynamic> json) {
    DateTime? parseDate(String key) {
      final raw = json[key];
      return raw is String && raw.isNotEmpty ? DateTime.parse(raw) : null;
    }

    return MealOrder(
      orderRef: json['order_ref'] as String,
      folioRef: json['folio_ref'] as String,
      placeId: json['place_id'] as String,
      sessionId: json['session_id'] as String?,
      service: MealService.values.byName(json['service'] as String),
      serviceDate: json['service_date'] as String,
      covers: (json['covers'] as num).toInt(),
      itemLabel: json['item_label'] as String?,
      unitAmountCents: (json['unit_amount_cents'] as num?)?.toInt(),
      cutoffAt: parseDate('cutoff_at') ?? DateTime.utc(1970),
      notes: json['notes'] as String?,
      source: json['source'] == 'tourist_qr'
          ? MealOrderSource.touristQr
          : MealOrderSource.appTablet,
      state: MealOrderState.values.byName(json['state'] as String),
      placedAt: parseDate('placed_at') ?? DateTime.utc(1970),
      confirmedAt: parseDate('confirmed_at'),
      cancelledAt: parseDate('cancelled_at'),
      fulfilledAt: parseDate('fulfilled_at'),
    );
  }
}

/// Chaves naturais e conflitos nomeados da fundação (§2, §6.1, §6.4, §6.7).
///
/// Espelha os índices únicos da migration para rejeitar cedo no cliente
/// (offline-first) com o mesmo código que o servidor devolveria.
abstract final class FolioNaturalKeys {
  /// Um folio `open` por estadia / por `(agency_ref, period)` (§2).
  static void ensureFolioCanOpen(
    GuestFolio candidate,
    Iterable<GuestFolio> existing,
  ) {
    for (final folio in existing) {
      if (!folio.isOpen || folio.folioRef == candidate.folioRef) continue;
      final sameStay =
          candidate.kind == FolioKind.stay &&
          folio.kind == FolioKind.stay &&
          folio.reservationRef == candidate.reservationRef;
      final sameAgency =
          candidate.kind == FolioKind.agency &&
          folio.kind == FolioKind.agency &&
          folio.agencyRef == candidate.agencyRef &&
          folio.period == candidate.period;
      if (sameStay || sameAgency) {
        throw FolioConflict(
          'FOLIO_ALREADY_OPEN',
          409,
          entityId: folio.folioRef,
        );
      }
    }
  }

  /// `charge_ref` é chave natural do cliente (§6.4).
  static void ensureChargeRefAvailable(
    String chargeRef,
    Iterable<FolioCharge> existing,
  ) {
    for (final charge in existing) {
      if (charge.chargeRef == chargeRef) {
        throw FolioConflict(
          'CHARGE_REF_ALREADY_EXISTS',
          409,
          entityId: charge.chargeRef,
        );
      }
    }
  }

  /// `order_ref` é chave natural do cliente (§6.7).
  static void ensureOrderRefAvailable(
    String orderRef,
    Iterable<MealOrder> existing,
  ) {
    for (final order in existing) {
      if (order.orderRef == orderRef) {
        throw FolioConflict(
          'ORDER_REF_ALREADY_EXISTS',
          409,
          entityId: order.orderRef,
        );
      }
    }
  }

  /// `subfolio_ref` precisa existir no folio (§2.1/§6.4).
  static void ensureSubfolioExists(GuestFolio folio, String? subfolioRef) {
    if (subfolioRef == null) return;
    if (!folio.subfolios.contains(subfolioRef)) {
      throw FolioConflict('SUBFOLIO_NOT_FOUND', 409, entityId: folio.folioRef);
    }
  }

  /// `folio.transfer` bloqueia com pedido aberto na origem (§6.3).
  static void ensureNoPendingOrder(
    String folioRef,
    Iterable<MealOrder> orders,
  ) {
    for (final order in orders) {
      if (order.folioRef == folioRef && order.isOpen) {
        throw FolioConflict('ORDER_PENDING', 409, entityId: order.orderRef);
      }
    }
  }
}
