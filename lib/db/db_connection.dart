/// Abertura do banco da outbox por plataforma.
///
/// - Nativo: SQLite em arquivo, isolate dedicado, WAL/FULL/busy_timeout.
/// - Web: Drift Wasm (OPFS ou IndexedDB) com `sqlite3.wasm` +
///   `drift_worker.js` servidos ao lado do app — ver
///   `docs/operations/FLUTTER_WEB_PARIDADE.md` e
///   `tooling/web/build_web.sh`, que baixa/compila esses assets.
/// - Outras: erro explícito; o `main` degrada para a varredura Hive.
export 'db_connection_stub.dart'
    if (dart.library.ffi) 'db_connection_io.dart'
    if (dart.library.js_interop) 'db_connection_web.dart';
