import 'dart:convert';

import 'package:drift/drift.dart';

import 'app_database.dart';

/// Job físico de impressão lido da tabela `print_queue` (PRN-01).
///
/// É a fila **local** do tablet — distinta dos eventos `print_jobs` que a
/// outbox transporta ao servidor: esta guarda o payload do documento para o
/// periférico, aquela guarda a trilha auditável do job.
class PrintJobRow {
  final int seq;
  final String jobRef;
  final String documentKind;
  final String linkedRef;
  final String? printerRef;
  final String? sessionId;
  final String? placeId;
  final String? deviceId;
  final Uint8List payload;
  final String? qrPayload;
  final bool cut;
  final int reprintCount;
  final String state;
  final String? errorKind;
  final String? detail;
  final int attempts;
  final DateTime createdAt;
  final DateTime? finishedAt;

  const PrintJobRow({
    required this.seq,
    required this.jobRef,
    required this.documentKind,
    required this.linkedRef,
    this.printerRef,
    this.sessionId,
    this.placeId,
    this.deviceId,
    required this.payload,
    this.qrPayload,
    required this.cut,
    required this.reprintCount,
    required this.state,
    this.errorKind,
    this.detail,
    required this.attempts,
    required this.createdAt,
    this.finishedAt,
  });

  factory PrintJobRow._fromRow(QueryRow row) {
    return PrintJobRow(
      seq: row.read<int>('seq'),
      jobRef: row.read<String>('job_ref'),
      documentKind: row.read<String>('document_kind'),
      linkedRef: row.read<String>('linked_ref'),
      printerRef: row.readNullable<String>('printer_ref'),
      sessionId: row.readNullable<String>('session_id'),
      placeId: row.readNullable<String>('place_id'),
      deviceId: row.readNullable<String>('device_id'),
      payload: base64Decode(row.read<String>('payload_b64')),
      qrPayload: row.readNullable<String>('qr_payload'),
      cut: row.read<int>('cut') != 0,
      reprintCount: row.read<int>('reprint_count'),
      state: row.read<String>('state'),
      errorKind: row.readNullable<String>('error_kind'),
      detail: row.readNullable<String>('detail'),
      attempts: row.read<int>('attempts'),
      createdAt: DateTime.fromMillisecondsSinceEpoch(
        row.read<int>('created_at'),
        isUtc: true,
      ),
      finishedAt: _toUtc(row.readNullable<int>('finished_at')),
    );
  }
}

DateTime? _toUtc(int? ms) =>
    ms == null ? null : DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true);

/// Job novo a inserir na fila física.
class PendingPrintJob {
  final String jobRef;
  final String documentKind;
  final String linkedRef;
  final String? printerRef;
  final String? sessionId;
  final String? placeId;
  final String? deviceId;
  final Uint8List payload;
  final String? qrPayload;
  final bool cut;
  final int reprintCount;

  const PendingPrintJob({
    required this.jobRef,
    required this.documentKind,
    required this.linkedRef,
    this.printerRef,
    this.sessionId,
    this.placeId,
    this.deviceId,
    required this.payload,
    this.qrPayload,
    this.cut = true,
    this.reprintCount = 0,
  });
}

/// Persistência da fila física `print_queue` no mesmo SQLite WAL da outbox
/// (SYNC-01): job `pending` sobrevive a restart/crash — critério F4 do
/// contrato `print_event`.
class PrintJobStore {
  final AppDatabase _db;

  PrintJobStore(this._db);

  /// Banco subjacente — consultas agregadas de fechamento (RES-01).
  AppDatabase get database => _db;

  static const String statePending = 'pending';
  static const String statePrinting = 'printing';
  static const String stateDone = 'done';
  static const String stateFailed = 'failed';

  /// Enfileira o job — `job_ref` UNIQUE deduplica re-emissão idempotente
  /// (o chamador gera `job_ref` novo por via física).
  Future<int> enqueue(PendingPrintJob job) async {
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    final rows = await _db
        .customSelect(
          'INSERT OR IGNORE INTO print_queue '
          '(job_ref, document_kind, linked_ref, printer_ref, session_id, '
          'place_id, device_id, payload_b64, qr_payload, cut, reprint_count, '
          'state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) '
          'RETURNING seq',
          variables: [
            Variable(job.jobRef),
            Variable(job.documentKind),
            Variable(job.linkedRef),
            Variable(job.printerRef),
            Variable(job.sessionId),
            Variable(job.placeId),
            Variable(job.deviceId),
            Variable(base64Encode(job.payload)),
            Variable(job.qrPayload),
            Variable(job.cut ? 1 : 0),
            Variable(job.reprintCount),
            Variable(statePending),
            Variable(now),
          ],
        )
        .get();
    if (rows.isEmpty) {
      // job_ref já enfileirado (re-emissão idempotente) — devolve o seq
      // existente sem duplicar a via física.
      final existing = await _db
          .customSelect(
            'SELECT seq FROM print_queue WHERE job_ref = ?',
            variables: [Variable(job.jobRef)],
          )
          .getSingle();
      return existing.read<int>('seq');
    }
    return rows.first.read<int>('seq');
  }

  /// Próximo lote físico a imprimir — `pending` em ordem de enfileiramento.
  Future<List<PrintJobRow>> pendingBatch({int limit = 50}) async {
    final rows = await _db
        .customSelect(
          'SELECT * FROM print_queue WHERE state = ? '
          'ORDER BY seq ASC LIMIT ?',
          variables: [Variable(statePending), Variable(limit)],
        )
        .get();
    return rows.map(PrintJobRow._fromRow).toList();
  }

  Future<PrintJobRow?> byJobRef(String jobRef) async {
    final rows = await _db
        .customSelect(
          'SELECT * FROM print_queue WHERE job_ref = ?',
          variables: [Variable(jobRef)],
        )
        .get();
    if (rows.isEmpty) return null;
    return PrintJobRow._fromRow(rows.first);
  }

  Future<int> pendingCount() async {
    final rows = await _db
        .customSelect(
          'SELECT COUNT(*) AS c FROM print_queue WHERE state = ?',
          variables: [Variable(statePending)],
        )
        .get();
    return rows.first.read<int>('c');
  }

  /// Job físico concluído — terminal `done` (vira `print.completed` no
  /// domínio).
  Future<void> markDone(int seq) async {
    await _db.customStatement(
      'UPDATE print_queue SET state = ?, attempts = attempts + 1, '
      'error_kind = NULL, detail = NULL, finished_at = ? WHERE seq = ?',
      [stateDone, DateTime.now().toUtc().millisecondsSinceEpoch, seq],
    );
  }

  /// Falha física terminal do job (vira `print.failed` no domínio — o
  /// documento permanece `issued`; reenvio = novo `print.request`).
  Future<void> markFailed(int seq, String errorKind, String? detail) async {
    await _db.customStatement(
      'UPDATE print_queue SET state = ?, attempts = attempts + 1, '
      'error_kind = ?, detail = ?, finished_at = ? WHERE seq = ?',
      [
        stateFailed,
        errorKind,
        detail,
        DateTime.now().toUtc().millisecondsSinceEpoch,
        seq,
      ],
    );
  }

  /// Marca job em transmissão — `printing` distingue job em voo de
  /// pendência pura em inspeções da fila.
  Future<void> markPrinting(int seq) async {
    await _db.customStatement(
      'UPDATE print_queue SET state = ? WHERE seq = ? AND state = ?',
      [statePrinting, seq, statePending],
    );
  }

  /// Reabre como `pending` um job travado em `printing` — recuperação de
  /// crash entre `markPrinting` e o resultado terminal.
  Future<int> recoverInFlight() => _db.customUpdate(
    'UPDATE print_queue SET state = ? WHERE state = ?',
    variables: [Variable(statePending), Variable(statePrinting)],
    updates: const {},
  );
}
