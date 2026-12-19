import 'dart:io';

import 'package:csv/csv.dart';
import 'package:flutter/foundation.dart';
import 'package:hive/hive.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../services/visits/stale_visits.dart';
import '../utils/brt.dart';
import '../db/outbox_store.dart';
import '../models/ephemeral_group_code.dart';
import '../models/manual_adjustment_event.dart';
import '../models/place.dart';
import '../models/place_visit.dart';
import '../models/reservation.dart';
import '../models/visit.dart';
import '../models/tourist_origin.dart';
import '../services/sync_service.dart';
import '../utils/secure_id.dart';

class VisitProvider extends ChangeNotifier {
  final Box<Visit> _visitsBox;
  final Box _configBox;
  final Box<Place>? _placesBox;
  late final SyncService _syncService;

  String? _lastSyncError;

  /// #322: snapshot da última exclusão/remoção auditada, desfazível por
  /// 30 s com evento compensatório (nada se apaga da trilha).
  ({Visit visit, DateTime expiresAt})? _lastRemoval;
  static const undoWindow = Duration(seconds: 30);
  bool canUndoRemoval(String visitId) =>
      _lastRemoval != null &&
      _lastRemoval!.visit.id == visitId &&
      DateTime.now().isBefore(_lastRemoval!.expiresAt);

  Visit _snapshot(Visit v) => Visit(
    id: v.id,
    paxQty: v.paxQty,
    status: v.status,
    arrivalTime: v.arrivalTime,
    entryTime: v.entryTime,
    exitTime: v.exitTime,
    isSynced: false,
    atrativo: v.atrativo,
    tabletId: v.tabletId,
    groupId: v.groupId,
    capacityLimit: v.capacityLimit,
    groupName: v.groupName,
    originCity: v.originCity,
    originsJson: v.originsJson,
    placeId: v.placeId,
  );

  /// Desfaz a última exclusão/remoção dentro da janela de 30 s (#322):
  /// restaura o registro e grava evento compensatório auditável.
  Future<bool> undoRemovalAudited({
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    final pending = _lastRemoval;
    if (pending == null || !canUndoRemoval(pending.visit.id)) return false;
    _lastRemoval = null;
    final visit = pending.visit;
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.occupancyRecount,
      placeId: placeId ?? visit.placeId,
      placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
      targetVisitId: visit.id,
      targetGroupCode: EphemeralGroupCode.displayLabel(
        visit.groupName,
        fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
      ),
      previousValue: 0,
      newValue: visit.paxQty,
      reasonCategory: ManualAdjustmentReasonCategory.other,
      reason: 'Desfazer exclusão/cancelamento dentro de 30 s (#322)',
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    await _visitsBox.put(visit.id, visit);
    await _syncService.recordMutations([
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
      SyncMutation.upsert(
        OutboxStore.entityVisit,
        visit.id,
        _visitPayload(visit),
      ),
    ]);
    notifyListeners();
    _syncService.syncAll();
    return true;
  }

  String? get lastSyncError => _lastSyncError;

  VisitProvider(
    this._visitsBox,
    this._configBox, {
    OutboxStore? outbox,
    Box<Place>? placesBox,
    Box<PlaceVisit>? placeVisitsBox,
    Box<Reservation>? reservationsBox,
    ConnectivityProbe? connectivityProbe,
  }) : _placesBox = placesBox {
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
      probe: connectivityProbe,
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
  String? get activePlaceId {
    final raw = (_configBox.get('activeSessionPlaceId') as String?)?.trim();
    return (raw == null || raw.isEmpty) ? null : raw;
  }

  String get tabletId => _configBox.get('tabletId', defaultValue: '');
  int get poolCapacity => _configBox.get('poolCapacity', defaultValue: 6);

  /// Ritmo de banho do turno: ajuste local do operador quando existe;
  /// senão inicializa do ciclo configurado do local ativo
  /// (`place.bathCycleMinutes ?? 20`, clamp 10–120 — ADR 0004, #372).
  int get bathTimeMinutes {
    final local = _configBox.get('bathTimeMinutes');
    if (local is num) return local.toInt();
    final placeId = activePlaceId;
    final place = placeId == null ? null : _placesBox?.get(placeId);
    return place?.resolvedBathCycleMinutes ?? Place.bathCycleFallbackMinutes;
  }

  /// Buffer de "fotos na entrada" antes do cronômetro de banho (síntese
  /// #4 de `docs/research/RELATOS-DINAMICAS-JALAPAO.md`: o ritual de fotos
  /// no poço é latência real e come o tempo de banho em grupos lentos).
  int get photoBufferMinutes =>
      _configBox.get('photoBufferMinutes', defaultValue: 5);

  /// Ciclo total de um grupo na água: buffer de fotos + banho cronometrado.
  int get effectiveCycleMinutes => bathTimeMinutes + photoBufferMinutes;

  /// Regime "noite exclusiva de hóspedes" do fervedouro-pousada (síntese
  /// #11 + §1.5: 18h–8h só hóspedes, livre, sem fila nem cronômetro).
  /// É um toggle operacional do monitor ("o fiscal decide no local"), não
  /// uma regra fiscal embutida (síntese #10). Reset ao trocar de local/dia
  /// em `PlaceProvider.setActiveSession`/`_clearStaleSession`.
  bool get isGuestExclusiveMode =>
      _configBox.get('guestExclusiveMode', defaultValue: false);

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

  /// Liga/desliga o regime exclusivo de hóspedes (síntese #11).
  Future<void> setGuestExclusiveMode(bool enabled) async {
    await _configBox.put('guestExclusiveMode', enabled);
    notifyListeners();
  }

  /// Inicializa o ritmo do turno a partir do ciclo configurado do local
  /// (`place.bathCycleMinutes ?? 20`, clamp 10–120 — ADR 0004, #372).
  ///
  /// Roda uma vez por sessão/local: reabrir o dashboard no mesmo turno não
  /// apaga o ajuste rápido do operador ([saveBathCycle]); trocar de local
  /// ou de turno (nova `sessionDate`) reinicializa do valor configurado.
  /// O buffer de fotos é local do tablet e não é tocado aqui.
  Future<void> initializeBathCycleForPlace(Place? place) async {
    if (place == null) return;
    final sessionDate = _configBox.get('sessionDate') as String? ?? '';
    final seedKey = '${place.id}@$sessionDate';
    if (_configBox.get('bathCycleSeedKey') == seedKey &&
        _configBox.containsKey('bathTimeMinutes')) {
      return;
    }
    await _configBox.put('bathTimeMinutes', place.resolvedBathCycleMinutes);
    await _configBox.put('bathCycleSeedKey', seedKey);
    notifyListeners();
  }

  /// Ajuste rápido do ritmo local — capacidade E tempo mudam no dia e o
  /// monitor ajusta em ≤2 toques, sem gestor (síntese #3). Não gera evento
  /// auditável: é parâmetro operacional, não cota legal (Dec. 099/2026).
  Future<void> saveBathCycle({
    required int bathTimeMinutes,
    required int photoBufferMinutes,
  }) async {
    await _configBox.put('bathTimeMinutes', bathTimeMinutes.clamp(1, 120));
    await _configBox.put('photoBufferMinutes', photoBufferMinutes.clamp(0, 30));
    notifyListeners();
  }

  // ── Visit Lists ──────────────────────────────────────

  /// A caixa de visitas é do tablet, não do local: ao trocar de fervedouro
  /// ("dados locais são mantidos") os grupos abertos do local anterior
  /// apareciam na fila/água e na lotação do novo (visto no T835: grupos do
  /// Ceiça ocupando 4/10 vagas nos Buritis). Visita legada sem `atrativo`
  /// segue visível para não virar órfã invisível.
  bool _isHere(Visit v) =>
      atrativo.isEmpty || v.atrativo.isEmpty || v.atrativo == atrativo;

  List<Visit> get queueVisits {
    return _visitsBox.values
        .where((v) => v.status == 'fila' && _isHere(v))
        .toList()
      ..sort((a, b) => a.arrivalTime.compareTo(b.arrivalTime));
  }

  List<Visit> get waterVisits {
    return _visitsBox.values
        .where((v) => v.status == 'agua' && _isHere(v))
        .toList()
      ..sort(
        (a, b) => (a.entryTime ?? a.arrivalTime).compareTo(
          b.entryTime ?? b.arrivalTime,
        ),
      );
  }

  /// Returns visits created today (local time), sorted by arrival time (descending)
  List<Visit> get historyVisits {
    final todayStart = brtDayStart(brtToday());

    return _visitsBox.values
        .where((v) => v.arrivalTime.isAfter(todayStart) && _isHere(v))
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

  /// Último sync confirmado pelo servidor (#321); null se ainda não houve.
  DateTime? get lastSyncAt => _syncService.stats.lastSyncAt;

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

  /// Mediana móvel do ciclo local `entry→exit` dos últimos ≤10 grupos
  /// concluídos hoje (síntese #12 + contrato `queue-notification.md` §4:
  /// `mediana_movel(ciclo_local)`; fallback = `bathTimeMinutes` configurado,
  /// piloto mediu ~21 min). Espelha o cálculo do Hub em `queue-position.ts`.
  int get localCycleMinutes {
    final concluded =
        historyVisits
            .where((v) => v.entryTime != null && v.exitTime != null)
            .toList()
          ..sort((a, b) => b.exitTime!.compareTo(a.exitTime!));
    final durations = concluded
        .take(10)
        .map((v) => v.exitTime!.difference(v.entryTime!).inMinutes)
        .where((d) => d > 0)
        .toList();
    if (durations.isEmpty) return bathTimeMinutes;
    durations.sort();
    final mid = durations.length ~/ 2;
    return durations.length.isOdd
        ? durations[mid]
        : ((durations[mid - 1] + durations[mid]) / 2).round();
  }

  /// Estimativa determinística de espera para o grupo na posição
  /// [queuePosition] (1-based) da fila: `grupos_a_frente × ciclo_local`
  /// (contrato §4 + síntese #12). O 1º da fila entra na próxima vaga → 0.
  int waitEstimateMinutes(int queuePosition) {
    if (queuePosition <= 1) return 0;
    return (queuePosition - 1) * localCycleMinutes;
  }

  /// Payload do `Visit` para a outbox com `queue_token` injetado quando
  /// existir — campo vive fora do modelo Hive (ver [queueTokenFor]).
  Map<String, dynamic> _visitPayload(Visit visit) {
    final payload = visit.toJson();
    final token = queueTokenFor(visit.id);
    if (token != null) payload['queue_token'] = token;
    return payload;
  }

  /// Retira um grupo da fila em todos os tablets e no Hub (MULTI-01):
  /// descarta envios pendentes, apaga localmente e envia `status=removido`
  /// — antes o registro ficava `fila` para sempre no servidor.
  Future<void> _retireQueued(Visit visit) async {
    await _syncService.discardPending(OutboxStore.entityVisit, visit.id);
    final payload = _visitPayload(visit)
      ..['status'] = 'removido'
      ..['exit_time'] = DateTime.now().toUtc().toIso8601String();
    await _visitsBox.delete(visit.id);
    await _syncService.recordMutation(
      SyncMutation.upsert(OutboxStore.entityVisit, visit.id, payload),
    );
  }

  // ── Actions ──────────────────────────────────────────

  /// Constrói e persiste um registro de fila (`fila`) com código efêmero
  /// `G-###` e `queue_token` opaco — núcleo comum de [addToQueue],
  /// [addConvoyToQueue] e [returnToQueue]. A mutação de outbox fica a cargo
  /// do chamador, que pode agrupá-la com outras na mesma transação (SYNC-01).
  Future<Visit> _buildQueueVisit(
    int paxQty, {
    String? groupName,
    String? originCity,
    String? originsJson,
    DateTime? arrivalTime,
    String? groupId,
    String? queueToken,
  }) async {
    final String uid = _generateId();
    // AUD-3 (LGPD art. 6º, III / Dec. 099/2026 art. 16): nunca armazenar
    // rótulos nominais livres; sempre atribuir código efêmero `G-###`.
    // Na reentrada o candidato é o próprio `G-###` do grupo — preservado.
    final String ephemeralCode = await EphemeralGroupCode.resolveOrGenerate(
      _configBox,
      candidate: groupName,
    );
    // QUEUE-01: token opaco (~124 bits, `Random.secure()`) vinculado ao grupo
    // — ancora o QR do ticket e o lookup público `/fila/<token>` no Hub.
    final token = queueToken ?? SecureIds.short(length: 24);
    await _configBox.put('qtok_$uid', token);
    final visit = Visit(
      id: uid,
      paxQty: paxQty,
      status: 'fila',
      arrivalTime: arrivalTime ?? DateTime.now(),
      atrativo: atrativo,
      tabletId: tabletId,
      groupId: groupId ?? uid,
      capacityLimit: poolCapacity,
      groupName: ephemeralCode,
      originCity: originCity?.trim().isEmpty ?? true
          ? null
          : originCity!.trim(),
      originsJson: originsJson,
      placeId: activePlaceId,
    );
    await _visitsBox.put(visit.id, visit);
    return visit;
  }

  Future<Visit> addToQueue(
    int paxQty, {
    String? groupName,
    String? originCity,
    String? originsJson,
  }) async {
    final visit = await _buildQueueVisit(
      paxQty,
      groupName: groupName,
      originCity: originCity,
      originsJson: originsJson,
    );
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

  /// Enfileira um **comboio** — [groups] grupos chegando juntos (agências
  /// com 2–6 veículos × ~6 pax; síntese #5 + §1.3 "efeito comboio"). Todos
  /// os registros nascem numa única transação de outbox, com `G-###`
  /// sequenciais e `arrival_time` ordenado (contrato §6: tokens/grupos
  /// sequenciais — a posição pública já reflete o comboio inteiro).
  Future<List<Visit>> addConvoyToQueue({
    required int groups,
    required int paxPerGroup,
    String? originCity,
    String? originsJson,
  }) async {
    if (groups < 1) return const [];
    if (groups == 1) {
      return [
        await addToQueue(
          paxPerGroup,
          originCity: originCity,
          originsJson: originsJson,
        ),
      ];
    }
    final base = DateTime.now();
    final visits = <Visit>[];
    for (var i = 0; i < groups; i++) {
      visits.add(
        await _buildQueueVisit(
          paxPerGroup,
          originCity: originCity,
          originsJson: originsJson,
          arrivalTime: base.add(Duration(milliseconds: i)),
        ),
      );
    }
    await _syncService.recordMutations([
      for (final v in visits)
        SyncMutation.upsert(OutboxStore.entityVisit, v.id, _visitPayload(v)),
    ]);
    notifyListeners();
    return visits;
  }

  /// Reentrada real de campo — **"sair e voltar para o fim da fila"**
  /// (síntese #2 + §1.1; contrato §6: token preservado, posição recalcula).
  /// Baixa [paxCount] pessoas da água e cria novo registro de fila no fim
  /// preservando `group_id`, `G-###`, `origin_city` e `queue_token` — o QR
  /// do ticket original continua válido e a página `/fila/<token>` reflete
  /// a nova posição automaticamente (ordenação por `arrival_time` do
  /// registro de fila mais antigo do grupo).
  Future<Visit> returnToQueue(Visit visit, {int? paxCount}) async {
    final count = (paxCount ?? visit.paxQty).clamp(1, visit.paxQty);
    final releaseResult = await _applyRelease(visit, count);
    final mutations = releaseResult.mutations;
    final reentry = await _buildQueueVisit(
      count,
      groupName: visit.groupName,
      originCity: visit.originCity,
      originsJson: visit.originsJson,
      groupId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
      queueToken: queueTokenFor(visit.id),
    );
    mutations.add(
      SyncMutation.upsert(
        OutboxStore.entityVisit,
        reentry.id,
        _visitPayload(reentry),
      ),
    );
    await _syncService.recordMutations(mutations);
    notifyListeners();
    return reentry;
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
        originsJson: visit.originsJson,
        placeId: visit.placeId ?? activePlaceId,
      );
      // QUEUE-01 §6: o token é do GRUPO, não do registro — propaga para
      // que `returnToQueue` a partir da água preserve o QR do ticket.
      final groupToken = queueTokenFor(visit.id);
      if (groupToken != null) {
        await _configBox.put('qtok_${waterVisit.id}', groupToken);
      }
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
  Future<({List<SyncMutation> mutations, Visit? splitConcluded})> _applyRelease(
    Visit visit,
    int exitCount,
  ) async {
    final now = DateTime.now();
    final mutations = <SyncMutation>[];
    Visit? splitConcluded;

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
        originsJson: visit.originsJson,
        placeId: visit.placeId ?? activePlaceId,
      );
      // QUEUE-01 §6: token é do grupo — registros derivados carregam o
      // mesmo `queue_token` (lookup público acha todos os registros).
      final groupToken = queueTokenFor(visit.id);
      if (groupToken != null) {
        await _configBox.put('qtok_${concludedVisit.id}', groupToken);
      }
      await _visitsBox.put(concludedVisit.id, concludedVisit);
      splitConcluded = concludedVisit;
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          concludedVisit.id,
          _visitPayload(concludedVisit),
        ),
      );
    }
    return (mutations: mutations, splitConcluded: splitConcluded);
  }

  /// Release a group or partial group from the water (mark as concluded).
  /// Retorna o registro derivado criado no caso de saída parcial.
  Future<Visit?> releasePartially(Visit visit, int exitCount) async {
    final result = await _applyRelease(visit, exitCount);
    await _syncService.recordMutations(result.mutations);
    notifyListeners();
    return result.splitConcluded;
  }

  /// Release a group from the water (mark as concluded).
  Future<void> release(Visit visit) async {
    await releasePartially(visit, visit.paxQty);
  }

  /// Desfaz saída recente da água via outbox normal (A02/A07, idempotente e sem apagar evento).
  Future<void> undoRelease(
    Visit visit, {
    Visit? splitConcluded,
    int? restoredPax,
  }) async {
    if (splitConcluded != null && restoredPax != null && restoredPax > 0) {
      final parent = _visitsBox.get(visit.id) ?? visit;
      final split = _visitsBox.get(splitConcluded.id) ?? splitConcluded;
      if (split.status == 'removido') return;
      parent.paxQty += restoredPax;
      parent.status = 'agua';
      parent.exitTime = null;
      parent.isSynced = false;
      await parent.save();

      split.status = 'removido';
      split.isSynced = false;
      await split.save();

      await _syncService.recordMutations([
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          parent.id,
          _visitPayload(parent),
        ),
        SyncMutation.upsert(
          OutboxStore.entityVisit,
          split.id,
          _visitPayload(split),
        ),
      ]);
      notifyListeners();
      return;
    }

    final target = _visitsBox.get(visit.id) ?? visit;
    if (target.status != 'concluido') return;
    target.status = 'agua';
    target.exitTime = null;
    target.isSynced = false;
    await target.save();
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityVisit,
        target.id,
        _visitPayload(target),
      ),
    );
    notifyListeners();
  }

  /// Remove a group from the queue entirely (mantido p/ compat; UI usa [removeFromQueueAudited]).
  Future<void> removeFromQueue(Visit visit) async {
    await _retireQueued(visit);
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
    await _syncService.recordMutation(
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
    );
    _lastRemoval = (
      visit: _snapshot(visit),
      expiresAt: DateTime.now().add(undoWindow),
    );
    await _retireQueued(visit);
    notifyListeners();
    _syncService.syncAll();
    return event;
  }

  /// Origens mais comuns deste fervedouro (atalhos no seletor).
  List<OriginShare> get frequentOrigins => TouristOrigins.frequent([
    for (final v in _visitsBox.values)
      if (_isHere(v)) v.originsJson,
  ]);

  /// Todos os grupos deste fervedouro chegados no dia civil BRT [day]
  /// (tela Registros), mais recentes primeiro.
  List<Visit> visitsOnDay(DateTime day) =>
      _visitsBox.values
          .where((v) => _isHere(v) && inBrtDay(v.arrivalTime, day))
          .toList()
        ..sort((a, b) => b.arrivalTime.compareTo(a.arrivalTime));

  /// Corrige o nº de pessoas de um grupo (erro de digitação), com ajuste
  /// auditável `occupancy_recount` N→M.
  Future<void> correctPaxAudited(
    Visit visit,
    int newPax, {
    required String reason,
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    if (newPax < 1 || newPax == visit.paxQty) return;
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.occupancyRecount,
      placeId: placeId,
      placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
      targetVisitId: visit.id,
      targetGroupCode: EphemeralGroupCode.displayLabel(
        visit.groupName,
        fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
      ),
      previousValue: visit.paxQty,
      newValue: newPax,
      reasonCategory: ManualAdjustmentReasonCategory.physicalRecount,
      reason: reason,
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    visit.paxQty = newPax;
    visit.isSynced = false;
    await visit.save();
    await _syncService.recordMutations([
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
      SyncMutation.upsert(
        OutboxStore.entityVisit,
        visit.id,
        _visitPayload(visit),
      ),
    ]);
    notifyListeners();
  }

  /// Exclui um registro lançado por engano (duplicado, grupo errado), em
  /// qualquer estágio. Na fila usa a remoção auditada; na água/concluído
  /// registra `occupancy_recount` N→0. Nunca apaga do servidor: envia
  /// `status=removido`, que tablets e Hub ignoram.
  Future<void> deleteVisitAudited(
    Visit visit, {
    required String reasonCategory,
    required String reason,
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    if (visit.status == 'fila') {
      await removeFromQueueAudited(
        visit,
        reasonCategory: reasonCategory,
        reason: reason,
        actorId: actorId,
        actorRole: actorRole,
        placeId: placeId,
      );
      return;
    }
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.occupancyRecount,
      placeId: placeId,
      placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
      targetVisitId: visit.id,
      targetGroupCode: EphemeralGroupCode.displayLabel(
        visit.groupName,
        fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
      ),
      previousValue: visit.paxQty,
      newValue: 0,
      reasonCategory: reasonCategory,
      reason: 'Registro excluído: $reason',
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    await _syncService.recordMutation(
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
    );
    _lastRemoval = (
      visit: _snapshot(visit),
      expiresAt: DateTime.now().add(undoWindow),
    );
    await _retireQueued(visit);
    notifyListeners();
    _syncService.syncAll();
  }

  /// Grupos deste fervedouro abertos (fila/água) desde um dia anterior.
  List<Visit> get staleVisits {
    final now = DateTime.now();
    return _visitsBox.values
        .where((v) => _isHere(v) && isStaleVisit(v, now))
        .toList()
      ..sort((a, b) => a.arrivalTime.compareTo(b.arrivalTime));
  }

  /// Encerra os grupos esquecidos de dias anteriores como **estimado**
  /// (decisão 2026-12-11). Cada um gera um ajuste manual imutável com
  /// categoria `saida_nao_registrada`, sem tipo novo no servidor:
  /// - na água → `occupancy_recount` N→0; `exit_time` = entrada + ciclo de
  ///   banho, limitado ao fim do dia BRT da entrada;
  /// - na fila → `queue_removal` (nunca entrou na água).
  /// Retorna quantos grupos foram encerrados.
  Future<int> closeStaleVisitsAudited({
    required String actorId,
    String actorRole = 'operador',
    String? placeId,
  }) async {
    final stale = staleVisits;
    if (stale.isEmpty) return 0;
    final cycle = Duration(minutes: effectiveCycleMinutes);
    final mutations = <SyncMutation>[];
    for (final visit in stale) {
      final inWater = visit.status == 'agua';
      final groupCode = EphemeralGroupCode.displayLabel(
        visit.groupName,
        fallbackId: visit.groupId.isNotEmpty ? visit.groupId : visit.id,
      );
      final exit = inWater ? estimatedExit(visit, cycle) : null;
      final event = ManualAdjustmentEvent.create(
        adjustmentType: inWater
            ? ManualAdjustmentType.occupancyRecount
            : ManualAdjustmentType.queueRemoval,
        placeId: placeId,
        placeName: atrativo.isNotEmpty ? atrativo : 'Fervedouro',
        targetVisitId: visit.id,
        targetGroupCode: groupCode,
        previousValue: visit.paxQty,
        newValue: 0,
        reasonCategory: ManualAdjustmentReasonCategory.missedExit,
        reason: inWater
            ? 'Encerramento estimado: grupo aberto desde dia anterior; '
                  'saída estimada ${brtStamp(exit!)} (entrada + ciclo).'
            : 'Encerramento estimado: grupo na fila desde dia anterior '
                  'sem entrada registrada.',
        actorId: actorId,
        actorRole: actorRole,
        deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
      );
      await ManualAdjustmentStore.append(_configBox, event);
      mutations.add(
        SyncMutation.create(
          OutboxStore.entityManualAdjustment,
          event.id,
          event.toJson(),
        ),
      );
      if (inWater) {
        visit.status = 'concluido';
        visit.exitTime = exit;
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
        await _retireQueued(visit);
      }
    }
    await _syncService.recordMutations(mutations);
    notifyListeners();
    _syncService.syncAll();
    return stale.length;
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
        placeId: activePlaceId,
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
        mutations.addAll((await _applyRelease(visit, take)).mutations);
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
        ? EphemeralGroupCode.publicTimeBucket(brtWall(dt))
        : timeFormat.format(brtWall(dt));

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
        dateFormat.format(brtWall(visit.arrivalTime)),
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
    final String dateStr = brtDayKey(DateTime.now());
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
