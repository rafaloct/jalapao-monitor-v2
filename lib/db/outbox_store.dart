import 'dart:convert';
import 'dart:io';

import 'package:drift/drift.dart';
import 'package:path_provider/path_provider.dart';

import '../utils/secure_id.dart';
import 'app_database.dart';

/// Mutação de domínio a registrar na outbox transacional (SYNC-01).
///
/// `upsert` replica a semântica update→create-em-404 do sync legado;
/// `create` é append-only (eventos imutáveis de auditoria).
class SyncMutation {
  final String entityType;
  final String entityId;
  final String operation;
  final Map<String, dynamic> payload;
  final int priority;

  const SyncMutation._(
    this.entityType,
    this.entityId,
    this.operation,
    this.payload,
    this.priority,
  );

  const SyncMutation.upsert(
    String entityType,
    String entityId,
    Map<String, dynamic> payload, {
    int priority = OutboxStore.priorityMetadata,
  }) : this._(entityType, entityId, OutboxStore.opUpsert, payload, priority);

  const SyncMutation.create(
    String entityType,
    String entityId,
    Map<String, dynamic> payload, {
    int priority = OutboxStore.priorityMetadata,
  }) : this._(entityType, entityId, OutboxStore.opCreate, payload, priority);

  /// PATCH parcial de registro existente: `update` puro, sem create em
  /// 404 — é o único caminho do gerente para `bath_cycle_minutes` (#370);
  /// criar um place só com o ciclo seria registro fantasma.
  const SyncMutation.update(
    String entityType,
    String entityId,
    Map<String, dynamic> payload, {
    int priority = OutboxStore.priorityMetadata,
  }) : this._(entityType, entityId, OutboxStore.opUpdate, payload, priority);
}

/// Operação pendente lida da tabela `outbox`, em ordem causal (`seq`).
class OutboxOp {
  final int seq;
  final String opId;
  final String entityType;
  final String entityId;
  final String operation;
  final String payloadJson;
  final int priority;
  final int attempts;
  final String? lastError;
  final DateTime createdAt;

  /// Trace ID W3C (32 hex) gravado na criação da op (SEC-01) — `null` em linhas
  /// anteriores à coluna (migração v1→v2).
  final String? traceId;

  /// `server_received_at - occurred_at` da confirmação, medido no ACK — `null`
  /// até o op ser confirmado (leitura de auditoria, não usada no dreno).
  final int? freshnessMs;

  const OutboxOp({
    required this.seq,
    required this.opId,
    required this.entityType,
    required this.entityId,
    required this.operation,
    required this.payloadJson,
    required this.priority,
    required this.attempts,
    this.lastError,
    required this.createdAt,
    this.traceId,
    this.freshnessMs,
  });

  factory OutboxOp.fromRow(QueryRow row) {
    return OutboxOp(
      seq: row.read<int>('seq'),
      opId: row.read<String>('op_id'),
      entityType: row.read<String>('entity_type'),
      entityId: row.read<String>('entity_id'),
      operation: row.read<String>('operation'),
      payloadJson: row.read<String>('payload'),
      priority: row.read<int>('priority'),
      attempts: row.read<int>('attempts'),
      lastError: row.readNullable<String>('last_error'),
      createdAt: DateTime.fromMillisecondsSinceEpoch(
        row.read<int>('created_at'),
        isUtc: true,
      ),
      traceId: row.readNullable<String>('trace_id'),
      freshnessMs: row.readNullable<int>('freshness_ms'),
    );
  }

  /// Collection PocketBase de destino desta operação.
  String get collection => OutboxStore.collectionFor(entityType);

  Map<String, dynamic> get payload =>
      jsonDecode(payloadJson) as Map<String, dynamic>;

  /// `traceparent` W3C (Trace Context Level 1) desta tentativa de envio:
  /// `00-<trace_id>-<span_id>-01`. O `trace_id` é estável por op (persistido);
  /// o `span_id` é gerado a cada chamada — cada retry é um span novo dentro do
  /// mesmo trace. `null` em ops anteriores à SEC-01 (sem coluna) — o sink
  /// então omite o header em vez de propagar um contexto inválido.
  String? get traceparentHeader {
    final id = traceId;
    if (id == null || id.length != 32) return null;
    return '00-$id-${SecureIds.spanId()}-01';
  }
}

/// Outbox transacional em SQLite/Drift (SYNC-01).
///
/// Cada `recordMutations` grava, **na mesma transação**, a projeção da
/// mutação de domínio (`domain_mutations`) e a entrada de transporte
/// (`outbox`) — um crash no meio não deixa estado parcial. `op_id` é UUID v4
/// via `Random.secure()` e `seq` AUTOINCREMENT garante ordenação causal.
///
/// A fila é priorizada: P0 (metadados, [priorityMetadata]) drena antes de P1
/// (mídia, [priorityMedia]) dentro de cada lote de [defaultBatchSize].
class OutboxStore {
  static const int priorityMetadata = 0; // P0
  static const int priorityMedia = 1; // P1
  static const int defaultBatchSize = 50;

  static const String entityVisit = 'visit';
  static const String entityPlaceVisit = 'place_visit';
  static const String entityPlace = 'place';
  static const String entityReservation = 'reservation';
  static const String entityManualAdjustment = 'manual_adjustment_event';
  static const String entityPrintJob = 'print_job';
  static const String entityReceipt = 'receipt';
  static const String entityDailyClose = 'daily_close';
  static const String entityCloseDivergence = 'close_divergence';
  static const String entityTicketUse = 'ticket_use';
  static const String entityMenuOrder = 'menu_order';
  static const String entityPlaceOffer = 'place_offer';
  // FOL-01: folio e charges drenam para as collections do Incremento 1;
  // meal_order entra no Incremento 3, o mapa já nasce completo.
  static const String entityGuestFolio = 'guest_folio';
  static const String entityFolioCharge = 'folio_charge';
  static const String entityMealOrder = 'meal_order';
  // FOL-01 inc. 4: settlement é o `payment` existente (linked_ref=fol_*).
  static const String entityPayment = 'payment';
  // GAL-1 (#323): upload multipart da galeria do local (P1/mídia). O payload
  // referencia arquivos locais já copiados; o destino é o próprio `places`.
  static const String entityPlaceGallery = 'place_gallery';
  // #372/#370: PATCH parcial só de `bath_cycle_minutes` em `places` +
  // evento append-only de auditoria da alteração.
  static const String entityPlaceBathCycle = 'place_bath_cycle';
  static const String entityPlaceBathCycleEvent = 'place_bath_cycle_event';

  static const String opUpsert = 'upsert';
  static const String opCreate = 'create';
  static const String opUpdate = 'update';

  static String collectionFor(String entityType) {
    switch (entityType) {
      case entityVisit:
        return 'visits';
      case entityPlaceVisit:
        return 'place_visits';
      case entityPlace:
        return 'places';
      case entityReservation:
        return 'reservations';
      case entityManualAdjustment:
        return 'manual_adjustment_events';
      case entityPrintJob:
        return 'print_jobs';
      case entityReceipt:
        return 'receipts';
      case entityDailyClose:
        return 'daily_closes';
      case entityCloseDivergence:
        return 'close_divergences';
      case entityTicketUse:
        return 'ticket_uses';
      case entityMenuOrder:
        return 'menu_orders';
      case entityPlaceOffer:
        return 'place_offers';
      case entityGuestFolio:
        return 'guest_folio';
      case entityFolioCharge:
        return 'folio_charge';
      case entityMealOrder:
        return 'meal_order';
      case entityPayment:
        return 'payments';
      case entityPlaceGallery:
        return 'places';
      case entityPlaceBathCycle:
        return 'places';
      case entityPlaceBathCycleEvent:
        return 'place_bath_cycle_events';
    }
    throw ArgumentError.value(entityType, 'entityType', 'Tipo desconhecido');
  }

  final AppDatabase _db;

  OutboxStore(this._db);

  /// Acesso ao banco subjacente — usado por testes para verificar o estado
  /// transacional diretamente.
  AppDatabase get database => _db;

  /// Abre o banco de produção (`jalapao_sync.db` nos documentos do app) em
  /// isolate dedicado com os pragmas WAL/FULL/busy_timeout.
  static Future<OutboxStore> open({String fileName = 'jalapao_sync.db'}) async {
    final dir = await getApplicationDocumentsDirectory();
    final file = File('${dir.path}${Platform.pathSeparator}$fileName');
    final db = AppDatabase.connect(AppDatabase.backgroundConnection(file));
    // Força open + schema antes de devolver o store.
    await db.customSelect('SELECT 1').get();
    return OutboxStore(db);
  }

  /// Store de teste sobre executor arbitrário (memória/arquivo sem isolate).
  factory OutboxStore.onExecutor(QueryExecutor executor) {
    return OutboxStore(AppDatabase(executor));
  }

  /// Grava mutações de domínio + entradas de outbox **na mesma transação**.
  ///
  /// Deduplicação por entidade pendente: se já existe op pendente para
  /// `(entity_type, entity_id)`, o payload é atualizado para o estado mais
  /// recente (upsert-latest-wins) em vez de empilhar ops redundantes.
  Future<void> recordMutations(Iterable<SyncMutation> mutations) async {
    final list = mutations.toList();
    if (list.isEmpty) return;
    final now = DateTime.now().toUtc().millisecondsSinceEpoch;
    await _db.transaction(() async {
      for (final m in list) {
        final payloadJson = jsonEncode(m.payload);
        await _db.customStatement(
          'INSERT INTO domain_mutations '
          '(entity_type, entity_id, payload, updated_at) VALUES (?, ?, ?, ?) '
          'ON CONFLICT(entity_type, entity_id) DO UPDATE SET '
          'payload = excluded.payload, updated_at = excluded.updated_at',
          [m.entityType, m.entityId, payloadJson, now],
        );
        final pending = await _db
            .customSelect(
              'SELECT seq FROM outbox WHERE entity_type = ? AND entity_id = ? '
              'AND synced_at IS NULL ORDER BY seq LIMIT 1',
              variables: [Variable(m.entityType), Variable(m.entityId)],
            )
            .get();
        if (pending.isNotEmpty) {
          await _db.customStatement(
            'UPDATE outbox SET payload = ?, operation = ?, priority = ? '
            'WHERE seq = ?',
            [
              payloadJson,
              m.operation,
              m.priority,
              pending.first.read<int>('seq'),
            ],
          );
        } else {
          await _db.customStatement(
            'INSERT INTO outbox '
            '(op_id, entity_type, entity_id, operation, payload, priority, '
            'created_at, trace_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
              SecureIds.uuidV4(),
              m.entityType,
              m.entityId,
              m.operation,
              payloadJson,
              m.priority,
              now,
              SecureIds.traceId(),
            ],
          );
        }
      }
    });
  }

  Future<void> recordMutation(SyncMutation mutation) =>
      recordMutations([mutation]);

  /// Descarta operações pendentes e a projeção de uma entidade removida
  /// localmente antes de qualquer envio (evita ressuscitar no servidor um
  /// registro apagado no tablet).
  Future<void> discardPending(String entityType, String entityId) async {
    await _db.transaction(() async {
      await _db.customStatement(
        'DELETE FROM outbox WHERE entity_type = ? AND entity_id = ? '
        'AND synced_at IS NULL',
        [entityType, entityId],
      );
      await _db.customStatement(
        'DELETE FROM domain_mutations WHERE entity_type = ? AND entity_id = ?',
        [entityType, entityId],
      );
    });
  }

  /// Próximo lote a drenar: P0 antes de P1 e ordem causal (`seq`) dentro de
  /// cada prioridade.
  Future<List<OutboxOp>> pendingBatch({int limit = defaultBatchSize}) async {
    final rows = await _db
        .customSelect(
          'SELECT seq, op_id, entity_type, entity_id, operation, payload, '
          'priority, attempts, last_error, created_at, trace_id, '
          'freshness_ms FROM outbox '
          'WHERE synced_at IS NULL ORDER BY priority ASC, attempts ASC, seq ASC LIMIT ?',
          variables: [Variable(limit)],
        )
        .get();
    return rows.map(OutboxOp.fromRow).toList();
  }

  Future<int> pendingCount() async {
    final rows = await _db
        .customSelect(
          'SELECT COUNT(*) AS c FROM outbox WHERE synced_at IS NULL',
        )
        .get();
    return rows.first.read<int>('c');
  }

  /// Momento (UTC) em que entrou na fila a operação pendente mais antiga, ou
  /// `null` com a fila vazia. Alimenta o estado do tablet no painel (#277):
  /// "tem coisa parada há quanto tempo".
  Future<DateTime?> oldestPendingCreatedAt() async {
    final rows = await _db
        .customSelect(
          'SELECT MIN(created_at) AS m FROM outbox WHERE synced_at IS NULL',
        )
        .get();
    final ms = rows.first.readNullable<int>('m');
    if (ms == null) return null;
    return DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true);
  }

  /// [freshnessMs] é o `server_received_at - occurred_at` medido no ACK
  /// (SEC-01 — sync freshness); `null` em replay `duplicate` sem record novo.
  Future<bool> markSynced(
    int seq, {
    int? freshnessMs,
    String? expectedPayloadJson,
  }) async {
    final where = expectedPayloadJson == null
        ? 'seq = ?'
        : 'seq = ? AND payload = ?';
    final vars = <Object?>[
      DateTime.now().toUtc().millisecondsSinceEpoch,
      freshnessMs,
      seq,
      if (expectedPayloadJson != null) expectedPayloadJson,
    ];
    final rows = await _db.customUpdate(
      'UPDATE outbox SET synced_at = ?, freshness_ms = ?, '
      'last_error = NULL WHERE $where',
      variables: vars.map((v) => Variable(v)).toList(),
    );
    return rows > 0;
  }

  Future<void> markFailed(int seq, String error) async {
    await _db.customStatement(
      'UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE seq = ?',
      [error, seq],
    );
  }

  /// Apoio a testes: contagens das duas tabelas do par transacional.
  Future<int> domainMutationCount() async {
    final rows = await _db
        .customSelect('SELECT COUNT(*) AS c FROM domain_mutations')
        .get();
    return rows.first.read<int>('c');
  }

  Future<int> outboxRowCount() async {
    final rows = await _db
        .customSelect('SELECT COUNT(*) AS c FROM outbox')
        .get();
    return rows.first.read<int>('c');
  }

  Future<void> close() => _db.close();
}
