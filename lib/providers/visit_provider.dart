import 'dart:io';

import 'package:csv/csv.dart';
import 'package:flutter/foundation.dart';
import 'package:hive/hive.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../db/outbox_store.dart';
import '../models/ephemeral_group_code.dart';
import '../models/manual_adjustment_event.dart';
import '../models/place.dart';
import '../models/place_visit.dart';
import '../models/reservation.dart';
import '../models/visit.dart';
import '../services/sync_service.dart';
import '../utils/secure_id.dart';

class VisitProvider extends ChangeNotifier {
  final Box<Visit> _visitsBox;
  final Box _configBox;
  late final SyncService _syncService;

  String? _lastSyncError;
  String? get lastSyncError => _lastSyncError;

  VisitProvider(
    this._visitsBox,
    this._configBox, {
    OutboxStore? outbox,
    Box<Place>? placesBox,
    Box<PlaceVisit>? placeVisitsBox,
    Box<Reservation>? reservationsBox,
  }) {
    // O mutex de dreno é compartilhado entre as instâncias — a instância que
    // vencer a corrida precisa de todas as boxes para varrer e marcar
    // `isSynced` de qualquer entidade (SYNC-01).
    _syncService = SyncService(
      visitsBox: _visitsBox,
      placesBox: placesBox,
      placeVisitsBox: placeVisitsBox,
      reservationsBox: reservationsBox,
      configBox: _configBox,
      outbox: outbox,
      onError: _handleSyncError,
    );
    _syncService.startPeriodicSync();
  }

  void _handleSyncError(String message) {
    _lastSyncError = message;
    notifyListeners();
  }

  void clearSyncError() {
    _lastSyncError = null;
    notifyListeners();
  }

  // ── ID Generator ─────────────────────────────────────
  /// PocketBase IDs must be exactly 15 alphanumeric characters.
  /// SYNC-01: `Random.secure()` em vez de `Random()` não criptográfico.
  String _generateId() => SecureIds.short();

  // ── Config Getters ───────────────────────────────────
  String get atrativo => _configBox.get('atrativo', defaultValue: '');
  String get tabletId => _configBox.get('tabletId', defaultValue: '');
  int get poolCapacity => _configBox.get('poolCapacity', defaultValue: 6);
  int get bathTimeMinutes =>
      _configBox.get('bathTimeMinutes', defaultValue: 20);
  bool get isConfigured => _configBox.get('isConfigured', defaultValue: false);

  // ── Config Setters ───────────────────────────────────
  Future<void> saveConfig({
    required String atrativo,
    required String tabletId,
    required int poolCapacity,
    required int bathTimeMinutes,
  }) async {
    await _configBox.put('atrativo', atrativo);
    await _configBox.put('tabletId', tabletId);
    await _configBox.put('poolCapacity', poolCapacity);
    await _configBox.put('bathTimeMinutes', bathTimeMinutes);
    await _configBox.put('isConfigured', true);
    notifyListeners();
  }

  // ── Visit Lists ──────────────────────────────────────
  List<Visit> get queueVisits {
    return _visitsBox.values.where((v) => v.status == 'fila').toList()
      ..sort((a, b) => a.arrivalTime.compareTo(b.arrivalTime));
  }

  List<Visit> get waterVisits {
    return _visitsBox.values.where((v) => v.status == 'agua').toList()..sort(
      (a, b) => (a.entryTime ?? a.arrivalTime).compareTo(
        b.entryTime ?? b.arrivalTime,
      ),
    );
  }

  /// Returns visits created today (local time), sorted by arrival time (descending)
  List<Visit> get historyVisits {
    final now = DateTime.now();
    final todayStart = DateTime(now.year, now.month, now.day);

    return _visitsBox.values
        .where((v) => v.arrivalTime.isAfter(todayStart))
        .toList()
      ..sort((a, b) => b.arrivalTime.compareTo(a.arrivalTime));
  }

  int get currentOccupancy {
    return waterVisits.fold(0, (sum, v) => sum + v.paxQty);
  }

  /// Registros locais (visitas + eventos de auditoria) ainda não enviados ao PocketBase
  int get unsyncedCount =>
      _visitsBox.values.where((v) => !v.isSynced).length +
      pendingManualAdjustmentsCount;

  /// Operações pendentes na outbox transacional SQLite (SYNC-01).
  int get pendingOutboxCount => _syncService.stats.pendingCount;

  /// Falhas consecutivas de sincronização — contador visível (SYNC-01).
  int get syncFailureCount => _syncService.stats.consecutiveFailures;

  /// Pré-visualização do próximo código efêmero diário (`G-###`, LGPD art. 6º, III).
  String get nextGroupCode => EphemeralGroupCode.peekNext(_configBox);

  /// Eventos imutáveis de ajuste manual registrados hoje neste tablet.
  List<ManualAdjustmentEvent> get todayManualAdjustments =>
      ManualAdjustmentStore.readToday(_configBox);

  /// Eventos imutáveis de ajuste manual aguardando envio ao PocketBase.
  int get pendingManualAdjustmentsCount =>
      ManualAdjustmentStore.readPending(_configBox).length;

  /// Token opaco da rota pública `/fila/<token>` emitido no check-in do grupo
  /// (QUEUE-01). Persistido no `configBox` (`qtok_<visitId>`) — não é campo
  /// Hive do `Visit`, então sobrevive a restart sem regerar adapter.
  String? queueTokenFor(String visitId) {
    final t = _configBox.get('qtok_$visitId');
    return t is String && t.isNotEmpty ? t : null;
  }

  /// Payload do `Visit` para a outbox com `queue_token` injetado quando
  /// existir — campo vive fora do modelo Hive (ver [queueTokenFor]).
  Map<String, dynamic> _visitPayload(Visit visit) {
    final payload = visit.toJson();
    final token = queueTokenFor(visit.id);
    if (token != null) payload['queue_token'] = token;
    return payload;
  }

  // ── Actions ──────────────────────────────────────────

  Future<Visit> addToQueue(
    int paxQty, {
    String? groupName,
    String? originCity,
  }) async {
    final String uid = _generateId();
    // AUD-3 (LGPD art. 6º, III / Dec. 099/2026 art. 16): nunca armazenar
    // rótulos nominais livres; sempre atribuir código efêmero `G-###`.
    final String ephemeralCode = await EphemeralGroupCode.resolveOrGenerate(
      _configBox,
      candidate: groupName,
    );
    // QUEUE-01: token opaco (~124 bits, `Random.secure()`) vinculado ao grupo
    // — ancora o QR do ticket e o lookup público `/fila/<token>` no Hub.
    final queueToken = SecureIds.short(length: 24);
    await _configBox.put('qtok_$uid', queueToken);
    final visit = Visit(
      id: uid,
      paxQty: paxQty,
      status: 'fila',
      arrivalTime: DateTime.now(),
      atrativo: atrativo,
      tabletId: tabletId,
      groupId: uid,
      capacityLimit: poolCapacity,
      groupName: ephemeralCode,
      originCity: originCity?.trim().isEmpty ?? true
          ? null
          : originCity!.trim(),
    );
    await _visitsBox.put(visit.id, visit);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityVisit,
        visit.id,
        _visitPayload(visit),
      ),
    );
    notifyListeners();
    return visit;
  }

  /// Move [enterCount] people from a queue visit into the water.
  Future<void> moveToWater(Visit visit, int enterCount) async {
    final int remaining = visit.paxQty - enterCount;
    final now = DateTime.now();
    final mutations = <SyncMutation>[];

    if (remaining > 0) {
      // Shrink original visit in queue
      visit.paxQty = remaining;
      visit.isSynced = false;
      await visit.save();
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          visit.id,
          _visitPayload(visit),
        ),
      );

      // New visit for those entering water (preserva código efêmero `G-###`)
      final waterVisit = Visit(
        id: _generateId(),
        paxQty: enterCount,
        status: 'agua',
        arrivalTime: visit.arrivalTime,
        entryTime: now,
        atrativo: atrativo,
        tabletId: tabletId,
        groupId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
        capacityLimit: poolCapacity,
        groupName: visit.groupName,
        originCity: visit.originCity,
      );
      await _visitsBox.put(waterVisit.id, waterVisit);
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          waterVisit.id,
          _visitPayload(waterVisit),
        ),
      );
    } else {
      // Whole group enters the water
      visit.status = 'agua';
      visit.entryTime = now;
      visit.isSynced = false;
      if (visit.groupId.isEmpty) {
        visit.groupId = visit.id; // Ensure legacy data has groupId
      }
      await visit.save();
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          visit.id,
          _visitPayload(visit),
        ),
      );
    }

    await _syncService.recordMutations(mutations);
    notifyListeners();
  }

  /// Aplica a baixa (parcial ou total) na box Hive e devolve as mutações de
  /// domínio resultantes — a entrada de outbox fica a cargo do chamador,
  /// que pode agrupá-la com outras mutações na mesma transação (SYNC-01).
  Future<List<SyncMutation>> _applyRelease(Visit visit, int exitCount) async {
    final now = DateTime.now();
    final mutations = <SyncMutation>[];

    if (exitCount >= visit.paxQty) {
      // Full release
      visit.status = 'concluido';
      visit.exitTime = now;
      visit.isSynced = false;
      await visit.save();
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          visit.id,
          _visitPayload(visit),
        ),
      );
    } else {
      // Partial release
      // 1. Update remaining people in water
      visit.paxQty -= exitCount;
      visit.isSynced = false;
      await visit.save();
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          visit.id,
          _visitPayload(visit),
        ),
      );

      // 2. Create new concluded visit for those leaving (preserva código efêmero `G-###`)
      final concludedVisit = Visit(
        id: _generateId(),
        paxQty: exitCount,
        status: 'concluido',
        arrivalTime: visit.arrivalTime,
        entryTime: visit.entryTime,
        exitTime: now,
        atrativo: atrativo,
        tabletId: tabletId,
        groupId: visit.groupId,
        capacityLimit: poolCapacity,
        groupName: visit.groupName,
        originCity: visit.originCity,
      );
      await _visitsBox.put(concludedVisit.id, concludedVisit);
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          concludedVisit.id,
          _visitPayload(concludedVisit),
        ),
      );
    }
    return mutations;
  }

  /// Release a group or partial group from the water (mark as concluded).
  Future<void> releasePartially(Visit visit, int exitCount) async {
    final mutations = await _applyRelease(visit, exitCount);
    await _syncService.recordMutations(mutations);
    notifyListeners();
  }

  /// Release a group from the water (mark as concluded).
  Future<void> release(Visit visit) async {
    await releasePartially(visit, visit.paxQty);
  }

  /// Remove a group from the queue entirely (mantido p/ compat; UI usa [removeFromQueueAudited]).
  Future<void> removeFromQueue(Visit visit) async {
    await _visitsBox.delete(visit.id);
    await _syncService.discardPending(OutboxStore.entityVisit, visit.id);
    notifyListeners();
  }

  /// Remove um grupo da fila registrando evento imutável auditável (AUD-3).
  Future<ManualAdjustmentEvent> removeFromQueueAudited(
    Visit visit, {
    required String reasonCategory,
    required String reason,
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    final groupCode = EphemeralGroupCode.displayLabel(
      visit.groupName,
      fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
    );
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.queueRemoval,
      placeId: placeId,
      placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
      targetVisitId: visit.id,
      targetGroupCode: groupCode,
      previousValue: visit.paxQty,
      newValue: 0,
      reasonCategory: reasonCategory,
      reason: reason,
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    await _visitsBox.delete(visit.id);
    await _syncService.recordMutation(
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
    );
    await _syncService.discardPending(OutboxStore.entityVisit, visit.id);
    notifyListeners();
    _syncService.syncAll();
    return event;
  }

  /// Ajusta a capacidade simultânea do fervedouro gerando evento imutável
  /// com motivo obrigatório (Dec. 099/2026 art. 4º, P.Ú. + AUD-3).
  Future<ManualAdjustmentEvent> adjustPoolCapacity({
    required int newCapacity,
    required String reasonCategory,
    required String reason,
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    if (newCapacity < 1) {
      throw ArgumentError.value(
        newCapacity,
        'newCapacity',
        'Capacidade mínima é 1',
      );
    }
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.capacityOverride,
      placeId: placeId,
      placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
      previousValue: poolCapacity,
      newValue: newCapacity,
      reasonCategory: reasonCategory,
      reason: reason,
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    await _configBox.put('poolCapacity', newCapacity);
    await _syncService.recordMutation(
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
    );
    notifyListeners();
    _syncService.syncAll();
    return event;
  }

  /// Reconcilia manualmente a contagem de banhistas na água gerando evento
  /// imutável auditável com motivo obrigatório (AUD-3 / baseline limpo de IA).
  Future<ManualAdjustmentEvent> adjustWaterOccupancy({
    required int newOccupancy,
    required String reasonCategory,
    required String reason,
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    final prevOccupancy = currentOccupancy;
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.occupancyRecount,
      placeId: placeId,
      placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
      previousValue: prevOccupancy,
      newValue: newOccupancy,
      reasonCategory: reasonCategory,
      reason: reason,
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    final mutations = <SyncMutation>[
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
    ];

    final delta = newOccupancy - prevOccupancy;
    final now = DateTime.now();
    if (delta > 0) {
      final uid = _generateId();
      final code = await EphemeralGroupCode.generateNext(_configBox, now: now);
      final reconciledVisit = Visit(
        id: uid,
        paxQty: delta,
        status: 'agua',
        arrivalTime: now,
        entryTime: now,
        atrativo: atrativo,
        tabletId: tabletId,
        groupId: uid,
        capacityLimit: poolCapacity,
        groupName: code,
      );
      await _visitsBox.put(reconciledVisit.id, reconciledVisit);
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          reconciledVisit.id,
          _visitPayload(reconciledVisit),
        ),
      );
    } else if (delta < 0) {
      int toRemove = -delta;
      for (final visit in waterVisits) {
        if (toRemove <= 0) break;
        final take = visit.paxQty <= toRemove ? visit.paxQty : toRemove;
        mutations.addAll(await _applyRelease(visit, take));
        toRemove -= take;
      }
    }

    // Evento auditável + mutações de domínio na mesma transação (SYNC-01).
    await _syncService.recordMutations(mutations);
    notifyListeners();
    _syncService.syncAll();
    return event;
  }

  /// Force an immediate sync
  Future<void> forceSync() async {
    await _syncService.syncAll();
    notifyListeners();
  }

  // ── Export CSV ───────────────────────────────────────
  Future<void> exportCsv() async {
    final List<List<dynamic>> rows = [];

    // Header (BigQuery Compatible). PRIV-01: ids internos nunca saem —
    // a projeção usa `P-...` (HMAC-SHA256 + salt diário).
    rows.add([
      'public_id',
      'public_group_id',
      'arrival_date',
      'atrativo',
      'tablet_id',
      'pax_qty',
      'arrival_time',
      'entry_time',
      'exit_time',
      'stay_duration_min',
      'status',
      'capacity_limit',
    ]);

    final dateFormat = DateFormat('yyyy-MM-dd');
    final timeFormat = DateFormat('HH:mm:ss');
    final salt = await EphemeralGroupCode.dailyPublicSalt(_configBox);

    String publicTime(DateTime dt, bool lowCapacity) => lowCapacity
        ? EphemeralGroupCode.publicTimeBucket(dt)
        : timeFormat.format(dt);

    for (final visit in historyVisits) {
      int? durationMin;
      if (visit.entryTime != null && visit.exitTime != null) {
        durationMin = visit.exitTime!.difference(visit.entryTime!).inMinutes;
      }

      // PRIV-01 (k-anonymity): baixa capacidade (~10 vagas) agrega horários
      // em janelas de 30 min — sem timestamps individuais exatos na camada
      // pública/pesquisa.
      final lowCapacity = EphemeralGroupCode.isLowCapacityAttraction(
        visit.capacityLimit,
      );

      rows.add([
        EphemeralGroupCode.publicGroupId(visit.id, salt: salt),
        EphemeralGroupCode.publicGroupId(
          visit.groupId.isNotEmpty ? visit.groupId : visit.id,
          salt: salt,
        ),
        dateFormat.format(visit.arrivalTime),
        visit.atrativo,
        visit.tabletId,
        visit.paxQty,
        publicTime(visit.arrivalTime, lowCapacity),
        visit.entryTime != null
            ? publicTime(visit.entryTime!, lowCapacity)
            : '',
        visit.exitTime != null ? publicTime(visit.exitTime!, lowCapacity) : '',
        durationMin ?? '',
        visit.status,
        visit.capacityLimit,
      ]);
    }

    final String csvData = const ListToCsvConverter().convert(rows);
    final String dateStr = dateFormat.format(DateTime.now());
    final String fileName = 'relatorio_jalapao_$dateStr.csv';

    // Save and Share
    final directory = await getApplicationDocumentsDirectory();
    final path = '${directory.path}/$fileName';
    final file = File(path);
    await file.writeAsString(csvData);

    await Share.shareXFiles([
      XFile(path),
    ], text: 'Relatório Jalapão Monitor ($dateStr)');
  }

  @override
  void dispose() {
    _syncService.dispose();
    super.dispose();
  }
}
