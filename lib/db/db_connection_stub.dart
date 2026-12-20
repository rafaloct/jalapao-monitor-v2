import 'package:drift/drift.dart';

Future<DatabaseConnection> openAppDatabaseConnection(String fileName) {
  throw UnsupportedError(
    'Outbox SQLite indisponível nesta plataforma; '
    'o sync degrada para a varredura Hive.',
  );
}
