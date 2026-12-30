import 'package:drift/drift.dart';
import 'package:drift/wasm.dart';
import 'package:flutter/foundation.dart';

/// Web: Drift Wasm sobre OPFS (preferencial) ou IndexedDB.
///
/// Os URIs são relativos de propósito: resolvem contra o `<base href>` do
/// build, então o mesmo artefato funciona em domínio próprio (`/`) e em
/// subrota (`triovia.org/app/` com `--base-href=/app/`). Os arquivos
/// `sqlite3.wasm` e `drift_worker.js` precisam estar na raiz servida do
/// app — `tooling/web/build_web.sh` os prepara antes do build.
///
/// Sem os assets ou sem API de persistência, `WasmDatabase.open` lança e o
/// `main` degrada para a varredura Hive (offline continua, sem a outbox
/// transacional). WAL não existe no web: a durabilidade é a do OPFS/
/// IndexedDB do navegador, por origem — limpar dados do site apaga a fila
/// local, por isso o sync precisa drenar antes de trocar de aparelho.
Future<DatabaseConnection> openAppDatabaseConnection(String fileName) async {
  final name = fileName.replaceAll(RegExp(r'\.db$'), '');
  final result = await WasmDatabase.open(
    databaseName: name,
    sqlite3Uri: Uri.parse('sqlite3.wasm'),
    driftWorkerUri: Uri.parse('drift_worker.js'),
  );
  if (result.missingFeatures.isNotEmpty) {
    debugPrint(
      'Outbox web em ${result.chosenImplementation} '
      '(sem ${result.missingFeatures.join(', ')}).',
    );
  }
  return result.resolvedExecutor;
}
