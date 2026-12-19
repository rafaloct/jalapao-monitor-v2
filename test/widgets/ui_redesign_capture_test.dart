import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:hive/hive.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';
import 'package:jalapao_monitor/models/normative_capacity.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/place_offer.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';
import 'package:jalapao_monitor/providers/visit_provider.dart';
import 'package:jalapao_monitor/screens/counter_screen.dart';
import 'package:jalapao_monitor/screens/dashboard_screen.dart';
import 'package:jalapao_monitor/screens/gestor_screen.dart';
import 'package:jalapao_monitor/screens/history_screen.dart';
import 'package:jalapao_monitor/screens/place_reservation_screen.dart';
import 'package:jalapao_monitor/screens/session_selector_screen.dart';
import 'package:jalapao_monitor/services/auth_service.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

const _capturePrefix = String.fromEnvironment('CAPTURE_PREFIX');

Future<void> _loadFontsForCapture() async {
  Future<void> loadFont(String family, List<String> paths) async {
    final loader = FontLoader(family);
    var loadedAny = false;
    for (final p in paths) {
      final file = File(p);
      if (file.existsSync()) {
        final bytes = await file.readAsBytes();
        loader.addFont(Future.value(ByteData.view(bytes.buffer)));
        loadedAny = true;
      }
    }
    if (loadedAny) {
      await loader.load();
    }
  }

  final outfitPaths = [
    'assets/fonts/Outfit-Regular.ttf',
    'assets/fonts/Outfit-SemiBold.ttf',
    'assets/fonts/Outfit-Bold.ttf',
  ];
  await loadFont('Outfit', outfitPaths);
  await loadFont('Outfit_regular', ['assets/fonts/Outfit-Regular.ttf']);
  await loadFont('Outfit_600', ['assets/fonts/Outfit-SemiBold.ttf']);
  await loadFont('Outfit_700', ['assets/fonts/Outfit-Bold.ttf']);
  await loadFont('Roboto', outfitPaths);

  const sdkFonts = '/opt/flutter/bin/cache/artifacts/material_fonts';
  await loadFont('MaterialIcons', ['$sdkFonts/MaterialIcons-Regular.otf']);
}

class _VisitProviderStub extends ChangeNotifier implements VisitProvider {
  _VisitProviderStub({
    required this.atrativo,
    required this.tabletId,
    required this.poolCapacity,
    required this.bathTimeMinutes,
    required this.visits,
    this.guestExclusiveMode = false,
  });

  @override
  final String atrativo;

  @override
  final String tabletId;

  @override
  final int poolCapacity;

  @override
  final int bathTimeMinutes;

  @override
  final int photoBufferMinutes = 5;

  @override
  int get effectiveCycleMinutes => bathTimeMinutes + photoBufferMinutes;

  final bool guestExclusiveMode;

  @override
  bool get isGuestExclusiveMode => guestExclusiveMode;

  @override
  int get localCycleMinutes => bathTimeMinutes;

  @override
  Future<void> initializeBathCycleForPlace(Place? place) async {}

  @override
  int waitEstimateMinutes(int queuePosition) =>
      queuePosition <= 1 ? 0 : (queuePosition - 1) * localCycleMinutes;

  @override
  Future<void> setGuestExclusiveMode(bool enabled) async {}

  @override
  Future<void> saveBathCycle({
    int? bathTimeMinutes,
    int? photoBufferMinutes,
  }) async {}

  @override
  String? get lastSyncError => null;
  @override
  DateTime? get lastSyncAt => null;

  final List<Visit> visits;

  @override
  bool get isConfigured => true;

  @override
  List<Visit> get staleVisits => const [];

  @override
  List<Visit> get queueVisits =>
      visits.where((v) => v.status == 'fila').toList();

  @override
  List<Visit> get waterVisits =>
      visits.where((v) => v.status == 'agua').toList();

  @override
  List<Visit> get historyVisits => List<Visit>.from(visits);

  @override
  int get currentOccupancy => waterVisits.fold(0, (s, v) => s + v.paxQty);

  @override
  int get unsyncedCount => visits.where((v) => !v.isSynced).length;

  @override
  int get pendingOutboxCount => unsyncedCount;

  @override
  String get nextGroupCode => 'G-006';

  @override
  List<ManualAdjustmentEvent> get todayManualAdjustments => const [];

  @override
  int get pendingManualAdjustmentsCount => 0;

  @override
  Future<void> saveConfig({
    required String atrativo,
    required String tabletId,
    required int poolCapacity,
    required int bathTimeMinutes,
  }) async {}

  @override
  Future<void> forceSync() async {}

  @override
  void clearSyncError() {}

  @override
  Future<void> removeFromQueue(Visit visit) async {
    visits.remove(visit);
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PlaceProviderStub extends ChangeNotifier implements PlaceProvider {
  // Aviso de sync (PlaceSyncBadge): fila vazia.
  @override
  int get pendingOutboxCount => 0;

  _PlaceProviderStub({
    required this.approvedPlaces,
    required this.activeSessionPlaceId,
    required this.visitsByPlaceMap,
    required this.reservationsMap,
    required this.onSiteMap,
  });

  @override
  final List<Place> approvedPlaces;

  @override
  List<Place> get pendingPlaces => const [];

  @override
  final String? activeSessionPlaceId;

  @override
  String? get lastSyncError => null;
  @override
  DateTime? get lastSyncAt => null;

  @override
  String get tabletId => 'TAB-01';

  @override
  String get nextGroupCode => 'G-012';

  @override
  List<ManualAdjustmentEvent> get todayManualAdjustments => const [];

  final Map<String, List<PlaceVisit>> visitsByPlaceMap;
  final Map<String, List<Reservation>> reservationsMap;
  final Map<String, List<Reservation>> onSiteMap;

  @override
  List<Place> get allPlaces => [...approvedPlaces, ...pendingPlaces];

  @override
  Place? getPlace(String placeId) {
    for (final p in approvedPlaces) {
      if (p.id == placeId) return p;
    }
    return null;
  }

  @override
  List<PlaceVisit> visitsByPlace(String placeId) =>
      visitsByPlaceMap[placeId] ?? [];

  @override
  List<PlaceOffer> dailyOffersForPlace(String placeId) => const [];

  @override
  List<PlaceVisit> staleVisitsFor(String placeId) => const [];

  @override
  List<PlaceVisit> get activeVisits => visitsByPlaceMap.values
      .expand((list) => list)
      .where((v) => v.status == 'visiting')
      .toList();

  @override
  int getCurrentOccupancy(String placeId) {
    final pvOcc = visitsByPlace(placeId)
        .where((v) => v.status == 'visiting')
        .fold<int>(0, (s, v) => s + v.paxQty);
    final resOcc = getReservationOccupancy(placeId);
    return pvOcc > 0 ? pvOcc : resOcc;
  }

  @override
  double? getAverageStay(String placeId) {
    final exited = visitsByPlace(placeId)
        .where((v) => v.status == 'exited')
        .toList();
    if (exited.isEmpty) return 22;
    final total = exited.fold<int>(0, (s, v) => s + v.getDurationMinutes());
    return total / exited.length;
  }

  @override
  int get totalPlaceVisitorsToday => visitsByPlaceMap.values
      .expand((l) => l)
      .fold<int>(0, (s, v) => s + v.paxQty);

  @override
  List<Reservation> reservationsByPlace(String placeId, DateTime date) =>
      reservationsMap[placeId] ?? [];

  @override
  List<Reservation> onSiteByPlace(String placeId) => onSiteMap[placeId] ?? [];

  @override
  List<Reservation> staleCheckIns(String placeId, {int maxHours = 4}) {
    final cutoff = DateTime.now().subtract(Duration(hours: maxHours));
    return onSiteByPlace(placeId)
        .where((r) => (r.arrivalTime ?? r.scheduledTime).isBefore(cutoff))
        .toList();
  }

  @override
  int getReservationOccupancy(String placeId) =>
      onSiteByPlace(placeId).fold<int>(0, (s, r) => s + r.paxQty);

  @override
  void clearSyncError() {}

  @override
  List<NormativeCapacity> get normativeCapacities => const [];

  @override
  EffectiveCapacity effectiveCapacityFor(Place place) =>
      NormativeCapacityCatalog.resolveForPlace(place);

  @override
  int effectiveInstantaneousCapacity(Place place) =>
      effectiveCapacityFor(place).instantaneousLimit;

  @override
  int getTodayVisitorsForPlace(String placeId) =>
      visitsByPlace(placeId).fold<int>(0, (s, v) => s + v.paxQty);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AuthServiceStub extends ChangeNotifier implements AuthService {
  _AuthServiceStub();

  @override
  bool get isLoggedIn => true;

  @override
  String? get gestorName => 'Coord. Campo';

  @override
  Future<List<Map<String, dynamic>>> fetchPendingPlaces() async => [
    {
      'id': 'pend001',
      'name': 'Fervedouro do Alecrim',
      'type': 'fervedouro',
      'capacity_total': 8,
      'owner_name': 'Associação Comunitária',
      'latitude': -10.4215,
      'longitude': -46.5182,
    },
  ];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _captureScreen(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String screenSlug,
) async {
  if (_capturePrefix.isEmpty) return;
  await tester.binding.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()!
            as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 1.0);
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    final bytes = byteData!.buffer.asUint8List();
    final outDir = Directory('docs/evidence/ui-redesign');
    if (!outDir.existsSync()) outDir.createSync(recursive: true);
    final outFile = File('${outDir.path}/$_capturePrefix-$screenSlug.png');
    await outFile.writeAsBytes(bytes);
    image.dispose();
  });
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;

  late Directory hiveDir;

  setUpAll(() async {
    await initializeDateFormatting('pt_BR');
    hiveDir = Directory.systemTemp.createTempSync('hive_capture_test');
    Hive.init(hiveDir.path);
    if (_capturePrefix.isNotEmpty) {
      await _loadFontsForCapture();
    }
  });

  tearDownAll(() async {
    await Hive.close();
    hiveDir.deleteSync(recursive: true);
  });

  final now = DateTime.now();

  final places = [
    Place(
      id: 'p-buritis',
      name: 'Fervedouro Buritis',
      type: 'fervedouro',
      latitude: -10.55,
      longitude: -46.62,
      capacityTotal: 10,
      ownerName: 'Dona Maria',
      contactPhone: '',
      status: 'active',
    ),
    Place(
      id: 'p-beija',
      name: 'Fervedouro Beija Flor',
      type: 'fervedouro',
      latitude: -10.58,
      longitude: -46.60,
      capacityTotal: 10,
      ownerName: 'Seu João',
      contactPhone: '',
      status: 'active',
    ),
    Place(
      id: 'p-formiga',
      name: 'Cachoeira do Formiga',
      type: 'cachoeira',
      latitude: -10.35,
      longitude: -46.47,
      capacityTotal: 25,
      ownerName: 'Comunidade Mateiros',
      contactPhone: '',
      status: 'active',
    ),
    Place(
      id: 'p-minervina',
      name: 'Restaurante Dona Minervina',
      type: 'restaurante',
      latitude: -10.54,
      longitude: -46.42,
      capacityTotal: 30,
      ownerName: 'Dona Minervina',
      contactPhone: '',
      status: 'active',
    ),
    Place(
      id: 'p-capim',
      name: 'Loja Capim Dourado',
      type: 'loja',
      latitude: -10.55,
      longitude: -46.41,
      capacityTotal: 12,
      ownerName: 'Associação Mumbuca',
      contactPhone: '',
      status: 'active',
    ),
  ];

  List<Visit> buildVisits() => [
    Visit(
      id: 'v1',
      paxQty: 4,
      status: 'fila',
      arrivalTime: now.subtract(const Duration(minutes: 14)),
      atrativo: 'Fervedouro Buritis',
      tabletId: 'TAB-01',
      groupId: 'v1',
      capacityLimit: 10,
      groupName: 'G-001',
      originCity: 'Palmas',
      isSynced: true,
    ),
    Visit(
      id: 'v2',
      paxQty: 3,
      status: 'fila',
      arrivalTime: now.subtract(const Duration(minutes: 6)),
      atrativo: 'Fervedouro Buritis',
      tabletId: 'TAB-01',
      groupId: 'v2',
      capacityLimit: 10,
      groupName: 'G-002',
      originCity: 'Brasília',
      isSynced: false,
    ),
    Visit(
      id: 'v3',
      paxQty: 5,
      status: 'agua',
      arrivalTime: now.subtract(const Duration(minutes: 31)),
      entryTime: now.subtract(const Duration(minutes: 28, seconds: 15)),
      atrativo: 'Fervedouro Buritis',
      tabletId: 'TAB-01',
      groupId: 'v3',
      capacityLimit: 10,
      groupName: 'G-003',
      originCity: 'Goiânia',
      isSynced: true,
    ),
    Visit(
      id: 'v4',
      paxQty: 4,
      status: 'agua',
      arrivalTime: now.subtract(const Duration(minutes: 18)),
      entryTime: now.subtract(const Duration(minutes: 9, seconds: 30)),
      atrativo: 'Fervedouro Buritis',
      tabletId: 'TAB-01',
      groupId: 'v4',
      capacityLimit: 10,
      groupName: 'G-004',
      originCity: 'São Paulo',
      isSynced: true,
    ),
    Visit(
      id: 'v5',
      paxQty: 6,
      status: 'concluido',
      arrivalTime: now.subtract(const Duration(minutes: 80)),
      entryTime: now.subtract(const Duration(minutes: 72)),
      exitTime: now.subtract(const Duration(minutes: 51)),
      atrativo: 'Fervedouro Buritis',
      tabletId: 'TAB-01',
      groupId: 'v5',
      capacityLimit: 10,
      groupName: 'G-005',
      originCity: 'Curitiba',
      isSynced: true,
    ),
  ];

  Map<String, List<PlaceVisit>> buildPlaceVisits() => {
    'p-buritis': [
      PlaceVisit(
        id: 'pv-b1',
        placeId: 'p-buritis',
        paxQty: 10,
        arrivalTime: now.subtract(const Duration(minutes: 15)),
        entryTime: now.subtract(const Duration(minutes: 12)),
        status: 'visiting',
        tabletId: 'TAB-01',
        groupName: 'G-004',
      ),
      PlaceVisit(
        id: 'pv-b2',
        placeId: 'p-buritis',
        paxQty: 22,
        arrivalTime: now.subtract(const Duration(hours: 2)),
        entryTime: now.subtract(const Duration(hours: 2)),
        exitTime: now.subtract(const Duration(hours: 1, minutes: 35)),
        status: 'exited',
        tabletId: 'TAB-01',
      ),
    ],
    'p-beija': [
      PlaceVisit(
        id: 'pv-bf1',
        placeId: 'p-beija',
        paxQty: 8,
        arrivalTime: now.subtract(const Duration(minutes: 10)),
        entryTime: now.subtract(const Duration(minutes: 8)),
        status: 'visiting',
        tabletId: 'TAB-02',
      ),
    ],
    'p-formiga': [
      PlaceVisit(
        id: 'pv-f1',
        placeId: 'p-formiga',
        paxQty: 6,
        arrivalTime: now.subtract(const Duration(minutes: 28)),
        entryTime: now.subtract(const Duration(minutes: 22)),
        status: 'visiting',
        tabletId: 'TAB-03',
        groupName: 'G-006',
        originCity: 'Palmas',
      ),
      PlaceVisit(
        id: 'pv-f2',
        placeId: 'p-formiga',
        paxQty: 8,
        arrivalTime: now.subtract(const Duration(minutes: 5)),
        status: 'visiting',
        tabletId: 'TAB-03',
        groupName: 'G-007',
        originCity: 'Brasília',
      ),
      PlaceVisit(
        id: 'pv-f3',
        placeId: 'p-formiga',
        paxQty: 12,
        arrivalTime: now.subtract(const Duration(hours: 2)),
        entryTime: now.subtract(const Duration(hours: 1, minutes: 50)),
        exitTime: now.subtract(const Duration(hours: 1, minutes: 10)),
        status: 'exited',
        tabletId: 'TAB-03',
        groupName: 'G-008',
      ),
    ],
  };

  Map<String, List<Reservation>> buildReservations() => {
    'p-minervina': [
      Reservation(
        id: 'r1',
        placeId: 'p-minervina',
        paxQty: 6,
        guestName: 'G-009',
        scheduledTime: now.subtract(const Duration(minutes: 12)),
        status: 'reserva',
        notes: 'Mesa sombreada próximo ao deck',
      ),
      Reservation(
        id: 'r2',
        placeId: 'p-minervina',
        paxQty: 4,
        guestName: 'G-010',
        scheduledTime: now.add(const Duration(minutes: 10)),
        status: 'reserva',
      ),
    ],
  };

  Map<String, List<Reservation>> buildOnSite() => {
    'p-minervina': [
      Reservation(
        id: 'r3',
        placeId: 'p-minervina',
        paxQty: 8,
        guestName: 'G-011',
        scheduledTime: now.subtract(const Duration(hours: 5)),
        arrivalTime: now.subtract(const Duration(hours: 4, minutes: 40)),
        status: 'no_local',
      ),
      Reservation(
        id: 'r4',
        placeId: 'p-minervina',
        paxQty: 4,
        guestName: 'Casal Mangaba',
        scheduledTime: now.subtract(const Duration(minutes: 45)),
        arrivalTime: now.subtract(const Duration(minutes: 40)),
        status: 'no_local',
      ),
    ],
  };

  Future<void> pumpHarness(
    WidgetTester tester, {
    required Widget screen,
    required String slug,
    required String activePlaceId,
    bool guestExclusiveMode = false,
    int settlePumps = 2,
    Future<void> Function()? afterPump,
  }) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final visitProvider = _VisitProviderStub(
      atrativo: 'Fervedouro Buritis',
      tabletId: 'TAB-01',
      poolCapacity: 10,
      bathTimeMinutes: 20,
      visits: buildVisits(),
      guestExclusiveMode: guestExclusiveMode,
    );
    final placeProvider = _PlaceProviderStub(
      approvedPlaces: places,
      activeSessionPlaceId: activePlaceId,
      visitsByPlaceMap: buildPlaceVisits(),
      reservationsMap: buildReservations(),
      onSiteMap: buildOnSite(),
    );
    final authService = _AuthServiceStub();
    addTearDown(visitProvider.dispose);
    addTearDown(placeProvider.dispose);
    addTearDown(authService.dispose);

    final boundaryKey = GlobalKey();

    await tester.pumpWidget(
      RepaintBoundary(
        key: boundaryKey,
        child: MultiProvider(
          providers: [
            ChangeNotifierProvider<VisitProvider>.value(value: visitProvider),
            ChangeNotifierProvider<PlaceProvider>.value(value: placeProvider),
            ChangeNotifierProvider<AuthService>.value(value: authService),
          ],
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: JalapaoTheme.fieldHighContrast,
            home: screen,
          ),
        ),
      ),
    );
    for (var i = 0; i < settlePumps; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    if (afterPump != null) {
      await afterPump();
    }
    await _captureScreen(tester, boundaryKey, slug);
  }

  testWidgets('Captures DashboardScreen (Fervedouro) & verifies field states', (
    tester,
  ) async {
    await pumpHarness(
      tester,
      screen: const DashboardScreen(),
      slug: 'dashboard',
      activePlaceId: 'p-buritis',
    );
    expect(find.text('NOVO GRUPO'), findsOneWidget);
    expect(find.textContaining('9 / 10'), findsOneWidget);
    expect(find.text('CHAMAR SAÍDA'), findsOneWidget);
    expect(find.text('G-003'), findsOneWidget);
    expect(find.text('#1 PRÓXIMO'), findsOneWidget);

    final novoGrupoBtn = find.ancestor(
      of: find.text('NOVO GRUPO'),
      matching: find.byWidgetPredicate((w) => w is ElevatedButton),
    );
    expect(tester.getSize(novoGrupoBtn).height, greaterThanOrEqualTo(48));

    // APP-DYN-01 síntese #12 — ETA determinística no card da fila.
    expect(find.textContaining('previstos'), findsOneWidget);
  });

  testWidgets('Captures DashboardScreen no modo exclusivo de hóspedes', (
    tester,
  ) async {
    // APP-DYN-01 síntese #11 + §1.5 — regime "noite de hóspedes" do
    // fervedouro-pousada: água livre, sem cronômetro nem badge de saída.
    await pumpHarness(
      tester,
      screen: const DashboardScreen(),
      slug: 'dashboard-guest-exclusive',
      activePlaceId: 'p-buritis',
      guestExclusiveMode: true,
    );
    expect(find.text('NOITE EXCLUSIVA'), findsOneWidget);
    expect(find.text('HÓSPEDES'), findsNWidgets(3)); // toggle + 2 cards de água
    expect(find.text('Sem grupo na água'), findsNWidgets(2));
    expect(find.text('CHAMAR SAÍDA'), findsNothing);
    expect(find.textContaining('exclusiva de hóspedes'), findsOneWidget);
  });

  testWidgets('Captures CounterScreen (Cachoeira) & verifies 48dp actions', (
    tester,
  ) async {
    await pumpHarness(
      tester,
      screen: const CounterScreen(),
      slug: 'counter',
      activePlaceId: 'p-formiga',
    );
    expect(find.text('REGISTRAR CHEGADA'), findsOneWidget);
    expect(find.text('G-006'), findsOneWidget);
    expect(find.text('G-007'), findsOneWidget);
    expect(find.text('VISITAS ÷ CAPACIDADE'), findsOneWidget);

    final entrouBtn = find.ancestor(
      of: find.text('ENTROU'),
      matching: find.byType(InkWell),
    );
    expect(tester.getSize(entrouBtn.first).height, greaterThanOrEqualTo(48));
    final saiuBtn = find.ancestor(
      of: find.text('Registrar saída'),
      matching: find.byType(InkWell),
    );
    expect(tester.getSize(saiuBtn.first).height, greaterThanOrEqualTo(48));
  });

  testWidgets('Captures PlaceReservationScreen (Restaurante) & stale banner', (
    tester,
  ) async {
    await pumpHarness(
      tester,
      screen: const PlaceReservationScreen(),
      slug: 'reservations',
      activePlaceId: 'p-minervina',
    );
    expect(find.text('ENTRADA RÁPIDA'), findsOneWidget);
    expect(find.text('Encerrar (estimado)'), findsOneWidget);
    expect(find.textContaining('atrasado '), findsWidgets);
    expect(find.textContaining('chega em '), findsWidgets);
    expect(find.text('Cancelar reserva'), findsWidgets);

    final checkInText = find.text('CHECK-IN').first;
    final cancelText = find.text('Cancelar reserva').first;
    expect(
      tester.getRect(cancelText).top,
      greaterThanOrEqualTo(tester.getRect(checkInText).bottom),
    );

    await tester.tap(find.text('Cancelar reserva').first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Cancelar reserva?'), findsOneWidget);
    await tester.tap(find.text('Voltar'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Cancelar reserva?'), findsNothing);

    final staleBtn = find.ancestor(
      of: find.text('Encerrar (estimado)'),
      matching: find.byWidgetPredicate((w) => w is OutlinedButton),
    );
    expect(tester.getSize(staleBtn).height, greaterThanOrEqualTo(48));
  });

  testWidgets('Captures SessionSelectorScreen & occupancy rules', (
    tester,
  ) async {
    await pumpHarness(
      tester,
      screen: const SessionSelectorScreen(),
      slug: 'session-selector',
      activePlaceId: 'p-buritis',
    );
    expect(find.text('SELECIONAR LOCAL DE MONITORAMENTO'), findsOneWidget);
    expect(find.text('LOTADO'), findsOneWidget);
    expect(find.text('ATENÇÃO'), findsOneWidget);
  });

  testWidgets('Captures GestorScreen (Monitorar & Pendentes)', (tester) async {
    await pumpHarness(
      tester,
      screen: const GestorScreen(),
      slug: 'gestor-monitorar',
      activePlaceId: 'p-buritis',
      afterPump: () async {
        await tester.tap(find.text('MONITORAR'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pump(const Duration(milliseconds: 500));
      },
    );
    expect(find.text('VISITAS ÷ CAPACIDADE'), findsOneWidget);
    expect(find.text('OCUPAÇÃO AGORA'), findsOneWidget);
  });

  testWidgets('Captures HistoryScreen & daily summary', (tester) async {
    await pumpHarness(
      tester,
      screen: const HistoryScreen(),
      slug: 'history',
      activePlaceId: 'p-buritis',
    );
    expect(find.text('EXPORTAR CSV'), findsOneWidget);
    expect(find.textContaining('G-001'), findsOneWidget);
    expect(find.textContaining('Banho médio:'), findsOneWidget);
  });
}
