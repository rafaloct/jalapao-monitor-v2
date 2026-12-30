import 'dart:convert';

import 'package:drift/drift.dart';
import 'package:hive/hive.dart';

import '../../db/outbox_store.dart';
import '../../db/print_job_store.dart';
import '../../models/daily_close.dart';
import '../../models/enterprise_receipt.dart';
import '../../models/reservation.dart';
import '../../utils/brt.dart';
import '../folio/folio_commands.dart' show FolioLocalStore;
import '../folio/folio_daily_close.dart';
import 'daily_close_report.dart';
import '../../utils/secure_id.dart';

/// `DailyCloseService` — fechamento diário com conciliação por
/// atrativo/empreendimento (RES-01, spec `docs/contracts/daily-close.md`
/// GH-88).
///
/// O fechamento é **artefato derivado** das collections locais do tablet
/// (reservations + receipts + fila física de impressão) — nenhum total é
/// digitado; números informados pela operação entram como
/// `close_divergence` declarada. A janela civil `close_date` é o dia de
/// Brasília 00:00→23:59:59.999 calculado por `utils/brt.dart`, sem depender
/// do fuso do aparelho (spec princípio 3).
///
/// `input_mode=legacy` sempre nesta fase (spec §11): as collections não
/// têm envelope canônico nem `server_timestamp` — degradação declarada
/// via finding `legacy_mode` em todo compute.
class DailyCloseService {
  final Box<Reservation> _reservationsBox;
  final Box<EnterpriseReceipt> _receiptsBox;
  final Box<DailyClose> _closesBox;
  final OutboxStore? _outbox;
  final PrintJobStore? _printJobs;

  /// Projeção local do folio (FOL-01 inc. 4): quando presente, o compute
  /// deriva o bloco `totals.folios`, soma os settlements do folio em
  /// `totals.payments` e emite `open_folio`/`folio_unpaid_exit`
  /// (folio.md §11). Ausente = fechamento legado sem folio.
  final FolioLocalStore? _folioStore;

  DailyCloseService({
    required Box<Reservation> reservationsBox,
    required Box<EnterpriseReceipt> receiptsBox,
    required Box<DailyClose> closesBox,
    OutboxStore? outbox,
    PrintJobStore? printJobs,
    FolioLocalStore? folioStore,
  }) : _reservationsBox = reservationsBox,
       _receiptsBox = receiptsBox,
       _closesBox = closesBox,
       _outbox = outbox,
       _printJobs = printJobs,
       _folioStore = folioStore;

  static const String specVersion = '0.1.0';

  /// Mapeia o método de cobrança da diária (PAY-6) para o `method_ref`
  /// opaco do catálogo de pagamentos — a conciliação separa o dinheiro
  /// que liquidou no gateway MP (`pm_mercado_pago`, bate com o extrato
  /// da conta MP) dos canais diretos do operador (dinheiro em caixa,
  /// PIX em chave própria) e do confirmado fora do gateway sem canal
  /// especificado (`pm_externo`).
  static String pmRefForDiariaMethod(String method) => switch (method) {
    'mp_link' => 'pm_mercado_pago',
    'external' => 'pm_externo',
    'dinheiro' => 'pm_dinheiro',
    'pix_externo' => 'pm_pix',
    _ => 'pm_outro',
  };

  static const divergenceKinds = {
    'cash_total',
    'pax_total',
    'unrecorded_sale',
    'unrecorded_entry',
    'offline_gap',
    'late_arrival_ack',
    'other',
    // FOL-01 inc. 4 (folio.md §11): consumo real não lançado e saldo
    // de folio baixado sem cobrança (autoridade de gerente).
    'unrecorded_charge',
    'folio_writeoff',
  };

  static const reopenTriggers = {
    'post_close_correction',
    'post_close_event',
    'audit',
    'declared_error',
  };

  /// `close_date` de uma **data civil** (ver `utils/brt.dart`). Para "hoje"
  /// use `brtToday()`, nunca `DateTime.now()`.
  static String closeDateOf(DateTime civil) => civilDayKey(civil);

  /// Revisão **vigente** (não `superseded`) do par `(place_id, close_date)`.
  DailyClose? currentFor(String placeId, String closeDate) {
    for (final c in _closesBox.values) {
      if (c.placeId == placeId &&
          c.closeDate == closeDate &&
          c.state != 'superseded') {
        return c;
      }
    }
    return null;
  }

  /// Histórico do atrativo: um fechamento por dia (vigente ou, se só
  /// houver substituídos, o último), mais recente primeiro.
  List<DailyClose> historyFor(String placeId) =>
      closeHistory(_closesBox.values, placeId);

  /// Cadeia completa de revisões do par — a trilha de reabertura
  /// consultável (aceite GH-88: snapshots `superseded` preservados).
  List<DailyClose> chainFor(String placeId, String closeDate) {
    return _closesBox.values
        .where((c) => c.placeId == placeId && c.closeDate == closeDate)
        .toList()
      ..sort((a, b) => a.revision.compareTo(b.revision));
  }

  /// `close.compute` — computa/recomputa o recorte derivado (spec §7.1).
  ///
  /// - primeiro compute do par cria `revision=1` em `computed`;
  /// - recompute sobre `computed` atualiza o rascunho (mesma `close_ref`);
  /// - sobre `attested` rejeita `CLOSE_ALREADY_ATTESTED` (reabrir antes);
  /// - sobre par só com `superseded` abre `revision = max+1`.
  Future<DailyClose> compute({
    required String placeId,
    required String closeDate,
  }) async {
    final current = currentFor(placeId, closeDate);
    if (current != null && current.state == 'attested') {
      throw StateError('CLOSE_ALREADY_ATTESTED');
    }

    // Janela do dia civil em Brasília, independente do fuso do aparelho.
    final windowStart = brtDayStart(DateTime.parse(closeDate));
    final windowEnd = windowStart.add(const Duration(days: 1));
    bool inWindow(DateTime? d) =>
        d != null && !d.isBefore(windowStart) && d.isBefore(windowEnd);

    // ── Fonte: reservas (projeção legado→visita, spec §11) ────────────
    final res = _reservationsBox.values
        .where((r) => r.placeId == placeId)
        .toList();
    final checkins = res.where((r) => inWindow(r.arrivalTime)).toList();
    final checkouts = res.where((r) => inWindow(r.exitTime)).toList();
    final stillOnSite = checkins.where((r) => r.status == 'no_local').toList();
    final cancelled = res
        .where((r) => r.status == 'cancelada' && inWindow(r.scheduledTime))
        .toList();
    final unpaid = checkouts
        .where(
          (r) => _receiptFor(r.id) == null && r.paymentMethodDiaria == null,
        )
        .toList();

    // ── Fonte: recibos emitidos na janela ─────────────────────────────
    // Só a série R (`document_kind=receipt`): a senha de fila (série S)
    // divide a caixa mas não é documento de venda — misturá-las infla
    // "emitidos" e embaralha a numeração das duas séries independentes.
    final placeReceipts = _receiptsBox.values
        .where((r) => r.placeId == placeId && r.documentKind == 'receipt')
        .toList();
    final receipts = placeReceipts.where((r) => inWindow(r.issuedAt)).toList();
    final issued = receipts.where((r) => r.state == 'issued').toList();
    final voided = placeReceipts.where((r) => inWindow(r.voidedAt)).toList();
    final courtesy = receipts.where((r) => r.channel == 'courtesy').toList();

    final payments = <String, Map<String, dynamic>>{};
    var settledCents = 0;
    for (final r in issued) {
      if (!r.hasPayment) continue;
      final method = r.paymentMethodRef ?? 'pm_desconhecido';
      final bucket = payments.putIfAbsent(
        method,
        () => {'count': 0, 'cents': 0},
      );
      bucket['count'] = (bucket['count'] as int) + 1;
      bucket['cents'] = (bucket['cents'] as int) + r.paymentAmountCents!;
      settledCents += r.paymentAmountCents!;
    }

    // PAY-6: diárias cobradas na janela entram na conciliação por método
    // — vivem na reservation (não têm receipt), senão o fechamento
    // subestima a receita do dia.
    var diariaCount = 0;
    for (final r in res) {
      if (r.paymentMethodDiaria == null || !inWindow(r.diariaPaidAt)) continue;
      final amount = (r.dailyRateCents ?? 0) * (r.nights ?? 1);
      if (amount <= 0) continue;
      final method = pmRefForDiariaMethod(r.paymentMethodDiaria!);
      final bucket = payments.putIfAbsent(
        method,
        () => {'count': 0, 'cents': 0},
      );
      bucket['count'] = (bucket['count'] as int) + 1;
      bucket['cents'] = (bucket['cents'] as int) + amount;
      settledCents += amount;
      diariaCount++;
    }

    // Numeração: primeiro/último + buracos da série (evidência — spec §3).
    final seqs = receipts.map((r) => r.seriesSeq).whereType<int>().toList()
      ..sort();
    // Sem recibo no dia não há série a verificar (antes o laço rodava com
    // s=0 e acusava o número 0 como buraco em todo dia vazio).
    final gaps = <int>[];
    if (seqs.isNotEmpty) {
      final used = seqs.toSet();
      for (var s = seqs.first; s <= seqs.last; s++) {
        if (!used.contains(s)) gaps.add(s);
      }
    }

    // ── Fonte: fila física de impressão na janela ─────────────────────
    var printRequested = 0;
    var printCompleted = 0;
    var printFailed = 0;
    var printPending = 0;
    final jobs = _printJobs;
    if (jobs != null) {
      final counts = await _jobCounts(
        jobs,
        placeId,
        windowStart.millisecondsSinceEpoch,
        windowEnd.millisecondsSinceEpoch,
      );
      printRequested = counts['requested'] ?? 0;
      printCompleted = counts['completed'] ?? 0;
      printFailed = counts['failed'] ?? 0;
      printPending = counts['pending'] ?? 0;
    }

    // ── Fonte: folio (FOL-01 inc. 4, folio.md §11) ────────────────────
    // Settlements do folio entram em totals.payments por method_ref
    // (payment.settle na janela); bloco folios e findings próprios.
    FolioDailyCloseSection? folioSection;
    final folioStore = _folioStore;
    if (folioStore != null) {
      folioSection = computeFolioDailyClose(
        placeId: placeId,
        windowStart: windowStart,
        windowEnd: windowEnd,
        folios: folioStore.folios(),
        charges: folioStore.charges(),
        payments: folioStore.payments(),
        stays: [
          for (final r in res)
            FolioCloseStay(
              reservationRef: r.id,
              status: r.status,
              exitTime: r.exitTime,
            ),
        ],
      );
      folioSection.settledByMethod.forEach((method, contribution) {
        final bucket = payments.putIfAbsent(
          method,
          () => {'count': 0, 'cents': 0},
        );
        bucket['count'] =
            (bucket['count'] as int) + (contribution['count'] ?? 0);
        bucket['cents'] =
            (bucket['cents'] as int) + (contribution['cents'] ?? 0);
      });
      settledCents += folioSection.settledCents;
    }

    final totals = <String, dynamic>{
      'visits': {
        'checkins': checkins.length,
        'checkouts': checkouts.length,
        'pax_entered': _pax(checkins),
        'pax_exited': _pax(checkouts),
        'pax_present': _pax(stillOnSite),
        'cancelled': cancelled.length,
      },
      'receipts': {
        'issued': issued.length,
        'voided': voided.length,
        'reprint_total': issued.fold<int>(0, (s, r) => s + r.reprintCount),
        'number_first': seqs.isEmpty ? null : seqs.first,
        'number_last': seqs.isEmpty ? null : seqs.last,
        'gaps': gaps,
      },
      'payments': {
        'by_method': payments,
        'total_settled_cents': settledCents,
        'courtesy_count': courtesy.length,
        'unpaid_checkouts': unpaid.length,
        'diaria_count': diariaCount,
        if (folioSection != null)
          'folio_settled_cents': folioSection.settledCents,
        if (folioSection != null)
          'folio_settled_count': folioSection.settledCount,
      },
      if (folioSection != null) 'folios': folioSection.foliosTotals,
      'print': {
        'requested': printRequested,
        'completed': printCompleted,
        'failed': printFailed,
        'pending_count': printPending,
      },
      'sessions': 'not_computable',
      'queue': 'not_computable',
      'corrections': 'not_computable',
    };

    // ── Findings determinísticos do recorte (spec §5) ─────────────────
    final findings = <Map<String, dynamic>>[
      _finding(
        'legacy_mode',
        'warn',
        'Fechamento computado sobre collections legadas '
            '(input_mode=legacy — spec §11).',
      ),
    ];
    if (res
        .where((r) => inWindow(r.exitTime) && inWindow(r.arrivalTime))
        .any((r) => r.exitTime!.isBefore(r.arrivalTime!))) {
      findings.add(
        _finding(
          'integrity_violation',
          'fail',
          'Registro com saída anterior à entrada (duracao_negativa).',
          res
              .where(
                (r) =>
                    inWindow(r.exitTime) &&
                    inWindow(r.arrivalTime) &&
                    r.exitTime!.isBefore(r.arrivalTime!),
              )
              .map((r) => r.id)
              .toList(),
        ),
      );
    }
    if (stillOnSite.isNotEmpty) {
      findings.add(
        _finding(
          'unresolved_visit',
          'warn',
          '${stillOnSite.length} grupo(s) ainda no local no fechamento.',
          stillOnSite.map((r) => r.id).toList(),
        ),
      );
    }
    if (unpaid.isNotEmpty) {
      findings.add(
        _finding(
          'open_payment',
          'warn',
          '${unpaid.length} check-out(s) sem cobrança/recibo registrado.',
          unpaid.map((r) => r.id).toList(),
        ),
      );
    }
    if (printPending > 0) {
      findings.add(
        _finding(
          'pending_print',
          'warn',
          '$printPending job(s) de impressão pendentes na fila.',
        ),
      );
    }
    if (gaps.isNotEmpty) {
      findings.add(
        _finding(
          'receipt_number_gap',
          'info',
          'Buracos na série de recibos do dia: ${gaps.join(', ')}.',
        ),
      );
    }
    if (folioSection != null) findings.addAll(folioSection.findings);
    if (checkins.isEmpty && checkouts.isEmpty && receipts.isEmpty) {
      findings.add(
        _finding('empty_day', 'info', 'Janela sem operação registrada.'),
      );
    }

    final cursor = <String, dynamic>{
      'window_from': windowStart.toUtc().toIso8601String(),
      'window_to': windowEnd
          .subtract(const Duration(milliseconds: 1))
          .toUtc()
          .toIso8601String(),
      'reservations_scanned': res.length,
      'receipts_scanned': placeReceipts.length,
      if (folioStore != null)
        'folios_scanned': folioStore
            .folios()
            .where((f) => f.placeId == placeId)
            .length,
    };

    final previousReopens = _closesBox.values
        .where((c) => c.placeId == placeId && c.closeDate == closeDate)
        .fold<int>(0, (m, c) => c.reopenCount > m ? c.reopenCount : m);
    final previousRevision = _closesBox.values
        .where((c) => c.placeId == placeId && c.closeDate == closeDate)
        .fold<int>(0, (m, c) => c.revision > m ? c.revision : m);

    final DailyClose close;
    if (current != null) {
      close = current.copyWith(
        totalsJson: jsonEncode(totals),
        findingsJson: jsonEncode(findings),
        eventCursorJson: jsonEncode(cursor),
        computedAt: DateTime.now(),
        reopenCount: previousReopens,
      );
    } else {
      close = DailyClose(
        id: SecureIds.short(),
        closeRef: 'cls_${SecureIds.short()}',
        placeId: placeId,
        closeDate: closeDate,
        revision: previousRevision + 1,
        reopenCount: previousReopens,
        totalsJson: jsonEncode(totals),
        findingsJson: jsonEncode(findings),
        eventCursorJson: jsonEncode(cursor),
        computedAt: DateTime.now(),
      );
    }
    await _closesBox.put(close.closeRef, close);
    await _recordUpsert(close);
    return close;
  }

  /// `close.diverge` — declaração humana registro×realidade (spec §7.2).
  /// Não altera `totals`; preenche `expected_*` do derivado quando omitido.
  Future<DailyClose> diverge({
    required String closeRef,
    required String kind,
    int? observedQty,
    int? observedCents,
    String? linkedRef,
    required String note,
    String? recordedBy,
    String? actorRole,
  }) async {
    final close = _closesBox.get(closeRef);
    if (close == null) throw StateError('CLOSE_NOT_FOUND');
    if (close.state != 'computed') throw StateError('CLOSE_NOT_COMPUTED');
    if (!divergenceKinds.contains(kind)) {
      throw ArgumentError.value(kind, 'kind', 'DIVERGENCE_KIND_INVALID');
    }
    if (note.trim().isEmpty) {
      throw ArgumentError.value(note, 'note', 'nota obrigatória');
    }
    // Baixa de saldo de folio sem cobrança é decisão de crédito:
    // autoridade de gerente (folio.md §11), nunca do operador.
    if (kind == 'folio_writeoff' &&
        !const {
          'gerente',
          'gestor',
          'coordenador',
          'admin',
        }.contains(actorRole)) {
      throw StateError('FOLIO_WRITEOFF_FORBIDDEN_ROLE');
    }
    final needsObserved = {
      'cash_total',
      'pax_total',
      'unrecorded_sale',
      'unrecorded_entry',
      'unrecorded_charge',
      'folio_writeoff',
    };
    if (needsObserved.contains(kind) &&
        observedQty == null &&
        observedCents == null) {
      throw ArgumentError('observed_* obrigatório para kind=$kind');
    }

    // expected_* derivado do totals vigente quando omitido (spec §7.2).
    int? expectedQty;
    int? expectedCents;
    final totals = close.totals;
    switch (kind) {
      case 'cash_total':
        expectedCents =
            (totals['payments'] as Map?)?['total_settled_cents'] as int?;
      case 'pax_total':
        expectedQty = (totals['visits'] as Map?)?['pax_entered'] as int?;
      case 'folio_writeoff':
        expectedCents = (totals['folios'] as Map?)?['unpaid_cents'] as int?;
    }

    final divergence = <String, dynamic>{
      'dvg_ref': 'dvg_${SecureIds.short()}',
      'close_ref': closeRef,
      'kind': kind,
      if (expectedQty != null) 'expected_qty': expectedQty,
      if (expectedCents != null) 'expected_cents': expectedCents,
      if (observedQty != null) 'observed_qty': observedQty,
      if (observedCents != null) 'observed_cents': observedCents,
      if (linkedRef != null) 'linked_ref': linkedRef,
      'note': note.trim(),
      'recorded_at': DateTime.now().toUtc().toIso8601String(),
      if (recordedBy != null) 'recorded_by': recordedBy,
    };
    final updated = close.copyWith(
      divergencesJson: jsonEncode([...close.divergences, divergence]),
    );
    await _closesBox.put(updated.closeRef, updated);
    await _recordUpsert(updated);
    try {
      await _outbox?.recordMutation(
        SyncMutation.create(
          OutboxStore.entityCloseDivergence,
          divergence['dvg_ref'] as String,
          {
            'id': SecureIds.short(),
            'place_id': close.placeId,
            'close_date': close.closeDate,
            ...divergence,
          },
        ),
      );
    } catch (_) {}
    return updated;
  }

  /// `close.attest` — declaração humana do fechamento (spec §7.3):
  /// `computed → attested`. Exige `close_date` já encerrado e zero finding
  /// `fail`; congela totals/findings/divergences da revisão.
  Future<DailyClose> attest({
    required String closeRef,
    required String actorId,
  }) async {
    final close = _closesBox.get(closeRef);
    if (close == null) throw StateError('CLOSE_NOT_FOUND');
    if (close.state == 'attested') throw StateError('CLOSE_ALREADY_ATTESTED');
    if (close.state != 'computed') throw StateError('CLOSE_NOT_COMPUTED');
    // Chaves YYYY-MM-DD comparam em ordem cronológica.
    if (close.closeDate.compareTo(brtDayKey(DateTime.now())) >= 0) {
      throw StateError('CLOSE_DATE_NOT_ENDED');
    }
    if (close.hasFailFinding) throw StateError('CLOSE_INTEGRITY_FAIL');

    final updated = close.copyWith(
      state: 'attested',
      attestedAt: DateTime.now(),
      attestedBy: actorId,
    );
    await _closesBox.put(updated.closeRef, updated);
    await _recordUpsert(updated);
    return updated;
  }

  /// `close.reopen` — `attested → superseded` com trilha auditada
  /// (spec §7.4): o snapshot permanece consultável; o próximo
  /// [compute] abre `revision+1` em `computed`.
  Future<DailyClose> reopen({
    required String closeRef,
    required String trigger,
    required String reason,
    required String actorId,
  }) async {
    final close = _closesBox.get(closeRef);
    if (close == null) throw StateError('CLOSE_NOT_FOUND');
    if (close.state != 'attested') throw StateError('CLOSE_NOT_ATTESTED');
    if (!reopenTriggers.contains(trigger)) {
      throw ArgumentError.value(trigger, 'trigger', 'trigger inválido');
    }
    if (reason.trim().isEmpty) {
      throw ArgumentError.value(reason, 'reason', 'motivo obrigatório');
    }
    final updated = close.copyWith(
      state: 'superseded',
      reopenCount: close.reopenCount + 1,
      supersededAt: DateTime.now(),
      supersededBy: actorId,
      supersedeReason: reason.trim(),
    );
    await _closesBox.put(updated.closeRef, updated);
    await _recordUpsert(updated);
    return updated;
  }

  /// Recibo de venda (série R) da reserva. Senha de fila não quita
  /// check-out: sem este filtro, um grupo só com senha sumia de
  /// `open_payment`.
  EnterpriseReceipt? _receiptFor(String reservationId) {
    for (final r in _receiptsBox.values) {
      if (r.linkedRef == reservationId &&
          r.state == 'issued' &&
          r.documentKind == 'receipt') {
        return r;
      }
    }
    return null;
  }

  static int _pax(List<Reservation> list) =>
      list.fold<int>(0, (s, r) => s + r.paxQty);

  static Map<String, dynamic> _finding(
    String kind,
    String severity,
    String message, [
    List<String> refs = const [],
  ]) => {
    'kind': kind,
    'severity': severity,
    'message': message,
    'entity_refs': refs,
  };

  /// Conta jobs da `print_queue` do place na janela, agrupados por estado —
  /// `requested` = todos gravados (pending+printing+done+failed).
  Future<Map<String, int>> _jobCounts(
    PrintJobStore jobs,
    String placeId,
    int windowStartMs,
    int windowEndMs,
  ) async {
    final rows = await jobs.database
        .customSelect(
          'SELECT state, COUNT(*) AS c FROM print_queue '
          'WHERE place_id = ? AND created_at >= ? AND created_at < ? '
          'GROUP BY state',
          variables: [
            Variable(placeId),
            Variable(windowStartMs),
            Variable(windowEndMs),
          ],
        )
        .get();
    var requested = 0;
    final byState = <String, int>{};
    for (final row in rows) {
      final state = row.read<String>('state');
      final c = row.read<int>('c');
      byState[state] = c;
      requested += c;
    }
    return {
      'requested': requested,
      'completed': byState[PrintJobStore.stateDone] ?? 0,
      'failed': byState[PrintJobStore.stateFailed] ?? 0,
      'pending':
          (byState[PrintJobStore.statePending] ?? 0) +
          (byState[PrintJobStore.statePrinting] ?? 0),
    };
  }

  Future<void> _recordUpsert(DailyClose c) async {
    try {
      await _outbox?.recordMutation(
        SyncMutation.upsert(OutboxStore.entityDailyClose, c.id, c.toJson()),
      );
    } catch (_) {}
  }
}
