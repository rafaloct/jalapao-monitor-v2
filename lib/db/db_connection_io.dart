import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path_provider/path_provider.dart';

import 'app_database.dart';

/// Nativo: arquivo nos documentos do app, isolate dedicado (WAL permite
/// leitores concorrentes e `busy_timeout` serializa escritores).
Future<DatabaseConnection> openAppDatabaseConnection(String fileName) async {
  final dir = await getApplicationDocumentsDirectory();
  final file = File('${dir.path}${Platform.pathSeparator}$fileName');
  return NativeDatabase.createBackgroundConnection(
    file,
    setup: AppDatabase.applyPragmas,
  );
}
