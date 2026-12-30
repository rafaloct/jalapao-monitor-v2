import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show appFlavor;
import 'package:hive/hive.dart';
import 'package:pocketbase/pocketbase.dart';

import '../config/app_config.dart';
import 'device_session.dart';
import 'sync_sink.dart';

/// Tipo do último erro de sync, em categorias que a coordenação entende.
/// Os valores batem com o select `last_error_kind` da coleção
/// `device_status` (migration 1797700000).
enum SyncErrorKind {
  nenhum,
  semRede('sem_rede'),
  conta,
  recusado,
  servidor,
  outro;

  const SyncErrorKind([this._wire]);
  final String? _wire;

  String get wire => _wire ?? name;

  /// Classifica a exceção que derrubou uma operação ou o ciclo.
  static SyncErrorKind of(Object error) {
    final e = error is SyncUnavailableException ? error.cause : error;
    if (e is ClientException) {
      final code = e.statusCode;
      if (code == 0) return semRede;
      if (code == 401 || code == 403) return conta;
      if (code >= 500) return servidor;
      if (code >= 400) return recusado;
      return outro;
    }
    if (e is TimeoutException) return semRede;
    // SocketException (nativo) sem importar dart:io — o build web não tem
    // essa classe; o nome no toString classifica igual nas duas plataformas.
    if (e.toString().contains('SocketException')) return semRede;
    if (error is SyncUnavailableException) return semRede;
    return outro;
  }
}

/// Retrato do tablet enviado ao PocketBase no fim de cada ciclo de sync
/// (#277). Só metadados operacionais: nenhum dado de turista, e a conta do
/// posto aparece só pelo rótulo `posto-NN`, nunca pelo e-mail completo.
@immutable
class DeviceStatusReport {
  final String tabletId;
  final String appVersion;
  final String buildSha;
  final String flavor;

  /// `nenhuma` (sem conta vinculada), `posto` ou `gestao`.
  final String accountKind;
  final String postoLabel;
  final bool tokenValid;
  final int pendingCount;
  final DateTime? oldestPendingAt;
  final DateTime? lastSyncOkAt;
  final SyncErrorKind lastErrorKind;
  final int consecutiveFailures;
  final DateTime reportedAt;
  final String placeId;

  const DeviceStatusReport({
    required this.tabletId,
    required this.accountKind,
    required this.reportedAt,
    this.appVersion = '',
    this.buildSha = '',
    this.flavor = '',
    this.postoLabel = '',
    this.tokenValid = false,
    this.pendingCount = 0,
    this.oldestPendingAt,
    this.lastSyncOkAt,
    this.lastErrorKind = SyncErrorKind.nenhum,
    this.consecutiveFailures = 0,
    this.placeId = '',
  });

  static final RegExp _postoEmail = RegExp(r'^(posto-\d{1,4})@');

  /// Classifica a conta vinculada sem expor o e-mail: `posto-03@...` vira
  /// `posto` + `posto-03`; qualquer outra conta é `gestao`; sem conta,
  /// `nenhuma`.
  static ({String kind, String label}) accountOf(String? email) {
    if (email == null || email.isEmpty) return (kind: 'nenhuma', label: '');
    final m = _postoEmail.firstMatch(email.toLowerCase());
    if (m != null) return (kind: 'posto', label: m.group(1)!);
    return (kind: 'gestao', label: '');
  }

  /// Monta o retrato com o que o app sabe agora.
  factory DeviceStatusReport.current({
    required String tabletId,
    required int pendingCount,
    required DateTime? oldestPendingAt,
    required DateTime? lastSyncOkAt,
    required SyncErrorKind lastErrorKind,
    required int consecutiveFailures,
    String placeId = '',
    DeviceSession? session,
    DateTime? now,
  }) {
    final s = session ?? DeviceSession.instance;
    final account = accountOf(s.email);
    return DeviceStatusReport(
      tabletId: tabletId,
      appVersion: AppConfig.appVersion,
      buildSha: AppConfig.gitSha,
      flavor: appFlavor ?? '',
      accountKind: account.kind,
      postoLabel: account.label,
      tokenValid: s.isLinked && s.hasValidToken,
      pendingCount: pendingCount,
      oldestPendingAt: oldestPendingAt,
      lastSyncOkAt: lastSyncOkAt,
      lastErrorKind: lastErrorKind,
      consecutiveFailures: consecutiveFailures,
      reportedAt: now ?? DateTime.now(),
      placeId: placeId,
    );
  }

  static String? _iso(DateTime? t) => t?.toUtc().toIso8601String();

  static String _cut(String s, int max) =>
      s.length <= max ? s : s.substring(0, max);

  Map<String, dynamic> toBody() => {
    'tablet_id': _cut(tabletId, 64),
    'app_version': _cut(appVersion, 40),
    'build_sha': _cut(buildSha, 40),
    'flavor': _cut(flavor, 20),
    'account_kind': accountKind,
    'posto_label': postoLabel,
    'token_valid': tokenValid,
    'pending_count': pendingCount < 0 ? 0 : pendingCount,
    'oldest_pending_at': _iso(oldestPendingAt) ?? '',
    'last_sync_ok_at': _iso(lastSyncOkAt) ?? '',
    'last_error_kind': lastErrorKind.wire,
    'consecutive_failures': consecutiveFailures < 0 ? 0 : consecutiveFailures,
    'reported_at': _iso(reportedAt),
    'place_id': _cut(placeId, 64),
  };

  /// O que, se mudar, merece envio imediato (sem esperar o intervalo):
  /// conta, token, ter ou não pendência, tipo de erro, versão, local.
  String get signature => [
    tabletId,
    accountKind,
    postoLabel,
    tokenValid,
    pendingCount > 0,
    lastErrorKind.wire,
    appVersion,
    buildSha,
    placeId,
  ].join('|');
}

/// Grava o retrato no registro do tablet. Lança em falha; o
/// [DeviceHeartbeat] engole o erro.
typedef DeviceStatusSender = Future<void> Function(
  String recordId,
  Map<String, dynamic> body,
);

/// Envia o estado do tablet ao PocketBase, pegando carona no ciclo de sync:
/// não abre timer próprio, não bloqueia o dreno e nunca derruba o app.
///
/// Envia quando o retrato muda ([DeviceStatusReport.signature]) ou quando já
/// passou [interval] desde o último envio, e nunca mais de uma vez a cada
/// [minGap]. Falhas são silenciosas (o painel mostra o tablet como calado).
class DeviceHeartbeat {
  static const Duration defaultInterval = Duration(minutes: 5);
  static const Duration defaultMinGap = Duration(seconds: 30);
  static const Duration sendTimeout = Duration(seconds: 10);

  /// Chaves no box `config` do Hive.
  static const String recordIdKey = 'deviceStatusRecordId';
  static const String recordTabletKey = 'deviceStatusTabletId';

  /// Instância do app; os testes criam as suas com [sender] falso.
  static DeviceHeartbeat instance = DeviceHeartbeat();

  final DeviceStatusSender _send;
  final DateTime Function() _now;
  final Duration interval;
  final Duration minGap;

  DateTime? _lastAttemptAt;
  DateTime? _lastSentAt;
  String? _lastSignature;
  Future<bool>? _inFlight;

  DeviceHeartbeat({
    DeviceStatusSender? sender,
    DateTime Function()? now,
    this.interval = defaultInterval,
    this.minGap = defaultMinGap,
  }) : _send = sender ?? pocketBaseSender,
       _now = now ?? DateTime.now;

  DateTime? get lastSentAt => _lastSentAt;

  /// Decide e, se for a hora, envia. Devolve `true` só quando gravou.
  Future<bool> maybeSend(String recordId, DeviceStatusReport report) {
    final running = _inFlight;
    if (running != null) return running;
    if (!_due(report)) return Future.value(false);
    final run = _sendNow(recordId, report);
    _inFlight = run;
    run.whenComplete(() => _inFlight = null);
    return run;
  }

  bool _due(DeviceStatusReport report) {
    final now = _now();
    final attempt = _lastAttemptAt;
    if (attempt != null && now.difference(attempt) < minGap) return false;
    final sent = _lastSentAt;
    if (sent == null) return true;
    if (report.signature != _lastSignature) return true;
    return now.difference(sent) >= interval;
  }

  Future<bool> _sendNow(String recordId, DeviceStatusReport report) async {
    _lastAttemptAt = _now();
    try {
      await _send(recordId, report.toBody()).timeout(sendTimeout);
      _lastSentAt = _now();
      _lastSignature = report.signature;
      return true;
    } catch (e) {
      debugPrint('Estado do tablet não enviado: $e');
      return false;
    }
  }

  /// Id do registro deste tablet, guardado no box `config`. Gera um novo na
  /// primeira vez e quando o `tabletId` muda (o servidor não deixa trocar o
  /// `tablet_id` de um registro existente).
  static Future<String> recordIdFor(
    Box config,
    String tabletId, [
    Random? rng,
  ]) async {
    final id = config.get(recordIdKey) as String?;
    final forTablet = config.get(recordTabletKey) as String?;
    if (id != null && id.length == 15 && forTablet == tabletId) return id;
    final fresh = newRecordId(rng);
    await config.put(recordIdKey, fresh);
    await config.put(recordTabletKey, tabletId);
    return fresh;
  }

  static const String _idAlphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';

  /// Id aleatório no formato do PocketBase (15 caracteres `[a-z0-9]`).
  /// Aleatório de propósito: o servidor devolve o registro numa atualização
  /// permitida, então o id não pode ser adivinhável a partir do `tablet_id`.
  static String newRecordId([Random? rng]) {
    final r = rng ?? Random.secure();
    return List.generate(
      15,
      (_) => _idAlphabet[r.nextInt(_idAlphabet.length)],
    ).join();
  }

  /// Envio padrão: atualiza o registro do tablet e cria na primeira vez
  /// (404). Usa o token do posto quando houver; se o servidor recusar o
  /// token (401/403), tenta uma vez sem conta, porque é justamente o tablet
  /// com conta quebrada que a coordenação precisa enxergar.
  static Future<void> pocketBaseSender(
    String recordId,
    Map<String, dynamic> body,
  ) async {
    try {
      await _upsert(DeviceSession.client(), recordId, body);
    } on ClientException catch (e) {
      if (e.statusCode != 401 && e.statusCode != 403) rethrow;
      await _upsert(PocketBase(AppConfig.pbUrl), recordId, body);
    }
  }

  static Future<void> _upsert(
    PocketBase pb,
    String recordId,
    Map<String, dynamic> body,
  ) async {
    final col = pb.collection('device_status');
    try {
      await col.update(recordId, body: body);
    } on ClientException catch (e) {
      if (e.statusCode != 404) rethrow;
      await col.create(body: {...body, 'id': recordId});
    }
  }
}
