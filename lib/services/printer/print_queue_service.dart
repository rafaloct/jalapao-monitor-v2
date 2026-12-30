/// `PrintQueueService` — fila de impressão offline do PRN-01.
///
/// Liga o domínio ao `PrinterAdapter`: cada via física é um job durável na
/// tabela `print_queue` (SQLite WAL — sobrevive a restart, F4) e o ciclo de
/// vida do job (`requested`/`completed`/`failed`) é espelhado na outbox como
/// eventos `print_jobs` append-only com `idempotency_key` própria — a trilha
/// auditável que o servidor reconcilia quando a API v1 assumir o papel de
/// `print_job` canônico (`payment-print-events.md` §3).
///
/// Fallback gracioso "sem impressora" (spec §4): `enqueue` **nunca depende**
/// de printer pareada — o documento é emitido e fica `pending` até o canal
/// abrir; `fault`/`disconnected`/`unpaired` não impedem a operação do
/// atrativo (THREAT_MODEL §3.4-D).
library;

import 'dart:async';
import 'dart:typed_data';

import 'package:drift/drift.dart' show Variable;

import '../../db/outbox_store.dart';
import '../../db/print_job_store.dart';
import '../../utils/secure_id.dart';
import 'printer_adapter.dart';
import 'printer_manager.dart';

/// Requisição de enfileiramento — dados do job já resolvidos pelo domínio.
class EnqueuePrintRequest {
  /// `receipt` | `queue_ticket` (`document_kind` do contrato).
  final String documentKind;

  /// Referência opaca ao documento de origem (`rcp_*`/`linked_ref`).
  final String linkedRef;

  /// Bytes do documento já renderizados (saída do `EscPosRenderer`).
  final Uint8List payload;

  /// Payload opaco do QR de conferência (`JMV2-RCP1:<verify_code>`).
  final String? qrPayload;

  /// Corte ao final — honrado quando `hasCutter`.
  final bool cut;

  /// `prn_*` da impressora de destino (opcional — o adapter ativo assume).
  final String? printerRef;

  /// Sessão de monitoramento que originou o job.
  final String? sessionId;
  final String? placeId;
  final String? deviceId;

  /// Índice de reimpressão do documento de origem (0 = primeira via).
  final int reprintCount;

  /// `job_ref` explícito (`prj_*`); omitido gera `prj_<secure>`.
  final String? jobRef;

  const EnqueuePrintRequest({
    required this.documentKind,
    required this.linkedRef,
    required this.payload,
    this.qrPayload,
    this.cut = true,
    this.printerRef,
    this.sessionId,
    this.placeId,
    this.deviceId,
    this.reprintCount = 0,
    this.jobRef,
  });
}

/// Resultado de `enqueue` — identidade do job físico registrado.
class EnqueuePrintResult {
  /// `job_ref` (`prj_*`) do job local — correlação com `print_jobs` events.
  final String jobRef;

  /// `seq` na tabela `print_queue`.
  final int seq;

  /// Se o job já foi transmitido com sucesso nesta chamada.
  final bool printed;

  const EnqueuePrintResult({
    required this.jobRef,
    required this.seq,
    required this.printed,
  });
}

/// Orquestrador da fila física + trilha outbox.
class PrintQueueService {
  final PrintJobStore _jobs;
  final PrinterManager _manager;
  final OutboxStore? _outbox;

  StreamSubscription<PrinterStatus>? _statusSub;
  bool _draining = false;

  /// Serviço sobre a `print_queue` do mesmo SQLite da outbox.
  PrintQueueService(this._jobs, this._manager, [this._outbox]) {
    _statusSub = _manager.statusStream.listen((status) {
      if (status.state == PrinterAdapterState.ready) {
        unawaited(drain());
      }
    });
  }

  /// Reabre jobs travados em `printing` (crash entre transmissão e
  /// resultado terminal) e tenta drenar — chamar no boot.
  Future<int> recoverAndDrain() async {
    final recovered = await _jobs.recoverInFlight();
    await drain();
    return recovered;
  }

  /// Já existe job físico (qualquer estado) para o documento/via dados?
  /// Permite ao retry idempotente de emissão enfileirar só se faltou —
  /// sem duplicar via já registrada.
  Future<bool> hasJobFor({
    required String linkedRef,
    required int reprintCount,
  }) async {
    final rows = await _jobs.database
        .customSelect(
          'SELECT 1 AS x FROM print_queue '
          'WHERE linked_ref = ? AND reprint_count = ? LIMIT 1',
          variables: [Variable(linkedRef), Variable(reprintCount)],
        )
        .get();
    return rows.isNotEmpty;
  }

  /// Jobs físicos pendentes — inspeção do painel.
  Future<int> get pendingCount => _jobs.pendingCount();

  /// Enfileira uma via física: grava `pending` na `print_queue`, emite
  /// `print.requested` na outbox (`idempotency_key` própria) e dispara o
  /// dreno. Sem impressora pareada o job **permanece pendente** — o fluxo de
  /// campo nunca bloqueia no periférico.
  Future<EnqueuePrintResult> enqueue(EnqueuePrintRequest req) async {
    if (req.payload.isEmpty) {
      throw ArgumentError.value(
        req.payload.length,
        'payload',
        'documento vazio não entra na fila',
      );
    }
    if (req.documentKind.trim().isEmpty || req.linkedRef.trim().isEmpty) {
      throw ArgumentError('documentKind e linkedRef são obrigatórios');
    }
    final jobRef = req.jobRef ?? 'prj_${SecureIds.short()}';
    final printerRef = req.printerRef ?? _manager.printerRef;
    final seq = await _jobs.enqueue(
      PendingPrintJob(
        jobRef: jobRef,
        documentKind: req.documentKind,
        linkedRef: req.linkedRef,
        printerRef: printerRef,
        sessionId: req.sessionId,
        placeId: req.placeId,
        deviceId: req.deviceId,
        payload: req.payload,
        qrPayload: req.qrPayload,
        cut: req.cut,
        reprintCount: req.reprintCount,
      ),
    );
    await _emit(
      jobRef: jobRef,
      event: 'requested',
      documentKind: req.documentKind,
      linkedRef: req.linkedRef,
      printerRef: printerRef,
      reprintCount: req.reprintCount,
      sessionId: req.sessionId,
      placeId: req.placeId,
      deviceId: req.deviceId,
    );
    await drain();
    final job = await _jobs.byJobRef(jobRef);
    return EnqueuePrintResult(
      jobRef: jobRef,
      seq: seq,
      printed: job?.state == PrintJobStore.stateDone,
    );
  }

  /// Reenvio auditado de job `failed` — cria job **novo** com o mesmo
  /// `reprint_count` do documento (spec `payment-print-events.md` §4.2:
  /// falha física não é via nova).
  Future<EnqueuePrintResult?> retry(String failedJobRef) async {
    final failed = await _jobs.byJobRef(failedJobRef);
    if (failed == null || failed.state != PrintJobStore.stateFailed) {
      return null;
    }
    return enqueue(
      EnqueuePrintRequest(
        documentKind: failed.documentKind,
        linkedRef: failed.linkedRef,
        payload: failed.payload,
        qrPayload: failed.qrPayload,
        cut: failed.cut,
        printerRef: failed.printerRef,
        sessionId: failed.sessionId,
        placeId: failed.placeId,
        deviceId: failed.deviceId,
        reprintCount: failed.reprintCount,
      ),
    );
  }

  /// Drena a fila física enquanto houver `pending` e o adapter estiver
  /// `ready`. Um job falho vira `failed` (terminal) e interrompe o dreno —
  /// jobs restantes ficam `pending` para reenvio auditado (não se queimam
  /// vias em impressora quebrada).
  ///
  /// Repete lotes até esvaziar: `pendingBatch` devolve no máximo 50 e jobs
  /// enfileirados durante o dreno (cujo `drain()` retorna pelo guarda
  /// `_draining`) entram no lote seguinte — sem isso, o excedente ficava
  /// `pending` até um gatilho futuro incerto (#6).
  Future<void> drain() async {
    if (_draining) return;
    _draining = true;
    try {
      final adapter = _manager.adapter;
      while (true) {
        final batch = await _jobs.pendingBatch();
        if (batch.isEmpty) return;
        var status = await adapter.queryStatus();
        if (status.state == PrinterAdapterState.disconnected ||
            status.state == PrinterAdapterState.fault) {
          // Reconexão automática permitida (spec §4) antes de desistir.
          await adapter.connect();
          status = await adapter.queryStatus();
        }
        if (status.state != PrinterAdapterState.ready) {
          // Sem canal — jobs permanecem pending; a operação do atrativo segue
          // e o documento fica reimprimível (spec §4, fallback gracioso).
          return;
        }
        for (final job in batch) {
          await _jobs.markPrinting(job.seq);
          final result = await adapter.printDocument(
            PrintDocument(
              jobRef: job.jobRef,
              payload: job.payload,
              qrPayload: job.qrPayload,
              cut: job.cut,
            ),
          );
          if (result.ok) {
            await _jobs.markDone(job.seq);
            await _emitFromRow(job, event: 'completed');
          } else {
            final kind = _errorKindName(result.errorKind);
            await _jobs.markFailed(job.seq, kind, result.detail);
            await _emitFromRow(
              job,
              event: 'failed',
              errorKind: kind,
              detail: result.detail,
            );
            // Falha interrompe o dreno inteiro (não só o lote): os restantes
            // ficam pending para reenvio auditado.
            return;
          }
        }
      }
    } finally {
      _draining = false;
    }
  }

  /// Espelha `completed`/`failed` na outbox a partir da linha persistida.
  Future<void> _emitFromRow(
    PrintJobRow job, {
    required String event,
    String? errorKind,
    String? detail,
  }) => _emit(
    jobRef: job.jobRef,
    event: event,
    documentKind: job.documentKind,
    linkedRef: job.linkedRef,
    printerRef: job.printerRef,
    reprintCount: job.reprintCount,
    sessionId: job.sessionId,
    placeId: job.placeId,
    deviceId: job.deviceId,
    errorKind: errorKind,
    detail: detail,
  );

  /// Espelha o evento na outbox (`payment-print-events.md` §3): cada linha
  /// de `print_jobs` é um evento append-only — `entity_id` único `pev_*`
  /// preserva o append (a dedup da outbox é por entidade) e viaja como
  /// `idempotency_key` no payload; o `op_id` UUID do op segue como header
  /// `Idempotency-Key` (SEC-01).
  Future<void> _emit({
    required String jobRef,
    required String event,
    required String documentKind,
    required String linkedRef,
    String? printerRef,
    required int reprintCount,
    String? sessionId,
    String? placeId,
    String? deviceId,
    String? errorKind,
    String? detail,
  }) async {
    final outbox = _outbox;
    if (outbox == null) return;
    final eventId = 'pev_${SecureIds.short()}';
    try {
      await outbox.recordMutation(
        SyncMutation.create(OutboxStore.entityPrintJob, eventId, {
          'event': event,
          'job_ref': jobRef,
          'document_kind': documentKind,
          'linked_ref': linkedRef,
          if (printerRef != null) 'printer_ref': printerRef,
          'reprint_count': reprintCount,
          if (sessionId != null) 'session_id': sessionId,
          if (placeId != null) 'place_id': placeId,
          if (deviceId != null) 'device_id': deviceId,
          if (errorKind != null) 'error_kind': errorKind,
          if (detail != null) 'detail': detail,
          'occurred_at': DateTime.now().toUtc().toIso8601String(),
          'idempotency_key': eventId,
        }),
      );
    } catch (_) {
      // A trilha falha sem bloquear a impressão física — a fila local já é a
      // fonte do retry físico e a próxima reconciliação registra o evento.
    }
  }

  static String _errorKindName(PrinterErrorKind? kind) {
    switch (kind) {
      case PrinterErrorKind.paperJam:
        return 'paper_jam';
      case PrinterErrorKind.paperOut:
        return 'paper_out';
      case PrinterErrorKind.printerOffline:
        return 'printer_offline';
      case PrinterErrorKind.timeout:
        return 'timeout';
      case PrinterErrorKind.adapterError:
      case null:
        return 'adapter_error';
    }
  }

  /// Encerra a assinatura de status — a fila persiste no SQLite.
  Future<void> dispose() async {
    await _statusSub?.cancel();
    _statusSub = null;
  }
}
