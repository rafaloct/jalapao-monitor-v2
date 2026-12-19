import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:hive/hive.dart';
import 'package:pocketbase/pocketbase.dart';

import '../utils/brt.dart';
import '../db/outbox_store.dart';
import '../models/ephemeral_group_code.dart';
import '../models/manual_adjustment_event.dart';
import '../models/normative_capacity.dart';
import '../models/place.dart';
import '../models/place_bath_cycle_event.dart';
import '../models/place_offer.dart';
import '../models/place_visit.dart';
import '../models/tourist_origin.dart';
import '../models/folio.dart';
import '../models/payment.dart';
import '../models/reservation.dart';
import '../models/visit.dart';
import '../services/auth_service.dart';
import '../services/folio/folio_commands.dart';
import '../services/folio/folio_sync_down.dart';
import '../services/sync/peer_merge.dart' show correctionMark;
import '../services/sync/peer_pull.dart';
import '../services/visits/stale_visits.dart';
import '../services/reservations/stale_reservations.dart';
import '../services/sync_service.dart';
import '../utils/secure_id.dart';
import '../services/device_session.dart';
import '../services/places/place_gallery.dart';
import '../services/folio/meal_order_commands.dart';
import '../services/folio/folio_settlement.dart';

class PlaceProvider extends ChangeNotifier {
  static const String _normativeCacheKey = 'normativeCapacitiesCache';

  final Box<Place> _placesBox;
  final Box<PlaceVisit> _placeVisitsBox;
  final Box<Reservation> _reservationsBox;
  final Box _configBox; // tabletId e outras configurações locais

  /// #322: snapshot do último cancelamento, desfazível por 30 s.
  ({PlaceVisit visit, DateTime expiresAt})? _lastCancel;
  static const undoWindow = Duration(seconds: 30);
  bool canUndoCancel(String visitId) =>
      _lastCancel != null &&
      _lastCancel!.visit.id == visitId &&
      DateTime.now().isBefore(_lastCancel!.expiresAt);
  late final SyncService _syncService;
  late final FolioLocalStore _folioStore;
  late final FolioCommands _folioCommands;
  late final FolioSyncDown _folioSyncDown;
  bool _pullingFolios = false;

  /// Comandos do folio (FOL-01 inc. 2) — lançamento offline via outbox.
  FolioCommands get folioCommands => _folioCommands;

  /// Meal orders/cozinha (FOL-01 inc. 3) — mesma projeção local e
  /// outbox dos comandos do folio. Cutoff por place ainda no default
  /// da spec (16:00 BRT): a config `places.meal_cutoff_local` entra
  /// no resolver quando a tela de configuração/sync dela existir.
  MealOrderCommands get mealOrderCommands => _mealOrderCommands;
  late final MealOrderCommands _mealOrderCommands;

  /// Settlement do folio (FOL-01 inc. 4): parcelas do `payment`
  /// existente com `linked_ref=fol_*`, misto e lote de agência.
  FolioSettlementCommands get folioSettlement => _folioSettlement;
  late final FolioSettlementCommands _folioSettlement;
  late final PlaceOfferStore _offerStore;
  final PocketBase _pb = DeviceSession.client();
  Timer? _syncDownTimer;
  Timer? _peerTimer;
  late final PeerPuller _peers;
  bool _pullingPeers = false;
  bool _disposed = false;
  List<NormativeCapacity> _normativeCapacities = const [];

  /// Tarefas de sync em voo não podem tocar nas boxes após o dispose ou o
  /// fechamento do Hive; sem isso, o encadeamento do construtor lê box fechada.
  bool get _boxesUsable => !_disposed && _placesBox.isOpen && _configBox.isOpen;

  String? _lastSyncError;
  String? get lastSyncError => _lastSyncError;

  List<NormativeCapacity> get normativeCapacities =>
      List.unmodifiable(_normativeCapacities);

  PlaceProvider(
    this._placesBox,
    this._placeVisitsBox,
    this._reservationsBox,
    this._configBox, {
    OutboxStore? outbox,
    Box<Visit>? visitsBox,
    ConnectivityProbe? connectivityProbe,
  }) {
    _offerStore = PlaceOfferStore(_configBox);
    _loadNormativeCapacitiesFromCache();
    // Recebe todas as boxes: o mutex de dreno é compartilhado e a instância
    // que vencer precisa varrer/marcar `isSynced` de qualquer entidade (SYNC-01).
    _syncService = SyncService(
      visitsBox: visitsBox,
      placesBox: _placesBox,
      placeVisitsBox: _placeVisitsBox,
      reservationsBox: _reservationsBox,
      configBox: _configBox,
      outbox: outbox,
      probe: connectivityProbe,
      onError: _handleSyncError,
    );
    _syncService.startPeriodicSync();
    _folioStore = KeyValueFolioStore(
      read: (key) => _configBox.get(key),
      write: (key, value) => _configBox.put(key, value),
      keys: () => _configBox.keys.map((k) => k.toString()),
    );
    _folioCommands = FolioCommands(
      store: _folioStore,
      recordMutations: _syncService.recordMutations,
    );
    // Sync-down multi-tablet do folio (#320): mesma projeção local dos
    // comandos; pendências/descartes/convergência passam pela outbox.
    _folioSyncDown = FolioSyncDown(
      fetch: _fetchRemote,
      folios: _folioStore.folios,
      charges: _folioStore.charges,
      saveFolio: _folioStore.saveFolio,
      saveCharge: _folioStore.saveCharge,
      payments: _folioStore.payments,
      savePayment: _folioStore.savePayment,
      pendingEntityIds: () => _syncService.pendingEntityIds(const {
        OutboxStore.entityGuestFolio,
        OutboxStore.entityFolioCharge,
        OutboxStore.entityPayment,
      }),
      discardPending: _syncService.discardPending,
      recordMutations: (mutations) => _syncService.recordMutations([
        for (final m in mutations)
          SyncMutation.upsert(m.entityType, m.entityId, m.payload),
      ]),
    );
    _peers = PeerPuller(
      fetch: _fetchRemote,
      visitsBox: visitsBox,
      placeVisitsBox: _placeVisitsBox,
      reservationsBox: _reservationsBox,
    );
    // Reset de sessão se for um novo dia (fiscal deve reconfirmar local toda manhã)
    _clearStaleSession();
    // Sync-down: baixa places ativos e tabela normativa do PocketBase periodicamente
    _startSyncDownTimer();
    // Meal orders (FOL-01 inc. 3): mesma projeção local e outbox do folio.
    _mealOrderCommands = MealOrderCommands(
      store: _folioStore,
      recordMutations: _syncService.recordMutations,
    );
    _folioSettlement = FolioSettlementCommands(
      store: _folioStore,
      recordMutations: _syncService.recordMutations,
    );
  }

  void _loadNormativeCapacitiesFromCache() {
    final raw = _configBox.get(_normativeCacheKey);
    if (raw is String && raw.isNotEmpty) {
      try {
        final decoded = jsonDecode(raw);
        if (decoded is List) {
          _normativeCapacities = decoded
              .whereType<Map>()
              .map(
                (e) => NormativeCapacity.fromJson(Map<String, dynamic>.from(e)),
              )
              .toList();
        }
      } catch (e) {
        debugPrint('[PlaceProvider] Normative cache decode error: $e');
      }
    }
  }

  /// Resolve a capacidade efetiva (simultânea + cota diária + fonte normativa)
  /// a partir da tabela versionada única (remoto PocketBase → embarcada → local).
  EffectiveCapacity effectiveCapacityFor(Place place) {
    return NormativeCapacityCatalog.resolveForPlace(
      place,
      remoteEntries: _normativeCapacities,
    );
  }

  /// Limite simultâneo efetivo unificado entre app Flutter e Hub.
  int effectiveInstantaneousCapacity(Place place) {
    return effectiveCapacityFor(place).instantaneousLimit;
  }

  /// Total de visitantes registrados hoje para um local específico.
  int getTodayVisitorsForPlace(String placeId) {
    final todayStart = brtDayStart(brtToday());
    return _placeVisitsBox.values
        .where(
          (v) => v.placeId == placeId && !v.arrivalTime.isBefore(todayStart),
        )
        .fold<int>(0, (sum, v) => sum + v.paxQty);
  }

  /// Limpa a sessão ativa se foi definida em um dia anterior.
  /// Garante que o fiscal escolhe explicitamente o local a cada turno.
  void _clearStaleSession() {
    final sessionDateStr = _configBox.get('sessionDate') as String?;
    if (sessionDateStr == null) return;
    // sessionDate é um instante (toIso8601String de DateTime.now()).
    final isToday =
        brtDayKey(DateTime.parse(sessionDateStr)) == brtDayKey(DateTime.now());
    if (!isToday) {
      _configBox.delete('activeSessionPlaceId');
      _configBox.delete('sessionDate');
      // Regime "noite exclusiva de hóspedes" é por turno/local (síntese #11)
      // — não vaza para o turno seguinte nem outro atrativo.
      _configBox.delete('guestExclusiveMode');
    }
  }

  void _handleSyncError(String message) {
    _lastSyncError = message;
    notifyListeners();
  }

  /// Operações pendentes na outbox transacional SQLite (SYNC-01).
  int get pendingOutboxCount => _syncService.stats.pendingCount;

  /// Último sync confirmado pelo servidor (#321); null se ainda não houve.
  DateTime? get lastSyncAt => _syncService.stats.lastSyncAt;

  /// Falhas consecutivas de sincronização — contador visível (SYNC-01).
  int get syncFailureCount => _syncService.stats.consecutiveFailures;

  /// Sincroniza agora (toque no aviso de sync). Limpa o erro anterior: se a
  /// tentativa falhar de novo, `_handleSyncError` volta a marcá-lo.
  Future<void> forceSync() async {
    _lastSyncError = null;
    notifyListeners();
    await _syncService.syncAll();
    if (_boxesUsable) await syncDownActivePlaces();
    if (_boxesUsable) await pullPeers();
    notifyListeners();
  }

  void clearSyncError() {
    _lastSyncError = null;
    notifyListeners();
  }

  void _startSyncDownTimer() {
    // MULTI-01: vários tablets no mesmo local — a cada 20 s baixa e funde
    // os grupos do local ativo registrados por qualquer tablet.
    _peerTimer = Timer.periodic(
      const Duration(seconds: 20),
      (_) => pullPeers(),
    );
    // Download imediato ao iniciar
    syncDownActivePlaces();
    // Depois a cada 60 segundos
    _syncDownTimer = Timer.periodic(
      const Duration(seconds: 60),
      (_) => syncDownActivePlaces(),
    );
  }

  // ── Session Management ────────────────────────────────
  String get tabletId => (_configBox.get('tabletId') as String? ?? '').trim();

  String? get activeSessionPlaceId =>
      _configBox.get('activeSessionPlaceId') as String?;

  Future<void> setActiveSession(String placeId) async {
    await _configBox.put('activeSessionPlaceId', placeId);
    await _configBox.put('sessionDate', DateTime.now().toIso8601String());
    // Modo hóspedes-exclusivo é regime do local/turno: novo local começa
    // sempre no regime público normal (o monitor religa se aplicável).
    await _configBox.delete('guestExclusiveMode');
    notifyListeners();
    // Tablet que acabou de assumir o local enxerga grupos e folios dos
    // colegas sem esperar o próximo ciclo do timer.
    unawaited(pullPeers());
  }

  Future<void> clearActiveSession() async {
    await _configBox.delete('activeSessionPlaceId');
    notifyListeners();
  }

  Place? getPlace(String placeId) => _placesBox.get(placeId);

  List<PlaceOffer> dailyOffersForPlace(String placeId) =>
      _offerStore
          .forPlace(placeId)
          .where((offer) => offer.isActiveAt(DateTime.now()))
          .toList()
        ..sort((a, b) => a.validTo.compareTo(b.validTo));

  Future<PlaceOffer> publishDailyOffer({
    required String placeId,
    required PlaceOfferTemplate template,
    DateTime? validTo,
    String? priceText,
    String? meetingPoint,
    int? maxPax,
  }) async {
    final offer = PlaceOffer.structured(
      placeId: placeId,
      template: template,
      deviceId: tabletId,
      validTo: validTo,
      priceText: priceText,
      meetingPoint: meetingPoint,
      maxPax: maxPax,
    );
    if (offer.deviceId.isEmpty) {
      throw ArgumentError('Configure o identificador do tablet.');
    }
    await _offerStore.put(offer);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlaceOffer,
        offer.id,
        offer.toJson(),
      ),
    );
    notifyListeners();
    return offer;
  }

  Future<void> revokeDailyOffer(PlaceOffer offer) async {
    final revoked = offer.copyWith(
      state: 'revoked',
      isSynced: false,
      updatedAt: DateTime.now().toUtc(),
    );
    await _offerStore.put(revoked);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlaceOffer,
        revoked.id,
        revoked.toJson(),
      ),
    );
    notifyListeners();
  }

  Future<void> syncDownDailyOffers() async {
    if (!_boxesUsable) return;
    final placeId = activeSessionPlaceId;
    if (placeId == null) return;
    try {
      final records = await _pb
          .collection('place_offers')
          .getFullList(
            filter:
                'place_id = "$placeId" && state = "published" && valid_to >= "${DateTime.now().toUtc().toIso8601String()}"',
            sort: 'valid_to',
          );
      final offers = records.map(
        (record) => PlaceOffer.fromJson({
          'id': record.id,
          ...record.data,
          'updated_at':
              record.data['updated_at'] ??
              record.data['updated'] ??
              DateTime.now().toUtc().toIso8601String(),
        }),
      );
      await _offerStore.mergeRemote(offers);
      if (!_disposed) notifyListeners();
    } catch (e) {
      debugPrint('[PlaceProvider] SyncDown place_offers skipped: $e');
    }
  }

  // ── ID Generator ─────────────────────────────────────
  /// SYNC-01: `Random.secure()` em vez de `Random()` não criptográfico.
  String _generateId() => SecureIds.short();

  Future<List<Map<String, dynamic>>> _fetchRemote(
    String collection,
    String filter,
    Map<String, dynamic> params,
  ) async {
    final records = await _pb
        .collection(collection)
        .getFullList(batch: 500, filter: _pb.filter(filter, params));
    return [
      for (final r in records) <String, dynamic>{...r.data, 'id': r.id},
    ];
  }

  /// MULTI-01: funde os grupos do local ativo vindos de outros tablets
  /// (fervedouro por nome em `visits`, demais em `place_visits`) e, no
  /// mesmo ciclo de 20 s, os folios/charges do local (#320). Falha de
  /// rede é silenciosa e isolada por frente — o tablet segue
  /// offline-first com o que tem, sem uma frente bloquear a outra.
  Future<void> pullPeers() async {
    if (!_boxesUsable) return;
    final placeId = activeSessionPlaceId;
    if (placeId == null || _pullingPeers) return;
    _pullingPeers = true;
    try {
      final place = _placesBox.get(placeId);
      var changed = false;
      try {
        if (place?.type == 'fervedouro') {
          final atrativo =
              (_configBox.get('atrativo') as String?) ?? place?.name ?? '';
          changed |= (await _peers.pullVisits(atrativo)).changed;
        } else {
          changed |= (await _peers.pullPlaceVisits(placeId)).changed;
        }
      } catch (e) {
        debugPrint('[PlaceProvider] pullPeers: $e');
      }
      // Reservas do local de qualquer tablet (criação/check-in/out/
      // cancelamento): frente isolada, como o folio — falha aqui não
      // bloqueia grupos nem contas, e vice-versa.
      try {
        changed |= (await _peers.pullReservations(placeId)).changed;
      } catch (e) {
        debugPrint('[PlaceProvider] pullReservations: $e');
      }
      changed |= (await syncDownFolios())?.changed ?? false;
      if (changed && !_disposed) notifyListeners();
    } finally {
      _pullingPeers = false;
    }
  }

  /// Sync-down de folios/charges do local ativo (#320): o segundo
  /// tablet enxerga a conta aberta pelo primeiro e para de aceitar
  /// lançamento em folio fechado/settled, sem reiniciar o app.
  /// Devolve `null` sem local ativo, com pull já em voo ou em falha de
  /// rede (registrada; o timer tenta de novo no próximo ciclo).
  Future<FolioSyncDownResult?> syncDownFolios() async {
    if (!_boxesUsable || _pullingFolios) return null;
    final placeId = activeSessionPlaceId;
    if (placeId == null || placeId.isEmpty) return null;
    _pullingFolios = true;
    try {
      final result = await _folioSyncDown.pull(placeId);
      if (result.skipped > 0 ||
          result.conflicts > 0 ||
          result.paymentsUnavailable) {
        debugPrint(
          '[PlaceProvider] syncDownFolios: skipped=${result.skipped} '
          'conflicts=${result.conflicts} '
          'converged=${result.convergedDuplicates} '
          'paymentsUnavailable=${result.paymentsUnavailable}',
        );
      }
      if (result.changed && !_disposed) notifyListeners();
      return result;
    } catch (e) {
      debugPrint('[PlaceProvider] syncDownFolios: $e');
      return null;
    } finally {
      _pullingFolios = false;
    }
  }

  // ── Sync-Down: Baixa places ativos do PocketBase ──────

  /// Baixa todos os places com status=active e a tabela normativa de capacidades
  /// do PocketBase e salva no Hive local.
  /// Permite que tablets de operadores vejam places aprovados e limites unificados.
  Future<void> syncDownActivePlaces() async {
    if (!_boxesUsable) return;
    try {
      final records = await _pb
          .collection('places')
          .getFullList(filter: 'status = "active"', sort: 'name');

      if (!_boxesUsable) return;
      // PATCH de ciclo ainda pendente na outbox (#372): o sync-down não
      // pode regredir o valor local novo para o antigo do servidor antes
      // de o PATCH drenar.
      final pendingBathCycleIds = await _syncService.pendingEntityIds(const {
        OutboxStore.entityPlaceBathCycle,
      });
      bool changed = false;
      for (final record in records) {
        final existing = _placesBox.get(record.id);
        final incomingData = <String, dynamic>{'id': record.id, ...record.data};
        var incoming = Place.fromJson(incomingData).copyWith(isSynced: true);
        if (existing != null && pendingBathCycleIds.contains(record.id)) {
          incoming = incoming.copyWith(
            bathCycleMinutes: existing.bathCycleMinutes,
          );
        }

        if (existing == null) {
          // Novo place ativo — adicionar ao Hive
          await _placesBox.put(record.id, incoming);
          changed = true;
        } else if (existing.status != 'active' ||
            (existing.isSynced && remoteFieldsChanged(existing, incoming))) {
          // Atualiza mudanças remotas (aprovação, capacidade, tipo, nome,
          // modo de cobrança e chave de verificação de ingresso)
          await _placesBox.put(record.id, incoming);
          changed = true;
        }
      }

      // Rebaixa o que saiu da lista ativa do servidor (arquivado, rejeitado,
      // mesclado): sem isso o tablet seguia oferecendo o local e gravando
      // contra um id que o Hub já não mostra. Só toca registros já
      // sincronizados, e só os que o servidor CONFIRMA fora de `active`:
      // a listRule esconde de clientes anônimos os pontos comunitários
      // restritos, que continuam ativos e não podem sumir do tablet.
      final remoteIds = {for (final r in records) r.id};
      final missing = [
        for (final p in _placesBox.values)
          if (p.status == 'active' && p.isSynced && !remoteIds.contains(p.id))
            p.id,
      ];
      if (missing.isNotEmpty) {
        final params = <String, dynamic>{
          for (var i = 0; i < missing.length; i++) 'id$i': missing[i],
        };
        final idsExpr = [
          for (var i = 0; i < missing.length; i++) 'id = {:id$i}',
        ].join(' || ');
        final inactive = await _pb
            .collection('places')
            .getFullList(
              filter: _pb.filter('status != "active" && ($idsExpr)', params),
            );
        final confirmed = {for (final r in inactive) r.id};
        for (final place in demotedPlaces(_placesBox.values, confirmed)) {
          await _placesBox.put(place.id, place);
          changed = true;
        }
      }

      if (changed && !_disposed) notifyListeners();
      debugPrint('[PlaceProvider] SyncDown: ${records.length} places ativos');
    } catch (e) {
      debugPrint('[PlaceProvider] SyncDown error: $e');
    }

    if (!_boxesUsable) return;
    await syncDownNormativeCapacities();
    await syncDownDailyOffers();
  }

  /// Places ativos e já sincronizados no tablet que o servidor confirmou
  /// fora de `active` ([serverInactiveIds]), devolvidos como `archived`
  /// (HomeRouter tira a sessão de um local que deixa de estar ativo). Fica
  /// só no tablet: `isSynced: true` não reenvia o status ao servidor.
  static List<Place> demotedPlaces(
    Iterable<Place> local,
    Set<String> serverInactiveIds,
  ) => [
    for (final p in local)
      if (p.status == 'active' &&
          p.isSynced &&
          serverInactiveIds.contains(p.id))
        p.copyWith(status: 'archived', isSynced: true),
  ];

  /// Campos que o servidor pode mudar num place já salvo no tablet.
  ///
  /// `paymentsMode`, `ticketPubkey` e `bathCycleMinutes` entram aqui: sem
  /// eles, ligar a cobrança (payments_mode), provisionar a chave de ticket
  /// ou configurar o ciclo de banho (bath_cycle_minutes, #372) no servidor
  /// nunca chegava a tablets que já tinham o place no Hive.
  static bool remoteFieldsChanged(Place existing, Place incoming) =>
      existing.capacityTotal != incoming.capacityTotal ||
      existing.name != incoming.name ||
      existing.type != incoming.type ||
      existing.operatingHours != incoming.operatingHours ||
      existing.description != incoming.description ||
      existing.paymentsMode != incoming.paymentsMode ||
      existing.ticketPubkey != incoming.ticketPubkey ||
      existing.bathCycleMinutes != incoming.bathCycleMinutes;

  /// Baixa registros vigentes de `normative_capacities` do PocketBase e persiste
  /// em cache local (`_configBox`) para operação offline-first.
  Future<void> syncDownNormativeCapacities() async {
    try {
      final records = await _pb
          .collection('normative_capacities')
          .getFullList(filter: 'is_active = true', sort: 'place_slug,-version');

      final parsed = records
          .map(
            (r) => NormativeCapacity.fromJson(<String, dynamic>{
              'id': r.id,
              ...r.data,
            }),
          )
          .toList();

      if (!_boxesUsable) return;
      _normativeCapacities = parsed;
      await _configBox.put(
        _normativeCacheKey,
        jsonEncode(parsed.map((e) => e.toJson()).toList()),
      );
      if (_disposed) return;
      notifyListeners();
      debugPrint(
        '[PlaceProvider] SyncDown normative_capacities: ${parsed.length} vigentes',
      );
    } catch (e) {
      // Compatibilidade: servidores ainda sem a collection usam cache local + tabela embarcada.
      debugPrint('[PlaceProvider] SyncDown normative_capacities skipped: $e');
    }
  }

  // ── Place Management ──────────────────────────────────

  /// Cadastra o local offline e, havendo fotos (#323), enfileira o upload
  /// da galeria como op P1 da outbox — o cadastro (P0) drena antes e a
  /// galeria sobe ao reconectar, sem duplicar em retry. Erro de validação
  /// das fotos sobe para a tela mostrar; o local já gravado não se perde.
  Future<String> addPlace(
    Place place, {
    List<String> photoPaths = const [],
  }) async {
    // Ciclo configurado não nasce no cadastro (#370): payload completo
    // não o carrega e a alteração exige PATCH parcial + auditoria.
    if (place.bathCycleMinutes != null && place.bathCycleMinutes! > 0) {
      throw ArgumentError(
        'Configure o ciclo de banho após o cadastro, via '
        'updateBathCycleMinutes (PATCH parcial auditado).',
      );
    }
    final placeWithId = place.copyWith(id: _generateId(), isSynced: false);
    await _placesBox.put(placeWithId.id, placeWithId);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlace,
        placeWithId.id,
        placeWithId.toJson(),
      ),
    );
    if (photoPaths.isNotEmpty) {
      final draft = await PlaceGalleryDraftStore.open();
      final photos = await PlaceGallery.prepareQueue(
        sourcePaths: photoPaths,
        queueDir: draft.queueDirFor(placeWithId.id),
      );
      if (photos.isNotEmpty) {
        await _syncService.recordMutation(
          SyncMutation.upsert(
            OutboxStore.entityPlaceGallery,
            placeWithId.id,
            PlaceGallery.outboxPayload(placeId: placeWithId.id, photos: photos),
            priority: OutboxStore.priorityMedia,
          ),
        );
      }
    }
    notifyListeners();
    return placeWithId.id;
  }

  /// Grava no tablet o `payments_mode` já confirmado pelo servidor (o
  /// gestor ligou a cobrança pela sessão dele) — sem outbox: reenviar o
  /// place inteiro pelo cliente anônimo não acrescenta nada.
  Future<void> applyPaymentsMode(String placeId, String mode) async {
    final place = _placesBox.get(placeId);
    if (place == null) return;
    await _placesBox.put(placeId, place.copyWith(paymentsMode: mode));
    if (!_disposed) notifyListeners();
  }

  Future<void> updatePlace(Place place) async {
    // O payload completo não carrega o ciclo (#370): mudar
    // `bathCycleMinutes` por aqui seria alteração silenciosa, sem PATCH
    // parcial nem evento de auditoria. Use [updateBathCycleMinutes].
    final existing = _placesBox.get(place.id);
    if (existing?.bathCycleMinutes != place.bathCycleMinutes) {
      throw ArgumentError(
        'Ciclo de banho só muda via updateBathCycleMinutes '
        '(PATCH parcial auditado).',
      );
    }
    await _placesBox.put(place.id, place);
    await _syncService.recordMutation(
      SyncMutation.upsert(OutboxStore.entityPlace, place.id, place.toJson()),
    );
    notifyListeners();
  }

  /// Altera o ciclo de banho configurado do fervedouro (#372/#370).
  ///
  /// Offline-first e auditado na mesma operação do cliente: grava o novo
  /// valor no Hive e enfileira, numa única transação da outbox, o PATCH
  /// parcial somente com `bath_cycle_minutes` (único caminho do gerente
  /// no próprio place; payload completo retorna 404) e o create
  /// append-only em `place_bath_cycle_events`. A permissão de escopo
  /// (gerente só no próprio place) é imposta pelo servidor — o app não
  /// conhece `users.place_id`. Valor clampado em 10–120; limpar para
  /// "não configurado" não é suportado (0 nunca é enviado, #370).
  /// Retorna `false` sem enfileirar nada quando o valor não muda.
  Future<bool> updateBathCycleMinutes({
    required String placeId,
    required int minutes,
    required String actorId,
    required String actorRole,
    String? reason,
  }) async {
    final place = _placesBox.get(placeId);
    if (place == null) {
      throw ArgumentError.value(placeId, 'placeId', 'Local não encontrado');
    }
    if (place.type != 'fervedouro') {
      throw ArgumentError(
        'Ciclo de banho configurado só existe para fervedouro '
        '(local é ${place.type}).',
      );
    }
    if (actorId.trim().isEmpty || actorRole.trim().isEmpty) {
      throw ArgumentError('Alteração do ciclo exige ator identificado.');
    }
    final newValue = minutes.clamp(
      Place.bathCycleMinMinutes,
      Place.bathCycleMaxMinutes,
    );
    final previousValue =
        (place.bathCycleMinutes != null && place.bathCycleMinutes! > 0)
        ? place.bathCycleMinutes!.clamp(
            Place.bathCycleMinMinutes,
            Place.bathCycleMaxMinutes,
          )
        : null;
    if (previousValue == newValue) return false;

    final updated = place.copyWith(bathCycleMinutes: newValue);
    final event = PlaceBathCycleEvent(
      placeId: placeId,
      previousValue: previousValue,
      newValue: newValue,
      actorId: actorId.trim(),
      actorRole: actorRole.trim(),
      reason: reason,
    );
    await _placesBox.put(placeId, updated);
    await _syncService.recordMutations([
      SyncMutation.update(
        OutboxStore.entityPlaceBathCycle,
        placeId,
        updated.bathCyclePatchJson(),
      ),
      SyncMutation.create(
        OutboxStore.entityPlaceBathCycleEvent,
        event.id,
        event.toJson(),
      ),
    ]);
    if (!_disposed) notifyListeners();
    return true;
  }

  List<Place> get allPlaces {
    return _placesBox.values.toList();
  }

  List<Place> get pendingPlaces {
    return _placesBox.values.where((p) => p.status == 'pending').toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }

  List<Place> get approvedPlaces {
    return _placesBox.values.where((p) => p.status == 'active').toList()
      ..sort((a, b) => a.name.compareTo(b.name));
  }

  List<Place> placesByType(String type) {
    return _placesBox.values
        .where((p) => p.type == type && p.status == 'active')
        .toList()
      ..sort((a, b) => a.name.compareTo(b.name));
  }

  Future<void> deletePlace(String placeId) async {
    final place = _placesBox.get(placeId);
    if (place != null && !place.isSynced) {
      await _placesBox.delete(placeId);
      await _syncService.discardPending(OutboxStore.entityPlace, placeId);
      notifyListeners();
    }
  }

  /// Reconciliação local após uma consolidação confirmada no PocketBase.
  /// O cadastro antigo deixa de ser oferecido aos operadores, e os registros
  /// locais já baixados passam a pertencer ao cadastro canônico.
  Future<void> markPlaceMerged({
    required String sourcePlaceId,
    required String targetPlaceId,
  }) async {
    final source = _placesBox.get(sourcePlaceId);
    if (source != null) {
      await _placesBox.put(
        sourcePlaceId,
        source.copyWith(status: 'archived', isSynced: true),
      );
    }

    for (final visit in _placeVisitsBox.values.toList()) {
      if (visit.placeId == sourcePlaceId) {
        visit.placeId = targetPlaceId;
        visit.isSynced = true;
        await visit.save();
      }
    }

    if (activeSessionPlaceId == sourcePlaceId) {
      await clearActiveSession();
    }
    notifyListeners();
  }

  // ── Gestão de Aprovação (Gestor only) ─────────────────

  /// Aprova um place: confirma no PocketBase **antes** de mutar o status local.
  /// Aprovação não confirmada não altera o Hive e não é sucesso (#24 — elimina
  /// o falso positivo R3 de ponta a ponta).
  /// Registro criado localmente e ainda não sincronizado (isSynced=false) não
  /// existe no servidor — um update remoto retornaria 404; nesse caso faz
  /// upsert do registro completo já com o status final. O registro é marcado
  /// isSynced=true durante a operação para que o sync de fundo não envie a
  /// versão `pending` por cima do upsert confirmado (reverte em falha).
  Future<bool> approvePlace(String placeId, AuthService authService) async {
    final place = _placesBox.get(placeId);
    if (place != null && !place.isSynced) {
      // Suprime o registro do sync de fundo sem mudar o status local.
      await _placesBox.put(placeId, place.copyWith(isSynced: true));
      final updated = place.copyWith(
        status: 'active',
        approvedAt: DateTime.now(),
        isSynced: true,
      );
      final confirmed = await authService.upsertPlace(updated.toJson());
      await _placesBox.put(
        placeId,
        confirmed ? updated : place, // falha: devolve pendente ao sync
      );
      await _syncService.recordMutation(
        SyncMutation.upsert(
          OutboxStore.entityPlace,
          (confirmed ? updated : place).id,
          (confirmed ? updated : place).toJson(),
        ),
      );
      notifyListeners();
      return confirmed;
    }
    final syncedRemote = await authService.approvePlace(placeId);
    if (syncedRemote && place != null) {
      await _placesBox.put(
        placeId,
        place.copyWith(
          status: 'active',
          approvedAt: DateTime.now(),
          isSynced: true,
        ),
      );
      notifyListeners();
    }
    return syncedRemote;
  }

  /// Rejeita um place: confirma no PocketBase **antes** de mutar o status local.
  /// Mesmo caso do registro ainda não sincronizado (upsert + supressão do
  /// sync de fundo enquanto a confirmação não chega).
  /// Retorna o resultado remoto — rejeição não confirmada não é sucesso.
  Future<bool> rejectPlace(String placeId, AuthService authService) async {
    final place = _placesBox.get(placeId);
    if (place != null && !place.isSynced) {
      await _placesBox.put(placeId, place.copyWith(isSynced: true));
      final updated = place.copyWith(status: 'rejected', isSynced: true);
      final confirmed = await authService.upsertPlace(updated.toJson());
      await _placesBox.put(placeId, confirmed ? updated : place);
      await _syncService.recordMutation(
        SyncMutation.upsert(
          OutboxStore.entityPlace,
          (confirmed ? updated : place).id,
          (confirmed ? updated : place).toJson(),
        ),
      );
      notifyListeners();
      return confirmed;
    }
    final syncedRemote = await authService.rejectPlace(placeId);
    if (syncedRemote && place != null) {
      await _placesBox.put(
        placeId,
        place.copyWith(status: 'rejected', isSynced: true),
      );
      notifyListeners();
    }
    return syncedRemote;
  }

  /// Aprova um place pendente do PocketBase (não existe localmente ainda).
  /// Só salva localmente como active **depois** da confirmação do servidor.
  Future<bool> approvePlaceRemote(
    Map<String, dynamic> placeData,
    AuthService authService,
  ) async {
    final placeId = placeData['id'] as String;
    final syncedRemote = await authService.approvePlace(placeId);
    if (syncedRemote) {
      final place = Place.fromJson(
        placeData,
      ).copyWith(status: 'active', approvedAt: DateTime.now(), isSynced: true);
      await _placesBox.put(placeId, place);
      notifyListeners();
    }
    return syncedRemote;
  }

  /// Rejeita um place remoto (não existe no Hive local).
  /// Só salva localmente como rejected **depois** da confirmação do servidor.
  Future<bool> rejectPlaceRemote(
    Map<String, dynamic> placeData,
    AuthService authService,
  ) async {
    final placeId = placeData['id'] as String;
    final syncedRemote = await authService.rejectPlace(placeId);
    if (syncedRemote) {
      final place = Place.fromJson(placeData)
          .copyWith(status: 'rejected', isSynced: true);
      await _placesBox.put(placeId, place);
      notifyListeners();
    }
    return syncedRemote;
  }

  // ── PlaceVisit Management ──────────────────────────────

  /// Pré-visualização do próximo código efêmero diário (`G-###`, LGPD art. 6º, III).
  String get nextGroupCode => EphemeralGroupCode.peekNext(_configBox);

  /// Gera e persiste o próximo código efêmero diário (`G-###`).
  Future<String> generateNextGroupCode() =>
      EphemeralGroupCode.generateNext(_configBox);

  /// Eventos imutáveis de ajuste manual registrados hoje neste tablet.
  List<ManualAdjustmentEvent> get todayManualAdjustments =>
      ManualAdjustmentStore.readToday(_configBox);

  Future<String> registerArrival({
    required String placeId,
    required int paxQty,
    String? id,
    DateTime? arrivalTime,
    DateTime? entryTime,
    String? groupName,
    String? originCity,
    String? originsJson,
  }) async {
    final visitId = id ?? _generateId();
    final existing = _placeVisitsBox.get(visitId);
    if (existing != null) {
      // Idempotente: registro ativo já existe para este grupo.
      if (existing.status != 'exited') return visitId;
      // Reentrada ("voltar ao fim da fila" → novo turno de água do mesmo
      // grupo — síntese #2): reabre o registro em vez de criar duplicata.
      existing.status = 'visiting';
      existing.exitTime = null;
      existing.entryTime = entryTime ?? DateTime.now();
      existing.paxQty = paxQty;
      existing.isSynced = false;
      await existing.save();
      await _syncService.recordMutation(
        SyncMutation.upsert(
          OutboxStore.entityPlaceVisit,
          existing.id,
          existing.toJson(),
        ),
      );
      notifyListeners();
      return visitId;
    }
    // AUD-3 (LGPD art. 6º, III): somente código efêmero `G-###` é gravado.
    final ephemeralCode = await EphemeralGroupCode.resolveOrGenerate(
      _configBox,
      candidate: groupName,
    );
    final visit = PlaceVisit(
      id: visitId,
      placeId: placeId,
      paxQty: paxQty,
      arrivalTime: arrivalTime ?? DateTime.now(),
      entryTime: entryTime,
      status: 'visiting',
      tabletId: _configBox.get('tabletId') as String? ?? 'tablet-sem-id',
      groupName: ephemeralCode,
      originCity: originCity?.trim().isEmpty ?? true
          ? null
          : originCity!.trim(),
      originsJson: originsJson,
    );
    await _placeVisitsBox.put(visitId, visit);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlaceVisit,
        visit.id,
        visit.toJson(),
      ),
    );
    notifyListeners();
    return visitId;
  }

  /// Reconcilia manualmente a ocupação atual de um atrativo (CounterScreen),
  /// gerando evento imutável auditável com motivo obrigatório (AUD-3).
  Future<ManualAdjustmentEvent> adjustPlaceOccupancy({
    required Place place,
    required int newOccupancy,
    required String reasonCategory,
    required String reason,
    required String actorId,
    String actorRole = 'operador',
  }) async {
    final prevOccupancy = getCurrentOccupancy(place.id);
    final deviceId = (_configBox.get('tabletId') as String? ?? '').trim();
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.occupancyRecount,
      placeId: place.id,
      placeName: place.name,
      previousValue: prevOccupancy,
      newValue: newOccupancy,
      reasonCategory: reasonCategory,
      reason: reason,
      actorId: actorId,
      actorRole: actorRole,
      deviceId: deviceId.isNotEmpty ? deviceId : 'tablet-sem-id',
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
      final visitId = _generateId();
      final code = await EphemeralGroupCode.generateNext(_configBox, now: now);
      final reconciled = PlaceVisit(
        id: visitId,
        placeId: place.id,
        paxQty: delta,
        arrivalTime: now,
        entryTime: now,
        status: 'visiting',
        tabletId: deviceId.isNotEmpty ? deviceId : 'tablet-sem-id',
        groupName: code,
        notes: '[AUD-3] Recontagem manual: ${event.reason}',
      );
      await _placeVisitsBox.put(visitId, reconciled);
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityPlaceVisit,
          reconciled.id,
          reconciled.toJson(),
        ),
      );
    } else if (delta < 0) {
      int toRemove = -delta;
      final activeForPlace = activeVisits
          .where((v) => v.placeId == place.id)
          .toList();
      for (final visit in activeForPlace) {
        if (toRemove <= 0) break;
        if (visit.paxQty <= toRemove) {
          final updated = visit.copyWith(
            exitTime: now,
            status: 'exited',
            isSynced: false,
            notes: '[AUD-3] Baixa por recontagem manual: ${event.reason}',
          );
          await _placeVisitsBox.put(visit.id, updated);
          mutations.add(
            SyncMutation.upsert(
              OutboxStore.entityPlaceVisit,
              updated.id,
              updated.toJson(),
            ),
          );
          toRemove -= visit.paxQty;
        } else {
          final remaining = visit.paxQty - toRemove;
          final updated = visit.copyWith(
            paxQty: remaining,
            isSynced: false,
            notes: '[AUD-3] Recontagem manual (-$toRemove): ${event.reason}',
          );
          await _placeVisitsBox.put(visit.id, updated);
          mutations.add(
            SyncMutation.upsert(
              OutboxStore.entityPlaceVisit,
              updated.id,
              updated.toJson(),
            ),
          );
          toRemove = 0;
        }
      }
    }

    // Evento auditável + mutações de domínio na mesma transação (SYNC-01).
    await _syncService.recordMutations(mutations);
    notifyListeners();
    _syncService.syncAll();
    return event;
  }

  /// Registra a entrada efetiva no atrativo (após staging area).
  /// Usado em fervedouro (fila→água) e cachoeira (chegada→entrada).
  Future<void> registerEntry(String visitId) async {
    final visit = _placeVisitsBox.get(visitId);
    if (visit != null && visit.entryTime == null) {
      final updated = visit.copyWith(
        entryTime: DateTime.now(),
        isSynced: false,
      );
      await _placeVisitsBox.put(visitId, updated);
      await _syncService.recordMutation(
        SyncMutation.upsert(
          OutboxStore.entityPlaceVisit,
          updated.id,
          updated.toJson(),
        ),
      );
      notifyListeners();
    }
  }

  /// Grupos deste local abertos desde um dia anterior (qualquer tablet).
  List<PlaceVisit> staleVisitsFor(String placeId) {
    final now = DateTime.now();
    return _placeVisitsBox.values
        .where((v) => v.placeId == placeId && isStalePlaceVisit(v, now))
        .toList()
      ..sort((a, b) => a.arrivalTime.compareTo(b.arrivalTime));
  }

  /// Encerra como **estimado** (decisão 2026-12-11) os grupos esquecidos
  /// de dias anteriores: saída = início + permanência típica do local,
  /// limitada a 23:59 BRT daquele dia; um ajuste `occupancy_recount` N→0
  /// com categoria `saida_nao_registrada` por grupo.
  Future<int> closeStalePlaceVisitsAudited(
    Place place, {
    required String actorId,
    String actorRole = 'operador',
  }) async {
    final stale = staleVisitsFor(place.id);
    if (stale.isEmpty) return 0;
    final stay = typicalStay(
      _placeVisitsBox.values.where((v) => v.placeId == place.id),
      estimatedIds: estimatedExitVisitIds(
        ManualAdjustmentStore.readAll(_configBox),
      ),
    );
    final deviceId = (_configBox.get('tabletId') as String? ?? '').trim();
    final mutations = <SyncMutation>[];
    for (final v in stale) {
      final exit = estimatedPlaceExit(v, stay);
      final event = ManualAdjustmentEvent.create(
        adjustmentType: ManualAdjustmentType.occupancyRecount,
        placeId: place.id,
        placeName: place.name,
        targetVisitId: v.id,
        targetGroupCode: v.groupName,
        previousValue: v.paxQty,
        newValue: 0,
        reasonCategory: ManualAdjustmentReasonCategory.missedExit,
        reason:
            'Encerramento estimado: grupo aberto desde dia anterior; '
            'saída estimada ${brtStamp(exit)} '
            '(permanência típica ${stay.inMinutes} min).',
        actorId: actorId,
        actorRole: actorRole,
        deviceId: deviceId.isNotEmpty ? deviceId : 'tablet-sem-id',
      );
      await ManualAdjustmentStore.append(_configBox, event);
      final updated = v.copyWith(
        status: 'exited',
        exitTime: exit,
        isSynced: false,
      );
      await _placeVisitsBox.put(v.id, updated);
      mutations
        ..add(
          SyncMutation.create(
            OutboxStore.entityManualAdjustment,
            event.id,
            event.toJson(),
          ),
        )
        ..add(
          SyncMutation.upsert(
            OutboxStore.entityPlaceVisit,
            updated.id,
            updated.toJson(),
          ),
        );
    }
    await _syncService.recordMutations(mutations);
    notifyListeners();
    return stale.length;
  }

  Future<void> registerExit(String visitId) async {
    final visit = _placeVisitsBox.get(visitId);
    if (visit != null) {
      final updated = visit.copyWith(
        exitTime: DateTime.now(),
        status: 'exited',
        isSynced: false,
      );
      await _placeVisitsBox.put(visitId, updated);
      await _syncService.recordMutation(
        SyncMutation.upsert(
          OutboxStore.entityPlaceVisit,
          updated.id,
          updated.toJson(),
        ),
      );
      notifyListeners();
    }
  }

  /// Cancela um registro feito por erro (grupo errado, duplicado, desistencia
  /// antes de entrar). Nunca apaga: vira `status: cancelled` com o motivo em
  /// `notes` — trilha de auditoria do dado de pesquisa. Sai de todas as
  /// contagens porque os agregados filtram por status especifico.
  Future<void> cancelVisit(String visitId, String reason) async {
    final visit = _placeVisitsBox.get(visitId);
    if (visit == null) return;
    final stamp = '[CANCELADO] $reason';
    final priorNotes = (visit.notes ?? '').trim();
    final updated = visit.copyWith(
      status: 'cancelled',
      isSynced: false,
      notes: priorNotes.isEmpty ? stamp : '$priorNotes | $stamp',
    );
    _lastCancel = (
      visit: visit.copyWith(isSynced: false),
      expiresAt: DateTime.now().add(undoWindow),
    );
    await _placeVisitsBox.put(visitId, updated);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlaceVisit,
        updated.id,
        updated.toJson(),
      ),
    );
    notifyListeners();
  }

  /// Desfaz o cancelamento dentro de 30 s (#322): restaura status/notes
  /// anteriores com marca de correção e evento compensatório auditável.
  Future<bool> undoCancelVisit(
    String visitId, {
    required String actorId,
    String actorRole = 'operador',
  }) async {
    final pending = _lastCancel;
    if (pending == null || !canUndoCancel(visitId)) return false;
    _lastCancel = null;
    final prior = pending.visit;
    final stamp =
        '$correctionMark cancelamento desfeito ${brtStamp(DateTime.now())}';
    final notes = (prior.notes ?? '').trim();
    final restored = prior.copyWith(
      isSynced: false,
      notes: notes.isEmpty ? stamp : '$notes | $stamp',
    );
    final event = ManualAdjustmentEvent.create(
      adjustmentType: ManualAdjustmentType.occupancyRecount,
      placeId: prior.placeId,
      placeName: getPlace(prior.placeId)?.name ?? 'Local',
      targetVisitId: prior.id,
      targetGroupCode: prior.id,
      previousValue: 0,
      newValue: prior.paxQty,
      reasonCategory: ManualAdjustmentReasonCategory.other,
      reason: 'Desfazer cancelamento dentro de 30 s (#322)',
      actorId: actorId,
      actorRole: actorRole,
      deviceId: tabletId.isNotEmpty ? tabletId : 'tablet-sem-id',
    );
    await ManualAdjustmentStore.append(_configBox, event);
    await _placeVisitsBox.put(visitId, restored);
    await _syncService.recordMutations([
      SyncMutation.create(
        OutboxStore.entityManualAdjustment,
        event.id,
        event.toJson(),
      ),
      SyncMutation.upsert(
        OutboxStore.entityPlaceVisit,
        restored.id,
        restored.toJson(),
      ),
    ]);
    notifyListeners();
    return true;
  }

  /// Corrige atributos de um registro sem tocar na cronologia — erro de
  /// digitacao em cidade de origem ou quantidade de pessoas nao pode virar
  /// dado errado permanente na pesquisa.
  Future<void> updateVisitDetails(
    String visitId, {
    int? paxQty,
    String? originCity,
    String? originsJson,
  }) async {
    final visit = _placeVisitsBox.get(visitId);
    if (visit == null) return;
    final updated = visit.copyWith(
      paxQty: paxQty ?? visit.paxQty,
      originCity: originCity ?? visit.originCity,
      originsJson: originsJson ?? visit.originsJson,
      isSynced: false,
    );
    await _placeVisitsBox.put(visitId, updated);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlaceVisit,
        updated.id,
        updated.toJson(),
      ),
    );
    notifyListeners();
  }

  /// Origens mais comuns deste local (atalhos de 1 toque no seletor).
  List<OriginShare> frequentOrigins(String placeId) => TouristOrigins.frequent([
    for (final v in _placeVisitsBox.values)
      if (v.placeId == placeId) v.originsJson,
    for (final r in _reservationsBox.values)
      if (r.placeId == placeId) r.originsJson,
  ]);

  /// Todos os registros do local cuja chegada cai no dia civil BRT [day]
  /// — inclusive saídos e cancelados (tela Registros).
  List<PlaceVisit> placeVisitsOnDay(String placeId, DateTime day) =>
      _placeVisitsBox.values
          .where((v) => v.placeId == placeId && inBrtDay(v.arrivalTime, day))
          .toList()
        ..sort((a, b) => b.arrivalTime.compareTo(a.arrivalTime));

  /// Desfaz uma saída registrada por engano: volta a "no local". Leva a
  /// marca de correção para os outros tablets aceitarem a regressão.
  Future<void> undoExit(String visitId, {String reason = ''}) async {
    final v = _placeVisitsBox.get(visitId);
    if (v == null || v.status != 'exited') return;
    final prior = (v.notes ?? '').trim();
    final stamp =
        '$correctionMark saída desfeita ${brtStamp(DateTime.now())}'
        '${reason.trim().isEmpty ? '' : ': ${reason.trim()}'}';
    final updated = v.copyWith(
      status: 'visiting',
      isSynced: false,
      notes: prior.isEmpty ? stamp : '$prior | $stamp',
    )..exitTime = null;
    await _placeVisitsBox.put(visitId, updated);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityPlaceVisit,
        updated.id,
        updated.toJson(),
      ),
    );
    notifyListeners();
  }

  List<PlaceVisit> visitsByPlace(String placeId) {
    return _placeVisitsBox.values.where((v) => v.placeId == placeId).toList()
      ..sort((a, b) => b.arrivalTime.compareTo(a.arrivalTime));
  }

  List<PlaceVisit> get activeVisits {
    return _placeVisitsBox.values.where((v) => v.status == 'visiting').toList()
      ..sort((a, b) => a.arrivalTime.compareTo(b.arrivalTime));
  }

  List<PlaceVisit> get todayVisits {
    final todayStart = brtDayStart(brtToday());
    return _placeVisitsBox.values
        .where(
          (v) => v.arrivalTime.isAfter(todayStart) && v.status != 'cancelled',
        )
        .toList()
      ..sort((a, b) => b.arrivalTime.compareTo(a.arrivalTime));
  }

  int getCurrentOccupancy(String placeId) {
    return activeVisits
        .where((v) => v.placeId == placeId)
        .fold<int>(0, (sum, v) => sum + v.paxQty);
  }

  double? getAverageStay(String placeId) {
    final visits = _placeVisitsBox.values
        .where((v) => v.placeId == placeId && v.status == 'exited')
        .toList();
    if (visits.isEmpty) return null;
    final totalMinutes = visits.fold<int>(
      0,
      (sum, v) => sum + v.getDurationMinutes(),
    );
    return totalMinutes / visits.length;
  }

  /// Total de visitantes hoje em todos os places (para mini-stats no dashboard)
  int get totalPlaceVisitorsToday {
    final todayStart = brtDayStart(brtToday());
    return _placeVisitsBox.values
        .where(
          (v) => v.arrivalTime.isAfter(todayStart) && v.status != 'cancelled',
        )
        .fold<int>(0, (sum, v) => sum + v.paxQty);
  }

  /// Places com visitantes ativos agora
  List<Place> get placesWithActiveVisits {
    final activePlaceIds = activeVisits.map((v) => v.placeId).toSet();
    return _placesBox.values
        .where((p) => activePlaceIds.contains(p.id))
        .toList();
  }

  // ── Reservation Management ────────────────────────────

  /// Cria uma nova reserva com horário agendado.
  /// `channel='online'` — reserva prévia/remota (receipt.md §2); `tableLabel`
  /// registra mesa/comanda em restaurantes.
  Future<void> addReservation({
    required String placeId,
    required int paxQty,
    required String guestName,
    required DateTime scheduledTime,
    String? contactPhone,
    String? notes,
    String? tabletId,
    String? originCity,
    String? originsJson,
    String? tableLabel,
    String channel = 'online',
  }) async {
    final id = _generateId();
    final reservation = Reservation(
      id: id,
      placeId: placeId,
      paxQty: paxQty,
      guestName: guestName,
      contactPhone: contactPhone,
      scheduledTime: scheduledTime,
      status: 'reserva',
      notes: notes,
      tabletId: tabletId,
      originCity: originCity?.trim().isEmpty ?? true
          ? null
          : originCity!.trim(),
      originsJson: originsJson,
      tableLabel: tableLabel?.trim().isEmpty ?? true
          ? null
          : tableLabel!.trim(),
      channel: channel,
    );
    await _reservationsBox.put(id, reservation);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityReservation,
        reservation.id,
        reservation.toJson(),
      ),
    );
    notifyListeners();
  }

  /// Faz check-in: reserva → no_local
  Future<void> checkIn(String reservationId) async {
    final r = _reservationsBox.get(reservationId);
    if (r == null) return;
    final updated = r.copyWith(
      status: 'no_local',
      arrivalTime: DateTime.now(),
      isSynced: false,
    );
    await _reservationsBox.put(reservationId, updated);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityReservation,
        updated.id,
        updated.toJson(),
      ),
    );
    await _openFolioOnCheckIn(updated);
    notifyListeners();
  }

  /// Cascata `folio.open` do check-in (folio.md §6.1 perfil a): a conta
  /// da estadia nasce junto com a entrada, sem tela separada. Best-effort
  /// em relação ao check-in — falha aqui não desfaz a entrada registrada;
  /// a abertura explícita (recuperação) cobre o folio que não cascateou.
  /// Sessão: o app ainda não tem entidade de sessão de monitoramento, então
  /// `session_id` deriva do tablet (`ses_<tabletId>`) até essa frente.
  Future<void> _openFolioOnCheckIn(Reservation reservation) async {
    // Conta de estadia é de hospedagem/restaurante (tipos de reserva);
    // check-in de atrativo (fervedouro/cachoeira) não abre folio.
    final type = getPlace(reservation.placeId)?.type;
    if (type == null || !Place.reservationTypes.contains(type)) return;
    try {
      final tablet = tabletId.isNotEmpty ? tabletId : 'tablet-sem-id';
      await _folioCommands.openOnCheckIn(
        stay: FolioStaySnapshot(
          reservationRef: reservation.id,
          placeId: reservation.placeId,
          status: reservation.status,
          tableLabel: reservation.tableLabel,
          stayCode: EphemeralGroupCode.normalize(reservation.guestName),
        ),
        sessionId: 'ses_$tablet',
        actor: FolioActor(id: tablet, role: 'operador'),
      );
    } catch (e) {
      debugPrint('[PlaceProvider] folio.open em cascata falhou: $e');
    }
  }

  /// Faz check-out: no_local → concluida
  /// [isEstimated] = true quando gerado automaticamente (sem ação do fiscal)
  Future<void> checkOut(
    String reservationId, {
    bool isEstimated = false,
    DateTime? exitTime,
  }) async {
    final r = _reservationsBox.get(reservationId);
    if (r == null || r.status != 'no_local') return;
    final updated = r.copyWith(
      status: 'concluida',
      exitTime: exitTime ?? DateTime.now(),
      isSynced: false,
      isEstimated: isEstimated,
    );
    await _reservationsBox.put(reservationId, updated);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityReservation,
        updated.id,
        updated.toJson(),
      ),
    );
    notifyListeners();
  }

  /// Entrada Rápida: cria reserva já com check-in (sem agendamento prévio)
  /// Usado quando um grupo chega sem reserva — usa código efêmero `G-###` (LGPD).
  Future<void> quickEntry({
    required String placeId,
    required int paxQty,
    String? tabletId,
    String? groupName,
    String? originCity,
    String? originsJson,
    String? tableLabel,
  }) async {
    final id = _generateId();
    final now = DateTime.now();
    final ephemeralCode = await EphemeralGroupCode.resolveOrGenerate(
      _configBox,
      candidate: groupName,
      now: now,
    );
    final reservation = Reservation(
      id: id,
      placeId: placeId,
      paxQty: paxQty,
      guestName: ephemeralCode,
      scheduledTime: now,
      arrivalTime: now,
      status: 'no_local',
      tabletId: tabletId,
      originCity: originCity?.trim().isEmpty ?? true
          ? null
          : originCity!.trim(),
      originsJson: originsJson,
      tableLabel: tableLabel?.trim().isEmpty ?? true
          ? null
          : tableLabel!.trim(),
      channel: 'walk_in',
    );
    await _reservationsBox.put(id, reservation);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityReservation,
        reservation.id,
        reservation.toJson(),
      ),
    );
    await _openFolioOnCheckIn(reservation);
    notifyListeners();
  }

  /// Check-ins que já passaram da saída prevista sem check-out: candidatos
  /// ao encerramento estimado. A régua depende do tipo do local
  /// (`stale_reservations.dart`): hospedagem vai até o check-out previsto,
  /// lazer diurno até o fim do dia, restaurante até [maxHours] horas.
  List<Reservation> staleCheckIns(String placeId, {int maxHours = 4}) {
    final type = getPlace(placeId)?.type ?? '';
    final now = DateTime.now();
    return _reservationsBox.values
        .where(
          (r) =>
              r.placeId == placeId &&
              isStaleReservation(
                type,
                r,
                now,
                shortStay: Duration(hours: maxHours),
              ),
        )
        .toList();
  }

  /// Encerra como estimado os check-ins de [staleCheckIns], com a saída
  /// prevista (hospedagem) ou a permanência típica do local, nunca o
  /// instante do clique. Retorna quantos foram encerrados.
  Future<int> closeStaleCheckInsEstimated(String placeId) async {
    final stale = staleCheckIns(placeId);
    if (stale.isEmpty) return 0;
    final type = getPlace(placeId)?.type ?? '';
    final typical = typicalReservationStay(
      _reservationsBox.values.where((r) => r.placeId == placeId),
    );
    final now = DateTime.now();
    for (final r in stale) {
      await checkOut(
        r.id,
        isEstimated: true,
        exitTime: estimatedReservationExit(type, r, now, typical: typical),
      );
    }
    return stale.length;
  }

  /// Desfaz um check-out recente: concluida → no_local
  Future<void> undoCheckOut(String reservationId) async {
    final r = _reservationsBox.get(reservationId);
    if (r == null || r.status != 'concluida') return;
    // copyWith preserva mesa/comanda, origem, canal e diária; só a saída
    // é apagada. A marca de correção autoriza o merge dos colegas a
    // regredir concluida → no_local (sem ela, status nunca regride).
    final mark =
        '$correctionMark check-out desfeito '
        '${brtStamp(DateTime.now())}';
    final restored = r.copyWith(
      status: 'no_local',
      clearExitTime: true,
      isSynced: false,
      isEstimated: false,
      notes: (r.notes == null || r.notes!.isEmpty)
          ? mark
          : '${r.notes} | $mark',
    );
    await _reservationsBox.put(reservationId, restored);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityReservation,
        restored.id,
        restored.toJson(),
      ),
    );
    notifyListeners();
  }

  /// Cancela uma reserva (status = cancelada)
  Future<void> cancelReservation(String reservationId) async {
    final r = _reservationsBox.get(reservationId);
    if (r == null) return;
    final updated = r.copyWith(status: 'cancelada', isSynced: false);
    await _reservationsBox.put(reservationId, updated);
    await _syncService.recordMutation(
      SyncMutation.upsert(
        OutboxStore.entityReservation,
        updated.id,
        updated.toJson(),
      ),
    );
    notifyListeners();
  }

  /// Reserva por ID — estado fresco da box (pós-check-in/out).
  Reservation? reservationById(String reservationId) =>
      _reservationsBox.get(reservationId);

  /// Reservas pendentes para um place em uma data específica, ordenadas por horário
  List<Reservation> reservationsByPlace(String placeId, DateTime date) {
    return _reservationsBox.values
        .where(
          (r) =>
              r.placeId == placeId &&
              r.status == 'reserva' &&
              inBrtDay(r.scheduledTime, date),
        )
        .toList()
      ..sort((a, b) => a.scheduledTime.compareTo(b.scheduledTime));
  }

  /// Visitantes atualmente no local (status = no_local) para um place
  List<Reservation> onSiteByPlace(String placeId) {
    return _reservationsBox.values
        .where((r) => r.placeId == placeId && r.status == 'no_local')
        .toList()
      ..sort(
        (a, b) => (a.arrivalTime ?? a.scheduledTime).compareTo(
          b.arrivalTime ?? b.scheduledTime,
        ),
      );
  }

  /// Ocupação atual de um place via reservas (soma de paxQty no_local)
  int getReservationOccupancy(String placeId) {
    return onSiteByPlace(placeId).fold<int>(0, (sum, r) => sum + r.paxQty);
  }

  /// Histórico de reservas concluídas de um place em uma data
  List<Reservation> reservationHistoryByPlace(String placeId, DateTime date) {
    return _reservationsBox.values
        .where(
          (r) =>
              r.placeId == placeId &&
              r.status == 'concluida' &&
              inBrtDay(r.scheduledTime, date),
        )
        .toList()
      ..sort((a, b) => b.scheduledTime.compareTo(a.scheduledTime));
  }

  /// Projeção local do folio para a UI do operador (contas/extrato/
  /// cozinha). Somente leitura: escrita é pelos comandos, que
  /// registram na outbox. Sem nome/telefone de hóspede (spec §1.1).
  List<GuestFolio> get allFolios => _folioStore.folios();
  List<FolioCharge> get allFolioCharges => _folioStore.charges();
  List<MealOrder> get allMealOrders => _folioStore.orders();

  /// Parcelas do acerto (inc. 4): `payment` com `linked_ref=fol_*`.
  /// O saldo derivado já as abate via `FolioCommands.balanceCents`.
  List<Payment> get allFolioPayments => _folioStore.payments();

  /// Sessão operacional derivada do tablet — mesmo `session_id` da
  /// cascata de check-in, até existir entidade de sessão de
  /// monitoramento (ver `_openFolioOnCheckIn`).
  String get folioSessionId =>
      'ses_${tabletId.isNotEmpty ? tabletId : 'tablet-sem-id'}';

  /// Fotografias de estadia (sem PII) p/ elegibilidade do folio:
  /// só referência, local, estado, mesa e tamanho do grupo.
  Map<String, FolioStaySnapshot> folioStaysByRef(String placeId) => {
    for (final r in _reservationsBox.values.where((r) => r.placeId == placeId))
      r.id: FolioStaySnapshot(
        reservationRef: r.id,
        placeId: r.placeId,
        status: r.status,
        tableLabel: r.tableLabel,
        stayCode: EphemeralGroupCode.normalize(r.guestName),
        paxQty: r.paxQty,
      ),
  };

  /// A UI do folio executou um comando: republica p/ badge de sync e
  /// demais telas enxergarem a pendência na outbox.
  void notifyFolioChanged() => notifyListeners();

  @override
  void dispose() {
    _disposed = true;
    _syncDownTimer?.cancel();
    _peerTimer?.cancel();
    _syncService.stopPeriodicSync();
    super.dispose();
  }
}
