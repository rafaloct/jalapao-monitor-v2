import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';

/// Banco SQLite da outbox transacional (SYNC-01).
///
/// Em produção o banco abre via `NativeDatabase.createBackgroundConnection`,
/// que executa o SQLite em um **isolate dedicado**. O `setup` aplica os
/// pragmas exigidos pela spec: `journal_mode=WAL`, `synchronous=FULL` e
/// `busy_timeout=5000` (durabilidade em crash + espera limitada por lock).
///
/// O schema é administrado por DDL idempotente em [_ensureSchema]: o codegen
/// do `drift_dev` é incompatível com o `hive_generator` no mesmo pubspec
/// (analyzer `<7.0.0` vs `>=6.11`), então a tabela é mantida sem gerador.
class AppDatabase extends GeneratedDatabase {
  AppDatabase(super.executor);

  AppDatabase.connect(super.connection) : super.connect();

  @override
  int get schemaVersion => 3;

  /// Sem tabelas declaradas no DSL — o schema abaixo é gerenciado por DDL
  /// idempotente (ver doc da classe).
  @override
  Iterable<TableInfo> get allTables => const [];

  @override
  MigrationStrategy get migration => MigrationStrategy(
    onCreate: (_) => _ensureSchema(),
    onUpgrade: (_, _, _) => _ensureSchema(),
    beforeOpen: (_) => _ensureSchema(),
  );

  /// DDL idempotente do outbox transacional.
  ///
  /// `domain_mutations` é a projeção transacional da mutação de domínio e
  /// `outbox` a fila de transporte pendente — ambas gravadas na mesma
  /// transação por `OutboxStore.recordMutations`.
  Future<void> _ensureSchema() async {
    await customStatement('''
      CREATE TABLE IF NOT EXISTS domain_mutations (
        entity_type TEXT NOT NULL,
        entity_id   TEXT NOT NULL,
        payload     TEXT NOT NULL,
        updated_at  INTEGER NOT NULL,
        PRIMARY KEY (entity_type, entity_id)
      )
    ''');
    await customStatement('''
      CREATE TABLE IF NOT EXISTS outbox (
        seq          INTEGER PRIMARY KEY AUTOINCREMENT,
        op_id        TEXT NOT NULL UNIQUE,
        entity_type  TEXT NOT NULL,
        entity_id    TEXT NOT NULL,
        operation    TEXT NOT NULL,
        payload      TEXT NOT NULL,
        priority     INTEGER NOT NULL DEFAULT 0,
        attempts     INTEGER NOT NULL DEFAULT 0,
        last_error   TEXT,
        created_at   INTEGER NOT NULL,
        synced_at    INTEGER,
        trace_id     TEXT,
        freshness_ms INTEGER
      )
    ''');
    await customStatement(
      'CREATE INDEX IF NOT EXISTS idx_outbox_pending '
      'ON outbox (synced_at, priority, seq)',
    );
    // PRN-01: fila física de impressão (job pendente sobrevive a restart —
    // F4). `state`: pending|printing|done|failed — terminal `failed` deixa o
    // documento intacto; reenvio cria job novo com o mesmo `reprint_count`
    // (payment-print-events.md §4.2).
    await customStatement('''
      CREATE TABLE IF NOT EXISTS print_queue (
        seq           INTEGER PRIMARY KEY AUTOINCREMENT,
        job_ref       TEXT NOT NULL UNIQUE,
        document_kind TEXT NOT NULL,
        linked_ref    TEXT NOT NULL,
        printer_ref   TEXT,
        session_id    TEXT,
        place_id      TEXT,
        device_id     TEXT,
        payload_b64   TEXT NOT NULL,
        qr_payload    TEXT,
        cut           INTEGER NOT NULL DEFAULT 1,
        reprint_count INTEGER NOT NULL DEFAULT 0,
        state         TEXT NOT NULL DEFAULT 'pending',
        error_kind    TEXT,
        detail        TEXT,
        attempts      INTEGER NOT NULL DEFAULT 0,
        created_at    INTEGER NOT NULL,
        finished_at   INTEGER
      )
    ''');
    await customStatement(
      'CREATE INDEX IF NOT EXISTS idx_print_queue_pending '
      'ON print_queue (state, seq)',
    );
    // SEC-01: `CREATE TABLE IF NOT EXISTS` não adiciona colunas em bancos já
    // existentes no campo — ALTER idempotente cobre a migração v1→v2.
    await _ensureColumn('outbox', 'trace_id', 'trace_id TEXT');
    await _ensureColumn('outbox', 'freshness_ms', 'freshness_ms INTEGER');
  }

  /// Adiciona a coluna se ausente (`PRAGMA table_info`), sem erro quando já
  /// existe — migração barata e repetível a cada open.
  Future<void> _ensureColumn(String table, String column, String ddl) async {
    final cols = await customSelect('PRAGMA table_info($table)').get();
    final exists = cols.any((row) => row.read<String>('name') == column);
    if (!exists) {
      await customStatement('ALTER TABLE $table ADD COLUMN $ddl');
    }
  }

  /// Conexão com o arquivo em isolate dedicado (WAL permite leitores
  /// concorrentes e `busy_timeout` serializa escritores).
  static DatabaseConnection backgroundConnection(File file) {
    return NativeDatabase.createBackgroundConnection(file, setup: applyPragmas);
  }

  /// Pragmas do SYNC-01 — top-level/static porque `setup` é enviado ao
  /// isolate e não pode capturar estado.
  static void applyPragmas(dynamic db) {
    db.execute('PRAGMA journal_mode = WAL');
    db.execute('PRAGMA synchronous = FULL');
    db.execute('PRAGMA busy_timeout = 5000');
  }
}
