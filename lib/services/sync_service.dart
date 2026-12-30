import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:hive/hive.dart';
import 'package:pocketbase/pocketbase.dart';

import '../db/outbox_store.dart';
import '../models/manual_adjustment_event.dart';
import '../models/visit.dart';
import '../models/place.dart';
import '../models/place_offer.dart';
import '../models/place_visit.dart';
import '../models/reservation.dart';
import 'folio/folio_record_id.dart';
import 'sync_sink.dart';
import 'device_heartbeat.dart';
import 'device_session.dart';

/// Handle de cancelamento devolvido por [SyncScheduler].
typedef ScheduleHandle = void Function();

/// Injeta a criação de timers — testes capturam `delay` + `action` em vez de
/// esperar tempo real.
typedef SyncScheduler = ScheduleHandle Function(
  Duration delay,
  void Function() action,
);

/// Probe de conectividade injetável — `connectivity_plus` usa platform
/// channels indisponíveis em testes unitários.
abstract class ConnectivityProbe {
  Future<bool> isOnline();

  /// Emite quando a conectividade retorna (janela de jitter de reconexão).
  Stream<bool> get onReconnected;
}

/// Implementação real sobre `connectivity_plus`.
class ConnectivityPlusProbe implements ConnectivityProbe {
  final Connectivity _connectivity;

  ConnectivityPlusProbe([Connectivity? connectivity])
    : _connectivity = connectivity ?? Connectivity();

  @override
  Future<bool> isOnline() async {
    try {
      final result = await _connectivity.checkConnectivity();
      return !result.contains(ConnectivityResult.none);
    } catch (_) {
      return false; // falha no check → assume offline (comportamento legado)
    }
  }

  @override
  Stream<bool> get onReconnected => _connectivity.onConnectivityChanged
      .where((result) => !result.contains(ConnectivityResult.none))
      .map((_) => true);
}

/// Contadores visíveis do estado de sync (SYNC-01 — substitui o debugPrint
/// como única forma de observar falhas; alimenta o painel de operação e o
/// `pending_outbox_count` do contrato device-heartbeat).
class SyncStats {
  final int pendingCount;
  final int consecutiveFailures;
  final int totalFailures;
  final int totalSent;
  final DateTime? lastSyncAt;
  final DateTime? lastFailureAt;
  final String? lastError;
  final bool isRunning;

  /// SEC-01 — *sync freshness* do último op confirmado:
  /// `server_received_at - occurred_at`. Valor negativo expõe skew de relógio
  /// do tablet (device à frente do servidor).
  final Duration? lastFreshness;

  const SyncStats({
    required this.pendingCount,
    required this.consecutiveFailures,
    required this.totalFailures,
    required this.totalSent,
    this.lastSyncAt,
    this.lastFailureAt,
    this.lastError,
    required this.isRunning,
    this.lastFreshness,
  });
}

enum _Outcome { clean, backlog, offline, error }

/// SyncService — drena a outbox transacional SQLite (SYNC-01) para o
/// PocketBase com Exponential Backoff **Full Jitter**.
///
/// Substituído o `Timer.periodic(30s)` rígido por um agendador adaptativo
/// (thundering herd de tablets reconectando em massa):
/// - `base=2s`, `cap=180s`, delay = `uniform(0, min(cap, base * 2^streak))`;
/// - jitter inicial/de reconexão `0–15s` (start e retorno de conectividade);
/// - mutex *single-flight* de processo: `syncAll` concorrente coalesce no
///   mesmo ciclo em voo — nunca duplica envio;
/// - dreno em lotes de 50 ops, filas P0 (metadados) antes de P1 (mídia) e
///   ordenação causal por `seq`;
/// - contador de falhas exposto via [stats] em vez de apenas `debugPrint`.
///
/// Sem [OutboxStore] o serviço degrada para a varredura legada por `isSynced`
/// nas boxes Hive (comportamento anterior preservado).
class SyncService {
  static const int batchSize = OutboxStore.defaultBatchSize;
  static const Duration backoffBase = Duration(seconds: 2);
  static const Duration backoffCap = Duration(seconds: 180);
  static const Duration reconnectJitterMax = Duration(seconds: 15);

  final PocketBase _pb = DeviceSession.client();

  /// Callback acionado quando um erro de sync ocorre.
  /// Permite que Providers exibam o erro na UI sem acoplamento.
  final void Function(String message)? onError;

  /// Callback com os contadores atualizados a cada mudança de estado.
  final void Function(SyncStats stats)? onStats;

  final Box<Visit>? _visitsBox;
  final Box<Place>? _placesBox;
  final Box<PlaceVisit>? _placeVisitsBox;
  final Box<Reservation>? _reservationsBox;
  final Box? _configBox;
  final OutboxStore? _outbox;
  final SyncSink _sink;
  final ConnectivityProbe _probe;
  final Random _jitter;
  final SyncScheduler _scheduler;

  /// Estado do tablet para o painel (#277). `null` desliga o envio (testes
  /// com sink falso e o construtor legado).
  final DeviceHeartbeat? _heartbeat;

  /// Mutex single-flight **de processo** (static): os dois providers criam
  /// instâncias próprias de SyncService sobre a mesma outbox — o lock
  /// compartilhado impede drenos concorrentes entre elas.
  static Future<void>? _sharedInFlight;

  ScheduleHandle? _cancelScheduled;
  StreamSubscription<bool>? _reconnectSub;
  bool _started = false;
  int _backoffStreak = 0;

  /// Estado visível do sync é do APARELHO, não da instância (#374): os
  /// dois providers criam instâncias próprias sobre a mesma outbox e o
  /// tribunal viu home "Sincronizado" x Contas "Ainda não sincronizou".
  /// Pendências, último sync confirmado e ciclo em voo são compartilhados
  /// (mesmo motivo do mutex single-flight); contadores de falha/envio
  /// seguem por instância para o painel/backoff.
  static int _sharedPendingCount = 0;
  int _consecutiveFailures = 0;
  int _totalFailures = 0;
  int _totalSent = 0;
  static DateTime? _sharedLastSyncAt;
  DateTime? _lastFailureAt;
  String? _lastError;

  /// Para o estado do tablet (#277): compartilhados entre as instâncias pelo
  /// mesmo motivo do mutex — os ciclos se alternam entre os dois providers e
  /// o painel precisa de um retrato só do aparelho.
  static SyncErrorKind _reportErrorKind = SyncErrorKind.nenhum;
  static DateTime? _reportLastCleanAt;
  Duration? _lastFreshness;
  static bool _sharedIsSyncing = false;

  /// Constructor com suporte opcional a Places e eventos de auditoria (AUD-3)
  /// + outbox transacional SQLite (SYNC-01).
  SyncService({
    Box<Visit>? visitsBox,
    Box<Place>? placesBox,
    Box<PlaceVisit>? placeVisitsBox,
    Box<Reservation>? reservationsBox,
    Box? configBox,
    OutboxStore? outbox,
    SyncSink? sink,
    ConnectivityProbe? probe,
    Random? jitter,
    SyncScheduler? scheduler,
    DeviceHeartbeat? heartbeat,
    this.onError,
    this.onStats,
  }) : _visitsBox = visitsBox,
       _placesBox = placesBox,
       _placeVisitsBox = placeVisitsBox,
       _reservationsBox = reservationsBox,
       _configBox = configBox,
       _outbox = outbox,
       _sink = sink ?? PocketBaseSyncSink(DeviceSession.client()),
       _probe = probe ?? ConnectivityPlusProbe(),
       _jitter = jitter ?? Random.secure(),
       _scheduler = scheduler ?? _defaultScheduler,
       // Só o caminho de produção (sink real) fala com o servidor por padrão.
       _heartbeat =
           heartbeat ?? (sink == null ? DeviceHeartbeat.instance : null);

  /// Backwards compatibility constructor
  SyncService.legacy(Box<Visit> visitsBox, {Box? configBox, this.onError})
    : onStats = null,
      _visitsBox = visitsBox,
      _placesBox = null,
      _placeVisitsBox = null,
      _reservationsBox = null,
      _configBox = configBox,
      _outbox = null,
      _sink = PocketBaseSyncSink(DeviceSession.client()),
      _probe = ConnectivityPlusProbe(),
      _jitter = Random.secure(),
      _scheduler = _defaultScheduler,
      _heartbeat = null;

  static ScheduleHandle _defaultScheduler(
    Duration delay,
    void Function() action,
  ) {
    final timer = Timer(delay, action);
    return timer.cancel;
  }

  /// Estado observável atual (contador de falhas visível — SYNC-01).
  SyncStats get stats => SyncStats(
    pendingCount: _sharedPendingCount,
    consecutiveFailures: _consecutiveFailures,
    totalFailures: _totalFailures,
    totalSent: _totalSent,
    lastSyncAt: _sharedLastSyncAt,
    lastFailureAt: _lastFailureAt,
    lastError: _lastError,
    isRunning: _sharedIsSyncing,
    lastFreshness: _lastFreshness,
  );

  void startPeriodicSync() {
    _started = true;
    _reconnectSub ??= _probe.onReconnected.listen((_) => _onReconnected());
    // Jitter inicial (0–15s): a frota não sincroniza em bloco ao ligar.
    _schedule(_reconnectJitter());
  }

  void stopSync() {
    _started = false;
    _cancelScheduled?.call();
    _cancelScheduled = null;
  }

  /// Alias backwards compatibility
  void stopPeriodicSync() => stopSync();

  void dispose() {
    stopSync();
    _reconnectSub?.cancel();
    _reconnectSub = null;
  }

  /// Executa um ciclo de drenagem agora, coalescendo chamadas concorrentes
  /// no mesmo ciclo em voo (mutex single-flight — sem duplicidade de envio).
  Future<void> syncAll() {
    final running = _sharedInFlight;
    if (running != null) return running;
    final run = _cycle();
    _sharedInFlight = run;
    run.whenComplete(() {
      if (identical(_sharedInFlight, run)) _sharedInFlight = null;
    });
    return run;
  }

  /// Agenda um flush rápido após registrar mutações (jitter ~[0, base]).
  void kick() {
    if (_started) _schedule(_fullJitter(0));
  }

  /// Registra mutações de domínio + entradas de outbox **na mesma transação**
  /// SQLite e agenda a drenagem. Sem outbox configurada é no-op (o chamador
  /// continua coberto pela varredura legada por `isSynced`).
  Future<void> recordMutations(Iterable<SyncMutation> mutations) async {
    final outbox = _outbox;
    if (outbox == null) return;
    await outbox.recordMutations(mutations.map(_translateFolioMutation));
    _sharedPendingCount = await outbox.pendingCount();
    _emitStats();
    kick();
  }

  Future<void> recordMutation(SyncMutation mutation) =>
      recordMutations([mutation]);

  /// Descarta operações pendentes de uma entidade removida localmente antes
  /// de qualquer envio (não ressuscita no servidor o que foi apagado).
  Future<void> discardPending(String entityType, String entityId) async {
    final outbox = _outbox;
    if (outbox == null) return;
    await outbox.discardPending(entityType, entityId);
    // Op antiga do folio pode estar gravada com o ref como entity_id
    // (formato pré-#320, inválido como id PocketBase): descarta as
    // duas formas para a convergência não deixar resíduo pendente.
    if (_isFolioEntity(entityType)) {
      final recordId = folioRecordId(entityId);
      if (recordId != entityId) {
        await outbox.discardPending(entityType, recordId);
      }
    }
  }

  /// Entidades do folio cujo ref (`fol_*`/`chg_*`/`ord_*`) não é um
  /// `id` PocketBase válido — ver `folio_record_id.dart`.
  static bool _isFolioEntity(String entityType) =>
      entityType == OutboxStore.entityGuestFolio ||
      entityType == OutboxStore.entityFolioCharge ||
      entityType == OutboxStore.entityMealOrder;

  static String? _folioRefOf(String entityType, Map<String, dynamic> payload) {
    final key = switch (entityType) {
      OutboxStore.entityGuestFolio => 'folio_ref',
      OutboxStore.entityFolioCharge => 'charge_ref',
      OutboxStore.entityMealOrder => 'order_ref',
      _ => null,
    };
    final ref = key == null ? null : payload[key];
    return ref is String && ref.isNotEmpty ? ref : null;
  }

  /// Traduz mutação do folio para a outbox: `entity_id` e `payload.id`
  /// viram o id PocketBase derivado; o ref do domínio permanece nos
  /// campos `folio_ref`/`charge_ref`/`order_ref`. Demais entidades
  /// passam intactas (sem regressão em visits/place_visits/reservations).
  static SyncMutation _translateFolioMutation(SyncMutation mutation) {
    if (!_isFolioEntity(mutation.entityType)) return mutation;
    final ref =
        _folioRefOf(mutation.entityType, mutation.payload) ?? mutation.entityId;
    final recordId = folioRecordId(ref);
    if (recordId == mutation.entityId && mutation.payload['id'] == recordId) {
      return mutation;
    }
    final payload = {...mutation.payload, 'id': recordId};
    return mutation.operation == OutboxStore.opCreate
        ? SyncMutation.create(
            mutation.entityType,
            recordId,
            payload,
            priority: mutation.priority,
          )
        : SyncMutation.upsert(
            mutation.entityType,
            recordId,
            payload,
            priority: mutation.priority,
          );
  }

  /// Ids de entidades com op ainda pendente na outbox, restrito a
  /// [entityTypes]. O sync-down do folio (#320) usa para não sobrescrever
  /// mutação local ainda não enviada com o remoto do mesmo estágio.
  /// Sem outbox configurada devolve vazio (nada pendente conhecido).
  Future<Set<String>> pendingEntityIds(Set<String> entityTypes) async {
    final outbox = _outbox;
    if (outbox == null || entityTypes.isEmpty) return const {};
    final batch = await outbox.pendingBatch(limit: 10000);
    return {
      for (final op in batch)
        if (entityTypes.contains(op.entityType))
          // Fora da outbox fala-se em ref do domínio, não em id do record.
          _folioRefOf(op.entityType, op.payload) ?? op.entityId,
    };
  }

  // ── Ciclo de drenagem + agendamento adaptativo ─────────────────────────

  Future<void> _cycle() async {
    _sharedIsSyncing = true;
    _emitStats();
    _Outcome outcome;
    try {
      // Conta do posto: renova o token antes de enviar, se estiver perto de
      // vencer. Sem conta vinculada é no-op; sem sinal, tenta no próximo ciclo.
      await DeviceSession.instance.ensureFresh();
      outcome = await _drain();
    } catch (e) {
      _registerFailure('Falha geral de sincronização', e);
      outcome = _Outcome.error;
    }
    _sharedIsSyncing = false;

    switch (outcome) {
      case _Outcome.clean:
        _consecutiveFailures = 0;
        _backoffStreak = 0;
        _sharedLastSyncAt = DateTime.now();
        _reportErrorKind = SyncErrorKind.nenhum;
        _reportLastCleanAt = _sharedLastSyncAt;
        // Varredura idle no teto: sem tráfego ocioso de 30s — mutações
        // disparam `kick()` e reconexão tem jitter próprio.
        if (_started) _schedule(backoffCap);
      case _Outcome.backlog:
      case _Outcome.offline:
      case _Outcome.error:
        _backoffStreak++;
        if (_started) _schedule(_fullJitter(_backoffStreak));
    }
    _emitStats();
    // Fora do caminho crítico: não segura o lock nem o próximo ciclo.
    lastStatusReport = _reportStatus(outcome);
    unawaited(lastStatusReport);
  }

  /// Último envio do estado do tablet disparado pelo ciclo (para testes).
  @visibleForTesting
  Future<void>? lastStatusReport;

  /// Zera o estado compartilhado do retrato do tablet entre testes.
  @visibleForTesting
  static void resetStatusReportState() {
    _reportErrorKind = SyncErrorKind.nenhum;
    _reportLastCleanAt = null;
    _sharedPendingCount = 0;
    _sharedLastSyncAt = null;
    _sharedIsSyncing = false;
  }

  /// Manda ao painel o estado deste tablet (#277). Nunca lança.
  Future<void> _reportStatus(_Outcome outcome) async {
    final heartbeat = _heartbeat;
    final outbox = _outbox;
    final config = _configBox;
    if (heartbeat == null || outbox == null || config == null) return;
    // Sem rede ou servidor fora: o envio também falharia.
    if (outcome == _Outcome.offline) return;
    if (outcome == _Outcome.error &&
        (_reportErrorKind == SyncErrorKind.semRede ||
            _reportErrorKind == SyncErrorKind.servidor)) {
      return;
    }
    try {
      final tabletId = (config.get('tabletId') as String? ?? '').trim();
      if (tabletId.isEmpty) return;
      final rawPlace = config.get('activeSessionPlaceId') as String? ?? '';
      final placeId = rawPlace.trim();
      final recordId = await DeviceHeartbeat.recordIdFor(config, tabletId);
      final report = DeviceStatusReport.current(
        tabletId: tabletId,
        pendingCount: _sharedPendingCount,
        oldestPendingAt: await outbox.oldestPendingCreatedAt(),
        lastSyncOkAt: _reportLastCleanAt,
        lastErrorKind: _reportErrorKind,
        consecutiveFailures: _consecutiveFailures,
        placeId: placeId,
      );
      await heartbeat.maybeSend(recordId, report);
    } catch (e) {
      debugPrint('Estado do tablet não montado: $e');
    }
  }

  Future<_Outcome> _drain() async {
    if (!await _probe.isOnline()) return _Outcome.offline;

    final outbox = _outbox;
    if (outbox == null) {
      await _legacyDrain();
      return _Outcome.clean;
    }

    await _reconcileSweep();

    while (true) {
      final batch = await outbox.pendingBatch(limit: batchSize);
      if (batch.isEmpty) break;
      var batchClean = true;
      for (final op in batch) {
        try {
          final receivedAt = await _sink.apply(op);
          // SEC-01 — sync freshness = server_received_at - occurred_at;
          // null em replay duplicate (sem record novo para medir).
          final freshness = receivedAt?.difference(_occurredAtFor(op));
          final acknowledged = await outbox.markSynced(
            op.seq,
            freshnessMs: freshness?.inMilliseconds,
            expectedPayloadJson: op.payloadJson,
          );
          if (!acknowledged) {
            // A linha foi atualizada enquanto o envio estava em voo: o ACK
            // cobre apenas o payload antigo. Mantém a versão nova pendente.
            continue;
          }
          _lastFreshness = freshness ?? _lastFreshness;
          await _markLocalSynced(op);
          _totalSent++;
        } on SyncUnavailableException {
          rethrow; // transporte morto — aborta o lote inteiro
        } catch (e) {
          batchClean = false;
          _registerFailure(_messageFor(op), e);
          try {
            await outbox.markFailed(op.seq, e.toString());
          } catch (_) {}
        }
      }
      // Ops falhas permanecem pendentes — sem `break` elas seriam
      // re-selecionadas no próximo pendingBatch e retentadas em loop
      // dentro do mesmo ciclo. O retry acontece no ciclo seguinte, já
      // com backoff exponencial.
      if (!batchClean) break;
    }

    _sharedPendingCount = await outbox.pendingCount();
    return _sharedPendingCount > 0 ? _Outcome.backlog : _Outcome.clean;
  }

  /// Momento real do evento de campo representado pelo payload. Cair para
  /// `op.createdAt` preserva compatibilidade com payloads antigos/sem data.
  DateTime _occurredAtFor(OutboxOp op) {
    DateTime? parse(String key) {
      final raw = op.payload[key];
      return raw is String ? DateTime.tryParse(raw)?.toUtc() : null;
    }

    for (final key in const [
      'occurred_at',
      'exit_time',
      'entry_time',
      'arrival_time',
      'created_at_v2',
    ]) {
      final value = parse(key);
      if (value != null) return value;
    }
    return op.createdAt;
  }

  /// Varredura de reconciliação: todo registro Hive ainda `!isSynced` —
  /// inclusive os anteriores à migração — entra na outbox. É assim que a
  /// **migração do outbox legado acontece** no primeiro dreno; a escrita é
  /// idempotente (`recordMutations` deduplica/atualiza por entidade).
  Future<void> _reconcileSweep() async {
    await _migrateLegacyFolioOps();
    final mutations = <SyncMutation>[];

    final visits = _visitsBox;
    if (visits != null) {
      for (final v in visits.values.where((v) => !v.isSynced).toList()) {
        // Sanitização legada de IDs UUID (>15 chars) antes da outbox.
        await _sanitizeLegacyVisitId(v);
        mutations.add(
          SyncMutation.upsert(OutboxStore.entityVisit, v.id, v.toJson()),
        );
      }
    }
    final places = _placesBox;
    if (places != null) {
      for (final p in places.values.where((p) => !p.isSynced)) {
        mutations.add(
          SyncMutation.upsert(OutboxStore.entityPlace, p.id, p.toJson()),
        );
      }
    }
    final placeVisits = _placeVisitsBox;
    if (placeVisits != null) {
      for (final pv in placeVisits.values.where((v) => !v.isSynced)) {
        mutations.add(
          SyncMutation.upsert(OutboxStore.entityPlaceVisit, pv.id, pv.toJson()),
        );
      }
    }
    final reservations = _reservationsBox;
    if (reservations != null) {
      for (final r in reservations.values.where((r) => !r.isSynced)) {
        mutations.add(
          SyncMutation.upsert(OutboxStore.entityReservation, r.id, r.toJson()),
        );
      }
    }
    final config = _configBox;
    if (config != null) {
      for (final e in ManualAdjustmentStore.readPending(config)) {
        mutations.add(
          SyncMutation.create(
            OutboxStore.entityManualAdjustment,
            e.id,
            e.toJson(),
          ),
        );
      }
      for (final offer in PlaceOfferStore(config).pending()) {
        mutations.add(
          SyncMutation.upsert(
            OutboxStore.entityPlaceOffer,
            offer.id,
            offer.toJson(),
            priority: 1,
          ),
        );
      }
    }

    await _outbox!.recordMutations(mutations);
  }

  /// Ops do folio gravadas antes do #320 têm o ref (`fol_*`) como
  /// `entity_id`/`payload.id` — formato que o PocketBase rejeita como
  /// id de record, então elas falhariam para sempre. Regrava cada uma
  /// traduzida (o payload pendente é o estado mais recente da
  /// entidade) e descarta a forma antiga, sem perder o lançamento.
  Future<void> _migrateLegacyFolioOps() async {
    final outbox = _outbox!;
    final pending = await outbox.pendingBatch(limit: 10000);
    for (final op in pending) {
      if (!_isFolioEntity(op.entityType)) continue;
      final ref = _folioRefOf(op.entityType, op.payload) ?? op.entityId;
      if (folioRecordId(ref) == op.entityId) continue;
      await outbox.recordMutations([
        _translateFolioMutation(
          SyncMutation.upsert(op.entityType, op.entityId, op.payload),
        ),
      ]);
      await outbox.discardPending(op.entityType, op.entityId);
    }
  }

  /// Marca `isSynced` no read-model Hive após o ACK do servidor — a UI
  /// (`Sync: Pendente no tablet`) continua verdadeira.
  Future<void> _markLocalSynced(OutboxOp op) async {
    try {
      switch (op.entityType) {
        case OutboxStore.entityVisit:
          final v = _visitsBox?.get(op.entityId);
          if (v != null && !v.isSynced) {
            v.isSynced = true;
            await v.save();
          }
        case OutboxStore.entityPlaceVisit:
          final pv = _placeVisitsBox?.get(op.entityId);
          if (pv != null && !pv.isSynced) {
            await _placeVisitsBox!.put(
              op.entityId,
              pv.copyWith(isSynced: true),
            );
          }
        case OutboxStore.entityPlace:
          final p = _placesBox?.get(op.entityId);
          if (p != null && !p.isSynced) {
            await _placesBox!.put(op.entityId, p.copyWith(isSynced: true));
          }
        case OutboxStore.entityReservation:
          final r = _reservationsBox?.get(op.entityId);
          if (r != null && !r.isSynced) {
            await _reservationsBox!.put(
              op.entityId,
              r.copyWith(isSynced: true),
            );
          }
        case OutboxStore.entityManualAdjustment:
          final config = _configBox;
          if (config != null) {
            await ManualAdjustmentStore.markSynced(config, op.entityId);
          }
        case OutboxStore.entityPlaceOffer:
          final config = _configBox;
          if (config != null) {
            await PlaceOfferStore(config).markSynced(op.entityId);
          }
      }
    } catch (e) {
      // O servidor já confirmou — a flag local é cosmética e a próxima
      // varredura/reinício a recupera; não derruba o dreno por causa dela.
      debugPrint('markLocalSynced ${op.entityType}/${op.entityId}: $e');
    }
  }

  /// Sanitização legada: IDs UUID antigos (>15 chars) migram para a chave
  /// curta do PocketBase antes de entrar na outbox.
  Future<void> _sanitizeLegacyVisitId(Visit visit) async {
    final box = _visitsBox;
    if (box == null) return;
    if (visit.id.length > 15) {
      final oldId = visit.id;
      final newId = oldId.replaceAll('-', '').substring(0, 15);
      await box.delete(oldId);
      visit.id = newId;
      if (visit.groupId.length > 15) {
        visit.groupId = visit.groupId.replaceAll('-', '').substring(0, 15);
      }
      await box.put(newId, visit);
    } else if (visit.groupId.length > 15) {
      visit.groupId = visit.groupId.replaceAll('-', '').substring(0, 15);
      await visit.save();
    }
  }

  // ── Agendamento com backoff exponencial + Full Jitter ──────────────────

  /// Full Jitter (AWS): `random_between(0, min(cap, base * 2^streak))`.
  Duration _fullJitter(int streak) {
    final bound = min(
      backoffCap.inMilliseconds,
      backoffBase.inMilliseconds << min(streak, 10),
    );
    return Duration(milliseconds: _jitter.nextInt(bound + 1));
  }

  /// Jitter inicial/de reconexão: uniforme em `0–15s`.
  Duration _reconnectJitter() => Duration(
    milliseconds: _jitter.nextInt(reconnectJitterMax.inMilliseconds + 1),
  );

  void _schedule(Duration delay) {
    _cancelScheduled?.call();
    _cancelScheduled = _scheduler(delay, () {
      _cancelScheduled = null;
      unawaited(syncAll());
    });
  }

  void _onReconnected() {
    _backoffStreak = 0;
    if (_started) _schedule(_reconnectJitter());
  }

  void _registerFailure(String message, Object error) {
    _consecutiveFailures++;
    _totalFailures++;
    _lastFailureAt = DateTime.now();
    _lastError = error.toString();
    _reportErrorKind = SyncErrorKind.of(error);
    debugPrint('$message: $error');
    onError?.call(message);
  }

  void _emitStats() => onStats?.call(stats);

  String _messageFor(OutboxOp op) {
    switch (op.entityType) {
      case OutboxStore.entityVisit:
        return 'Visita não sincronizada — sem conexão com servidor';
      case OutboxStore.entityPlace:
        return 'Local não sincronizado — verifique conexão';
      case OutboxStore.entityPlaceBathCycle:
        return 'Ciclo de banho não sincronizado — verifique conexão';
      case OutboxStore.entityPlaceBathCycleEvent:
        return 'Auditoria do ciclo de banho não sincronizada — verifique conexão';
      case OutboxStore.entityPlaceVisit:
        return 'Registro de visita não sincronizado — verifique conexão';
      case OutboxStore.entityReservation:
        return 'Reserva não sincronizada — verifique conexão';
      case OutboxStore.entityManualAdjustment:
        return 'Evento de auditoria não sincronizado — verifique conexão';
      case OutboxStore.entityPlaceOffer:
        return 'Aviso do dia não sincronizado — verifique conexão';
      case OutboxStore.entityGuestFolio:
        return 'Conta da estadia não sincronizada — verifique conexão';
      case OutboxStore.entityFolioCharge:
        return 'Lançamento da conta não sincronizado — verifique conexão';
    }
    return 'Registro não sincronizado — verifique conexão';
  }

  // ── Fallback legado (sem outbox): varredura por `isSynced` ─────────────

  /// Sem outbox configurada, mantém a semântica anterior: varre as boxes
  /// Hive por `isSynced == false` e envia um a um.
  Future<void> _legacyDrain() async {
    if (_visitsBox != null) {
      await _syncVisits();
    }
    if (_placesBox != null) {
      await _syncPlaces();
    }
    if (_placeVisitsBox != null) {
      await _syncPlaceVisits();
    }
    if (_reservationsBox != null) {
      await _syncReservations();
    }
    if (_configBox != null) {
      await _syncManualAdjustments();
      await _syncPlaceOffers();
    }
  }

  /// Sincroniza visits (v2.0 - funcionalidade existente)
  Future<void> _syncVisits() async {
    final box = _visitsBox;
    if (box == null) return;

    final unsyncedVisits = box.values.where((v) => !v.isSynced).toList();

    for (var visit in unsyncedVisits) {
      try {
        // PocketBase ID limit: 15 chars.
        // If we have an old UUID (> 15 chars), we sanitize it and migrate Hive.
        await _sanitizeLegacyVisitId(visit);

        // Try to update existing record first, create if not found
        try {
          await _pb.collection('visits').update(visit.id, body: visit.toJson());
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            await _pb.collection('visits').create(body: visit.toJson());
          } else {
            rethrow;
          }
        }
        visit.isSynced = true;
        await visit.save();
      } catch (e) {
        _registerFailure(
          'Visita não sincronizada — sem conexão com servidor',
          e,
        );
      }
    }
  }

  /// Sincroniza places (v2.1-beta)
  Future<void> _syncPlaces() async {
    final box = _placesBox;
    if (box == null) return;

    final unsyncedPlaces = box.values.where((p) => !p.isSynced).toList();

    for (var place in unsyncedPlaces) {
      try {
        // Try to update existing record first, create if not found
        try {
          await _pb.collection('places').update(place.id, body: place.toJson());
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            await _pb.collection('places').create(body: place.toJson());
          } else {
            rethrow;
          }
        }
        place.isSynced = true;
        await place.save();
      } catch (e) {
        _registerFailure(
          'Local "${place.name}" não sincronizado — verifique conexão',
          e,
        );
      }
    }
  }

  /// Sincroniza place_visits (v2.1-beta)
  /// CRÍTICO: Tratamento de erro para imagens deletadas
  Future<void> _syncPlaceVisits() async {
    final box = _placeVisitsBox;
    if (box == null) return;

    final unsyncedVisits = box.values.where((pv) => !pv.isSynced).toList();

    for (var visit in unsyncedVisits) {
      try {
        // Try to update existing record first, create if not found
        try {
          await _pb
              .collection('place_visits')
              .update(visit.id, body: visit.toJson());
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            await _pb.collection('place_visits').create(body: visit.toJson());
          } else {
            rethrow;
          }
        }
        visit.isSynced = true;
        await visit.save();
      } catch (e) {
        _registerFailure(
          'Registro de visita não sincronizado — verifique conexão',
          e,
        );
      }
    }
  }

  /// Sincroniza reservations (v2.1-beta)
  Future<void> _syncReservations() async {
    final box = _reservationsBox;
    if (box == null) return;

    final unsynced = box.values.where((r) => !r.isSynced).toList();

    for (var reservation in unsynced) {
      try {
        try {
          await _pb
              .collection('reservations')
              .update(reservation.id, body: reservation.toJson());
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            await _pb
                .collection('reservations')
                .create(body: reservation.toJson());
          } else {
            rethrow;
          }
        }
        reservation.isSynced = true;
        await reservation.save();
      } catch (e) {
        _registerFailure('Reserva não sincronizada — verifique conexão', e);
      }
    }
  }

  /// Sincroniza eventos imutáveis de ajuste manual (AUD-3, append-only).
  /// Usa exclusivamente `create` — nunca `update` ou `delete`.
  Future<void> _syncManualAdjustments() async {
    final configBox = _configBox;
    if (configBox == null) return;

    final pending = ManualAdjustmentStore.readPending(configBox);
    if (pending.isEmpty) return;

    for (final event in pending) {
      try {
        await _pb
            .collection('manual_adjustment_events')
            .create(body: event.toJson());
        await ManualAdjustmentStore.markSynced(configBox, event.id);
      } on ClientException catch (e) {
        if (e.statusCode == 404) {
          // Compatibilidade: servidor ainda sem a migration AUD-3; mantém no outbox local.
          debugPrint(
            'manual_adjustment_events collection unavailable (404) — keeping local outbox',
          );
          return;
        }
        final responseStr = e.response.toString().toLowerCase();
        final isDuplicate =
            e.statusCode == 400 &&
            (responseStr.contains('unique') ||
                responseStr.contains('idempotency_key') ||
                responseStr.contains('already exists'));
        if (isDuplicate) {
          await ManualAdjustmentStore.markSynced(configBox, event.id);
          continue;
        }
        _registerFailure(
          'Evento de auditoria não sincronizado — verifique conexão',
          e,
        );
      } catch (e) {
        _registerFailure(
          'Evento de auditoria não sincronizado — verifique conexão',
          e,
        );
      }
    }
  }

  /// Fallback legado: ofertas locais saem do config box por upsert quando a
  /// outbox SQLite não está disponível.
  Future<void> _syncPlaceOffers() async {
    final config = _configBox;
    if (config == null) return;
    final store = PlaceOfferStore(config);
    for (final offer in store.pending()) {
      try {
        try {
          await _pb
              .collection('place_offers')
              .update(offer.id, body: offer.toJson());
        } on ClientException catch (e) {
          if (e.statusCode == 404) {
            await _pb.collection('place_offers').create(body: offer.toJson());
          } else {
            rethrow;
          }
        }
        await store.markSynced(offer.id);
      } catch (e) {
        _registerFailure(
          'Aviso do dia não sincronizado — verifique conexão',
          e,
        );
      }
    }
  }
}
