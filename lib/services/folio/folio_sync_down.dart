/// Sync-down multi-tablet do folio (issue #320, FOL-01).
///
/// Fecha a janela cega do Incremento 2: o tablet B baixa do PocketBase os
/// folios abertos (e os terminais recentes) e os charges do atrativo
/// ativo e funde na projeção local (`FolioLocalStore`), sem reiniciar o
/// app. Segue o padrão de `lib/services/sync/peer_pull.dart` (MULTI-01):
/// pull periódico por `place_id`, fusão que nunca regride estado e
/// mudança local ainda na outbox não é sobrescrita por remoto do mesmo
/// estágio.
///
/// Escopo SEC-3: toda consulta filtra `place_id = {:p}` (as regras da
/// collection já restringem a conta vinculada ao próprio place; o filtro
/// do cliente é a segunda trava) e linhas de outro place são ignoradas
/// mesmo se o servidor as devolver.
///
/// Janela: folios `open` de qualquer idade + terminais atualizados nos
/// últimos [FolioSyncDown.recentWindow] (para o fechamento propagar e o
/// outro tablet parar de aceitar lançamento); charges de todos os folios
/// baixados (saldo completo do folio aberto, mesmo antigo) + charges
/// atualizados na janela (void/transferência recentes). A janela cobre
/// com folga a estadia (≤5 noites; token `/conta` vence em 24h, LGPD-9) e a competência
/// mensal da conta de agência.
///
/// Convergência de duplicata: dois tablets offline podem abrir folio
/// para a mesma estadia/agência. O índice único do servidor barra o
/// segundo create; aqui, ao baixar o folio vigente, o duplicado local
/// que nunca chegou ao servidor é encerrado como `transferred`, seus
/// charges são reatribuídos ao vigente (nenhum lançamento se perde) e a
/// op pendente do duplicado é descartada. Se os dois já estão no
/// servidor (replay com ACK perdido ou índice contornado), vence o
/// criado primeiro no servidor e o perdedor é transferido com upload
/// da convergência. Charge lançado offline em folio que fechou no outro
/// tablet não é apagado: consumo real não some — ele sobe na outbox e a
/// divergência aparece no saldo/extrato para o fechamento tratar.
library;

import 'dart:convert';

import '../../models/folio.dart';
import '../../models/payment.dart';

/// `(collection, filter, params)` → registros como mapas (com `id`).
/// Mesmo contrato de `RemoteFetch` do peer pull de visits.
typedef FolioRemoteFetch = Future<List<Map<String, dynamic>>> Function(
  String collection,
  String filter,
  Map<String, dynamic> params,
);

/// Mutação de convergência a registrar na outbox (charge reatribuído ou
/// folio duplicado encerrado). O provider traduz para `SyncMutation`.
class FolioSyncMutation {
  const FolioSyncMutation(this.entityType, this.entityId, this.payload);

  final String entityType;
  final String entityId;
  final Map<String, dynamic> payload;
}

class FolioSyncDownResult {
  const FolioSyncDownResult({
    this.foliosInserted = 0,
    this.foliosReplaced = 0,
    this.chargesInserted = 0,
    this.chargesReplaced = 0,
    this.paymentsInserted = 0,
    this.paymentsReplaced = 0,
    this.paymentsUnavailable = false,
    this.keptPending = 0,
    this.convergedDuplicates = 0,
    this.discardedPending = 0,
    this.conflicts = 0,
    this.skipped = 0,
  });

  final int foliosInserted;
  final int foliosReplaced;
  final int chargesInserted;
  final int chargesReplaced;

  /// Parcelas do settlement baixadas/mescladas (inc. 4): sem elas o
  /// segundo tablet não enxerga o acerto e cobraria de novo.
  final int paymentsInserted;
  final int paymentsReplaced;

  /// Collection `payments` inacessível neste ciclo (ex.: migration do
  /// inc. 4 ainda não aplicada no servidor): folios/charges baixam
  /// normalmente e as parcelas tentam de novo no próximo pull — app
  /// novo contra servidor antigo não pode quebrar o sync-down inteiro.
  final bool paymentsUnavailable;

  /// Remotos do mesmo estágio ignorados para não sobrescrever mutação
  /// local ainda pendente na outbox.
  final int keptPending;

  /// Folios duplicados (mesma chave natural) convergidos ao vigente.
  final int convergedDuplicates;

  /// Ops pendentes descartadas porque o remoto terminal/voided venceu
  /// (reenviá-las ressuscitaria o estado antigo no servidor).
  final int discardedPending;

  /// Duplicatas sem vencedor determinável (ex.: dois folios locais que
  /// ainda não chegaram ao servidor) — ficam para o próximo ciclo.
  final int conflicts;

  /// Linhas remotas malformadas ou de outro place, ignoradas sem travar
  /// o restante do pull.
  final int skipped;

  bool get changed =>
      foliosInserted +
          foliosReplaced +
          chargesInserted +
          chargesReplaced +
          paymentsInserted +
          paymentsReplaced +
          convergedDuplicates +
          discardedPending >
      0;
}

class FolioSyncDown {
  FolioSyncDown({
    required FolioRemoteFetch fetch,
    required List<GuestFolio> Function() folios,
    required List<FolioCharge> Function() charges,
    required Future<void> Function(GuestFolio folio) saveFolio,
    required Future<void> Function(FolioCharge charge) saveCharge,
    List<Payment> Function()? payments,
    Future<void> Function(Payment payment)? savePayment,
    required Future<Set<String>> Function() pendingEntityIds,
    required Future<void> Function(String entityType, String entityId)
    discardPending,
    required Future<void> Function(List<FolioSyncMutation> mutations)
    recordMutations,
    DateTime Function()? clock,
  }) : _fetch = fetch,
       _folios = folios,
       _charges = charges,
       _saveFolio = saveFolio,
       _saveCharge = saveCharge,
       _payments = payments,
       _savePayment = savePayment,
       _pendingEntityIds = pendingEntityIds,
       _discardPending = discardPending,
       _recordMutations = recordMutations,
       _clock = clock ?? (() => DateTime.now().toUtc());

  final FolioRemoteFetch _fetch;
  final List<GuestFolio> Function() _folios;
  final List<FolioCharge> Function() _charges;
  final Future<void> Function(GuestFolio folio) _saveFolio;
  final Future<void> Function(FolioCharge charge) _saveCharge;
  final List<Payment> Function()? _payments;
  final Future<void> Function(Payment payment)? _savePayment;
  final Future<Set<String>> Function() _pendingEntityIds;
  final Future<void> Function(String entityType, String entityId)
  _discardPending;
  final Future<void> Function(List<FolioSyncMutation> mutations)
  _recordMutations;
  final DateTime Function() _clock;

  static const entityGuestFolio = 'guest_folio';
  static const entityFolioCharge = 'folio_charge';
  static const entityPayment = 'payment';

  /// Janela de terminais/voids recentes (ver doc da biblioteca).
  static const recentWindow = Duration(days: 35);

  /// Refs por consulta de charges — filtro `folio_ref = {:f0} || ...`
  /// em lotes para não estourar o tamanho da query.
  static const _chargeRefChunk = 50;

  static String _sinceParam(DateTime now) {
    final start = now.toUtc().subtract(recentWindow);
    String two(int v) => v.toString().padLeft(2, '0');
    return '${start.year}-${two(start.month)}-${two(start.day)} '
        '${two(start.hour)}:${two(start.minute)}:00.000Z';
  }

  /// Baixa e funde folios/charges de [placeId]. Sem place ativo é no-op
  /// e nem consulta o servidor. Falha de rede propaga para o chamador
  /// (o provider registra e o próximo ciclo tenta de novo); a fusão
  /// parcial é idempotente.
  Future<FolioSyncDownResult> pull(String placeId) async {
    if (placeId.trim().isEmpty) return const FolioSyncDownResult();
    final since = _sinceParam(_clock());

    var skipped = 0;
    final folioRows = await _fetch(
      entityGuestFolio,
      'place_id = {:p} && (state = "open" || updated >= {:since})',
      {'p': placeId, 'since': since},
    );
    final remoteFolios = <String, GuestFolio>{};
    final remoteCreatedAt = <String, DateTime>{};
    for (final row in folioRows) {
      final folio = folioFromRemoteRow(row, placeId: placeId);
      if (folio == null) {
        skipped++;
        continue;
      }
      remoteFolios[folio.folioRef] = folio;
      final created = _parseDate(row['created']);
      if (created != null) remoteCreatedAt[folio.folioRef] = created;
    }

    final remoteCharges = <String, FolioCharge>{};
    final refs = remoteFolios.keys.toList()..sort();
    final chunks = <List<String>>[
      if (refs.isEmpty) const [],
      for (var i = 0; i < refs.length; i += _chargeRefChunk)
        refs.sublist(
          i,
          i + _chargeRefChunk > refs.length ? refs.length : i + _chargeRefChunk,
        ),
    ];
    for (final chunk in chunks) {
      final params = <String, dynamic>{'p': placeId, 'since': since};
      final orRefs = StringBuffer();
      for (var i = 0; i < chunk.length; i++) {
        params['f$i'] = chunk[i];
        orRefs.write(' || folio_ref = {:f$i}');
      }
      final rows = await _fetch(
        entityFolioCharge,
        'place_id = {:p} && (updated >= {:since}$orRefs)',
        params,
      );
      for (final row in rows) {
        final charge = chargeFromRemoteRow(row, placeId: placeId);
        if (charge == null) {
          skipped++;
          continue;
        }
        remoteCharges[charge.chargeRef] = charge;
      }
    }

    // Payments dos folios baixados + atualizados na janela (inc. 4):
    // saldo do segundo tablet só fecha com as parcelas do primeiro.
    final remotePayments = <String, Payment>{};
    var paymentsUnavailable = false;
    if (_payments != null && _savePayment != null) {
      try {
        for (final chunk in chunks) {
          final params = <String, dynamic>{'p': placeId, 'since': since};
          final orRefs = StringBuffer();
          for (var i = 0; i < chunk.length; i++) {
            params['f$i'] = chunk[i];
            orRefs.write(' || linked_ref = {:f$i}');
          }
          final rows = await _fetch(
            'payments',
            'place_id = {:p} && (updated >= {:since}$orRefs)',
            params,
          );
          for (final row in rows) {
            final payment = paymentFromRemoteRow(row, placeId: placeId);
            if (payment == null) {
              skipped++;
              continue;
            }
            remotePayments[payment.paymentRef] = payment;
          }
        }
      } catch (_) {
        paymentsUnavailable = true;
        remotePayments.clear();
      }
    }

    // Pendências lidas depois do fetch: mutação registrada durante a
    // consulta entra na proteção e não é sobrescrita pela fusão.
    final pending = await _pendingEntityIds();

    var foliosInserted = 0, foliosReplaced = 0;
    var chargesInserted = 0, chargesReplaced = 0;
    var paymentsInserted = 0, paymentsReplaced = 0;
    var keptPending = 0, discardedPending = 0;

    final localFolios = {for (final f in _folios()) f.folioRef: f};
    for (final remote in remoteFolios.values) {
      final local = localFolios[remote.folioRef];
      if (local == null) {
        await _saveFolio(remote);
        foliosInserted++;
        continue;
      }
      if (_folioEquals(local, remote)) continue;
      final remoteTerminal = !remote.isOpen;
      final localTerminal = !local.isOpen;
      if (localTerminal && !remoteTerminal) continue; // nunca regride
      if (pending.contains(remote.folioRef) &&
          !(remoteTerminal && !localTerminal)) {
        // Mesmo estágio (ou dois terminais): a mutação local pendente
        // vence até subir; o próximo pull converge. Terminal remoto
        // sobre folio local aberto vence sempre — é o que faz o outro
        // tablet parar de aceitar lançamento.
        keptPending++;
        continue;
      }
      await _saveFolio(remote);
      foliosReplaced++;
      if (pending.contains(remote.folioRef)) {
        await _discardPending(entityGuestFolio, remote.folioRef);
        discardedPending++;
      }
    }

    final localCharges = {for (final c in _charges()) c.chargeRef: c};
    for (final remote in remoteCharges.values) {
      final local = localCharges[remote.chargeRef];
      if (local == null) {
        await _saveCharge(remote);
        chargesInserted++;
        continue;
      }
      if (_chargeEquals(local, remote)) continue;
      final remoteVoided = !remote.isPosted;
      final localVoided = !local.isPosted;
      if (localVoided && !remoteVoided) continue; // void não regride
      if (pending.contains(remote.chargeRef) &&
          !(remoteVoided && !localVoided)) {
        keptPending++;
        continue;
      }
      await _saveCharge(remote);
      chargesReplaced++;
      if (pending.contains(remote.chargeRef)) {
        await _discardPending(entityFolioCharge, remote.chargeRef);
        discardedPending++;
      }
    }

    if (_payments != null && _savePayment != null) {
      final localPayments = {for (final p in _payments()) p.paymentRef: p};
      for (final remote in remotePayments.values) {
        final local = localPayments[remote.paymentRef];
        if (local == null) {
          await _savePayment(remote);
          paymentsInserted++;
          continue;
        }
        if (_paymentEquals(local, remote)) continue;
        // Estado nunca regride: authorized < settled < refunded/voided;
        // estorno parcial (mesmo settled, refunded maior) também vence.
        final remoteWins =
            _paymentRank(remote) > _paymentRank(local) ||
            (_paymentRank(remote) == _paymentRank(local) &&
                remote.refundedAmountCents > local.refundedAmountCents);
        if (!remoteWins) continue;
        if (pending.contains(remote.paymentRef) &&
            _paymentRank(remote) == _paymentRank(local)) {
          keptPending++;
          continue;
        }
        await _savePayment(remote);
        paymentsReplaced++;
        if (pending.contains(remote.paymentRef)) {
          await _discardPending(entityPayment, remote.paymentRef);
          discardedPending++;
        }
      }
    }

    final convergence = await _convergeDuplicates(
      placeId: placeId,
      remoteFolios: remoteFolios,
      remoteCreatedAt: remoteCreatedAt,
    );

    return FolioSyncDownResult(
      foliosInserted: foliosInserted,
      foliosReplaced: foliosReplaced,
      chargesInserted: chargesInserted,
      chargesReplaced: chargesReplaced,
      paymentsInserted: paymentsInserted,
      paymentsReplaced: paymentsReplaced,
      paymentsUnavailable: paymentsUnavailable,
      keptPending: keptPending,
      convergedDuplicates: convergence.converged,
      discardedPending: discardedPending + convergence.discarded,
      conflicts: convergence.conflicts,
      skipped: skipped,
    );
  }

  /// Um folio `open` por chave natural (§2): stay por `reservation_ref`,
  /// agency por `(agency_ref, period)`, sempre dentro do place baixado.
  Future<({int converged, int discarded, int conflicts})> _convergeDuplicates({
    required String placeId,
    required Map<String, GuestFolio> remoteFolios,
    required Map<String, DateTime> remoteCreatedAt,
  }) async {
    final groups = <String, List<GuestFolio>>{};
    for (final folio in _folios()) {
      if (!folio.isOpen || folio.placeId != placeId) continue;
      final key = switch (folio.kind) {
        FolioKind.stay =>
          (folio.reservationRef?.isNotEmpty ?? false)
              ? 'stay:${folio.reservationRef}'
              : null,
        FolioKind.agency =>
          (folio.agencyRef?.isNotEmpty ?? false)
              ? 'agency:${folio.agencyRef}:${folio.period}'
              : null,
      };
      if (key != null) groups.putIfAbsent(key, () => []).add(folio);
    }

    var converged = 0, discarded = 0, conflicts = 0;
    final mutations = <FolioSyncMutation>[];

    for (final group in groups.values) {
      if (group.length < 2) continue;
      // Quem já está no servidor: os baixados agora e os locais cuja
      // existência o servidor confirma. Local ausente no servidor é o
      // duplicado que o índice único barraria — ele perde sempre, pois
      // o vigente é o que o servidor aceitou (FOLIO_ALREADY_OPEN).
      final onServer = <String, DateTime>{}; // folioRef → created
      final absent = <GuestFolio>[];
      final resolvedTerminalRefs = <String>{};
      for (final folio in group) {
        if (remoteFolios.containsKey(folio.folioRef)) {
          onServer[folio.folioRef] =
              remoteCreatedAt[folio.folioRef] ?? folio.openedAt;
          continue;
        }
        final verified = await _fetchFolioByRef(placeId, folio.folioRef);
        if (verified == null) {
          absent.add(folio);
        } else if (!verified.folio.isOpen) {
          // O servidor já encerrou este folio; a cópia local estava
          // velha além da janela. Aplica o terminal, sem mover charges.
          await _saveFolio(verified.folio);
          resolvedTerminalRefs.add(folio.folioRef);
        } else {
          onServer[folio.folioRef] =
              verified.createdAt ?? verified.folio.openedAt;
        }
      }
      if (onServer.isEmpty) {
        // Nenhum chegou ao servidor: sem vencedor determinável. O
        // primeiro a drenar vira o vigente no próximo pull.
        conflicts++;
        continue;
      }
      if (resolvedTerminalRefs.isNotEmpty &&
          absent.isEmpty &&
          onServer.length == 1) {
        continue; // era só cópia velha; nada a convergir
      }

      final winnerRef = onServer.entries.reduce((a, b) {
        final byCreated = a.value.compareTo(b.value);
        if (byCreated != 0) return byCreated < 0 ? a : b;
        return a.key.compareTo(b.key) <= 0 ? a : b;
      }).key;

      final now = _clock();
      for (final loser in group) {
        if (loser.folioRef == winnerRef) continue;
        if (resolvedTerminalRefs.contains(loser.folioRef)) continue;
        // Charges do perdedor migram ao vigente — lançamento offline
        // do outro tablet não se perde nem duplica (mesmo charge_ref).
        for (final charge in _charges()) {
          if (charge.folioRef != loser.folioRef) continue;
          final moved = charge.transferredTo(winnerRef);
          await _saveCharge(moved);
          mutations.add(
            FolioSyncMutation(
              entityFolioCharge,
              moved.chargeRef,
              moved.toJson(),
            ),
          );
        }
        // Parcelas do perdedor acompanham os charges ao vigente —
        // dinheiro já recebido não some do saldo do folio válido.
        if (_payments != null && _savePayment != null) {
          for (final payment in _payments()) {
            if (payment.linkedRef != loser.folioRef) continue;
            final moved = payment.relinkedTo(winnerRef);
            await _savePayment(moved);
            mutations.add(
              FolioSyncMutation(
                entityPayment,
                moved.paymentRef,
                moved.toJson(),
              ),
            );
          }
        }
        final transferred = loser.copyWith(
          state: FolioState.transferred,
          closedAt: now,
          accountTokenExpiresAt: loser.kind == FolioKind.stay
              ? now
              : loser.accountTokenExpiresAt,
        );
        await _saveFolio(transferred);
        if (onServer.containsKey(loser.folioRef)) {
          // Existe no servidor: o encerramento precisa subir para os
          // outros tablets convergirem também.
          mutations.add(
            FolioSyncMutation(
              entityGuestFolio,
              transferred.folioRef,
              transferred.toJson(),
            ),
          );
        } else {
          // Nunca existiu no servidor: descarta a op pendente em vez
          // de criar um folio terminal vazio lá.
          await _discardPending(entityGuestFolio, loser.folioRef);
          discarded++;
        }
        converged++;
      }
    }

    if (mutations.isNotEmpty) await _recordMutations(mutations);
    return (converged: converged, discarded: discarded, conflicts: conflicts);
  }

  Future<({GuestFolio folio, DateTime? createdAt})?> _fetchFolioByRef(
    String placeId,
    String folioRef,
  ) async {
    final rows = await _fetch(
      entityGuestFolio,
      'place_id = {:p} && folio_ref = {:r}',
      {'p': placeId, 'r': folioRef},
    );
    for (final row in rows) {
      final folio = folioFromRemoteRow(row, placeId: placeId);
      if (folio != null && folio.folioRef == folioRef) {
        return (folio: folio, createdAt: _parseDate(row['created']));
      }
    }
    return null;
  }
}

// ── Linha do PocketBase → domínio ─────────────────────────────────────
//
// O PocketBase devolve campo opcional vazio como `""` (texto/data),
// `0` (número) ou `null` (json) — diferente do JSON local, que omite
// nulos. Sem normalizar, um folio agency ganharia
// `account_token_verifier: ""` (inválido, §2) e todo folio sem teto
// ganharia `credit_limit_cents: 0`, bloqueando qualquer lançamento.
// `credit_limit_cents: 0` é, portanto, lido como "sem teto" no pull:
// o schema não distingue 0 de vazio, e teto zero não é configuração
// operacional (sem teto é `null`, §2/D8).

DateTime? _parseDate(Object? raw) =>
    raw is String && raw.isNotEmpty ? DateTime.tryParse(raw)?.toUtc() : null;

Map<String, dynamic> _normalized(
  Map<String, dynamic> row, {
  required String refKey,
  required List<String> optionalText,
}) {
  final json = Map<String, dynamic>.from(row);
  final ref = json[refKey];
  if (ref is! String || ref.isEmpty) json[refKey] = json['id'];
  for (final key in optionalText) {
    final value = json[key];
    if (value is String && value.isEmpty) json.remove(key);
  }
  return json;
}

/// `guest_folio` remoto → [GuestFolio]; `null` se malformado ou de
/// outro place (escopo SEC-3 também no cliente).
GuestFolio? folioFromRemoteRow(
  Map<String, dynamic> row, {
  required String placeId,
}) {
  if (row['place_id'] != placeId) return null;
  final json = _normalized(
    row,
    refKey: 'folio_ref',
    optionalText: const [
      'reservation_ref',
      'agency_ref',
      'period',
      'room_label',
      'account_token_verifier',
      'account_token_issued_at',
      'account_token_expires_at',
      'settled_at',
      'closed_at',
    ],
  );
  if ((json['credit_limit_cents'] as num?) == 0) {
    json.remove('credit_limit_cents');
  }
  if (json['subfolios'] == null) json['subfolios'] = const <String>[];
  try {
    return GuestFolioJson.fromJson(json);
  } catch (_) {
    return null;
  }
}

/// `folio_charge` remoto → [FolioCharge]; `null` se malformado ou de
/// outro place.
FolioCharge? chargeFromRemoteRow(
  Map<String, dynamic> row, {
  required String placeId,
}) {
  if (row['place_id'] != placeId) return null;
  final json = _normalized(
    row,
    refKey: 'charge_ref',
    optionalText: const [
      'subfolio_ref',
      'order_ref',
      'voided_at',
      'void_reason',
      'voided_by',
    ],
  );
  try {
    return FolioChargeJson.fromJson(json);
  } catch (_) {
    return null;
  }
}

// ── Igualdade semântica ───────────────────────────────────────────────
// Timestamps do PocketBase têm precisão de milissegundo; comparar o
// JSON cru marcaria "mudou" a cada pull e a UI repintaria sem motivo.

bool _sameInstant(DateTime? a, DateTime? b) {
  if (a == null || b == null) return a == null && b == null;
  return a.difference(b).abs() < const Duration(seconds: 1);
}

bool _folioEquals(GuestFolio a, GuestFolio b) =>
    a.folioRef == b.folioRef &&
    a.placeId == b.placeId &&
    a.kind == b.kind &&
    a.reservationRef == b.reservationRef &&
    a.agencyRef == b.agencyRef &&
    a.period == b.period &&
    a.roomLabel == b.roomLabel &&
    jsonEncode(a.subfolios) == jsonEncode(b.subfolios) &&
    a.creditLimitCents == b.creditLimitCents &&
    a.accountTokenVerifier == b.accountTokenVerifier &&
    _sameInstant(a.accountTokenIssuedAt, b.accountTokenIssuedAt) &&
    _sameInstant(a.accountTokenExpiresAt, b.accountTokenExpiresAt) &&
    a.sessionId == b.sessionId &&
    a.state == b.state &&
    _sameInstant(a.openedAt, b.openedAt) &&
    _sameInstant(a.settledAt, b.settledAt) &&
    _sameInstant(a.closedAt, b.closedAt);

bool _chargeEquals(FolioCharge a, FolioCharge b) =>
    a.chargeRef == b.chargeRef &&
    a.folioRef == b.folioRef &&
    a.placeId == b.placeId &&
    a.sessionId == b.sessionId &&
    a.kind == b.kind &&
    a.label == b.label &&
    a.qty == b.qty &&
    a.unitAmountCents == b.unitAmountCents &&
    a.amountCents == b.amountCents &&
    a.subfolioRef == b.subfolioRef &&
    a.serviceDate == b.serviceDate &&
    a.source == b.source &&
    a.orderRef == b.orderRef &&
    a.state == b.state &&
    _sameInstant(a.voidedAt, b.voidedAt) &&
    a.voidReason == b.voidReason &&
    a.voidedBy == b.voidedBy &&
    _sameInstant(a.postedAt, b.postedAt);

int _paymentRank(Payment payment) => switch (payment.state) {
  PaymentState.authorized => 0,
  PaymentState.settled => 1,
  PaymentState.refunded => 2,
  PaymentState.voided => 2,
};

bool _paymentEquals(Payment a, Payment b) =>
    a.linkedRef == b.linkedRef &&
    a.state == b.state &&
    a.amountCents == b.amountCents &&
    a.refundedAmountCents == b.refundedAmountCents &&
    a.methodRef == b.methodRef;

/// `payments` remoto → [Payment]; `null` se malformado ou de outro
/// place (escopo SEC-3 também no cliente).
Payment? paymentFromRemoteRow(
  Map<String, dynamic> row, {
  required String placeId,
}) {
  try {
    final json = _normalized(
      row,
      refKey: 'payment_ref',
      optionalText: const ['settled_at', 'refunded_at', 'voided_at'],
    );
    if (json['place_id'] != placeId) return null;
    if (json['refunded_amount_cents'] == null) {
      json['refunded_amount_cents'] = 0;
    }
    return Payment.fromJson(json);
  } catch (_) {
    return null;
  }
}
