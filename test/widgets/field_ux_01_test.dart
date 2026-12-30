import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';
import 'package:jalapao_monitor/models/normative_capacity.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/place_offer.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/tourist_origin.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';
import 'package:jalapao_monitor/providers/visit_provider.dart';
import 'package:jalapao_monitor/screens/counter_screen.dart';
import 'package:jalapao_monitor/screens/dashboard_screen.dart';
import 'package:jalapao_monitor/services/auth_service.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:jalapao_monitor/widgets/screen_header.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

class _VisitStub extends ChangeNotifier implements VisitProvider {
  _VisitStub({required this.visits});

  final List<Visit> visits;
  int undoReleaseCalls = 0;

  @override
  String get atrativo => 'Fervedouro Buritis';

  @override
  String get tabletId => 'TAB-01';

  @override
  int get poolCapacity => 10;

  @override
  int get bathTimeMinutes => 20;

  @override
  Future<void> initializeBathCycleForPlace(Place? place) async {}

  @override
  int get photoBufferMinutes => 5;

  @override
  int get effectiveCycleMinutes => 25;

  @override
  bool get isGuestExclusiveMode => false;

  @override
  int get localCycleMinutes => 20;

  @override
  int waitEstimateMinutes(int queuePosition) =>
      queuePosition <= 1 ? 0 : (queuePosition - 1) * 20;

  @override
  String? get lastSyncError => null;
  @override
  DateTime? get lastSyncAt => null;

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
  int get unsyncedCount => 0;

  @override
  int get pendingOutboxCount => 0;

  @override
  String get nextGroupCode => 'G-010';

  @override
  List<ManualAdjustmentEvent> get todayManualAdjustments => const [];

  @override
  int get pendingManualAdjustmentsCount => 0;

  @override
  Future<void> forceSync() async {}

  @override
  void clearSyncError() {}

  @override
  Future<void> release(Visit visit) async {
    visit.status = 'concluido';
    visit.exitTime = DateTime.now();
    notifyListeners();
  }

  @override
  Future<void> undoRelease(
    Visit visit, {
    Visit? splitConcluded,
    int? restoredPax,
  }) async {
    undoReleaseCalls++;
    visit.status = 'agua';
    visit.exitTime = null;
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PlaceStub extends ChangeNotifier implements PlaceProvider {
  _PlaceStub({required this.place, required this.placeVisits});

  final Place place;
  final List<PlaceVisit> placeVisits;
  int undoExitCalls = 0;
  String? cancelReason;
  int undoCancelCalls = 0;

  @override
  int get pendingOutboxCount => 0;

  @override
  String? get lastSyncError => null;
  @override
  DateTime? get lastSyncAt => null;

  @override
  String get tabletId => 'TAB-01';

  @override
  String get nextGroupCode => 'G-020';

  @override
  List<Place> get approvedPlaces => [place];

  @override
  List<Place> get pendingPlaces => const [];

  @override
  String? get activeSessionPlaceId => place.id;

  @override
  Place? getPlace(String placeId) => placeId == place.id ? place : null;

  @override
  List<PlaceVisit> visitsByPlace(String placeId) =>
      placeVisits.where((v) => v.placeId == placeId).toList();

  @override
  List<PlaceOffer> dailyOffersForPlace(String placeId) => const [];

  @override
  List<PlaceVisit> staleVisitsFor(String placeId) => const [];

  @override
  List<OriginShare> frequentOrigins(String placeId) => const [];

  @override
  List<ManualAdjustmentEvent> get todayManualAdjustments => const [];

  @override
  List<NormativeCapacity> get normativeCapacities => const [];

  @override
  EffectiveCapacity effectiveCapacityFor(Place place) =>
      NormativeCapacityCatalog.resolveForPlace(place);

  @override
  int effectiveInstantaneousCapacity(Place place) =>
      effectiveCapacityFor(place).instantaneousLimit;

  @override
  Future<void> forceSync() async {}

  @override
  Future<void> registerExit(String visitId) async {
    final i = placeVisits.indexWhere((v) => v.id == visitId);
    if (i < 0) return;
    placeVisits[i] = placeVisits[i].copyWith(
      status: 'exited',
      exitTime: DateTime.now(),
    );
    notifyListeners();
  }

  @override
  Future<void> undoExit(String visitId, {String reason = ''}) async {
    undoExitCalls++;
    final i = placeVisits.indexWhere((v) => v.id == visitId);
    if (i < 0) return;
    placeVisits[i] = placeVisits[i].copyWith(status: 'visiting')
      ..exitTime = null;
    notifyListeners();
  }

  @override
  Future<void> cancelVisit(String visitId, String reason) async {
    cancelReason = reason;
    final i = placeVisits.indexWhere((v) => v.id == visitId);
    if (i < 0) return;
    placeVisits[i] = placeVisits[i].copyWith(status: 'cancelled');
    notifyListeners();
  }

  @override
  Future<bool> undoCancelVisit(
    String visitId, {
    required String actorId,
    String actorRole = 'operador',
  }) async {
    undoCancelCalls++;
    final i = placeVisits.indexWhere((v) => v.id == visitId);
    if (i < 0) return false;
    placeVisits[i] = placeVisits[i].copyWith(status: 'visiting');
    notifyListeners();
    return true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AuthStub extends ChangeNotifier implements AuthService {
  @override
  bool get isLoggedIn => false;

  @override
  String? get gestorName => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;

  late Directory hiveDir;

  setUpAll(() {
    hiveDir = Directory.systemTemp.createTempSync('hive_field_ux_01_test');
    Hive.init(hiveDir.path);
  });

  tearDownAll(() async {
    await Hive.close();
    hiveDir.deleteSync(recursive: true);
  });

  testWidgets('A01: botão ÁGUA >=48dp e >=48dp longe do X com confirmação', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final place = Place(
      id: 'p-buritis',
      name: 'Fervedouro Buritis',
      type: 'fervedouro',
      latitude: -10.55,
      longitude: -46.62,
      capacityTotal: 10,
      ownerName: 'Equipe',
      contactPhone: '',
      status: 'active',
    );
    final vp = _VisitStub(
      visits: [
        Visit(
          id: 'v1',
          paxQty: 3,
          status: 'fila',
          arrivalTime: DateTime.now().subtract(const Duration(minutes: 5)),
          atrativo: 'Fervedouro Buritis',
          tabletId: 'TAB-01',
          groupId: 'v1',
          capacityLimit: 10,
          groupName: 'G-001',
        ),
      ],
    );
    final pp = _PlaceStub(place: place, placeVisits: []);
    final auth = _AuthStub();
    addTearDown(vp.dispose);
    addTearDown(pp.dispose);
    addTearDown(auth.dispose);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<VisitProvider>.value(value: vp),
          ChangeNotifierProvider<PlaceProvider>.value(value: pp),
          ChangeNotifierProvider<AuthService>.value(value: auth),
        ],
        child: MaterialApp(
          theme: JalapaoTheme.fieldHighContrast,
          home: const DashboardScreen(),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    final aguaRect = tester.getRect(
      find.byKey(const Key('queue_call_water_v1')),
    );
    final removeRect = tester.getRect(find.byKey(const Key('queue_remove_v1')));
    expect(aguaRect.height, greaterThanOrEqualTo(48));
    expect(removeRect.height, greaterThanOrEqualTo(48));
    expect(removeRect.left - aguaRect.right, greaterThanOrEqualTo(48));

    await tester.tap(find.byKey(const Key('queue_remove_v1')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('CONFIRMAR REMOÇÃO'), findsOneWidget);
  });

  testWidgets('A02: Registrar saída explícito no fervedouro + Desfazer', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final now = DateTime.now();
    final place = Place(
      id: 'p-buritis',
      name: 'Fervedouro Buritis',
      type: 'fervedouro',
      latitude: -10.55,
      longitude: -46.62,
      capacityTotal: 10,
      ownerName: 'Equipe',
      contactPhone: '',
      status: 'active',
    );
    final vp = _VisitStub(
      visits: [
        Visit(
          id: 'v2',
          paxQty: 1,
          status: 'agua',
          arrivalTime: now.subtract(const Duration(minutes: 15)),
          entryTime: now.subtract(const Duration(minutes: 10)),
          atrativo: 'Fervedouro Buritis',
          tabletId: 'TAB-01',
          groupId: 'v2',
          capacityLimit: 10,
          groupName: 'G-002',
        ),
      ],
    );
    final pp = _PlaceStub(
      place: place,
      placeVisits: [
        PlaceVisit(
          id: 'v2',
          placeId: 'p-buritis',
          paxQty: 1,
          arrivalTime: now.subtract(const Duration(minutes: 15)),
          entryTime: now.subtract(const Duration(minutes: 10)),
          status: 'visiting',
          tabletId: 'TAB-01',
          groupName: 'G-002',
        ),
      ],
    );
    final auth = _AuthStub();
    addTearDown(vp.dispose);
    addTearDown(pp.dispose);
    addTearDown(auth.dispose);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<VisitProvider>.value(value: vp),
          ChangeNotifierProvider<PlaceProvider>.value(value: pp),
          ChangeNotifierProvider<AuthService>.value(value: auth),
        ],
        child: MaterialApp(
          theme: JalapaoTheme.fieldHighContrast,
          home: const DashboardScreen(),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    // Tocar no cartão não dispara mais a saída.
    await tester.tap(find.text('G-002'));
    await tester.pump();
    expect(vp.waterVisits.length, 1);

    // Botão explícito registra saída e oferece Desfazer.
    await tester.tap(find.byKey(const Key('water_register_exit_v2')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(vp.waterVisits, isEmpty);
    expect(find.text('Desfazer'), findsOneWidget);

    await tester.tap(find.text('Desfazer'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(vp.undoReleaseCalls, 1);
    expect(pp.undoExitCalls, 1);
    expect(vp.waterVisits.length, 1);
  });

  testWidgets('A07/A02: contador separa áreas, registra saída e desfaz', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final now = DateTime.now();
    final place = Place(
      id: 'p-formiga',
      name: 'Cachoeira do Formiga',
      type: 'cachoeira',
      latitude: -10.35,
      longitude: -46.47,
      capacityTotal: 25,
      ownerName: 'Comunidade',
      contactPhone: '',
      status: 'active',
    );
    final pp = _PlaceStub(
      place: place,
      placeVisits: [
        PlaceVisit(
          id: 'pv-wait',
          placeId: 'p-formiga',
          paxQty: 4,
          arrivalTime: now.subtract(const Duration(minutes: 6)),
          status: 'visiting',
          tabletId: 'TAB-01',
          groupName: 'G-011',
        ),
        PlaceVisit(
          id: 'pv-in',
          placeId: 'p-formiga',
          paxQty: 3,
          arrivalTime: now.subtract(const Duration(minutes: 20)),
          entryTime: now.subtract(const Duration(minutes: 15)),
          status: 'visiting',
          tabletId: 'TAB-01',
          groupName: 'G-012',
        ),
      ],
    );
    final auth = _AuthStub();
    addTearDown(pp.dispose);
    addTearDown(auth.dispose);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<PlaceProvider>.value(value: pp),
          ChangeNotifierProvider<AuthService>.value(value: auth),
        ],
        child: MaterialApp(
          theme: JalapaoTheme.fieldHighContrast,
          home: const CounterScreen(),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(find.text('NA FILA / CHEGARAM (1)'), findsOneWidget);
    expect(find.text('NO LOCAL (1)'), findsOneWidget);
    expect(find.text('ENTROU'), findsOneWidget);
    expect(find.text('Registrar saída'), findsOneWidget);
    expect(
      find.byKey(const Key('counter_register_exit_pv-wait')),
      findsNothing,
    );
    expect(
      find.byKey(const Key('counter_register_exit_pv-in')),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('counter_register_exit_pv-in')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(find.text('NO LOCAL (1)'), findsNothing);
    expect(find.text('Desfazer'), findsOneWidget);

    await tester.tap(find.text('Desfazer'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(pp.undoExitCalls, 1);
    expect(find.text('NO LOCAL (1)'), findsOneWidget);
  });

  testWidgets(
    '#215: remover no contador usa motivo predefinido e oferece desfazer',
    (tester) async {
      tester.view.physicalSize = const Size(1280, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final place = Place(
        id: 'p-formiga',
        name: 'Cachoeira do Formiga',
        type: 'cachoeira',
        latitude: -10.35,
        longitude: -46.47,
        capacityTotal: 25,
        ownerName: 'Comunidade',
        contactPhone: '',
        status: 'active',
      );
      final pp = _PlaceStub(
        place: place,
        placeVisits: [
          PlaceVisit(
            id: 'pv-wait',
            placeId: 'p-formiga',
            paxQty: 4,
            arrivalTime: DateTime.now().subtract(const Duration(minutes: 6)),
            status: 'visiting',
            tabletId: 'TAB-01',
            groupName: 'G-011',
          ),
        ],
      );
      final auth = _AuthStub();
      addTearDown(pp.dispose);
      addTearDown(auth.dispose);

      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<PlaceProvider>.value(value: pp),
            ChangeNotifierProvider<AuthService>.value(value: auth),
          ],
          child: MaterialApp(
            theme: JalapaoTheme.fieldHighContrast,
            home: const CounterScreen(),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));

      // Long-press no cartão abre a correção; remover pede motivo
      // predefinido (sem campo de texto livre obrigatório).
      await tester.longPress(find.text('G-011').first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));
      await tester.tap(find.text('REMOVER REGISTRO'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));

      expect(find.text('Registro duplicado'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);

      await tester.tap(find.text('Registro duplicado'));
      await tester.pump();
      await tester.tap(find.text('CONFIRMAR REMOÇÃO'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));

      expect(pp.cancelReason, contains('duplicado'));
      expect(pp.cancelReason, contains('operador:TAB-01'));
      expect(find.text('DESFAZER'), findsOneWidget);

      await tester.tap(find.text('DESFAZER'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));
      expect(pp.undoCancelCalls, 1);
    },
  );

  testWidgets('A05: pendências no singular/plural e rótulo no cabeçalho', (
    tester,
  ) async {
    Widget wrap(int pending) => MaterialApp(
      theme: JalapaoTheme.fieldHighContrast,
      home: Scaffold(
        body: Column(
          children: [
            HeaderActionButton(
              icon: Icons.history,
              label: 'Histórico',
              tooltip: 'Histórico',
              onPressed: () {},
            ),
            PendingOutboxBanner(pending: pending, onTap: () {}),
          ],
        ),
      ),
    );

    await tester.pumpWidget(wrap(0));
    expect(find.text('Histórico'), findsOneWidget);
    expect(
      tester.getSize(find.byType(HeaderActionButton)).height,
      greaterThanOrEqualTo(48),
    );
    expect(find.textContaining('aguardando envio'), findsNothing);

    await tester.pumpWidget(wrap(1));
    expect(find.text('1 registro aguardando envio'), findsOneWidget);

    await tester.pumpWidget(wrap(3));
    expect(find.text('3 registros aguardando envio'), findsOneWidget);
  });
}
